import {releaseAccess,releaseInfo,selfClaims} from './publication.js';
import {randomUUID} from 'node:crypto';
import {annotation, fail, member, optionalString, reviewers} from './cases.js';
import {compareWorkingCopy,workingCopy} from './temporaryFeedback.js';
import {caseParticipants} from './caseParticipants.js';
import {caseResult} from '../src/casePurpose.js';

export const teachingSchema = `
  CREATE TABLE IF NOT EXISTS teaching_standards (
    id TEXT PRIMARY KEY, case_id TEXT REFERENCES cases(id), final_version INTEGER NOT NULL,
    data TEXT NOT NULL, UNIQUE(case_id, final_version)
  );
  CREATE TABLE IF NOT EXISTS teaching_attempts (
    standard_id TEXT NOT NULL REFERENCES teaching_standards(id),
    user_id TEXT NOT NULL REFERENCES users(id), data TEXT NOT NULL,
    PRIMARY KEY (standard_id,user_id)
  );
`;
const now = () => new Date().toISOString();
function latestForCase(db,c) {
  const row = db.prepare('SELECT data FROM teaching_standards WHERE case_id=? AND final_version=?').get(c.id,c.final.version);
  return row ? JSON.parse(row.data) : null;
}
function publication(s,user) {
  const managedByMe=Boolean(user.isTeacher && s.teacherId===user.id);
  const sourceResult=s.sourceResult || (s.sourceCaseId && s.final?.submittedVersions && caseResult(s));
  return {...releaseInfo(s),managedByMe,...(managedByMe && sourceResult?{sourceResult}:{})};
}
export function casePublication(db,c,user) {
  if (c.stage !== 'final') return null;
  const s = latestForCase(db,c);
  return s && publication(s,user);
}
// New assignments exclude teachers. A pre-upgrade assignment or draft can
// still be finished by its owner after migration from the old combined grant.
const isStudent=user=>!user.isTeacher || Boolean(user.demo);
const canStudy=(user,assigned,attempt)=>isStudent(user) || assigned || Boolean(attempt);
function summary(s,user,attempt,assigned=false) {
  const known = s.sourceMembers.includes(user.id) || s.teacherId === user.id;
  return {...publication(s,user),type:s.type,instructions:s.instructions,guideVersion:s.guide.version,
    canClaim:!known && !attempt && canStudy(user,assigned,attempt),claimRestriction:known?'已参与原案或发布标准，不能作为独立学生领取。':null,
    assigned,attemptStatus:attempt?.status || null};
}
function detail(s,user,attempt,assigned) {
  const result={standard:{...summary(s,user,attempt,assigned),text:s.text,guide:s.guide},attempt};
  // Release only the graph, and only after this student's submission is locked.
  if(attempt?.status==='submitted')result.standardAnswer={props:s.final.props,rels:s.final.rels};
  return result;
}
export function publishStandard(db,c,user,input) {
  if (!member(c,user.id)) fail(404,'案件不存在');
  if (!user.isTeacher) fail(403,'发布教学标准需要教师身份');
  if (user.id!==c.creatorId && !reviewers(c).includes(user.id)) fail(403,'仅案件创建者或裁定者可发布教学标准');
  if (c.stage !== 'final') fail(409,'案件已定稿后才可发布教学标准');
  if (input.confirmed !== true) fail(400,'请明确确认此定稿可作为教学标准');
  if (input.revision !== c.revision) fail(409,'案件版本已变化，请核对后重新确认');
  const previous = latestForCase(db,c);
  if (previous) return {standard:summary(previous,user,null)};
  const title = optionalString(input.title,'标准名称',500) || c.title;
  const instructions = optionalString(input.instructions,'作答说明',5000);
  const s = {id:randomUUID(),version:1,access:releaseAccess(input.access),title,type:c.type,instructions,text:c.text,guide:c.guide,
    teacherId:user.id,teacherName:user.displayName,publishedAt:now(),confirmed:true,
    sourceCaseId:c.id,sourceFinalVersion:c.final.version,sourceMembers:caseParticipants(db,c),
    sourceResult:caseResult(c,{stored:true}),
    // Store a complete frozen copy, including the reviewing decision and its source revisions.
    final:c.final,boundaryDecision:c.boundaryDecision};
  db.prepare('INSERT INTO teaching_standards(id,case_id,final_version,data) VALUES(?,?,?,?)')
    .run(s.id,c.id,c.final.version,JSON.stringify(s));
  return {standard:summary(s,user,null)};
}

function standardById(db,id) {
  const row=db.prepare('SELECT data FROM teaching_standards WHERE id=?').get(id);
  if (!row) fail(404,'教学标准不存在');
  return JSON.parse(row.data);
}
function ownAttempt(db,id,user) {
  const row=db.prepare('SELECT data FROM teaching_attempts WHERE standard_id=? AND user_id=?').get(id,user.id);
  return row ? JSON.parse(row.data) : null;
}
function submittedFeedback(s,answer,copy) {
  const feedback=compareWorkingCopy(s,answer,copy);
  for (const row of feedback.elements) {
    const note=row.expected && s.elementReasons?.[row.expected.id];
    if (note) row.hint=note;
  }
  // Several identity relations can be graded as one group. Keep all their notes.
  for (const row of feedback.relations) {
    if (!row.expected || !s.relationReasons) continue;
    const notes=row.expected.number.split('、').map(number=>{
      const relation=s.final.rels[Number(number.slice(1))-1];
      return s.relationReasons[relation.id];
    }).filter(Boolean);
    if (notes.length) row.hint=notes.join('\n');
  }
  return feedback;
}
export function teachingRequest(db,method,path,input,user) {
  if (path.length===1 && method==='GET') {
    const rows=db.prepare(`SELECT s.data AS standard, a.data AS attempt, x.user_id AS recipient FROM teaching_standards s
      LEFT JOIN teaching_attempts a ON a.standard_id=s.id AND a.user_id=?
      LEFT JOIN teaching_assignments x ON x.standard_id=s.id AND x.user_id=?
      WHERE (? AND json_extract(s.data,'$.access')='open') OR x.user_id IS NOT NULL OR a.user_id IS NOT NULL
        OR json_extract(s.data,'$.teacherId')=? ORDER BY s.rowid`)
      .all(user.id,user.id,Number(isStudent(user)),user.isTeacher?user.id:null);
    const standards=rows.map(r=>summary(JSON.parse(r.standard),user,r.attempt && JSON.parse(r.attempt),Boolean(r.recipient)));
    if(standards.some(s=>s.managedByMe)){
      // Match the progress page: only direct assignments by this teacher count.
      const counts=db.prepare(`SELECT x.standard_id AS id,COUNT(*) AS total,
        COUNT(CASE WHEN json_extract(a.data,'$.status')='submitted' THEN 1 END) AS submitted
        FROM teaching_assignments x LEFT JOIN teaching_attempts a
        ON a.standard_id=x.standard_id AND a.user_id=x.user_id
        WHERE x.assigned_by=? GROUP BY x.standard_id`).all(user.id);
      const progress=new Map(counts.map(({id,...totals})=>[id,totals]));
      const claims=selfClaims(db,user.id);
      for(const s of standards)if(s.managedByMe){
        s.progress=progress.get(s.id)||{total:0,submitted:0};
        s.selfClaims=claims.get(s.id)||0;
      }
    }
    return {standards};
  }
  if (path.length!==2 && path.length!==3) fail(404,'教学接口不存在');
  const s=standardById(db,path[1]);
  const assigned=Boolean(db.prepare('SELECT 1 FROM teaching_assignments WHERE standard_id=? AND user_id=?').get(s.id,user.id));
  let attempt=ownAttempt(db,s.id,user);
  const owned=user.isTeacher && s.teacherId===user.id;
  if (s.access!=='open' && !assigned && !attempt && !owned) fail(404,'教学标准不存在');
  if (!owned && !canStudy(user,assigned,attempt)) fail(403,'仅学生可以领取新的教学作业');
  if (path.length===2 && method==='GET') return detail(s,user,attempt,assigned);
  if (method!=='POST' || path.length!==3) fail(404,'教学接口不存在');
  if (s.sourceMembers.includes(user.id) || user.id===s.teacherId) fail(403,'已参与原案或发布标准，不能作为独立学生作答。');
  if (path[2]==='claim') {
    if (!attempt) {
      const at=now();
      attempt={standardId:s.id,standardVersion:s.version,revision:1,status:'draft',phase:'cut',
        props:[],rels:[],createdAt:at,updatedAt:at,submittedAt:null};
      db.prepare('INSERT INTO teaching_attempts(standard_id,user_id,data) VALUES(?,?,?)').run(s.id,user.id,JSON.stringify(attempt));
    }
    return detail(s,user,attempt,assigned);
  }
  if (path[2]!=='attempt') fail(404,'教学接口不存在');
  if (!attempt) fail(409,'请先领取此教学任务');
  if (attempt.status==='submitted') fail(409,'答卷已提交并锁定');
  if (attempt.revision!==input.revision) fail(409,'作答版本已变化，请保留当前草稿并刷新');
  if (typeof input.submit!=='boolean') fail(400,'须明确保存草稿或提交答卷');
  if (input.phase!==undefined && !['cut','annotate'].includes(input.phase)) fail(400,'作答阶段无效');
  // A student selects their own ranges. Supplying the teacher's ranges here would expose the answer
  // through validation and prevent scoring legitimate omissions and boundary differences.
  const copy=workingCopy(s.text,attempt,input);
  const answer=annotation({text:copy.text ?? s.text,guide:s.guide},input,input.submit);
  if (input.submit && !answer.props.length) fail(400,'请至少标注一个文本区间后提交');
  const at=now();
  // Restoring the original removes the student's private copy and its map.
  delete attempt.text;
  delete attempt.textRuns;
  attempt={...attempt,...copy,...answer,revision:attempt.revision+1,updatedAt:at,phase:input.phase || attempt.phase};
  if (input.submit) {
    attempt.status='submitted';
    attempt.phase='annotate';
    attempt.submittedAt=at;
    attempt.feedback=submittedFeedback(s,answer,copy);
  }
  db.prepare('UPDATE teaching_attempts SET data=? WHERE standard_id=? AND user_id=?')
    .run(JSON.stringify(attempt),s.id,user.id);
  return detail(s,user,attempt,assigned);
}

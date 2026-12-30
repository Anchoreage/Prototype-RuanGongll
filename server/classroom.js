import {releaseAccess,releaseInfo,selfClaims} from './publication.js';
import {createHash,randomUUID} from 'node:crypto';
import {validateCaseReference,validCaseMetadata} from '../src/caseReference.js';
import {annotation,fail,optionalString as optional,ranges,string} from './cases.js';
import {getGuide} from './guides.js';
import {SAMPLE_CANDIDATES} from './sampleCatalog.js';
import {caseParticipants,localFinal} from './caseParticipants.js';
import {caseResult} from '../src/casePurpose.js';

export function initializeClassroom(db) {
  // Early public-only databases required a case FK even for a teacher-authored sample.
  // Rebuild both related tables in the caller's transaction, preserving every historical ID and attempt.
  if (db.prepare("PRAGMA table_info(teaching_standards)").all().find(c=>c.name==='case_id')?.notnull) {
    db.exec(`CREATE TABLE standards_new (
      id TEXT PRIMARY KEY, case_id TEXT REFERENCES cases(id), final_version INTEGER NOT NULL,
      data TEXT NOT NULL, UNIQUE(case_id,final_version));
      CREATE TABLE attempts_new (
        standard_id TEXT NOT NULL REFERENCES standards_new(id),
        user_id TEXT NOT NULL REFERENCES users(id), data TEXT NOT NULL, PRIMARY KEY(standard_id,user_id));
      INSERT INTO standards_new SELECT * FROM teaching_standards;
      INSERT INTO attempts_new SELECT * FROM teaching_attempts;
      DROP TABLE teaching_attempts; DROP TABLE teaching_standards;
      ALTER TABLE standards_new RENAME TO teaching_standards;
      ALTER TABLE attempts_new RENAME TO teaching_attempts;`);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS teaching_candidates (
    id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL REFERENCES users(id), origin_key TEXT NOT NULL,
    digest TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(teacher_id,origin_key));
    CREATE TABLE IF NOT EXISTS teaching_assignments (
      standard_id TEXT NOT NULL REFERENCES teaching_standards(id), user_id TEXT NOT NULL REFERENCES users(id),
      assigned_by TEXT NOT NULL REFERENCES users(id), assigned_at TEXT NOT NULL, PRIMARY KEY(standard_id,user_id));
    CREATE INDEX IF NOT EXISTS assignments_by_recipient ON teaching_assignments(user_id,standard_id);
    CREATE INDEX IF NOT EXISTS attempts_by_recipient ON teaching_attempts(user_id,standard_id);
    CREATE TABLE IF NOT EXISTS classroom_migrations (name TEXT PRIMARY KEY);`);
  // The original direct releases were public. Imported candidates required assignment.
  // Backfill only missing fields so that future starts can never reopen private versions.
  db.exec(`UPDATE teaching_standards SET data=json_set(data,'$.access',
    CASE WHEN case_id IS NULL THEN 'assigned' ELSE 'open' END)
    WHERE json_type(data,'$.access') IS NULL`);
  // The caller wraps initialization in a transaction, including this marker.
  if (db.prepare('INSERT OR IGNORE INTO classroom_migrations VALUES(?)').run('source-participants-v1').changes) {
    recoverParticipants(db);
  }
}

const now=()=>new Date().toISOString();
const object=v=>v!==null && typeof v==='object' && !Array.isArray(v);
function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (object(value)) return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])]));
  return value;
}
const digest=value=>createHash('sha256').update(JSON.stringify(sorted(value))).digest('hex');

function candidateSummary(c) {
  const {id,title,type,source,revision,status}=c;
  const current=c.versions.at(-1);
  return {id,title,type,source,sourceResult:c.sourceResult,revision,status,latestVersion:current?.version??0,latestStandardId:current?.id??null};
}
function candidateDetail(c) {
  const {sourceMembers,...visible}=c;
  return {...visible,...candidateSummary(c)};
}
function loadCandidate(db,id,user) {
  const row=db.prepare('SELECT data FROM teaching_candidates WHERE id=? AND teacher_id=?').get(id,user.id);
  if (!row) fail(404,'候选不存在');
  return JSON.parse(row.data);
}
function saveCandidate(db,c) {
  db.prepare('UPDATE teaching_candidates SET data=? WHERE id=?').run(JSON.stringify(c),c.id);
}

// Preserve published answers and submitted work. Only expand the set of people
// who cannot be assigned, claim or submit this material as independent work.
function includeParticipants(db,c,ids) {
  const members=[...new Set([...c.sourceMembers,...ids])];
  if (members.length===c.sourceMembers.length) return;
  c.sourceMembers=members;
  saveCandidate(db,c);
  for (const {id} of c.versions) {
    db.prepare("UPDATE teaching_standards SET data=json_set(data,'$.sourceMembers',json(?)) WHERE id=?")
      .run(JSON.stringify(members),id);
  }
}

function recoverParticipants(db) {
  // In pre-provenance databases the source of imported candidates is only in
  // origin_key. Direct publications have the foreign key instead.
  const candidates=db.prepare("SELECT origin_key,data FROM teaching_candidates WHERE origin_key LIKE 'final:%'").all();
  const publicItems=db.prepare("SELECT case_id,final_version,data FROM teaching_standards WHERE case_id IS NOT NULL AND json_type(data,'$.sourceMembers')='array'").all();
  for (const row of [...candidates,...publicItems]) {
    const item=JSON.parse(row.data);
    const split=row.origin_key?.lastIndexOf(':');
    const id=row.case_id ?? row.origin_key.slice(6,split);
    const version=row.final_version ?? Number(row.origin_key.slice(split+1));
    const source=db.prepare('SELECT data FROM cases WHERE id=?').get(id);
    if (!source) continue;
    const local=JSON.parse(source.data);
    if (local.stage!=='final' || local.final.version!==version || local.text!==item.text) continue;
    const ids=caseParticipants(db,local);
    if (row.origin_key) includeParticipants(db,item,ids);
    else if (ids.some(id=>!item.sourceMembers.includes(id))) {
      item.sourceMembers=[...new Set([...item.sourceMembers,...ids])];
      db.prepare('UPDATE teaching_standards SET data=? WHERE id=?').run(JSON.stringify(item),item.id);
    }
  }
}

function checkUrl(value) {
  const url=optional(value,'来源网址',2000);
  if (!url) return '';
  let parsed;
  try {parsed=new URL(url);} catch {fail(400,'来源网址无效');}
  if (!['https:','http:'].includes(parsed.protocol)) fail(400,'来源网址应使用 HTTP 或 HTTPS');
  return url;
}
function draftInput(db,input,catalog,batchGuideVersion) {
  if (!object(input)) fail(400,'候选条目须为 JSON 对象');
  let record=input;
  let sourceMembers=[], key, guide;
  const {guideVersion=batchGuideVersion}=input;
  const reference=input.schema ? input : input.sourceReference;
  if (reference!==undefined) {
    const error=validateCaseReference(reference);
    if (error) fail(400,error);
    const origin=input.schema ? input.metadata?.source : input.source;
    const source=object(origin) ? origin : optional(origin,'来源',8000) || '回导定稿 '+reference.caseId;
    const sameText=reference.text===input.text;
    // Retained annotations must use their frozen definitions, even in a mixed batch.
    guide=sameText || guideVersion===undefined ? reference.guide : getGuide(db,guideVersion);
    record={...input,source,props:sameText?reference.final.props:[],rels:sameText?reference.final.rels:[]};
    // Preserve the v1 digest: later exports may supply more provenance without
    // changing the teaching material. Never shrink an existing exclusion list.
    const original=reference.anonymous ? localFinal(db,reference)?.final : reference.final;
    sourceMembers=original ? [original.reviewerId,...original.submittedVersions.map(v=>v.userId)] : [];
    key='final:'+reference.caseId+':'+reference.final.version;
  } else guide=getGuide(db,guideVersion);
  const title=string(record.title,'案例名称',500),type=string(record.type,'案例类型',80);
  string(record.text,'案例原文',1_000_000);
  const metadata=record.metadata??{};
  if (!validCaseMetadata(metadata)) fail(400,'元数据须为文本字段');
  const provenance=object(record.source) ? {
    title:string(record.source.title,'来源名称',2000),locator:optional(record.source.locator,'来源位置',2000),
    kind:optional(record.source.kind,'材料类别',100),url:checkUrl(record.source.url)||null
  } : null;
  const source=provenance?.title || string(record.source,'材料出处',8000);
  const sourceUrl=checkUrl(record.sourceUrl ?? provenance?.url);
  const answer=annotation({text:record.text,guide}, {props:record.props??[],rels:record.rels??[]},false);
  const value={title,type,text:record.text,metadata,source,sourceUrl,provenance,
    approach:optional(record.approach,'材料说明',5000),guide,
    instructions:optional(record.instructions,'作答说明',5000),...answer,sourceMembers,
    elementReasons:catalog ? record.elementReasons||{} : {},relationReasons:catalog ? record.relationReasons||{} : {}};
  const hash=digest(value);
  if (reference) {
    value.sourceMembers=caseParticipants(db,{reference});
    // Preserve the material digest when an older export is imported again.
    const {purpose,final,boundaryDecision,memberHistory}=reference;
    value.sourceResult=caseResult({purpose,final,boundaryDecision,memberHistory});
    if (!input.schema) key='edited:'+key+':'+hash;
  }
  return {value,hash,key:catalog?'catalog:'+record.id : key || 'file:'+hash};
}
function importMany(db,input,user) {
  const ids=input.catalogIds??[], records=input.records??[];
  if (!Array.isArray(ids) || !Array.isArray(records) || (!ids.length && !records.length)) fail(400,'请选择要导入的候选或文件');
  const byId=new Map(SAMPLE_CANDIDATES.map(c=>[c.id,c]));
  const items=ids.map(id=>{
    if (!byId.has(id)) fail(400,'内置候选不存在');
    return draftInput(db,byId.get(id),true);
  }).concat(records.map(item=>draftInput(db,item,false,input.guideVersion)));
  let created=0,existing=0;
  const candidates=new Map();
  for (const {key,hash,value} of items) {
    const row=db.prepare('SELECT digest,data FROM teaching_candidates WHERE teacher_id=? AND origin_key=?').get(user.id,key);
    let c;
    if (row) {
      if (row.digest!==hash) fail(409,'同一来源版本包含不同内容');
      c=JSON.parse(row.data);
      if(value.sourceResult && !c.sourceResult){
        c.sourceResult=value.sourceResult;
        saveCandidate(db,c);
      }else if(value.sourceResult && digest(c.sourceResult)!==digest(value.sourceResult)){
        fail(409,'同一来源版本的任务用途或提交人数不一致。');
      }
      includeParticipants(db,c,value.sourceMembers);
      existing++;
    } else {
      c={...value,id:randomUUID(),revision:1,status:'draft',versions:[]};
      db.prepare('INSERT INTO teaching_candidates VALUES(?,?,?,?,?)').run(c.id,user.id,key,hash,JSON.stringify(c));
      created++;
    }
    candidates.set(c.id,candidateSummary(c));
  }
  return {candidates:[...candidates.values()],created,existing};
}
function lessonView(s) {
  const {id,title,version,text,guide}=s;
  return {stored:true,id,title,version,text,guide,props:s.final.props,rels:s.final.rels,
    elementReasons:s.elementReasons||{},relationReasons:s.relationReasons||{}};
}
function frozenView(s) {
  const {type,publishedAt,teacherName,instructions,metadata,source,sourceUrl,provenance,approach}=s;
  return {...lessonView(s),type,publishedAt,teacherName,instructions,metadata,source,sourceResult:s.sourceResult,sourceUrl,provenance,approach};
}
function versionById(db,id,user) {
  const row=db.prepare('SELECT data FROM teaching_standards WHERE id=?').get(id);
  if (!row) fail(404,'标准版本不存在');
  const s=JSON.parse(row.data);
  if (s.teacherId!==user.id) fail(404,'标准版本不存在');
  return s;
}
// Keep explanations on stable node IDs even when cuts or relations are renumbered.
function reasons(input,previous,nodes,prefix) {
  const ids=new Set(nodes.map(n=>n.id));
  if (input===undefined) return Object.fromEntries(Object.entries(previous||{}).filter(([id])=>ids.has(id)));
  if (!object(input)) fail(400,'教学解析须为文本字段');
  const numbers=new Map(nodes.map((node,i)=>[prefix+(i+1),node.id]));
  const result={};
  for (const [key,value] of Object.entries(input)) {
    const id=ids.has(key) ? key : numbers.get(key);
    if (!id || typeof value!=='string' || value.length>1000) fail(400,'教学解析须对应当前条目且每条不超过 1000 字');
    if (value.trim()) result[id]=value.trim();
  }
  return result;
}
function candidateAction(db,c,action,input,user) {
  if (input.revision!==c.revision) fail(409,'候选已更新，请核对最新版本后重试');
  if (action==='save') {
    const title=string(input.title??c.title,'标准名称',500);
    const instructions=optional(input.instructions??c.instructions,'作答说明',5000);
    const answer=annotation(c,{props:input.props??c.props,rels:input.rels??c.rels},false);
    const updated={title,instructions,...answer,
      elementReasons:reasons(input.elementReasons,c.elementReasons,answer.props,'p'),
      relationReasons:reasons(input.relationReasons,c.relationReasons,answer.rels,'r')};
    const previous=Object.fromEntries(Object.keys(updated).map(key=>[key,c[key]]));
    if (digest(updated)!==digest(previous)) {
      Object.assign(c,updated,{status:'draft',revision:c.revision+1});
      saveCandidate(db,c);
    }
    return {candidate:candidateDetail(c)};
  }
  if (action!=='publish') fail(404,'候选操作不存在');
  if (input.confirmed!==true) fail(400,'请逐案审阅并明确确认后发布');
  if (c.status==='published') return {candidate:candidateDetail(c),standard:c.versions.at(-1)};
  ranges(c.props,c.text,true);
  const final=annotation(c,c,true);
  const version=c.versions.length+1, id=randomUUID(), publishedAt=now();
  const {title,type,text,guide,instructions,metadata,source,sourceUrl,provenance,approach}=c;
  const s={id,version,title,type,text,guide,instructions,metadata,source,sourceUrl,provenance,approach,final,
    elementReasons:c.elementReasons||{},relationReasons:c.relationReasons||{},
    sourceMembers:c.sourceMembers,sourceResult:c.sourceResult,teacherId:user.id,teacherName:user.displayName,confirmed:true,publishedAt,
    access:releaseAccess(input.access),candidateId:c.id,candidateRevision:c.revision};
  db.prepare('INSERT INTO teaching_standards(id,case_id,final_version,data) VALUES(?,NULL,?,?)').run(id,version,JSON.stringify(s));
  const entry=releaseInfo(s);
  c.versions.push(entry);
  c.status='published';c.revision++;
  saveCandidate(db,c);
  return {candidate:candidateDetail(c),standard:entry};
}
function uniqueIds(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.some(v=>typeof v!=='string' || !v)) fail(400,'请选择标准版本与学生');
  return [...new Set(ids)];
}
// A lead or administrator may still be a student. Only the teaching role
// determines assignment eligibility, with a single demo account in both views.
const eligibleStudent='disabled=0 AND (teacher=0 OR demo=1)';
function assign(db,user,input) {
  const versions=uniqueIds(input.standardIds).map(id=>versionById(db,id,user));
  const ids=uniqueIds(input.userIds);
  const eligible=db.prepare(`SELECT 1 FROM users WHERE id=? AND ${eligibleStudent}`);
  if (ids.some(id=>id===user.id || !eligible.get(id))) fail(400,'所选账号不存在、已停用、不是学生或为发布人本人，请刷新分派与进度');
  const at=now(), insert=db.prepare('INSERT OR IGNORE INTO teaching_assignments VALUES(?,?,?,?)');
  let created=0;
  for (const s of versions) for (const id of ids) {
    if (s.sourceMembers.includes(id)) fail(400,'原案参与人不能领取同案的独立作业');
    created+=Number(insert.run(s.id,id,user.id,at).changes);
  }
  return {created,existing:versions.length*ids.length-created};
}
function score({elements,relations}) {
  return {
    boundary:elements.expected ? elements.boundaryCorrect/elements.expected : null,
    label:elements.expected ? elements.labelCorrect/elements.expected : null,
    relation:relations.expected ? relations.correct/relations.expected : null
  };
}

// Extra items have no standard number. Compare their source positions instead
// of student-local IDs, including the endpoints of nested expressions.
function extraKey(kind,node,endpoints) {
  function position(p) {
    const {start,end}=p.originalRange??p;
    return '['+start+','+end+']'+(p.originalRange===null?digest(p.text):'');
  }
  const ref=kind==='element' ? position(node)+node.label :
    node.expression.replace(/\bp\d+\b/g,n=>position(endpoints.get(n)));
  return 'extra:'+kind+':'+ref;
}

function countMistakes(feedback,mistakes) {
  const seen=new Set();
  const spans={expected:new Map(),actual:new Map()};
  for (const row of feedback.elements) {
    for (const side of ['expected','actual']) if (row[side]) spans[side].set(row[side].number,row[side]);
  }
  for (const [kind,rows] of [['element',feedback.elements],['relation',feedback.relations]]) {
    for (const {status,expected,actual} of rows) {
      if (status==='correct') continue;
      const node=expected||actual;
      const endpoints=spans[expected?'expected':'actual'];
      const key=expected ? node.number : extraKey(kind,node,endpoints);
      // Each percentage counts students, even if one repeats an extra relation.
      if (seen.has(key)) continue;
      seen.add(key);
      if (!mistakes.has(key)) {
        const detail=kind==='element' ? {label:node.label,excerpt:node.text.slice(0,64)} :
          {expression:node.expression,excerpt:(node.expression.match(/\bp\d+\b/g)||[]).slice(0,3)
            .map(n=>endpoints.get(n)?.text.slice(0,22)).join(' · ')};
        mistakes.set(key,{kind,key,...detail,sampleError:status,wrongCount:0});
      }
      mistakes.get(key).wrongCount++;
    }
  }
}

function analytics(db,s) {
  const submitted=db.prepare(`SELECT json_extract(data,'$.feedback') AS feedback FROM teaching_attempts
    WHERE standard_id=? AND json_extract(data,'$.status')='submitted'`).iterate(s.id);
  let submittedCount=0;
  const totals={boundary:0,label:0,relation:0},counts={boundary:0,label:0,relation:0};
  const mistakes=new Map();
  for (const row of submitted) {
    submittedCount++;
    const feedback=JSON.parse(row.feedback);
    if (!feedback?.summary) continue;
    for (const [metric,value] of Object.entries(score(feedback.summary))) {
      if (value!==null) {totals[metric]+=value;counts[metric]++;}
    }
    countMistakes(feedback,mistakes);
  }
  const averages={};
  for (const key of Object.keys(totals)) averages[key]=counts[key]?totals[key]/counts[key]:null;
  const topMistakes=[...mistakes.values()].sort((a,b)=>b.wrongCount-a.wrongCount).slice(0,8)
    .map(item=>({...item,totalSubmitted:submittedCount}));
  return {submittedCount,averages,topMistakes};
}

function submittedAttempt(db,s,userId) {
  const row=db.prepare(`SELECT u.id,u.username,u.display AS displayName,a.data FROM teaching_attempts a
    JOIN users u ON u.id=a.user_id
    WHERE a.standard_id=? AND a.user_id=? AND json_extract(a.data,'$.status')='submitted'`).get(s.id,userId);
  if (!row) fail(404,'该学生尚未提交答卷');
  const {data,...student}=row;
  const {id,title,version,text,guide}=s;
  return {student,standard:{id,title,version,text,guide},attempt:JSON.parse(data),
    standardAnswer:{props:s.final.props,rels:s.final.rels}};
}

function progress(db,user) {
  const owned=db.prepare("SELECT data FROM teaching_standards WHERE json_extract(data,'$.teacherId')=? ORDER BY rowid").all(user.id);
  const claims=selfClaims(db,user.id);
  const standards=owned.map(({data})=>{
    const item=JSON.parse(data);
    return {...releaseInfo(item),excludedUserIds:item.sourceMembers,selfClaims:claims.get(item.id)||0};
  });
  const assignments=db.prepare(`SELECT x.standard_id AS standardId,x.user_id AS userId,x.assigned_at AS assignedAt,
    COALESCE(json_extract(a.data,'$.status'),'assigned') AS status,
    json_extract(a.data,'$.updatedAt') AS updatedAt,json_extract(a.data,'$.submittedAt') AS submittedAt,
    CASE WHEN json_extract(a.data,'$.status')='submitted' THEN json_extract(a.data,'$.feedback.summary') END AS summary
    FROM teaching_assignments x LEFT JOIN teaching_attempts a ON a.standard_id=x.standard_id AND a.user_id=x.user_id
    WHERE x.assigned_by=? ORDER BY x.rowid`).all(user.id)
    .map(({summary,...row})=>summary ? {...row,score:score(JSON.parse(summary))} : row);
  // Keep promoted students in historical progress even when hidden from the picker.
  const students=db.prepare(`SELECT id,username,display AS displayName,can_create,admin
    FROM users WHERE id<>? AND ${eligibleStudent} ORDER BY display,username`).all(user.id)
    .map(({can_create,admin,...person})=>({...person,canCreate:Boolean(can_create),isAdmin:Boolean(admin)}));
  // Preserve attribution for prior assignments without exposing other disabled accounts.
  const inactiveStudents=db.prepare(`SELECT id,username,display AS displayName,disabled,teacher FROM users
    WHERE NOT (${eligibleStudent}) AND id IN (SELECT user_id FROM teaching_assignments WHERE assigned_by=?)`).all(user.id)
    .map(({teacher,disabled,...person})=>({...person,disabled:Boolean(disabled),isTeacher:Boolean(teacher)}));
  return {standards,students,inactiveStudents,assignments};
}
export function classroomRequest(db,method,path,input,user) {
  const [section,id,action,targetId]=path;
  if (path.length===1 && method==='GET' && section==='catalog') {
    return {items:SAMPLE_CANDIDATES.map(c=>({id:c.id,title:c.title,type:c.type,source:c.source.title,sourceUrl:c.source.url}))};
  }
  if (path.length===1 && section==='import' && method==='POST') return importMany(db,input,user);
  if (path.length===1 && section==='assign' && method==='POST') return assign(db,user,input);
  if (path.length===1 && section==='progress' && method==='GET') return progress(db,user);
  if (section==='standards' && method==='GET' && id) {
    const s=versionById(db,id,user);
    if (path.length===3 && action==='lesson') return {lesson:lessonView(s)};
    if (path.length===3 && action==='analytics') return analytics(db,s);
    if (path.length===4 && action==='attempts') return submittedAttempt(db,s,targetId);
  }
  if (section!=='candidates') fail(404,'教学管理接口不存在');
  if (path.length===1 && method==='GET') {
    const rows=db.prepare('SELECT data FROM teaching_candidates WHERE teacher_id=? ORDER BY rowid').all(user.id);
    return {candidates:rows.map(r=>candidateSummary(JSON.parse(r.data)))};
  }
  const c=loadCandidate(db,id??'',user);
  if (path.length===2 && method==='GET') return {candidate:candidateDetail(c)};
  if (path.length===3 && method==='POST') return candidateAction(db,c,action,input,user);
  if (path.length===4 && action==='versions' && method==='GET' && c.versions.some(v=>v.id===targetId)) {
    return {version:frozenView(versionById(db,targetId,user))};
  }
  fail(404,'教学管理接口不存在');
}

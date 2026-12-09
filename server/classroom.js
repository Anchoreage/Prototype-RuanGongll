import {createHash,randomUUID} from 'node:crypto';
import {DEFAULT_GUIDE} from '../src/data.js';
import {validateCaseReference,validCaseMetadata} from '../src/caseReference.js';
import {annotation,fail,ranges,string} from './cases.js';
import {SAMPLE_CANDIDATES} from './sampleCatalog.js';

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
    CREATE INDEX IF NOT EXISTS assignments_by_recipient ON teaching_assignments(user_id,standard_id);`);
}

const now=()=>new Date().toISOString();
const object=v=>v!==null && typeof v==='object' && !Array.isArray(v);
const optional=(s,field,max)=>s==null || s==='' ? '' : string(s,field,max);
function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (object(value)) return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])]));
  return value;
}
const digest=value=>createHash('sha256').update(JSON.stringify(sorted(value))).digest('hex');

function candidateSummary(c) {
  const {id,title,type,source,revision,status}=c;
  const current=c.versions.at(-1);
  return {id,title,type,source,revision,status,latestVersion:current?.version??0,latestStandardId:current?.id??null};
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

function checkUrl(value) {
  const url=optional(value,'来源网址',2000);
  if (!url) return '';
  let parsed;
  try {parsed=new URL(url);} catch {fail(400,'来源网址无效');}
  if (!['https:','http:'].includes(parsed.protocol)) fail(400,'来源网址应使用 HTTP 或 HTTPS');
  return url;
}
function draftInput(input, catalog) {
  if (!object(input)) fail(400,'候选条目须为 JSON 对象');
  let record=input;
  let sourceMembers=[], key;
  if (input.schema) {
    const error=validateCaseReference(input);
    if (error) fail(400,error);
    const source=optional(input.metadata?.source,'来源',8000) || '回导定稿 '+input.caseId;
    record={...input,source,props:input.final.props,rels:input.final.rels};
    sourceMembers=[input.final.reviewerId,...input.final.submittedVersions.map(v=>v.userId)];
    key='final:'+input.caseId+':'+input.final.version;
  }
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
  const guide=input.schema ? input.guide : DEFAULT_GUIDE;
  const answer=annotation({text:record.text,guide}, {props:record.props??[],rels:record.rels??[]},false);
  const value={title,type,text:record.text,metadata,source,sourceUrl,provenance,
    approach:optional(record.approach,'材料说明',5000),guide,
    instructions:optional(record.instructions,'作答说明',5000),...answer,sourceMembers,
    elementReasons:catalog ? record.elementReasons||{} : {},relationReasons:catalog ? record.relationReasons||{} : {}};
  const hash=digest(value);
  return {value,hash,key:catalog?'catalog:'+record.id : key || 'file:'+hash};
}
function importMany(db,input,user) {
  const ids=input.catalogIds??[], records=input.records??[];
  if (!Array.isArray(ids) || !Array.isArray(records) || (!ids.length && !records.length)) fail(400,'请选择要导入的候选或文件');
  const byId=new Map(SAMPLE_CANDIDATES.map(c=>[c.id,c]));
  const items=ids.map(id=>{
    if (!byId.has(id)) fail(400,'内置候选不存在');
    return draftInput(byId.get(id),true);
  }).concat(records.map(item=>draftInput(item,false)));
  let created=0,existing=0;
  const candidates=new Map();
  for (const {key,hash,value} of items) {
    const row=db.prepare('SELECT digest,data FROM teaching_candidates WHERE teacher_id=? AND origin_key=?').get(user.id,key);
    let c;
    if (row) {
      if (row.digest!==hash) fail(409,'同一来源版本包含不同内容');
      c=JSON.parse(row.data);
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
function frozenView(s) {
  const {id,title,type,version,publishedAt,teacherName,text,guide,instructions,metadata,source,sourceUrl,provenance,approach}=s;
  return {id,title,type,version,publishedAt,teacherName,text,guide,instructions,metadata,source,sourceUrl,provenance,approach,props:s.final.props,rels:s.final.rels};
}
function versionById(db,id,user) {
  const row=db.prepare('SELECT data FROM teaching_standards WHERE id=?').get(id);
  if (!row) fail(404,'标准版本不存在');
  const s=JSON.parse(row.data);
  if (s.teacherId!==user.id) fail(404,'标准版本不存在');
  return s;
}
function candidateAction(db,c,action,input,user) {
  if (input.revision!==c.revision) fail(409,'候选已更新，请核对最新版本后重试');
  if (action==='save') {
    const title=string(input.title??c.title,'标准名称',500);
    const instructions=optional(input.instructions??c.instructions,'作答说明',5000);
    const answer=annotation(c,{props:input.props??c.props,rels:input.rels??c.rels},false);
    const updated={title,instructions,...answer};
    if (digest(updated)!==digest({title:c.title,instructions:c.instructions,props:c.props,rels:c.rels})) {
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
    sourceMembers:c.sourceMembers,teacherId:user.id,teacherName:user.displayName,confirmed:true,publishedAt,
    access:'assigned',candidateId:c.id,candidateRevision:c.revision};
  db.prepare('INSERT INTO teaching_standards(id,case_id,final_version,data) VALUES(?,NULL,?,?)').run(id,version,JSON.stringify(s));
  const entry={id,title,version,publishedAt,teacherName:user.displayName};
  c.versions.push(entry);
  c.status='published';c.revision++;
  saveCandidate(db,c);
  return {candidate:candidateDetail(c),standard:entry};
}
function userChoices(db,user) {
  return db.prepare('SELECT id,username,display AS displayName FROM users WHERE id<>? ORDER BY display,username').all(user.id);
}
function uniqueIds(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.some(v=>typeof v!=='string' || !v)) fail(400,'请选择标准版本与学生');
  return [...new Set(ids)];
}
function assign(db,user,input) {
  const versions=uniqueIds(input.standardIds).map(id=>versionById(db,id,user));
  const ids=uniqueIds(input.userIds), people=new Set(userChoices(db,user).map(u=>u.id));
  if (ids.some(id=>!people.has(id))) fail(400,'所选学生不存在或为发布人本人');
  const at=now(), insert=db.prepare('INSERT OR IGNORE INTO teaching_assignments VALUES(?,?,?,?)');
  let created=0;
  for (const s of versions) for (const id of ids) {
    if (s.sourceMembers.includes(id)) fail(400,'原案参与人不能领取同案的独立作业');
    created+=Number(insert.run(s.id,id,user.id,at).changes);
  }
  return {created,existing:versions.length*ids.length-created};
}
function progress(db,user) {
  const owned=db.prepare("SELECT data FROM teaching_standards WHERE json_extract(data,'$.teacherId')=? ORDER BY rowid").all(user.id);
  const standards=owned.map(({data})=>{
    const {id,title,version,sourceMembers}=JSON.parse(data);
    return {id,title,version,excludedUserIds:sourceMembers};
  });
  const assignments=db.prepare(`SELECT x.standard_id AS standardId,x.user_id AS userId,x.assigned_at AS assignedAt,
    COALESCE(json_extract(a.data,'$.status'),'assigned') AS status,
    json_extract(a.data,'$.updatedAt') AS updatedAt,json_extract(a.data,'$.submittedAt') AS submittedAt
    FROM teaching_assignments x LEFT JOIN teaching_attempts a ON a.standard_id=x.standard_id AND a.user_id=x.user_id
    WHERE x.assigned_by=? ORDER BY x.rowid`).all(user.id);
  return {standards,students:userChoices(db,user),assignments};
}
export function classroomRequest(db,method,path,input,user) {
  const [section,id,action,versionId]=path;
  if (path.length===1 && method==='GET' && section==='catalog') {
    return {items:SAMPLE_CANDIDATES.map(c=>({id:c.id,title:c.title,type:c.type,source:c.source.title,sourceUrl:c.source.url}))};
  }
  if (path.length===1 && section==='import' && method==='POST') return importMany(db,input,user);
  if (path.length===1 && section==='assign' && method==='POST') return assign(db,user,input);
  if (path.length===1 && section==='progress' && method==='GET') return progress(db,user);
  if (section!=='candidates') fail(404,'教学管理接口不存在');
  if (path.length===1 && method==='GET') {
    const rows=db.prepare('SELECT data FROM teaching_candidates WHERE teacher_id=? ORDER BY rowid').all(user.id);
    return {candidates:rows.map(r=>candidateSummary(JSON.parse(r.data)))};
  }
  const c=loadCandidate(db,id??'',user);
  if (path.length===2 && method==='GET') return {candidate:candidateDetail(c)};
  if (path.length===3 && method==='POST') return candidateAction(db,c,action,input,user);
  if (path.length===4 && action==='versions' && method==='GET' && c.versions.some(v=>v.id===versionId)) {
    return {version:frozenView(versionById(db,versionId,user))};
  }
  fail(404,'教学管理接口不存在');
}

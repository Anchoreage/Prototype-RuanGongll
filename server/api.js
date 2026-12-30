import { DatabaseSync } from 'node:sqlite';
import {accountStatus,authenticate,changePassword,initializeAccounts,listUsers,manageUser,pendingAssignments,
  provisionDemo,registerAccount,signIn,signOut,updateProfile} from './accounts.js';
import {activeUserIds} from './userDirectory.js';
import { mkdirSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, join } from 'node:path';
import { apply, fail, member, newCase, reviewers, summary, view } from './cases.js';
import { teachingSchema, teachingRequest, publishStandard, casePublication } from './teaching.js';
import { assertPrivateDataDirectory } from './privateStorage.js';
import { initializeClassroom, classroomRequest } from './classroom.js';
import { caseBatchSchema, createCaseBatch } from './caseBatch.js';
import { caseParticipants } from './caseParticipants.js';
import { applySourceRevision } from './sourceRevisions.js';
import {caseTodo} from '../src/caseQueue.js';
import {adoptedGuide,adoptedGuides,adoptionSources,getGuide,guideSchema,guidesRequest} from './guides.js';
import { qualityReport } from './quality.js';

const defaultDirectory=()=>process.env.CASE_DATA_DIR || join(homedir(),'.argument-learning','cases');
function open(dir) {
  assertPrivateDataDirectory(dir);
  mkdirSync(dir,{recursive:true,mode:0o700});
  const filename=join(dir,'workspace.sqlite');
  const db=new DatabaseSync(filename);
  if (process.platform!=='win32') chmodSync(filename,0o600);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS cases (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    ${teachingSchema}
    ${caseBatchSchema}
    ${guideSchema}
  `);
  try { transact(db,()=>{initializeAccounts(db);initializeClassroom(db);}); }
  catch(error) {db.close();throw error;}
  return db;
}
function transact(db,fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const value=fn(); db.exec('COMMIT'); return value; }
  catch (err) {
    // Some SQLite failures already roll the transaction back. Keep the first error.
    if (db.isTransaction!==false) {
      try {db.exec('ROLLBACK');}
      catch (rollbackError) {console.error('案件事务回滚失败：',rollbackError.message);}
    }
    throw err;
  }
}
export function installDemoAccount(dataDir=defaultDirectory()) {
  const db=open(resolve(dataDir));
  try {return transact(db,()=>provisionDemo(db));}
  finally {db.close();}
}
// Explicit local setup only. Run the same authenticated actions as the UI in
// one transaction, including the marker, so retries cannot duplicate a class.
export function installDemoData(populate,dataDir=defaultDirectory(),{onlyIfEmpty=false}={}) {
  const db=open(resolve(dataDir));
  try {
    return transact(db,()=>{
      const {initialized,demo}=accountStatus(db);
      if (onlyIfEmpty && initialized) return false;
      if (initialized && !demo) fail(409,'当前案件库没有启用演示管理员。请先运行 npm run demo:account，不会覆盖同名用户。');
      if (!initialized) provisionDemo(db);
      if (!db.prepare('INSERT OR IGNORE INTO classroom_migrations(name) VALUES(?)').run('demo-class-v1').changes) return false;
      const api=(route,actor,input,method='POST')=>handle(db,method,route.split('/'),input,actor && 'Bearer '+actor.token);
      populate(api);
      return true;
    });
  } finally {db.close();}
}
async function body(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) fail(415,'请提交 JSON');
  const chunks=[]; let bytes=0;
  for await (const b of req) {bytes+=b.length; if (bytes>8*1024*1024) fail(413,'请求超过 8 MB');chunks.push(b);}
  let value;
  try {value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}
  catch {fail(400,'JSON 格式无效');}
  if (!value || typeof value!=='object' || Array.isArray(value)) fail(400,'需要 JSON 对象');
  return value;
}
// Project the team and current user's submission flags only. Keep case text
// and other drafts out of JS while using the same queue rules as GET /cases.
function sessionInfo(db,result) {
  const {user}=result;
  if (user.mustChangePassword) return result;
  const pending={student:pendingAssignments(db,user.id),research:0};
  const teams=db.prepare(`SELECT json_extract(data,'$.creatorId','$.annotatorIds','$.reviewerIds','$.reviewerId',
    '$.stage',?,?,?) AS team, EXISTS(SELECT 1 FROM json_each(data,'$.sourceReports')
      WHERE json_type(value,'$.resolution') IS NULL) AS pendingSourceReports
    FROM cases WHERE json_valid(data) AND json_extract(data,'$.supersededBy') IS NULL
      AND (json_extract(data,'$.stage')!='final' OR json_type(data,'$.sourceReports')='array')`);
  const flags=['cuts','elements','annotations'].map(key=>'$.'+key+'."'+user.id+'".submitted');
  const mine=submitted=>({[user.id]:{submitted}});
  for (const row of teams.iterate(...flags)) {
    const [creatorId,annotatorIds,reviewerIds,reviewerId,stage,cut,labels,graph]=JSON.parse(row.team);
    const team={creatorId,annotatorIds:annotatorIds||[],reviewerIds,reviewerId,stage,pendingSourceReports:row.pendingSourceReports,
      cuts:mine(cut),elements:mine(labels),annotations:mine(graph)};
    if (caseTodo(team,user)) pending.research++;
  }
  return {...result,user:{...user,pending}};
}
function participantProgress(c,userMap) {
  const stageMap=['cut','unify'].includes(c.stage)?c.cuts:
    ['elements','elementReview'].includes(c.stage)?c.elements:c.annotations;
  const person=userId=>({userId,displayName:userMap.get(userId)||userId});
  return {
    annotators:c.annotatorIds.map(id=>({...person(id),submitted:Boolean(stageMap?.[id]?.submitted)})),
    reviewers:reviewers(c).map(person)
  };
}

function participantDirectory(db,c) {
  // Only resolve IDs from this case, never from an imported reference.
  const roles=new Map();
  function add(id,role) {
    if(!id)return;
    if(!roles.has(id))roles.set(id,new Set());
    roles.get(id).add(role);
  }
  add(c.creatorId,'creator');
  for(const id of c.annotatorIds)add(id,'annotator');
  for(const id of reviewers(c))add(id,'reviewer');
  for(const id of c.formerMemberIds||[])add(id,'former');
  for(const {userId} of c.final.submittedVersions||[])add(userId,'annotator');
  const people=db.prepare('SELECT id,display,username FROM users WHERE id IN (SELECT value FROM json_each(?))')
    .all(JSON.stringify([...roles.keys()]));
  const accounts=new Map(people.map(p=>[p.id,p]));
  return [...roles].map(([userId,assigned])=>{
    const person=accounts.get(userId);
    return {userId,displayName:person?.display||userId,username:person?.username||'',roles:[...assigned]};
  });
}

function handle(db,method,p,input,header,address,query) {
  const route=p.join('/');
  if (method==='GET' && route==='status') return accountStatus(db);
  if (method==='POST' && route==='register') return registerAccount(db,input);
  if (method==='POST' && route==='login') return sessionInfo(db,signIn(db,input,address));
  const user=authenticate(db,header);
  if (method==='GET' && route==='me') return sessionInfo(db,{user});
  if (method==='POST' && route==='logout') return signOut(db,header);
  if (method==='POST' && route==='me/password') return sessionInfo(db,changePassword(db,user,input));
  if (user.mustChangePassword) fail(403,'请先设置新密码');
  if (method==='PATCH' && route==='me') return sessionInfo(db,updateProfile(db,user,input));
  if (method==='GET' && route==='users') return listUsers(db,user);
  if (p[0]==='users' && p.length===2 && method==='PATCH') return manageUser(db,user,p[1],input,false);
  if (p[0]==='users' && p.length===3 && p[2]==='reset-password' && method==='POST') return manageUser(db,user,p[1],input,true);
  if (method==='GET' && route==='quality') return qualityReport(db,user);
  if (method==='GET' && route==='quality/self') return qualityReport(db,{...user,canCreate:false});
  if (method==='GET' && route==='guide-adoptions')return adoptionSources(db,user);
  if (route==='guides') return guidesRequest(db,method,user,input);
  if (method==='POST' && (route==='cases' || route==='case-batches') && !user.canCreate) fail(403,'仅研究负责人可创建案件');
  if (route==='case-batches' && method==='POST') return createCaseBatch(db,user,input,getGuide(db,input.guideVersion));
  if (p[0]==='teaching') {
    if (!user.isTeacher) fail(403,'教学管理需要教师身份');
    return classroomRequest(db,method,p.slice(1),input,user);
  }
  if (p[0]==='standards') return teachingRequest(db,method,p,input,user);
  if (p[0]!=='cases') fail(404,'接口不存在');
  if (p.length===1 && method==='GET') {
    let userMap;
    return {cases:db.prepare('SELECT data FROM cases ORDER BY rowid DESC').all()
      .map(r=>JSON.parse(r.data)).filter(c=>member(c,user.id)).map(c=>{
        const created=user.canCreate && user.id===c.creatorId;
        if(created)userMap??=new Map(db.prepare('SELECT id,display FROM users').all().map(u=>[u.id,u.display]));
        const pendingSourceReports=created ? c.sourceReports?.filter(r=>!r.resolution).length : 0;
        return {...summary(c),...(pendingSourceReports?{pendingSourceReports}:{}),
          ...(created?{participantProgress:participantProgress(c,userMap)}:{}),
          todo:caseTodo({...c,pendingSourceReports},user),guideVersion:c.guide.version};
      })};
  }
  if (p.length===1 && method==='POST') {
    const ids=activeUserIds(db);
    const c=newCase(input,user,ids,getGuide(db,input.guideVersion));
    db.prepare('INSERT INTO cases VALUES(?,?)').run(c.id,JSON.stringify(c));
    return {case:view(c,user)};
  }
  const get=()=>{
    const row=db.prepare('SELECT data FROM cases WHERE id=?').get(p[1]??'');
    if (!row) fail(404,'案件不存在');
    return JSON.parse(row.data);
  };
  // Assignments can diverge after a revision. Check each neighbour's
  // current team without fetching its original text or private drafts.
  const canOpen=id=>{
    if(!id)return false;
    const row=db.prepare(`SELECT json_extract(data,'$.creatorId','$.annotatorIds','$.reviewerIds','$.reviewerId')
      AS team FROM cases WHERE id=?`).get(id);
    if(!row)return false;
    const [creatorId,annotatorIds,reviewerIds,reviewerId]=JSON.parse(row.team);
    return member({creatorId,annotatorIds:annotatorIds||[],reviewerIds,reviewerId},user.id);
  };
  const detail=c=>({case:{...view(c,user),
    ...(c.purpose==='team-pilot'?{adoptedGuides:adoptedGuides(db,c,user)}:{}),teachingStandard:casePublication(db,c,user),
    ...(c.sourceOrigin||c.supersededBy ?
      {sourceAccess:{previous:canOpen(c.sourceOrigin?.caseId),next:canOpen(c.supersededBy)}} : {}),
    ...(c.stage==='final' && user.canCreate && c.creatorId===user.id ? {sourceMembers:caseParticipants(db,c),participantDirectory:participantDirectory(db,c)} : {})}});
  if (method==='GET' && p.length===2) return detail(get());
  if (method==='GET' && p.length===3 && p[2]==='adopted-guide')
    return {guide:adoptedGuide(db,get(),user,query.get('version'))};
  if (method==='POST' && p.length===3) {
    const c=get();
    if (p[2]==='publish-standard') return publishStandard(db,c,user,input);
    if(p[2]==='source-report'||p[2]==='resolve-source')applySourceRevision(db,c,p[2],input,user);
    else apply(c,p[2],input,user,p[2]==='members' ? activeUserIds(db) : undefined);
    db.prepare('UPDATE cases SET data=? WHERE id=?').run(JSON.stringify(c),c.id);
    return detail(c);
  }
  fail(404,'接口不存在');
}
function sameOrigin(req) {
  const {origin,host}=req.headers;
  if (origin===undefined) return true;
  if (!host) return false;
  try {
    const expected=new URL((req.socket?.encrypted?'https://':'http://')+host);
    return origin===expected.origin;
  } catch {return false;}
}
export function createCaseApi({dataDir=defaultDirectory()}={}) {
  let db;
  async function api(req,res) {
    try {
      const url=new URL(req.url,'http://localhost');
      const path=url.pathname.split('/').filter(Boolean);
      if (path.shift()!=='api') fail(404,'接口不存在');
      if (!['GET','POST','PATCH'].includes(req.method)) fail(405,'不支持的 HTTP 方法');
      if (!sameOrigin(req)) fail(403,'仅接受同源请求');
      const input=req.method==='GET'||path.join('/')==='logout'?{}:await body(req);
      db ||= open(resolve(dataDir));
      // Recheck the session and permissions in the same transaction as each write.
      const request=()=>handle(db,req.method,path,input,req.headers.authorization,req.socket?.remoteAddress,url.searchParams);
      const result=req.method==='GET'?request():transact(db,request);
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify(result));
    } catch (err) {
      const status=err.status||500;
      if (status===500) console.error('案件服务：',err.message);
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify({error:status===500?'服务暂不可用':err.message}));
    }
  }
  api.close=()=>{db?.close();db=null;};
  return api;
}

import { DatabaseSync } from 'node:sqlite';
import {accountStatus,authenticate,changePassword,initializeAccounts,listUsers,manageUser,
  provisionDemo,signIn,signOut,updateProfile} from './accounts.js';
import {activeUserIds} from './userDirectory.js';
import { mkdirSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, join } from 'node:path';
import { apply, fail, member, newCase, summary, view } from './cases.js';
import { validateCaseReference } from '../src/caseReference.js';
import { teachingSchema, teachingRequest, publishStandard, casePublication } from './teaching.js';
import { assertPrivateDataDirectory } from './privateStorage.js';
import { initializeClassroom, classroomRequest } from './classroom.js';
import { caseBatchSchema, createCaseBatch } from './caseBatch.js';
import { caseParticipants } from './caseParticipants.js';
import {caseTodo} from '../src/caseQueue.js';
import {getGuide,guideSchema,guidesRequest} from './guides.js';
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
  catch (err) {db.exec('ROLLBACK'); throw err;}
}
export function installDemoAccount(dataDir=defaultDirectory()) {
  const db=open(resolve(dataDir));
  try {return transact(db,()=>provisionDemo(db));}
  finally {db.close();}
}
// Explicit local setup only. Run the same authenticated actions as the UI in
// one transaction, including the marker, so retries cannot duplicate a class.
export function installDemoData(populate,dataDir=defaultDirectory()) {
  const db=open(resolve(dataDir));
  try {
    return transact(db,()=>{
      const {initialized,demo}=accountStatus(db);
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
function handle(db,method,p,input,header) {
  const route=p.join('/');
  if (method==='GET' && route==='status') return accountStatus(db);
  if (method==='POST' && (route==='register' || route==='login')) return signIn(db,input,route==='register');
  const user=authenticate(db,header);
  if (method==='GET' && route==='me') return {user};
  if (method==='POST' && route==='logout') return signOut(db,header);
  if (method==='POST' && route==='me/password') return changePassword(db,user,input);
  if (user.mustChangePassword) fail(403,'请先设置新密码');
  if (method==='PATCH' && route==='me') return updateProfile(db,user,input);
  if (method==='GET' && route==='users') return listUsers(db,user);
  if (p[0]==='users' && p.length===2 && method==='PATCH') return manageUser(db,user,p[1],input,false);
  if (p[0]==='users' && p.length===3 && p[2]==='reset-password' && method==='POST') return manageUser(db,user,p[1],input,true);
  if (method==='GET' && route==='quality') return qualityReport(db,user);
  if (route==='guides') return guidesRequest(db,method,user,input);
  if (route==='case-batches' && method==='POST') return createCaseBatch(db,user,input,getGuide(db,input.guideVersion));
  if (p[0]==='teaching') {
    if (!user.canCreate) fail(403,'教师管理需要创建权限');
    return classroomRequest(db,method,p.slice(1),input,user);
  }
  if (p[0]==='standards') return teachingRequest(db,method,p,input,user);
  if (p[0]!=='cases') fail(404,'接口不存在');
  if (p.length===1 && method==='GET') {
    return {cases:db.prepare('SELECT data FROM cases ORDER BY rowid DESC').all()
      .map(r=>JSON.parse(r.data)).filter(c=>member(c,user.id)).map(c=>({...summary(c),todo:caseTodo(c,user),guideVersion:c.guide.version}))};
  }
  if (p.length===1 && method==='POST') {
    const ids=activeUserIds(db);
    const c=newCase(input,user,ids,getGuide(db,input.guideVersion));
    if (input.reference!=null) {
      if (Buffer.byteLength(JSON.stringify(input.reference))>3*1024*1024) fail(400,'回导参考记录超过 3 MB');
      const error = validateCaseReference(input.reference);
      if (error) fail(400,error);
      if (input.reference.text !== c.text) fail(400,'历史定稿的原文与当前文书不同，请移除历史参考后重新建案。');
      c.reference=input.reference;
    }
    db.prepare('INSERT INTO cases VALUES(?,?)').run(c.id,JSON.stringify(c));
    return {case:view(c,user)};
  }
  const get=()=>{
    const row=db.prepare('SELECT data FROM cases WHERE id=?').get(p[1]??'');
    if (!row) fail(404,'案件不存在');
    return JSON.parse(row.data);
  };
  const detail=c=>({case:{...view(c,user),teachingStandard:casePublication(db,c),
    ...(c.stage==='final' ? {sourceMembers:caseParticipants(db,c)} : {})}});
  if (method==='GET' && p.length===2) return detail(get());
  if (method==='POST' && p.length===3) {
    const c=get();
    if (p[2]==='publish-standard') return publishStandard(db,c,user,input);
    const known=p[2]==='members' ? activeUserIds(db) : undefined;
    apply(c,p[2],input,user,known);
    db.prepare('UPDATE cases SET data=? WHERE id=?').run(JSON.stringify(c),c.id);
    return detail(c);
  }
  fail(404,'接口不存在');
}
export function createCaseApi({dataDir=defaultDirectory()}={}) {
  let db;
  async function api(req,res) {
    try {
      const path=new URL(req.url,'http://localhost').pathname.split('/').filter(Boolean);
      if (path.shift()!=='api') fail(404,'接口不存在');
      if (!['GET','POST','PATCH'].includes(req.method)) fail(405,'不支持的 HTTP 方法');
      if (req.headers.origin && new URL(req.headers.origin).host!==req.headers.host) fail(403,'仅接受同源请求');
      const input=req.method==='GET'||path.join('/')==='logout'?{}:await body(req);
      db ||= open(resolve(dataDir));
      // Recheck the session and permissions in the same transaction as each write.
      const request=()=>handle(db,req.method,path,input,req.headers.authorization);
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

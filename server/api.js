import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, join } from 'node:path';
import { apply, fail, member, newCase, string, summary, view } from './cases.js';
import { validateCaseReference } from '../src/caseReference.js';
import { teachingSchema, teachingRequest, publishStandard, casePublication } from './teaching.js';
import { assertPrivateDataDirectory } from './privateStorage.js';
import { initializeClassroom, classroomRequest } from './classroom.js';
import { caseBatchSchema, createCaseBatch } from './caseBatch.js';
import { caseParticipants } from './caseParticipants.js';
import {caseTodo} from '../src/caseQueue.js';
import {getGuide,guideSchema,guidesRequest} from './guides.js';
import { qualityReport } from './quality.js';

const publicUser = row => ({id:row.id,username:row.username,displayName:row.display,
  canCreate:Boolean(row.can_create),isAdmin:Boolean(row.admin)});
const hashToken = token => createHash('sha256').update(token).digest('hex');
const defaultDirectory=()=>process.env.CASE_DATA_DIR || join(homedir(),'.argument-learning','cases');
const days=24*60*60*1000;
function open(dir) {
  assertPrivateDataDirectory(dir);
  mkdirSync(dir,{recursive:true,mode:0o700});
  const filename=join(dir,'workspace.sqlite');
  const db=new DatabaseSync(filename);
  if (process.platform!=='win32') chmodSync(filename,0o600);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, display TEXT NOT NULL,
      salt TEXT NOT NULL, pwd TEXT NOT NULL, can_create INTEGER NOT NULL, admin INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS cases (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    ${teachingSchema}
    ${caseBatchSchema}
    ${guideSchema}
  `);
  try { transact(db,()=>initializeClassroom(db)); }
  catch(error) {db.close();throw error;}
  return db;
}
function transact(db,fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const value=fn(); db.exec('COMMIT'); return value; }
  catch (err) {db.exec('ROLLBACK'); throw err;}
}
function credentials(data) {
  const username=string(data.username,'用户名',80).normalize('NFC').toLowerCase();
  if (typeof data.password!=='string' || data.password.length<8 || data.password.length>256) fail(400,'密码须为 8–256 个字符');
  return {username,password:data.password};
}
function session(db,row) {
  const token=randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hashToken(token),row.id,Date.now()+7*days);
  return {token,user:publicUser(row)};
}
function authenticate(db,header) {
  if (!header?.startsWith('Bearer ')) fail(401,'请先登录');
  const token=hashToken(header.slice(7));
  const row=db.prepare('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?').get(token,Date.now());
  if (!row) fail(401,'登录凭证无效或已过期');
  return publicUser(row);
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
  if (method==='GET' && route==='status') return {initialized:Boolean(db.prepare('SELECT 1 FROM users LIMIT 1').get())};
  if (method==='POST' && route==='register') {
    const {username,password}=credentials(input);
    const display=string(input.displayName||username,'姓名',100);
    const salt=randomBytes(16).toString('hex'),pwd=scryptSync(password,salt,64).toString('hex'),id=randomUUID();
    return transact(db,()=>{
      if (db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) fail(409,'用户名已被使用');
      const first=db.prepare('SELECT 1 FROM users LIMIT 1').get()?0:1;
      db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?)').run(id,username,display,salt,pwd,first,first);
      return session(db,db.prepare('SELECT * FROM users WHERE id=?').get(id));
    });
  }
  if (method==='POST' && route==='login') {
    const {username,password}=credentials(input);
    const row=db.prepare('SELECT * FROM users WHERE username=?').get(username);
    const candidate=scryptSync(password,row?.salt||'authentication-check',64);
    if (!row || !timingSafeEqual(candidate,Buffer.from(row.pwd,'hex'))) fail(401,'账号或密码错误');
    return transact(db,()=>session(db,row));
  }
  const user=authenticate(db,header);
  if (method==='GET' && route==='me') return {user};
  if (method==='GET' && route==='quality') return qualityReport(db,user);
  if (method==='POST' && route==='logout') {db.prepare('DELETE FROM sessions WHERE token=?').run(hashToken(header.slice(7))); return {ok:true};}
  if (method==='GET' && route==='users') {
    if (!user.canCreate) fail(403,'需要创建权限');
    return {users:db.prepare('SELECT * FROM users ORDER BY display, username').all().map(publicUser)};
  }
  if (method==='PATCH' && p.length===2 && p[0]==='users') {
    if (!user.isAdmin) fail(403,'需要管理员权限');
    if (typeof input.canCreate!=='boolean') fail(400,'须指定创建权限');
    const row=db.prepare('SELECT * FROM users WHERE id=?').get(p[1]);
    if (!row) fail(404,'用户不存在');
    if (row.admin && !input.canCreate) fail(409,'管理员需保留创建权限');
    db.prepare('UPDATE users SET can_create=? WHERE id=?').run(Number(input.canCreate),row.id);
    return {user:{...publicUser(row),canCreate:input.canCreate}};
  }
  if (route==='guides') {
    const request=()=>guidesRequest(db,method,user,input);
    return method==='GET' ? request() : transact(db,request);
  }
  if (route==='case-batches' && method==='POST') return transact(db,()=>createCaseBatch(db,user,input,getGuide(db,input.guideVersion)));
  if (p[0]==='teaching') {
    if (!user.canCreate) fail(403,'教师管理需要创建权限');
    const handleClassroom=()=>classroomRequest(db,method,p.slice(1),input,user);
    return method==='GET' ? handleClassroom() : transact(db,handleClassroom);
  }
  if (p[0]==='standards') {
    const handleTeaching=()=>teachingRequest(db,method,p,input,user);
    return method==='GET' ? handleTeaching() : transact(db,handleTeaching);
  }
  if (p[0]!=='cases') fail(404,'接口不存在');
  if (p.length===1 && method==='GET') {
    return {cases:db.prepare('SELECT data FROM cases ORDER BY rowid DESC').all()
      .map(r=>JSON.parse(r.data)).filter(c=>member(c,user.id)).map(c=>({...summary(c),todo:caseTodo(c,user),guideVersion:c.guide.version}))};
  }
  if (p.length===1 && method==='POST') return transact(db,()=>{
    const ids=new Set(db.prepare('SELECT id FROM users').all().map(r=>r.id));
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
  });
  const get=()=>{
    const row=db.prepare('SELECT data FROM cases WHERE id=?').get(p[1]??'');
    if (!row) fail(404,'案件不存在');
    return JSON.parse(row.data);
  };
  const detail=c=>({case:{...view(c,user),teachingStandard:casePublication(db,c),
    ...(c.stage==='final' ? {sourceMembers:caseParticipants(db,c)} : {})}});
  if (method==='GET' && p.length===2) return detail(get());
  if (method==='POST' && p.length===3) return transact(db,()=>{
    const c=get();
    if (p[2]==='publish-standard') return publishStandard(db,c,user,input);
    const known=p[2]==='members' ? new Set(db.prepare('SELECT id FROM users').all().map(r=>r.id)) : undefined;
    apply(c,p[2],input,user,known);
    db.prepare('UPDATE cases SET data=? WHERE id=?').run(JSON.stringify(c),c.id);
    return detail(c);
  });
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
      const result=handle(db,req.method,path,input,req.headers.authorization);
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

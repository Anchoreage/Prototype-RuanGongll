import {createHash} from 'node:crypto';
import {fail,newCase,string} from './cases.js';
import {activeUserIds} from './userDirectory.js';
import {validateCaseReference} from '../src/caseReference.js';

export const caseBatchSchema = `
  CREATE TABLE IF NOT EXISTS case_batches (
    creator TEXT NOT NULL REFERENCES users(id), request_id TEXT NOT NULL,
    digest TEXT NOT NULL, case_ids TEXT NOT NULL, PRIMARY KEY(creator,request_id)
  );
`;

function teamsByType(input,types) {
  const {assignments,annotatorIds,reviewerId,reviewerIds}=input;
  if (assignments===undefined) return new Map([...types].map(type=>[type,input]));
  if (!Array.isArray(assignments) || assignments.length!==types.size) fail(400,'每种案例类型必须且只能分派一次');
  if ([annotatorIds,reviewerId,reviewerIds].some(v=>v!==undefined)) fail(400,'按类型分派时请勿同时指定整批人员');
  const groups=new Map();
  for (const group of assignments) {
    const type=string(group?.type,'分派的案例类型',80);
    if (!types.has(type) || groups.has(type)) fail(400,'分派类型重复或与文书不符');
    groups.set(type,group);
  }
  return groups;
}

// Caller owns a single SQLite transaction covering the receipt and all cases.
export function createCaseBatch(db,actor,input,guide) {
  if (!actor.canCreate) fail(403,'需要创建权限');
  const {requestId,documents,annotatorIds,reviewerId}=input;
  if (typeof requestId!=='string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(requestId)) fail(400,'批次标识无效');
  if (!Array.isArray(documents) || documents.length===0) fail(400,'请选择至少一份文书');
  // Retain the previous digest for clients retrying a legacy one-reviewer batch.
  const payload=[documents,annotatorIds,reviewerId];
  const {assignments,reviewerIds,guideVersion}=input;
  if ([assignments,reviewerIds,guideVersion].some(v=>v!==undefined)) payload.push({assignments,reviewerIds,guideVersion});
  const digest=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const old=db.prepare('SELECT digest,case_ids FROM case_batches WHERE creator=? AND request_id=?').get(actor.id,requestId);
  if (old) {
    if (old.digest!==digest) fail(409,'同一批次的内容已改变，请重新创建批次');
    return {ids:JSON.parse(old.case_ids),replayed:true};
  }
  const types=documents.map((document,i)=>string(document?.type,'第 '+(i+1)+' 份文书的案例类型',80));
  const groups=teamsByType(input,new Set(types));
  const people=activeUserIds(db);
  const insert=db.prepare('INSERT INTO cases(id,data) VALUES(?,?)');
  const ids=[];
  for (const [i,document] of documents.entries()) {
    const {annotatorIds,reviewerId,reviewerIds}=groups.get(types[i]);
    const c=newCase({...document,annotatorIds,reviewerId,reviewerIds},actor,people,guide);
    if (document.reference!=null) {
      const error=validateCaseReference(document.reference);
      if (error || document.reference.text!==c.text) fail(400,'第 '+(i+1)+' 份文书：'+(error || '正文与历史定稿不一致'));
      c.reference=document.reference;
    }
    insert.run(c.id,JSON.stringify(c));ids.push(c.id);
  }
  db.prepare('INSERT INTO case_batches VALUES(?,?,?,?)').run(actor.id,requestId,digest,JSON.stringify(ids));
  return {ids,replayed:false};
}

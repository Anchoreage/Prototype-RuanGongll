import {createHash} from 'node:crypto';
import {fail,newCase} from './cases.js';
import {validateCaseReference} from '../src/caseReference.js';

export const caseBatchSchema = `
  CREATE TABLE IF NOT EXISTS case_batches (
    creator TEXT NOT NULL REFERENCES users(id), request_id TEXT NOT NULL,
    digest TEXT NOT NULL, case_ids TEXT NOT NULL, PRIMARY KEY(creator,request_id)
  );
`;

// Caller owns a single SQLite transaction covering the receipt and all cases.
export function createCaseBatch(db,actor,input) {
  if (!actor.canCreate) fail(403,'需要创建权限');
  const {requestId,documents,annotatorIds,reviewerId}=input;
  if (typeof requestId!=='string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(requestId)) fail(400,'批次标识无效');
  if (!Array.isArray(documents) || documents.length===0) fail(400,'请选择至少一份文书');
  const digest=createHash('sha256').update(JSON.stringify([documents,annotatorIds,reviewerId])).digest('hex');
  const old=db.prepare('SELECT digest,case_ids FROM case_batches WHERE creator=? AND request_id=?').get(actor.id,requestId);
  if (old) {
    if (old.digest!==digest) fail(409,'同一批次的内容已改变，请重新创建批次');
    return {ids:JSON.parse(old.case_ids),replayed:true};
  }
  const people=new Set(db.prepare('SELECT id FROM users').all().map(u=>u.id));
  const insert=db.prepare('INSERT INTO cases(id,data) VALUES(?,?)');
  const ids=[];
  for (const [i,document] of documents.entries()) {
    if (!document || typeof document!=='object') fail(400,'第 '+(i+1)+' 份文书无效');
    const c=newCase({...document,annotatorIds,reviewerId},actor,people);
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

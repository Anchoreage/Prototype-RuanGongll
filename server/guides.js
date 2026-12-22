import {DEFAULT_GUIDE} from '../src/data.js';
import {guideSnapshot} from '../src/guideSchema.js';
import {fail} from './cases.js';

export const guideSchema=`
  CREATE TABLE IF NOT EXISTS guides (
    version TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES users(id), data TEXT NOT NULL
  );`;

export function getGuide(db,version=DEFAULT_GUIDE.version){
  if(version===DEFAULT_GUIDE.version)return DEFAULT_GUIDE;
  const row=typeof version==='string' && db.prepare('SELECT data FROM guides WHERE version=?').get(version);
  if(!row)fail(400,'未找到指定的已发布指南。');
  return JSON.parse(row.data);
}

export function guidesRequest(db,method,user,input){
  if(!user.canCreate && !(method==='GET' && user.isTeacher))fail(403,'指南管理需要研究负责人身份');
  if(method==='GET')return {guides:[DEFAULT_GUIDE,...db.prepare('SELECT data FROM guides ORDER BY rowid DESC').all().map(r=>JSON.parse(r.data))]};
  if(method!=='POST')fail(405,'不支持的指南操作');
  const guide=guideSnapshot(input);
  if(guide.version===DEFAULT_GUIDE.version||db.prepare('SELECT 1 FROM guides WHERE version=?').get(guide.version))fail(409,'该版本已发布，请使用新版本号。');
  const base=getGuide(db,input.basedOn);
  const snapshot={...guide,basedOn:base.version,publishedBy:user.displayName,publishedAt:new Date().toISOString()};
  db.prepare('INSERT INTO guides VALUES(?,?,?)').run(guide.version,user.id,JSON.stringify(snapshot));
  return {guide:snapshot};
}

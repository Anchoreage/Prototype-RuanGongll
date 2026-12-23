import {DEFAULT_GUIDE} from '../src/data.js';
import {guideSnapshot} from '../src/guideSchema.js';
import {fail,member} from './cases.js';
import {inspectsPilot} from '../src/casePurpose.js';

export const guideSchema=`
  CREATE TABLE IF NOT EXISTS guides (
    version TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES users(id), data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS guide_adoptions (
    case_id TEXT NOT NULL REFERENCES cases(id),
    note_revision INTEGER NOT NULL,
    version TEXT NOT NULL REFERENCES guides(version),
    PRIMARY KEY (case_id,note_revision,version)
  );`;

export function getGuide(db,version=DEFAULT_GUIDE.version){
  if(version===DEFAULT_GUIDE.version)return DEFAULT_GUIDE;
  const row=typeof version==='string' && db.prepare('SELECT data FROM guides WHERE version=?').get(version);
  if(!row)fail(400,'未找到指定的已发布指南。');
  return JSON.parse(row.data);
}

// Private provenance stays outside guide snapshots, which are also used by
// unrelated assignments, teaching cases and exported packages.
function mayReadNotes(c,user){
  return c.purpose==='team-pilot' && member(c,user.id) && (c.stage==='final'||inspectsPilot(c,user));
}

export function adoptedGuides(db,c,user){
  if(!c.calibrations?.length || !mayReadNotes(c,user))return [];
  return db.prepare(`SELECT a.note_revision revision, a.version,
    json_extract(g.data,'$.notes') notes FROM guide_adoptions a JOIN guides g USING(version)
    WHERE a.case_id=? ORDER BY g.rowid`).all(c.id);
}

// Participants can inspect the exact published rules behind a visible note
// without obtaining access to the whole guide library.
export function adoptedGuide(db,c,user,version){
  const revisions=new Set(c.calibrations?.map(note=>note.revision));
  const visible=mayReadNotes(c,user) && db.prepare(
    'SELECT note_revision FROM guide_adoptions WHERE case_id=? AND version=?'
  ).all(c.id,version).some(link=>revisions.has(link.note_revision));
  if(!visible)fail(404,'未找到该试标采纳的指南。');
  return getGuide(db,version);
}

export function adoptionSources(db,user){
  if(!user.canCreate)fail(403,'指南管理需要研究负责人身份');
  const sources=[];
  const rows=db.prepare(`SELECT c.data,json_group_array(json_array(a.note_revision,a.version)) links
    FROM guide_adoptions a JOIN cases c ON c.id=a.case_id GROUP BY a.case_id`);
  for(const row of rows.iterate()){
    const source=JSON.parse(row.data);
    if(!mayReadNotes(source,user))continue;
    const notes=new Map(source.calibrations?.map(n=>[n.revision,n]));
    for(const [revision,version] of JSON.parse(row.links)){
      const note=notes.get(revision);
      if(note)sources.push({version,caseId:source.id,title:source.title,
        revision,stage:note.stage,round:note.round,reason:note.reason});
    }
  }
  return {sources};
}

function validateAdoption(db,user,input,base){
  const {caseId,revision,revisions}=input||{};
  if(typeof caseId!=='string' || !Array.isArray(revisions) || !revisions.length ||
    revisions.some(n=>!Number.isSafeInteger(n)) || new Set(revisions).size!==revisions.length)
    fail(400,'请核对采纳的校准意见。');
  const row=db.prepare('SELECT data FROM cases WHERE id=?').get(caseId);
  const c=row && JSON.parse(row.data);
  if(!c || c.creatorId!==user.id || !mayReadNotes(c,user))fail(403,'只能采纳本人负责且有权查阅的团队试标意见。');
  if(c.supersededBy || c.revision!==revision)fail(409,'试标已变化，请重新核对校准意见。');
  const allowed=new Set(c.calibrations?.filter(n=>n.guideVersion===base.version).map(n=>n.revision));
  if(c.guide.version!==base.version || revisions.some(n=>!allowed.has(n)))fail(400,'所选意见与基础指南不匹配。');
  return {caseId,revisions};
}

export function guidesRequest(db,method,user,input){
  if(!user.canCreate && !(method==='GET' && user.isTeacher))fail(403,'指南管理需要研究负责人身份');
  if(method==='GET')return {guides:[DEFAULT_GUIDE,...db.prepare('SELECT data FROM guides ORDER BY rowid DESC').all().map(r=>JSON.parse(r.data))]};
  if(method!=='POST')fail(405,'不支持的指南操作');
  const guide=guideSnapshot(input);
  if(guide.version===DEFAULT_GUIDE.version||db.prepare('SELECT 1 FROM guides WHERE version=?').get(guide.version))fail(409,'该版本已发布，请使用新版本号。');
  const base=getGuide(db,input.basedOn);
  const adoption=input.adoption===undefined?null:validateAdoption(db,user,input.adoption,base);
  const snapshot={...guide,basedOn:base.version,publishedBy:user.displayName,publishedAt:new Date().toISOString()};
  db.prepare('INSERT INTO guides VALUES(?,?,?)').run(guide.version,user.id,JSON.stringify(snapshot));
  if(adoption){
    const insert=db.prepare('INSERT INTO guide_adoptions(case_id,note_revision,version) VALUES(?,?,?)');
    for(const revision of adoption.revisions)insert.run(adoption.caseId,revision,snapshot.version);
  }
  return {guide:snapshot};
}

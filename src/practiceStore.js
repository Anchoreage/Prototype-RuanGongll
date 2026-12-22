import {freshAttempt,validateGuide,caseForAttempt,validateRelations,emptyReviewChecks} from './data.js';
import {makeId} from './makeId.js';

const LEGACY='argument-learning-v1';
const CURRENT='argument-learning-v2:current';
const PREFIX='argument-learning-v2:attempt:';

export function restoreAttempt(saved) {
  if(saved?.schemaVersion!==1)return null;
  const {guide,props,rels}=saved;
  const legacy=saved.caseKey!=='guide-v1.2';
  if(validateGuide(guide,{legacy}) || !Array.isArray(props) || !Array.isArray(rels))return null;
  const {text}=caseForAttempt(saved);
  const validSpan=p=>p && Number.isInteger(p.start) && Number.isInteger(p.end)
    && p.start>=0 && p.start<p.end && p.end<=text.length
    && typeof p.id==='string' && typeof p.label==='string';
  if(!props.every(validSpan))return null;
  if(validateRelations(props,rels,{legacy,stored:!saved.identityPolicy,guide}))return null;

  // Training had no editable page. Trial drafts, including their original
  // IDs and dependencies, now continue directly in the single editor.
  const stage=saved.submitted||saved.stage==='revision'?'revision':'annotation';
  const migrated=saved.stage==='trial'?{mode:'independent'}:{};
  return {...saved,...migrated,stage,reviewChecks:saved.reviewChecks||emptyReviewChecks()};
}

function parse(value){
  try{return JSON.parse(value);}catch{return null;}
}

export function readPractice(storage,id){
  if(!id)return null;
  const record=parse(storage.getItem(PREFIX+id));
  if(!record || record.id!==id || !Number.isSafeInteger(record.revision) || record.revision<1 ||
    !Number.isSafeInteger(record.updatedAt) || Math.abs(record.updatedAt)>8.64e15)return null;
  const attempt=restoreAttempt(record.attempt);
  return attempt?{...record,attempt,name:typeof record.name==='string'?record.name:''}:null;
}

// Each exercise has its own key. Enumeration is needed only in the history
// drawer or when recovering a missing pointer, never on each annotation.
export function listPractices(storage){
  const records=[];
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);
    if(!key?.startsWith(PREFIX))continue;
    const record=readPractice(storage,key.slice(PREFIX.length));
    if(record)records.push(record);
  }
  return records.sort((a,b)=>b.updatedAt-a.updatedAt);
}

export function loadPractice(storage){
  const record=readPractice(storage,storage.getItem(CURRENT)) || listPractices(storage)[0];
  if(record)return record;
  // Use a stable ID for the one-time import. Leave the original v1 data intact.
  const attempt=restoreAttempt(parse(storage.getItem(LEGACY)));
  return attempt?{id:'legacy',revision:0,attempt}:null;
}

export function selectPractice(storage,id){
  const record=readPractice(storage,id);
  if(!record)throw new Error('该记录已不存在或无法读取。');
  storage.setItem(CURRENT,id);
  return record;
}

export function copyPractice(storage,id){
  const source=readPractice(storage,id);
  if(!source)throw new Error('此记录已不存在或无法读取。');
  const {guide,caseKey,props,rels}=source.attempt;
  const copy={...freshAttempt(false,guide,caseKey),props,rels,source:{id,revision:source.revision}};
  return savePractice(storage,copy,null,(source.name||caseForAttempt(copy).title)+' · 副本');
}

export function savePractice(storage,attempt,previous,name=previous?.name||''){
  const id=previous?.id || makeId();
  const revision=previous?.revision || 0;
  const existing=storage.getItem(PREFIX+id);
  const stored=parse(existing);
  if(revision ? stored?.revision!==revision || stored.attempt?.submitted : existing!==null){
    throw new Error('此练习已在其他页面更新，请先导出当前标注再刷新。');
  }
  const record={id,name:name.trim(),revision:revision+1,updatedAt:Date.now(),attempt};
  storage.setItem(PREFIX+id,JSON.stringify(record));
  if(storage.getItem(CURRENT)!==id)storage.setItem(CURRENT,id);
  return record;
}

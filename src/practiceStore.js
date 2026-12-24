import {freshAttempt,validateGuide,caseForAttempt,validateRelations,emptyReviewChecks} from './data.js';
import {makeId} from './makeId.js';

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

// The old v1 and v2 records have no owner. Keep them untouched and never
// attribute them to whoever happens to sign in first on a shared device.
export function practiceStore(storage,ownerId){
  if(typeof ownerId!=='string'||!ownerId.trim())throw new Error('请先登录再使用练习记录。');
  const scope='argument-learning-v3:'+encodeURIComponent(ownerId)+':';
  const current=scope+'current',prefix=scope+'attempt:';

  function read(id){
    if(!id)return null;
    const record=parse(storage.getItem(prefix+id));
    if(!record || record.ownerId!==ownerId || record.id!==id || !Number.isSafeInteger(record.revision) || record.revision<1 ||
      !Number.isSafeInteger(record.updatedAt) || Math.abs(record.updatedAt)>8.64e15)return null;
    const attempt=restoreAttempt(record.attempt);
    return attempt?{...record,attempt,name:typeof record.name==='string'?record.name:''}:null;
  }

  // Enumerate only for the history drawer or to recover a missing pointer.
  function list(){
    const records=[];
    for(let i=0;i<storage.length;i++){
      const key=storage.key(i);
      if(!key?.startsWith(prefix))continue;
      const record=read(key.slice(prefix.length));
      if(record)records.push(record);
    }
    return records.sort((a,b)=>b.updatedAt-a.updatedAt);
  }

  function load(){
    return read(storage.getItem(current)) || list()[0] || null;
  }

  function hasLegacy(){
    for(let i=0;i<storage.length;i++){
      const key=storage.key(i);
      if(key==='argument-learning-v1' || key?.startsWith('argument-learning-v2:attempt:'))return true;
    }
    return false;
  }

  function select(id){
    const record=read(id);
    if(!record)throw new Error('该记录已不存在或无法读取。');
    storage.setItem(current,id);
    return record;
  }

  function copy(id){
    const source=read(id);
    if(!source)throw new Error('此记录已不存在或无法读取。');
    const {guide,caseKey,props,rels}=source.attempt;
    const attempt={...freshAttempt(false,guide,caseKey),props,rels,source:{id,revision:source.revision}};
    return save(attempt,null,(source.name||caseForAttempt(attempt).title)+' · 副本');
  }

  function save(attempt,previous,name=previous?.name||''){
    if(previous && previous.ownerId!==ownerId)throw new Error('当前账号不能保存这份练习。');
    const id=previous?.id || makeId();
    const existing=storage.getItem(prefix+id);
    const stored=parse(existing);
    if(previous ? stored?.ownerId!==ownerId || stored.revision!==previous.revision || stored.attempt?.submitted : existing!==null){
      throw new Error('此练习已在其他页面更新，请先导出当前标注再刷新。');
    }
    const record={ownerId,id,name:name.trim(),revision:(previous?.revision||0)+1,updatedAt:Date.now(),attempt};
    storage.setItem(prefix+id,JSON.stringify(record));
    if(storage.getItem(current)!==id)storage.setItem(current,id);
    return record;
  }
  return {read,list,load,select,copy,save,hasLegacy};
}

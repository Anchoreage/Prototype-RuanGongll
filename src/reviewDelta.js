import {reviewRows} from './reviewComparison.js';
import {resolveReview} from './reviewConsensus.js';

const columns=row=>[row.left,row.right].filter(Boolean);
const keys=row=>columns(row).map(n=>n.key);

// Compare a recipient's own signed submission to the version they returned.
// A deletion can still invalidate a parent, so traverse both graphs.
export function reviewDelta(before,after,guide,anchors=[]){
  const rows=reviewRows(before,after,guide);
  const requested=new Set(anchors.map(anchor=>anchor.key));
  const affected=new Set(requested);
  const parents=new Map();
  for(const row of rows){
    if(row.kind!=='same')for(const key of keys(row))affected.add(key);
    for(const node of columns(row)){
      if(!node.sources)continue;
      for(const child of node.target?[...node.sources,node.target]:node.sources){
        if(!parents.has(child.key))parents.set(child.key,new Set());
        parents.get(child.key).add(node.key);
      }
    }
  }
  for(const key of affected)for(const parent of parents.get(key)||[])affected.add(parent);
  const groups=[[],[],[]];
  for(const row of rows){
    const ids=keys(row);
    const group=ids.some(key=>requested.has(key))?0:row.kind!=='same'?1:ids.some(key=>affected.has(key))?2:-1;
    if(group<0)continue;
    const reason=group===0?(row.kind==='same'?'退回未改':'退回已改'):group===1?'其他变更':'受影响引用';
    groups[group].push({...row,reason});
  }
  return {rows:groups.flat(),affected};
}

export function correctionRounds(item,kind){
  const history=kind==='elements'?item.elementHistory:item.annotationHistory;
  const results=[];
  for(const entry of [...(history||[])].reverse()){
    if(!entry.annotatorIds || JSON.stringify(entry.annotatorIds)!==JSON.stringify(item.annotatorIds))break;
    for(const id of entry.targets){
      const before=entry[kind]?.[id],after=item[kind]?.[id];
      if(!before?.submitted || !after?.submitted)continue;
      results.push({id,before,after,entry,anchors:entry.anchors?.[id]||[]});
    }
  }
  return results;
}

// Carry forward only this reviewer's explicit decisions. Invalidate every
// ancestor, including references in other people's versions of the graph.
export function resumeReview(model){
  const {item}=model;
  const previous=item.reviewSnapshot;
  const empty=()=>({result:resolveReview(model),recheck:[]});
  const last=item.annotationHistory?.at(-1);
  if(!previous || !last || previous.round!==last.round || previous.round+1!==model.identity.round ||
    previous.caseId!==item.id || previous.sourceVersion!==(item.sourceVersion||1) ||
    previous.guideVersion!==item.guide.version ||
    JSON.stringify(previous.versions)!==JSON.stringify(model.authors.map(id=>[id,last.annotations?.[id]?.version])))return empty();
  const changed=new Set();
  for(const id of last.targets){
    const before=last.annotations[id],after=item.annotations[id];
    if(!before?.submitted || !after?.submitted)return empty();
    const delta=reviewDelta(before,after,item.guide,last.anchors?.[id]);
    for(const key of delta.affected)changed.add(key);
  }
  const decisions={},recheck=[];
  for(const row of model.rows){
    if(row.deps.some(key=>changed.has(key)))changed.add(row.key);
    if(row.agreed)continue;
    if(changed.has(row.key))recheck.push(row.key);
    else if(previous.choices[row.key])decisions[row.key]=previous.choices[row.key];
  }
  try{return {result:resolveReview(model,decisions),recheck};}
  catch{return empty();}
}

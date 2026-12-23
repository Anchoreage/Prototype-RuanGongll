import {reviewFocus} from './reviewFocus.js';
import {indexVersion} from './reviewComparison.js';

function quote(text,ranges){
  return ranges.slice(0,4).map(({start,end})=>text.slice(start,Math.min(start+48,end))+
    (end-start>48?'…':'')).join(' … ');
}

const phase=kind=>kind==='elements'?'element':'annotation';

// Each recipient has a private ID namespace. Missing relations point only to
// ranges in that recipient's own submission, never to another author's nodes.
export function returnTargets(item,kind,targets,selections){
  if(!selections.length)return [];
  const locations=selections.map(row=>reviewFocus(row));
  return targets.map(authorId=>{
    const version=item[kind][authorId];
    const {bySpan,relations}=indexVersion(version,item.guide);
    const ids=new Set();
    for(const {key,ranges} of locations){
      if(relations.has(key))ids.add(relations.get(key).id);
      else for(const range of ranges){
        const p=bySpan.get(range);
        if(p)ids.add(p.id);
      }
    }
    return {authorId,caseId:item.id,version:version.version,round:item[phase(kind)+'Round']||1,
      sourceVersion:item.sourceVersion||1,ids:[...ids]};
  });
}

// Reconstruct every quoted range and excerpt from the signed submission.
// No client-supplied number, content or signature enters the stored feedback.
export function makeAnchors(item,kind,targets,requests=[]){
  if(!Array.isArray(requests) || requests.length>targets.length)throw Error('退回定位格式无效。');
  const anchors=new Map();
  for(const request of requests){
    const {authorId,caseId,version,round,sourceVersion,ids}=request||{};
    if(!targets.includes(authorId) || anchors.has(authorId))throw Error('退回定位与接收人不符。');
    const signed=item[kind][authorId];
    if(caseId!==item.id || sourceVersion!==(item.sourceVersion||1) || version!==signed.version ||
      round!==(item[phase(kind)+'Round']||1))throw Error('退回定位与原文、轮次或稿件版本不符。');
    if(!Array.isArray(ids) || !ids.length || new Set(ids).size!==ids.length)throw Error('退回定位对象无效。');
    const {bySpan,relations}=indexVersion(signed,item.guide);
    const nodes=new Map([...bySpan.values(),...relations.values()].map(node=>[node.id,node]));
    anchors.set(authorId,ids.map(id=>{
      const node=nodes.get(id);
      if(!node)throw Error('退回定位对象不属于所选稿件。');
      const ranges=node.ranges.map(key=>{
        const [start,end]=key.split(':').map(Number);
        return {start,end};
      });
      const excerpt=quote(item.text,ranges);
      return {caseId,sourceVersion,version,round,authorId,id,key:node.key,number:node.number,ranges,excerpt,
        kind:node.sources?'relation':'element'};
    }));
  }
  return Object.fromEntries(anchors);
}

export function feedbackLocations(item,version,anchors){
  if(!anchors?.length)return [];
  // Do not follow a recycled r-number, even if its old ID was reused.
  const {bySpan,relations}=indexVersion(version,item.guide);
  return anchors.map(anchor=>{
    const current=anchor.caseId===item.id && anchor.sourceVersion===(item.sourceVersion||1) &&
      quote(item.text,anchor.ranges)===anchor.excerpt;
    const node=current && (anchor.kind==='relation'?relations:bySpan).get(anchor.key);
    return {anchor,node};
  });
}

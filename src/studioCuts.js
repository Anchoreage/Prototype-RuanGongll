import {cutOperation,pick} from './cutSelection.js';
import {rangeError} from './editSession.js';
import {makeId} from './makeId.js';

// Both clicks point at glyphs, including the last one. Never infer the
// starting position from an earlier cut or an unrelated gap.
export function cutPreview({text,props},anchor,offset,smart=false){
  const target=props.find(p=>p.start<=anchor && anchor<p.end);
  if(target && (offset<target.start || offset>=target.end)){
    return {error:'拆分时请在同一片段内点选首尾。'};
  }
  // Respect a manually shortened end even if punctuation follows it.
  const range=target?pick(text.slice(0,target.end),anchor,offset,[],smart):pick(text,anchor,offset,props,smart);
  if(range.error)return {error:range.error};
  return {range,target};
}

export function studioCut(session,anchor,offset,smart=true){
  const result=cutPreview(session,anchor,offset,smart);
  const {range,target}=result;
  if(!range)return result;
  if(!target)return cutOperation({},range);
  // An interior selection keeps both flanks in the same undoable operation.
  const offsets=[range.start,range.end].filter(i=>i>target.start && i<target.end);
  if(!offsets.length)return {unchanged:true};
  const ids=Array.from({length:offsets.length+1},makeId);
  return {kind:'split',target,offsets,ids,id:ids[range.start===target.start?0:1]};
}

// A shared edge belongs to both neighbours. An edge against an uncut
// interval belongs only to its own proposition. Neither operation renumbers
// endpoints or reconstructs a proposition from its displayed string.
export function studioBoundary({text,props},{target,edge},offset){
  const index=props.indexOf(target);
  if(index<0)return {error:'原片段已变化，请重新选择。'};
  const right=props[index+1];
  const shared=edge==='end' && right?.start===target.end;
  const leftLimit=edge==='start'?props[index-1]?.end??0:target.start;
  const rightLimit=edge==='start'?target.end:shared?right.end:right?.start??text.length;
  if(offset<leftLimit || offset>=rightLimit)return {error:'新的界线不能越过相邻片段。'};
  const occupied=props.filter(p=>p!==target && !(shared && p===right));
  // A manual adjustment must be able to put the stop on either side.
  const range=edge==='start'?pick(text,offset,target.end-1,occupied,false)
    :pick(text,target.start,offset,occupied,false);
  if(range.error)return {error:range.error};
  if(target[edge]===range[edge])return {unchanged:true};
  if(shared){
    const error=rangeError(text,{start:range.end,end:right.end});
    return error?{error}:{kind:'divide',target,offset:range.end};
  }
  return {kind:'adjust',target,range:{start:target.start,end:target.end,[edge]:range[edge]}};
}

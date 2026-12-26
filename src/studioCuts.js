import {candidate,cutOperation,pick} from './cutSelection.js';

// A click supplies the last character of the next cut in this particular
// gap. A drag instead supplies both ends, so partial exercises stay partial.
export function cutPreview({text,props},offset){
  const target=props.find(p=>p.start<=offset && offset<p.end);
  const start=target?.start??props.findLast(p=>p.end<=offset)?.end??0;
  const step={target,anchor:start,split:!!target};
  return {step,range:candidate(text,props,step,offset,true)};
}

export function studioCut(session,offset,selection){
  const {range,step}=selection
    ?{step:{},range:pick(session.text,selection.start,selection.end-1,session.props)}
    :cutPreview(session,offset);
  return range.error?{error:range.error}:cutOperation(step,range);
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
  if(shared)return {kind:'divide',target,offset:range.end};
  return {kind:'adjust',target,range:{start:target.start,end:target.end,[edge]:range[edge]}};
}

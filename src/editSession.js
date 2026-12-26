import {validateRelations} from './annotationRules.js';
import {editsForCopy,transferVersion,withoutDependents} from './textEdits.js';

// Preserve offsets into the original UTF-16 string. Normalization is for new
// selections only. An explicit one-character adjustment remains exact.
const separators=/^[，。；！？,;!?.]$/u;
const betweenDigits=(text,i)=>/[.,，]/u.test(text[i]) && /\p{Nd}/u.test(text[i-1]) && /\p{Nd}/u.test(text[i+1]);
// Native textareas expose both CRLF and a supplementary character as one
// cursor step. Never let a manual adjustment bisect either sequence.
const split=(text,i)=>i>0 && i<text.length &&
  ((text[i-1]==='\r' && text[i]==='\n') || (/[\uD800-\uDBFF]/.test(text[i-1]) && /[\uDC00-\uDFFF]/.test(text[i])));

export function stepBoundary(text,range,edge,delta){
  let pos=range[edge]+delta;
  if(split(text,pos))pos+=delta;
  const next={...range,[edge]:pos};
  return next.start>=0 && next.end<=text.length && next.end>next.start ? next : range;
}

export function selectedSpan(text,{start,end},spans,editing){
  while(start<end && /\s/u.test(text[start]))start++;
  while(end>start && /\s/u.test(text[end-1]))end--;
  // A drag beginning on the previous sentence's stop should not steal it.
  while(start<end && separators.test(text[start]) && !betweenDigits(text,start))start++;
  while(start<end && /\s/u.test(text[start]))start++;
  if(start<end && separators.test(text[end])){
    const limit=spans.reduce((pos,p)=>p!==editing && p.end>end ? Math.min(pos,p.start) : pos,text.length);
    while(end<limit && separators.test(text[end]) && !betweenDigits(text,end))end++;
  }
  return {start,end};
}

export function rangeError(text,{start,end}){
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>text.length||start>=end||
    !/[^\p{P}\s]/u.test(text.slice(start,end)))return '请选择有内容的片段，不能只选标点或空白。';
  if(split(text,start)||split(text,end))return '请选中完整字符。';
  return '';
}

// A session is a snapshot bound to a source and its guide. Editors preview a
// single operation, then store its whole result in their existing draft. The
// server still checks the owning task, revision, permissions and submission.
export function previewEdit({text,guide,props,rels=[],submitted},edit){
  if(submitted)return {error:'已提交的版本不能修改。'};
  let next=props,links=rels;
  const {kind,target,range}=edit;
  if(target && !props.includes(target))return {error:'原片段已变化，请重新选择。'};
  if(kind==='text'){
    const result=transferVersion({props,rels},edit.runs);
    const textEdits=editsForCopy(text,edit.text,edit.runs);
    return {after:{...result,text:edit.text,textEdits},removed:props.length-result.props.length,
      removedRelations:rels.length-result.rels.length};
  }
  if(kind==='relations')links=edit.rels;
  else if(kind==='remove'){
    if(!target)return {error:'请选择要移除的片段。'};
    next=props.filter(p=>p!==target);
    if(edit.cascade)links=withoutDependents(rels,[target.id]);
  }else if(kind==='labels'){
    const ids=new Set(edit.ids);
    if(!ids.size || props.filter(p=>ids.has(p.id)).length!==ids.size)return {error:'原片段已变化，请重新选择。'};
    if(edit.label!=='' && ![...guide.tags,...(guide.subtypes||[])].some(t=>t.code===edit.label))return {error:'当前指南不含此标签。'};
    next=props.map(p=>ids.has(p.id) && p.label!==edit.label?{...p,label:edit.label}:p);
    if(next.every((p,i)=>p===props[i]))return {unchanged:true};
  }else if(kind==='label'){
    if(!target)return {error:'请选择要标注的片段。'};
    next=props.map(p=>p===target?{...p,label:edit.label}:p);
  }else if(kind==='split'||kind==='divide'){
    if(!target)return {error:'请选择要调整的片段。'};
    const index=props.indexOf(target);
    const right=kind==='divide'?props[index+1]:null;
    if(kind==='divide' && (!right || target.end!==right.start))return {error:'两段没有共享分界，请单独调整边界。'};
    const offsets=right?[edit.offset]:edit.offsets??[edit.offset];
    const bounds=[target.start,...offsets,right?.end??target.end];
    const pieces=[];
    for(let i=0;i<bounds.length-1;i++){
      const piece={start:bounds[i],end:bounds[i+1]};
      const error=rangeError(text,piece);
      if(error)return {error};
      if(right)pieces.push({...props[index+i],...piece});
      else pieces.push(guide?{...piece,id:edit.ids?.[i],label:''}:piece);
    }
    next=[...props.slice(0,index),...pieces,...props.slice(index+(right?2:1))];
  }else if(kind==='add'||kind==='adjust'||kind==='merge'){
    if(kind!=='add'&&!target)return {error:'请选择要调整的片段。'};
    const neighbor=kind==='merge'?props[props.indexOf(target)+1]:null;
    if(kind==='merge' && (!neighbor||text.slice(target.end,neighbor.start).trim()))return {error:'只能合并相邻片段。'};
    const {start,end}=neighbor?{start:target.start,end:neighbor.end}:range;
    const error=rangeError(text,{start,end});
    if(error)return {error};
    const rest=props.filter(p=>p!==target && p!==neighbor);
    const collision=rest.find(p=>p.start<end && p.end>start);
    if(collision)return {error:'选区与 p'+(props.indexOf(collision)+1)+' 重叠，请调整边界或编辑已有命题。'};
    // Only an explicit adjustment carries the original identity across a move.
    const label=neighbor?(neighbor.label===target.label?target.label:''):edit.label;
    const item=kind==='adjust'?{...target,start,end}:guide?{id:edit.id,start,end,label:label??''}:{start,end};
    next=[...rest,item].sort((a,b)=>a.start-b.start);
  }else return {error:'未知的编辑操作。'};
  if(guide){
    let relationId;
    const error=validateRelations(next,links,{guide,onInvalidEndpoint:id=>{relationId=id;}});
    if(error){
      const index=links.findIndex(r=>r.id===relationId);
      const subject=index===-1?'已有关系':'关系 r'+(index+1);
      return {error:'请先调整'+subject+'。'+error,relationId};
    }
  }
  return {after:{props:next,rels:links},removedRelations:rels.length-links.length};
}

// Only the current snapshot crosses the storage boundary. Undo stacks belong
// to a single opened draft and never cross a record switch or a submission.
export function openSession(present){
  return {past:[],present,future:[]};
}

export function revise(session,action,prepare=(_,next)=>next){
  const {past,present,future}=session;
  if(present.submitted)return session;
  if(action==='undo'){
    return past.length?{past:past.slice(0,-1),present:prepare(present,past.at(-1)),future:[present,...future]}:session;
  }
  if(action==='redo'){
    return future.length?{past:[...past,present],present:prepare(present,future[0]),future:future.slice(1)}:session;
  }
  const next=action(present);
  if(next===present)return session;
  const snapshot=prepare(present,next);
  return snapshot.submitted?openSession(snapshot):{past:[...past.slice(-29),present],present:snapshot,future:[]};
}

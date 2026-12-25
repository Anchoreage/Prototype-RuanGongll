import {makeId} from './makeId.js';
import {rangeError} from './editSession.js';

// Both clicks include the character under the pointer. Stored ranges use
// [start, end) in the untouched UTF-16 source, including its original CRLF.
function charStart(text,pos){
  return /[\uDC00-\uDFFF]/.test(text.charAt(pos)) &&
    /[\uD800-\uDBFF]/.test(text.charAt(pos-1)) ? pos-1 : pos;
}

// A delimiter flanked by digits is part of the amount on both sides of it.
// Three UTF-16 units cover a delimiter and a supplementary decimal digit.
export function insideNumber(text,pos){
  const left=text.slice(Math.max(0,pos-3),pos),right=text.slice(pos,pos+3);
  return /\p{Nd}$/u.test(left) && /^[.,，．]?\p{Nd}/u.test(right) ||
    /\p{Nd}[.,，．]$/u.test(left) && /^\p{Nd}/u.test(right);
}

function stop(text,pos){
  const c=text[pos];
  if(!/[，。；！？…,;!?.]/u.test(c) || insideNumber(text,pos))return false;
  if(c!=='.')return true;
  // Don't consume a dot inside a domain or a sequence of initials.
  if(/[a-z0-9]/i.test(text.charAt(pos-1)) && /[a-z0-9]/i.test(text.charAt(pos+1)))return false;
  return !/(?:[a-z]\.)+[a-z]$/i.test(text.slice(Math.max(0,pos-12),pos));
}

const pairs=new Map([
  ['”','“'],['’','‘'],['」','「'],['』','『'],['》','《'],['〉','〈'],
  ['）','（'],[')','('],['】','【'],[']','['],['"','"'],["'","'"]
]);
const openers=new Set(pairs.values());
// An apostrophe inside a word must neither close nor reopen a single quote.
const wordChar=/[\p{Script=Latin}\p{Nd}]/u;
function apostrophe(text,i){
  return text[i]==="'" && wordChar.test(text.charAt(i-1)) && wordChar.test(text.charAt(i+1));
}
// Check only the delimiter types we encounter. A matching opener may be
// in an earlier proposition. Reuse the scan for nested stops such as ）。）.
function closingScan(text){
  const counts=new Map();
  return pos=>{
    const end=text[pos],start=pairs.get(end);
    if(!start || apostrophe(text,pos))return false;
    const state=counts.get(end)??{from:0,depth:0};
    for(let i=state.from;i<pos;i++){
      if(end==="'" && apostrophe(text,i))continue;
      if(text[i]===end && state.depth)state.depth--;
      else if(text[i]===start)state.depth++;
    }
    state.from=pos;
    counts.set(end,state);
    return state.depth>0;
  };
}

// Keep stop clusters and matched closing marks together. A manual boundary
// can also stop at a comma, while pre-splitting keeps clauses in one sentence.
function* punctuationEnds(text,start,limit,closes,clauses=false){
  const ends=i=>stop(text,i) && (clauses || !/[，,]/u.test(text[i]));
  for(let i=start;i<limit;i++){
    if(text[i]==='\r' || text[i]==='\n'){
      let end=i;
      while(end>start && /\s/u.test(text[end-1]))end--;
      if(end>start)yield end;
      while(i+1<limit && /\s/u.test(text[i+1]))i++;
    }else if(ends(i)){
      while(i+1<limit && (ends(i+1) || closes(i+1)))i++;
      yield i+1;
    }
  }
}

export function punctuationSteps(text,range,limit=text.length){
  let shrink=null,expand=null;
  for(const end of punctuationEnds(text,range.start,limit,closingScan(text),true)){
    if(end>range.end){expand={...range,end};break;}
    if(end<range.end)shrink={...range,end};
  }
  return {shrink,expand};
}

// Return only additions. Existing spans can be bare research cuts or labeled
// propositions with references. Neither their identities nor their order change.
export function autoSplitByPunctuation(text,existingSpans=[]){
  const additions=[],taken=new Set(existingSpans.map(p=>p.id));
  const closes=closingScan(text);
  let cursor=0;
  function addUntil(end){
    let start=cursor;
    cursor=end;
    while(start<end && /\s/u.test(text[start]))start++;
    while(end>start && /\s/u.test(text[end-1]))end--;
    if(rangeError(text,{start,end}))return;
    const base='auto-'+start+'-'+end;
    let id=base;
    for(let n=1;taken.has(id);n++)id=base+'-'+n;
    additions.push({id,start,end,label:''});
  }
  function fill(limit){
    for(const end of punctuationEnds(text,cursor,limit,closes))addUntil(end);
    addUntil(limit);
  }
  for(const span of [...existingSpans].sort((a,b)=>a.start-b.start)){
    if(cursor<span.start)fill(span.start);
    cursor=Math.max(cursor,span.end);
  }
  if(cursor<text.length)fill(text.length);
  return additions;
}

export function pick(text,a,b,spans=[],smart=true){
  if(![a,b].every(i=>Number.isInteger(i) && i>=0 && i<text.length)){
    return {start:0,end:0,extra:'',error:'请在原文中点击起点和终点。'};
  }
  let start=charStart(text,Math.min(a,b));
  const last=charStart(text,Math.max(a,b));
  let end=last+(text.codePointAt(last)>0xffff?2:1);
  while(start<end && (/\s/u.test(text[start]) || smart && stop(text,start)))start++;
  while(end>start && /\s/u.test(text[end-1]))end--;
  const fail=error=>({start,end,extra:'',error});
  const problem=rangeError(text,{start,end});
  if(problem)return fail(problem);
  let limit=text.length;
  for(const p of spans){
    if(start<p.end && p.start<end)return fail('范围经过已切命题，请重新选择终点。');
    if(p.start>=end)limit=Math.min(limit,p.start);
  }
  if(insideNumber(text,start) || insideNumber(text,end))return fail('请保留完整数字，不能从金额或小数中间切开。');
  const requested=end,closes=closingScan(text);
  while(smart && end<limit && (stop(text,end) || closes(end)))end++;
  return {start,end,extra:text.slice(requested,end),error:''};
}

export function nextStart(text,from,spans=[]){
  if(!Number.isInteger(from) || from<0 || from>=text.length)return null;
  let pos=charStart(text,from),opening=null;
  const remaining=spans.filter(p=>p.end>pos).sort((a,b)=>a.start-b.start);
  const closes=closingScan(text);
  let index=0;
  while(pos<text.length){
    const taken=remaining[index];
    if(taken && taken.start<=pos){
      pos=Math.max(pos,taken.end);
      opening=null;
      index++;
      continue;
    }
    const c=String.fromCodePoint(text.codePointAt(pos));
    if(!/[\s\p{P}]/u.test(c))return opening??pos;
    if(openers.has(c) && !closes(pos))opening??=pos;
    else if(!/\s/u.test(c))opening=null;
    pos+=c.length;
  }
  return null;
}

export function candidate(text,spans,{anchor,target,split},index,smart){
  if(split && (index<target.start || index>=target.end))return {error:'请在当前命题中选择分界。'};
  const result=pick(text,anchor,index,target?spans.filter(p=>p!==target):spans,smart);
  if(split && !result.error && (result.end>=target.end || rangeError(text,{start:result.end,end:target.end}))){
    return {...result,error:'分界右侧需保留正文。'};
  }
  return result;
}

export function cutOperation({split,target},range){
  if(split)return {kind:'split',target,offset:range.end,ids:[makeId(),makeId()]};
  return target?{kind:'adjust',target,range}:{kind:'add',range,id:makeId()};
}

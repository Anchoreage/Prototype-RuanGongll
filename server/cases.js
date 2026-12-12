import { randomUUID } from 'node:crypto';
import {canonicalizeRelations} from '../src/annotationRules.js';
import { DEFAULT_GUIDE, validateRelations } from '../src/data.js';
import { validCaseNodeId, validCaseMetadata } from '../src/caseReference.js';

export const AGREEMENT_METHOD = '所有标注者两两比较，取完全相同区间的 Dice 系数最小值';
export const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
const now = () => new Date().toISOString();
export function string(value, name, max = 5000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail(400, name + '为空或过长');
  return value.trim();
}
function record(value) { return value && typeof value === 'object' && !Array.isArray(value); }
export function ranges(items, text, complete) {
  if (!Array.isArray(items)) fail(400, '需要文本区间数组');
  const sorted = items.map(item => {
    if (!record(item)) fail(400, '文本区间格式错误');
    const {start, end} = item;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= end ||
        end > text.length || !text.slice(start, end).trim()) fail(400, '文本区间越界或为空');
    return {start, end};
  }).sort((a,b) => a.start-b.start);
  let previous = 0;
  for (const r of sorted) {
    if (r.start < previous) fail(400, '区间重叠');
    if (complete && text.slice(previous,r.start).trim()) fail(400, '切割必须覆盖全部非空白原文');
    previous = r.end;
  }
  if (complete && text.slice(previous).trim()) fail(400, '切割遗漏原文');
  return sorted;
}
const rangeKey = r => r.start + ':' + r.end;
export function cutAgreement(cuts) {
  if (cuts.length < 2) return null;
  const sets = cuts.map(c => new Set(c.spans.map(rangeKey)));
  let lowest = 1;
  for (let i=0; i<sets.length; i++) for (let j=i+1; j<sets.length; j++) {
    let common=0;
    for (const span of sets[i]) if (sets[j].has(span)) common++;
    lowest = Math.min(lowest, 2*common/(sets[i].size+sets[j].size));
  }
  return lowest;
}
function plainId(value) {
  if (!validCaseNodeId(value)) fail(400,'节点 ID 无效');
  return value;
}
export function annotation(c, input, submit) {
  if (!Array.isArray(input.props) || !Array.isArray(input.rels)) fail(400, '缺少要素列表或关系列表');
  ranges(input.props,c.text,false);
  const validRanges = c.unified ? new Set(c.unified.map(rangeKey)) : null;
  const tags = new Set([...c.guide.tags,...c.guide.subtypes].map(t=>t.code));
  const ids = new Set();
  const node = id => {
    plainId(id);
    if (ids.has(id)) fail(400,'节点 ID 重复');
    ids.add(id); return id;
  };
  const props = input.props.map(({id,start,end,label}) => {
    if (validRanges && !validRanges.has(rangeKey({start,end}))) fail(400,'要素必须采用统一边界');
    if ((submit || label) && !tags.has(label)) fail(400,'要素标签不属于本案指南或尚未标注');
    return {id:node(id),start,end,label:label||''};
  }).sort((a,b)=>a.start-b.start);
  if (submit && validRanges && props.length !== validRanges.size) fail(400,'每个统一边界均需分类后才能提交');
  const rels=input.rels.map(r => {
    if (!record(r) || typeof r.type!=='string' || !Array.isArray(r.sources) ||
        r.sources.some(s=>typeof s!=='string') || (r.target!=null && typeof r.target!=='string')) fail(400,'关系格式错误');
    return {id:node(r.id),type:r.type,sources:r.sources.slice(),target:r.target??null};
  });
  const error = validateRelations(props,rels);
  if (error) fail(400,error);
  // Preserve authored IDs across draft saves. Removing an I group before
  // submission must restore earlier references, even after a browser refresh.
  return submit ? {props,rels:canonicalizeRelations(props,rels),identityPolicy:'closure-v1'} : {props,rels};
}
export function newCase(input, actor, known) {
  if (!actor.canCreate) fail(403,'需要创建权限');
  if (!Array.isArray(input.annotatorIds) || !input.annotatorIds.length || new Set(input.annotatorIds).size!==input.annotatorIds.length) fail(400,'请指定不同的标注者');
  if (![...input.annotatorIds,input.reviewerId].every(id=>known.has(id))) fail(400,'参与者不存在');
  if (input.annotatorIds.includes(input.reviewerId)) fail(400,'同案裁定者应独立于标注者');
  const title=string(input.title,'文书名称',500);
  // Keep raw offsets in the submitted document. Trimming here would shift every anchor.
  string(input.text,'裁判理由',1_000_000);
  const type=string(input.type,'案例类型',80);
  if (input.metadata!=null && !validCaseMetadata(input.metadata)) fail(400,'案件信息须为文本字段');
  return {
    id:randomUUID(), title, text:input.text, type, metadata:input.metadata||{}, createdAt:now(),
    creatorId:actor.id, annotatorIds:input.annotatorIds.slice(), reviewerId:input.reviewerId,
    guide:structuredClone(DEFAULT_GUIDE), stage:'cut', revision:1, round:1,
    cuts:{}, annotations:{}, unified:[], history:[], feedback:'', agreement:null, boundaryDecision:null,
    elements:{},elementHistory:[],elementRound:1,annotationHistory:[],annotationRound:1,
    final:null, downloads:[]
  };
}
export const member=(c,id)=>id===c.creatorId || id===c.reviewerId || c.annotatorIds.includes(id);
export function summary(c) {
  const {id,title,type,stage,revision,creatorId,annotatorIds,reviewerId,createdAt}=c;
  return {id,title,type,stage,revision,creatorId,annotatorIds,reviewerId,createdAt};
}
export function view(c,user) {
  if (!member(c,user.id)) fail(404,'案件不存在');
  const {reference,...visible}=c;
  if (user.id===c.reviewerId) {
    if (c.stage==='final') return c;
    const submitted=versions=>Object.fromEntries(Object.entries(versions).filter(([,v])=>v.submitted));
    return {...visible,cuts:submitted(c.cuts),elements:submitted(c.elements||{}),annotations:submitted(c.annotations)};
  }
  const own=map=>Object.hasOwn(map,user.id)?{[user.id]:map[user.id]}:{};
  const personalHistory=(key,list=[])=>list.filter(h=>h.targets.includes(user.id))
    .map(h=>({...h,targets:[user.id],[key]:own(h[key])}));
  return {...visible, cuts:own(c.cuts),annotations:own(c.annotations),elements:own(c.elements||{}),
    elementHistory:personalHistory('elements',c.elementHistory),
    annotationHistory:personalHistory('annotations',c.annotationHistory),
    history:c.history.map(h=>({...h,cuts:own(h.cuts)})),
    downloads:user.id===c.creatorId?c.downloads:c.downloads.filter(d=>d.userId===user.id)};
}
function isReviewer(c,user) { if (c.reviewerId!==user.id) fail(403,'仅指定裁定者可执行此操作'); }
function isAnnotator(c,user) { if (!c.annotatorIds.includes(user.id)) fail(403,'仅本案标注者可执行此操作'); }
function atStage(c,stage) { if (c.stage!==stage) fail(409,'案件已进入其他阶段，请刷新查看'); }

function returnForCorrection(c,input,user,kind) {
  isReviewer(c,user);
  const labels=kind==='elements';
  atStage(c,labels?'elementReview':'review');
  const targets=input.targets;
  if(!Array.isArray(targets)||!targets.length||new Set(targets).size!==targets.length||
     targets.some(id=>!c.annotatorIds.includes(id)||!c[kind][id]?.submitted))fail(400,'请选择需要修正的已交版本');
  const reason=string(input.reason,'退回意见');
  const phase=labels?'element':'annotation';
  const round=c[phase+'Round']||1;
  (c[phase+'History']??=[]).push({round,reviewerId:user.id,reviewerName:user.displayName,at:now(),
    reason,targets:targets.slice(),[kind]:structuredClone(c[kind])});
  for(const id of targets)c[kind][id]={...c[kind][id],submitted:false,feedback:reason,version:c.revision+1};
  c[phase+'Round']=round+1;
  c.stage=labels?'elements':'annotate';
}

const versions=(c,kind)=>c.annotatorIds.map(userId=>({
  userId,version:c[kind][userId].version,at:c[kind][userId].at
}));

export function apply(c,action,input,user) {
  if (!member(c,user.id)) fail(404,'案件不存在');
  if (action==='downloads') {
    atStage(c,'final');
    c.downloads.push({userId:user.id,displayName:user.displayName,at:now(),
      filename:string(input.filename,'文件名',300),format:string(input.format,'格式',50)});
    return;
  }
  if (input.revision!==c.revision) fail(409,'版本已变化。请保留本地草稿，刷新案件后再提交。');
  if (c.stage==='final') fail(409,'输出阶段已锁定，需重标请创建新任务');
  switch (action) {
    case 'cuts': {
      isAnnotator(c,user); atStage(c,'cut');
      if (c.cuts[user.id]?.submitted) fail(409,'本轮切割已提交');
      const submit=input.submit===true;
      const spans=ranges(input.spans,c.text,false);
      if (submit && spans.length===0) fail(400,'至少切割一个非空区间后才能提交');
      c.cuts[user.id]={spans,submitted:submit,at:now(),version:c.revision+1};
      if (c.annotatorIds.every(id=>c.cuts[id]?.submitted)) {
        c.agreement=cutAgreement(Object.values(c.cuts)); c.stage='unify';
      }
      break;
    }
    case 'return-cuts': {
      isReviewer(c,user); atStage(c,'unify');
      c.feedback=string(input.reason,'反馈理由'); c.history.push({round:c.round,cuts:structuredClone(c.cuts),
        agreement:c.agreement,reason:c.feedback,reviewerId:user.id,at:now()});
      c.round++;
      for (const cut of Object.values(c.cuts)) cut.submitted=false;
      c.agreement=null; c.stage='cut'; break;
    }
    case 'unify': {
      isReviewer(c,user); atStage(c,'unify');
      if (c.agreement!==null && c.agreement<=0.8) fail(409,'一致性须严格超过 80%，请反馈后重新切割');
      c.unified=ranges(input.spans,c.text,true);
      c.boundaryDecision={reviewerId:user.id,reviewerName:user.displayName,at:now(),agreement:c.agreement,
        method:c.agreement===null?'单版本人工审查':AGREEMENT_METHOD,round:c.round,reason:input.reason?string(input.reason,'边界裁定理由'):''};
      c.elements={};c.elementHistory=[];c.elementRound=1;
      c.stage='elements'; break;
    }
    case 'elements': {
      isAnnotator(c,user); atStage(c,'elements');
      if(c.elements[user.id]?.submitted)fail(409,'本轮要素已提交');
      if(input.rels!=null && (!Array.isArray(input.rels)||input.rels.length))fail(400,'要素复核通过后才能标注关系');
      const submit=input.submit===true;
      const answer=annotation(c,{props:input.props,rels:[]},submit);
      c.elements[user.id]={...answer,submitted:submit,feedback:c.elements[user.id]?.feedback||'',at:now(),version:c.revision+1};
      if(c.annotatorIds.every(id=>c.elements[id]?.submitted))c.stage='elementReview';
      break;
    }
    case 'return-elements': returnForCorrection(c,input,user,'elements'); break;
    case 'return-annotations': returnForCorrection(c,input,user,'annotations'); break;
    case 'approve-elements': {
      isReviewer(c,user); atStage(c,'elementReview');
      if(!c.annotatorIds.every(id=>c.elements[id]?.submitted))fail(409,'仍有未提交的要素稿');
      c.elementDecision={reviewerId:user.id,reviewerName:user.displayName,at:now(),round:c.elementRound,
        reason:input.reason?string(input.reason,'要素复核意见'):'',submittedVersions:versions(c,'elements')};
      c.stage='annotate';break;
    }
    case 'annotations': {
      isAnnotator(c,user); atStage(c,'annotate');
      if (c.annotations[user.id]?.submitted) fail(409,'标注已提交');
      const submit=input.submit===true;
      const answer=annotation(c,input,submit);
      // Pre-upgrade cases already in annotation do not have an element decision.
      if(c.elementDecision && JSON.stringify(answer.props)!==JSON.stringify(c.elements[user.id].props))
        fail(400,'关系标注须沿用本人已复核的全部要素、标签和编号');
      c.annotations[user.id]={...answer,submitted:submit,feedback:c.annotations[user.id]?.feedback||'',at:now(),version:c.revision+1};
      if (c.annotatorIds.every(id=>c.annotations[id]?.submitted)) c.stage='review';
      break;
    }
    case 'finalize': {
      isReviewer(c,user); atStage(c,'review');
      const reason=string(input.reason,'裁定理由');
      if (input.sourceUserId && !c.annotatorIds.includes(input.sourceUserId)) fail(400,'选定版本不存在');
      const candidate=input.sourceUserId?c.annotations[input.sourceUserId]:input;
      const result=annotation(c,candidate,true);
      c.final={...result,reason,reviewerId:user.id,reviewerName:user.displayName,at:now(),version:c.revision+1,
        guideVersion:c.guide.version, choice:input.sourceUserId?'accept':'relabel',sourceUserId:input.sourceUserId||null,
        expertOpinion:input.expertOpinion?string(input.expertOpinion,'专家复核意见'):'',
        submittedVersions:versions(c,'annotations')};
      c.stage='final'; break;
    }
    default: fail(404,'操作不存在');
  }
  c.revision++;
}

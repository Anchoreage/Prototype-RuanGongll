import {makeAnchors} from '../src/reviewReturns.js';
import {verifyReview} from '../src/reviewConsensus.js';
import { randomUUID } from 'node:crypto';
import {canonicalizeRelations} from '../src/annotationRules.js';
import { DEFAULT_GUIDE, validateRelations } from '../src/data.js';
import { anonymousRecord, validCaseNodeId, validCaseMetadata, validateCaseReference } from '../src/caseReference.js';
import {calibrationStages,canUnify,caseResult,inspectsPilot,membershipError,purposeError} from '../src/casePurpose.js';

export const AGREEMENT_METHOD = '所有标注者两两比较，取完全相同区间的 Dice 系数最小值';
export const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
const now = () => new Date().toISOString();
export function string(value, name, max = 5000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail(400, name + '为空或过长');
  return value.trim();
}
export function optionalString(value, name, max = 5000) {
  if (value == null || (typeof value === 'string' && !value.trim())) return '';
  return string(value, name, max);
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
  const error = validateRelations(props,rels,{guide:c.guide});
  if (error) fail(400,error);
  // Preserve authored IDs across draft saves. Removing an I group before
  // submission must restore earlier references, even after a browser refresh.
  return submit ? {props,rels:canonicalizeRelations(props,rels,c.guide),identityPolicy:'closure-v1'} : {props,rels};
}
export const reviewers=c=>c.reviewerIds ?? (c.reviewerId ? [c.reviewerId] : []);
function participants(input,known) {
  const {annotatorIds,reviewerIds=[input.reviewerId]}=input;
  if (!Array.isArray(annotatorIds) || !annotatorIds.length || new Set(annotatorIds).size!==annotatorIds.length)
    fail(400,'请指定不同的标注者');
  if (!Array.isArray(reviewerIds) || new Set(reviewerIds).size!==reviewerIds.length)
    fail(400,'请指定不同的裁定者，暂不分配时传空列表');
  if (![...annotatorIds,...reviewerIds].every(id=>typeof id==='string' && known?.has(id))) fail(400,'参与者不存在或已停用，请刷新后重新选择');
  if (reviewerIds.some(id=>annotatorIds.includes(id))) fail(400,'同案裁定者应独立于标注者');
  return {annotatorIds:[...annotatorIds],reviewerIds:[...reviewerIds]};
}

export function newCase(input, actor, known, guide=DEFAULT_GUIDE, prefix='') {
  if (!actor.canCreate) fail(403,'需要创建权限');
  const team=participants(input,known);
  const {purpose=team.annotatorIds.length===1?'solo-pilot':'formal'}=input;
  const problem=purposeError(purpose,team.annotatorIds.length);
  if(problem)fail(400,prefix+problem);
  const title=string(input.title,'文书名称',500);
  // Keep raw offsets in the submitted document. Trimming here would shift every anchor.
  string(input.text,'裁判理由',1_000_000);
  const type=string(input.type,'案例类型',80);
  if (input.metadata!=null && !validCaseMetadata(input.metadata)) fail(400,'案件信息须为文本字段');
  const {reference}=input;
  if (reference!=null) {
    if (Buffer.byteLength(JSON.stringify(reference))>3*1024*1024) fail(400,prefix+'回导参考记录超过 3 MB');
    const error=validateCaseReference(reference);
    if (error) fail(400,prefix+error);
    if (reference.text!==input.text) fail(400,prefix+'历史定稿的原文与当前文书不同，请移除历史参考后重新建案。');
  }
  return {
    id:randomUUID(), title, text:input.text, type, metadata:input.metadata||{}, createdAt:now(),
    creatorId:actor.id, purpose, ...team, reviewerId:team.reviewerIds[0]??null,
    ...(reference!=null?{reference}:{}),
    formerMemberIds:[],memberHistory:[],memberArchives:[],
    guide:structuredClone(guide), stage:'cut', revision:1, round:1,
    cuts:{}, annotations:{}, unified:[], history:[], feedback:'', agreement:null, boundaryDecision:null,
    elements:{},elementHistory:[],elementRound:1,annotationHistory:[],annotationRound:1,
    final:null, downloads:[]
  };
}
export const member=(c,id)=>id===c.creatorId || reviewers(c).includes(id) || c.annotatorIds.includes(id);
export function summary(c) {
  const {id,title,type,stage,revision,creatorId,annotatorIds,reviewerId,createdAt}=c;
  return {id,title,type,stage,revision,creatorId,annotatorIds,reviewerId,reviewerIds:reviewers(c),createdAt,...caseResult(c,{stored:true}),
    ...(c.supersededBy?{supersededBy:c.supersededBy}:{}),...(c.sourceVersion?{sourceVersion:c.sourceVersion}:{})};
}

// A removal after unification archives only the departing author's work.
// Join it back by the membership change's round, never by author alone:
// the same account can submit different cuts after a later reopening.
function pilotCutRounds(c){
  const changes=new Map(c.memberHistory.map(h=>[h.revision,h]));
  const archived=new Map(),rounds=[];
  function capture({round,agreement,annotatorIds},current){
    const cuts={};
    for(const id of annotatorIds){
      const cut=current[id]??archived.get(round)?.[id];
      if(cut?.submitted)cuts[id]=cut;
    }
    rounds.push({round,agreement,annotatorIds,cuts});
  }
  for(const archive of c.memberArchives){
    const change=changes.get(archive.revision);
    if(!change)continue;
    const {round}=change;
    if(!archived.has(round))archived.set(round,{});
    Object.assign(archived.get(round),archive.cuts);
    if(archive.boundaryDecision)capture(archive.boundaryDecision,archive.cuts);
  }
  if(c.boundaryDecision)capture(c.boundaryDecision,c.cuts);
  else if(c.stage==='unify')capture(c,c.cuts);
  return rounds;
}

export function view(c,user) {
  if (!member(c,user.id)) fail(404,'案件不存在');
  const {reference,memberArchives=[],sourceReports=[],itemDecision,reviewSnapshot,reviewDrafts,...visible}=c;
  Object.assign(visible,caseResult(c,{stored:true}));
  if(!c.purpose)visible.inferredPurpose=true;
  visible.sourceReports=user.canCreate && c.creatorId===user.id
    ? sourceReports : sourceReports.filter(r=>r.reporterId===user.id);
  visible.reviewerIds=reviewers(c);
  const reviewer=reviewers(c).includes(user.id);
  const finalLead=c.stage==='final' && user.canCreate && c.creatorId===user.id;
  if(itemDecision && c.stage==='final')visible.itemized=true;
  const inspect=inspectsPilot(c,user);
  if(inspect)visible.pilotCutRounds=pilotCutRounds(c);
  if(!inspect && c.stage!=='final')delete visible.calibrations;
  const submitted=versions=>Object.fromEntries(Object.entries(versions).filter(([,v])=>v.submitted));
  if (reviewer) {
    // Archived private drafts must not become visible when the case is finalized.
    visible.memberArchives=memberArchives.map(h=>({...h,cuts:submitted(h.cuts),
      elements:submitted(h.elements),annotations:submitted(h.annotations)}));
    if (c.stage==='final' && reference)visible.reference=finalLead?reference:anonymousRecord(reference);
    if(itemDecision)visible.itemDecision=itemDecision;
    if(reviewSnapshot?.reviewerId===user.id && c.stage==='review')visible.reviewSnapshot=reviewSnapshot;
    if(c.stage==='review' && reviewDrafts?.[user.id]?.round===(c.annotationRound||1))
      visible.reviewDraft=reviewDrafts[user.id];
  }
  if (reviewer || inspect) {
    // Pilot comparisons open only after all assigned authors have handed in
    // this phase. A lead who is also annotating stays in the personal view.
    const collective=map=>inspect && !c.annotatorIds.every(id=>map[id]?.submitted)?{}:submitted(map);
    return {...visible,cuts:collective(c.cuts),elements:collective(c.elements||{}),annotations:collective(c.annotations)};
  }
  const own=map=>Object.hasOwn(map,user.id)?{[user.id]:map[user.id]}:{};
  const personalHistory=(key,list=[])=>list.filter(h=>h.targets.includes(user.id))
    .map(h=>({...h,targets:[user.id],[key]:own(h[key]),...(h.anchors?{anchors:own(h.anchors)}:{})}));
  // Finalized leads may audit the independent submissions. Keep all other
  // draft, feedback and history permissions unchanged.
  const annotations=own(c.annotations);
  if(finalLead)for(const id of c.annotatorIds){
    const version=c.annotations[id];
    if(id!==user.id && version?.submitted){
      const {props,rels,at,submitted,version:number}=version;
      annotations[id]={props,rels,at,submitted,version:number};
    }
  }
  return {...visible, cuts:own(c.cuts),annotations,elements:own(c.elements||{}),
    elementHistory:personalHistory('elements',c.elementHistory),
    annotationHistory:personalHistory('annotations',c.annotationHistory),
    history:c.history.map(h=>({...h,cuts:own(h.cuts)})),
    downloads:user.id===c.creatorId?c.downloads:c.downloads.filter(d=>d.userId===user.id)};
}
function isReviewer(c,user) { if (!reviewers(c).includes(user.id)) fail(403,'仅指定裁定者可执行此操作'); }
function isAnnotator(c,user) { if (!c.annotatorIds.includes(user.id)) fail(403,'仅本案标注者可执行此操作'); }
function atStage(c,stage) { if (c.stage!==stage) fail(409,'案件已进入其他阶段，请刷新查看'); }

function checkedReview(c,itemReview,complete) {
  try {return verifyReview(c,itemReview,complete);} catch(error) {fail(400,error.message);}
}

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
  let anchors;
  try {anchors=makeAnchors(c,kind,targets,input.locations);}catch(e){fail(400,e.message);}
  if(!labels){
    if(input.itemReview!==undefined){
      const prior=checkedReview(c,input.itemReview,false).record;
      c.reviewSnapshot={...prior,caseId:c.id,reviewerId:user.id,sourceVersion:c.sourceVersion||1,guideVersion:c.guide.version};
    }else delete c.reviewSnapshot;
    delete c.reviewDrafts;
  }
  (c[phase+'History']??=[]).push({round,...(Object.keys(anchors).length?{anchors}:{}),annotatorIds:[...c.annotatorIds],reviewerId:user.id,reviewerName:user.displayName,at:now(),
    reason,targets:targets.slice(),[kind]:structuredClone(c[kind])});
  for(const id of targets)c[kind][id]={...c[kind][id],submitted:false,feedback:reason,version:c.revision+1};
  c[phase+'Round']=round+1;
  c.stage=labels?'elements':'annotate';
}

const versions=(c,kind)=>c.annotatorIds.map(userId=>({
  userId,version:c[kind][userId].version,at:c[kind][userId].at
}));

function updateMembers(c,input,user,known) {
  if (user.id!==c.creatorId || !user.canCreate) fail(403,'仅有创建权限的案件创建者可调整参与人');
  const before={annotatorIds:c.annotatorIds,reviewerIds:reviewers(c)};
  // An existing disabled member may be retained while another role changes.
  // After removal only an active account can be added back.
  const eligible=new Set([...known,...before.annotatorIds,...before.reviewerIds]);
  const after=participants({
    annotatorIds:input.annotatorIds===undefined?before.annotatorIds:input.annotatorIds,
    reviewerIds:input.reviewerIds===undefined && input.reviewerId===undefined ? before.reviewerIds : input.reviewerIds,
    reviewerId:input.reviewerId
  },eligible);
  if(input.purpose!==undefined && input.purpose!==caseResult(c).purpose)fail(400,'进行中的案件不能变更用途');
  const problem=membershipError(c,after.annotatorIds.length);
  if(problem)fail(400,problem);
  const historical=[...(c.memberHistory||[]).map(h=>h.before),before];
  if(historical.some(h=>h.annotatorIds.some(id=>after.reviewerIds.includes(id)) ||
    h.reviewerIds.some(id=>after.annotatorIds.includes(id)))) fail(400,'本案标注者和裁定者不能互换角色');
  const added=after.annotatorIds.filter(id=>!before.annotatorIds.includes(id));
  const removed=before.annotatorIds.filter(id=>!after.annotatorIds.includes(id));
  // Keep retained authors in the same relative order, even if a multi-select
  // returned the names in a different order.
  after.annotatorIds=[...before.annotatorIds.filter(id=>!removed.includes(id)),...added];
  if (!added.length && !removed.length && JSON.stringify(before.reviewerIds)===JSON.stringify(after.reviewerIds))
    fail(400,'未调整参与人');
  const reason=string(input.reason,'人员变更原因');
  const reopened=!!(added.length && c.boundaryDecision);
  if(reopened && input.confirmReopen!==true) fail(409,'新增标注者需要归档旧稿并重开切割轮次，请确认');
  const entry={before,after,reason,reopened,stage:c.stage,round:c.round,at:now(),
    actorId:user.id,actorName:user.displayName,revision:c.revision+1};
  (c.memberHistory??=[]).push(entry);
  c.formerMemberIds=[...new Set([...(c.formerMemberIds||[]),...removed,
    ...before.reviewerIds.filter(id=>!after.reviewerIds.includes(id))])];
  if (c.boundaryDecision && !c.boundaryDecision.annotatorIds) c.boundaryDecision.annotatorIds=[...before.annotatorIds];
  delete c.reviewSnapshot;
  delete c.reviewDrafts;
  Object.assign(c,after,{reviewerId:after.reviewerIds[0]??null});
  // Changing only the reviewers never invalidates a completed decision.
  if (!added.length && !removed.length) return;
  if (reopened || removed.length) {
    const archive=map=>Object.fromEntries(Object.entries(map||{}).filter(([id])=>reopened||removed.includes(id)));
    (c.memberArchives??=[]).push(structuredClone({revision:entry.revision,
      cuts:archive(c.cuts),elements:archive(c.elements),annotations:archive(c.annotations),
      ...(reopened ? {unified:c.unified,boundaryDecision:c.boundaryDecision,elementDecision:c.elementDecision,
        elementHistory:c.elementHistory||[],annotationHistory:c.annotationHistory||[]} : {})}));
  }
  for (const id of removed) {
    delete c.cuts[id];delete c.elements?.[id];delete c.annotations[id];
  }
  if (reopened) {
    // Added authors must cut independently. Retained authors need not redo a
    // valid cut. Downstream labels and relations belong to the old boundaries.
    Object.assign(c,{stage:'cut',round:c.round+1,agreement:null,feedback:'',unified:[],boundaryDecision:null,
      elements:{},elementDecision:null,elementHistory:[],elementRound:1,annotations:{},annotationHistory:[],annotationRound:1});
  }
  if (c.stage==='cut' || c.stage==='unify') {
    const ready=c.annotatorIds.every(id=>c.cuts[id]?.submitted);
    c.stage=ready?'unify':'cut';
    c.agreement=ready?cutAgreement(c.annotatorIds.map(id=>c.cuts[id])):null;
  } else if (c.stage==='elements' && c.annotatorIds.every(id=>c.elements[id]?.submitted)) {
    c.stage='elementReview';
  } else if (c.stage==='annotate' && c.annotatorIds.every(id=>c.annotations[id]?.submitted)) {
    c.stage='review';
  }
}

export function apply(c,action,input,user,known) {
  if (!member(c,user.id)) fail(404,'案件不存在');
  if (action==='downloads') {
    atStage(c,'final');
    c.downloads.push({userId:user.id,displayName:user.displayName,at:now(),
      filename:string(input.filename,'文件名',300),format:string(input.format,'格式',50)});
    return;
  }
  if (c.supersededBy) fail(409,'此原文已修订，旧案只读，请打开修正版重新标注。');
  if (input.revision!==c.revision) fail(409,'版本已变化。请保留本地草稿，刷新案件后再提交。');
  if (action==='calibrate') {
    if(!inspectsPilot(c,user))fail(403,'团队试标由本案负责人或裁定者记录校准意见。');
    const kind=calibrationStages[c.stage];
    if(!kind || !c.annotatorIds.every(id=>c[kind][id]?.submitted))fail(409,'请等待本阶段所有独立稿件交齐。');
    // Append observations alongside the case. Never rewrite a decision,
    // independent version or the guide that was used to annotate this text.
    const reason=string(input.reason,'校准意见');
    (c.calibrations??=[]).push({reason,stage:c.stage,guideVersion:c.guide.version,
      round:kind==='cuts'?c.round:kind==='elements'?c.elementRound:c.annotationRound,
      submittedVersions:versions(c,kind),authorId:user.id,authorName:user.displayName,at:now(),revision:++c.revision});
    return;
  }
  if (c.stage==='final') fail(409,'输出阶段已锁定，需重标请创建新任务');
  switch (action) {
    case 'members': updateMembers(c,input,user,known); break;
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
      c.feedback=string(input.reason,'反馈理由'); c.history.push({round:c.round,annotatorIds:[...c.annotatorIds],cuts:structuredClone(c.cuts),
        agreement:c.agreement,reason:c.feedback,reviewerId:user.id,reviewerName:user.displayName,at:now()});
      c.round++;
      for (const cut of Object.values(c.cuts)) cut.submitted=false;
      c.agreement=null; c.stage='cut'; break;
    }
    case 'unify': {
      isReviewer(c,user); atStage(c,'unify');
      if (!canUnify(c)) fail(409,'一致性须严格超过 80%，请反馈后重新切割');
      c.unified=ranges(input.spans,c.text,true);
      c.boundaryDecision={purpose:caseResult(c).purpose,reviewerId:user.id,reviewerName:user.displayName,at:now(),agreement:c.agreement,annotatorIds:[...c.annotatorIds],
        method:c.agreement===null?'单版本人工审查':AGREEMENT_METHOD,round:c.round,reason:optionalString(input.reason,'边界裁定理由')};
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
        reason:optionalString(input.reason,'要素复核意见'),submittedVersions:versions(c,'elements')};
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
    case 'save-review-draft': {
      isReviewer(c,user); atStage(c,'review');
      const {source='',returnMode=false,targets=[],locations=[]}=input;
      if(!['','itemized','custom'].includes(source) && !c.annotatorIds.includes(source))fail(400,'裁定来源无效');
      if(typeof returnMode!=='boolean')fail(400,'退回模式无效');
      if(!Array.isArray(targets) || targets.some(id=>!c.annotatorIds.includes(id)))fail(400,'退回对象无效');
      if(!Array.isArray(locations))fail(400,'退回定位格式无效');
      const draft={
        source,returnMode,targets:targets.slice(),locations:structuredClone(locations),
        reason:optionalString(input.reason,'裁定理由',5000),
        expertOpinion:optionalString(input.expertOpinion,'专家复核意见',5000),
        returnReason:optionalString(input.returnReason,'退回意见',5000)
      };
      if(input.itemReview!==undefined)draft.itemReview=checkedReview(c,input.itemReview,false).record;
      if(input.customDraft!==undefined){
        if(!record(input.customDraft))fail(400,'重标草稿格式无效');
        draft.customDraft=annotation(c,input.customDraft,false);
      }
      c.reviewDrafts={...(c.reviewDrafts||{}),[user.id]:{...draft,round:c.annotationRound||1,savedAt:now()}};
      break;
    }
    case 'finalize': {
      isReviewer(c,user); atStage(c,'review');
      const reason=string(input.reason,'裁定理由');
      if (input.sourceUserId && !c.annotatorIds.includes(input.sourceUserId)) fail(400,'选定版本不存在');
      let candidate=input.sourceUserId?c.annotations[input.sourceUserId]:input;
      let decision;
      if(input.itemReview!==undefined){
        if(input.sourceUserId || input.props || input.rels)fail(400,'逐项裁定请仅提交决定记录。');
        decision=checkedReview(c,input.itemReview,true);
        candidate=decision.version;
      }
      const result=annotation(c,candidate,true);
      c.final={...result,reason,reviewerId:user.id,reviewerName:user.displayName,at:now(),version:c.revision+1,
        guideVersion:c.guide.version, choice:input.sourceUserId?'accept':'relabel',sourceUserId:input.sourceUserId||null,
        expertOpinion:optionalString(input.expertOpinion,'专家复核意见'),
        submittedVersions:versions(c,'annotations')};
      delete c.reviewSnapshot;
      delete c.reviewDrafts;
      if(decision)c.itemDecision=decision.record;
      c.stage='final'; break;
    }
    default: fail(404,'操作不存在');
  }
  c.revision++;
}

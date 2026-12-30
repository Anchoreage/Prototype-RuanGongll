import {guideSnapshot} from './guideSchema.js';
import {validateRelations} from './annotationRules.js';
import {caseResult,largestTeam,purposeError} from './casePurpose.js';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value,max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const positive = value => Number.isSafeInteger(value) && value > 0;
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function validCaseNodeId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value) &&
    !Object.hasOwn(Object.prototype,value) && value !== 'prototype';
}

export function validCaseMetadata(value) {
  return object(value) && Object.entries(value).every(([key,entry]) =>
    key.length <= 120 && typeof entry === 'string' && entry.length <= 8000);
}

// Older v1 exports only recorded the reviewer and the submitted versions.
// Keep their IDs even when an optional provenance list is incomplete.
export function finalParticipants(record) {
  const {creatorId,sourceMembers=[],final,memberHistory=[]}=record;
  return [...new Set([final.reviewerId,...final.submittedVersions.map(v=>v.userId),
    ...(record.reviewerIds||[]),...(record.formerMemberIds||[]),
    ...memberHistory.flatMap(h=>[...h.before.annotatorIds,...h.before.reviewerIds]),
    ...(creatorId ? [creatorId] : []),...sourceMembers])];
}

// Keep node IDs, source text and free-form reasoning verbatim. Only remap
// participant fields, using one namespace across rounds and staff changes.
export function anonymousRecord(record) {
  const aliases=new Map();
  function alias(id) {
    if (id==null) return id;
    if (!aliases.has(id)) aliases.set(id,'成员'+(aliases.size+1));
    return aliases.get(id);
  }
  const team=value=>({annotatorIds:value.annotatorIds.map(alias),reviewerIds:value.reviewerIds.map(alias)});
  function decision(value) {
    const result={...value,reviewerId:alias(value.reviewerId),reviewerName:alias(value.reviewerId)};
    if (value.annotatorIds) result.annotatorIds=value.annotatorIds.map(alias);
    if (Array.isArray(value.submittedVersions)) result.submittedVersions=value.submittedVersions.map(v=>({...v,userId:alias(v.userId)}));
    if (value.sourceUserId!=null) result.sourceUserId=alias(value.sourceUserId);
    return result;
  }
  const copy={...record,anonymous:true,sourceMembers:finalParticipants(record).map(alias)};
  delete copy.participants;
  if (record.creatorId) copy.creatorId=alias(record.creatorId);
  if (record.reviewerIds) copy.reviewerIds=record.reviewerIds.map(alias);
  if (record.formerMemberIds) copy.formerMemberIds=record.formerMemberIds.map(alias);
  if (record.memberHistory) copy.memberHistory=record.memberHistory.map(h=>({
    ...h,actorId:alias(h.actorId),actorName:alias(h.actorId),before:team(h.before),after:team(h.after)
  }));
  if (record.boundaryDecision) copy.boundaryDecision=decision(record.boundaryDecision);
  if (record.elementDecision) copy.elementDecision=decision(record.elementDecision);
  copy.final=decision(record.final);
  return copy;
}

function guideCodes(list) {
  if (!Array.isArray(list) || list.some(item => !object(item) || !text(item.code,100) || !text(item.name,500))) return null;
  const codes = new Set(list.map(item => item.code));
  return codes.size === list.length ? codes : null;
}

const validId=id=>text(id,100) && id===id.trim();
const idList=ids=>Array.isArray(ids) && ids.every(validId) && new Set(ids).size===ids.length;
const validTeam=team=>object(team) && idList(team.annotatorIds) && team.annotatorIds.length &&
  idList(team.reviewerIds) && !team.annotatorIds.some(id=>team.reviewerIds.includes(id));
const sameList=(a,b)=>a.length===b.length && a.every((id,i)=>id===b[i]);
function checkMembers(record,authors) {
  const {reviewerIds=[record.final.reviewerId],formerMemberIds=[],memberHistory=[]}=record;
  const boundary=record.boundaryDecision;
  if (!idList(reviewerIds) || !reviewerIds.includes(record.final.reviewerId) ||
      !idList(formerMemberIds) || !Array.isArray(memberHistory)) return '历史案成员或裁定者无效。';
  let team={annotatorIds:[...authors],reviewerIds};
  let revision=record.final.version;
  const historicalReviewers=new Set(reviewerIds),historicAuthors=new Set(authors);
  if (!validTeam(team)) return '历史标注者与裁定者重叠。';
  for (const h of [...memberHistory].reverse()) {
    if(!object(h) || !validTeam(h.before) || !validTeam(h.after) ||
        !sameList(h.after.annotatorIds,team.annotatorIds) || !sameList(h.after.reviewerIds,team.reviewerIds) ||
        !positive(h.revision) || h.revision>=revision || !timestamp(h.at) || !text(h.reason,5000) ||
        !validId(h.actorId) || (record.creatorId && h.actorId!==record.creatorId))
      return '历史成员变更记录无效。';
    for (const id of h.before.reviewerIds) historicalReviewers.add(id);
    for (const id of h.before.annotatorIds) historicAuthors.add(id);
    team=h.before;revision=h.revision;
  }
  if ([...historicalReviewers].some(id=>historicAuthors.has(id)) ||
      !historicalReviewers.has(boundary.reviewerId) ||
      (record.elementDecision!=null && !historicalReviewers.has(record.elementDecision.reviewerId)))
    return '历史裁定者与参与记录不一致。';
  const cuts=boundary.annotatorIds??[...authors];
  if (!idList(cuts) || cuts.some(id=>!historicAuthors.has(id)) || [...authors].some(id=>!cuts.includes(id)) ||
      (cuts.length===1)!==(boundary.agreement===null)) return '历史提交人数与边界裁定记录不一致。';
  const evidence={purpose:record.purpose,boundaryDecision:boundary,memberHistory,final:record.final};
  const {purpose,outcome,submissionCount}=caseResult(evidence);
  if(purposeError(purpose,largestTeam(evidence,submissionCount)) ||
      (boundary.purpose!==undefined && boundary.purpose!==purpose) ||
      (record.purpose!==undefined && record.purpose!==purpose) ||
      (record.outcome!==undefined && record.outcome!==outcome) ||
      (record.submissionCount!==undefined && record.submissionCount!==submissionCount) ||
      (purpose==='team-pilot' && (team.annotatorIds.length<2 || submissionCount<2 || cuts.length<2)))return '历史标注用途、成果类型与提交凭据不一致。';
  if(boundary.agreement!==null && boundary.agreement<=0.8 && boundary.purpose!=='team-pilot')
    return '正式标注的历史切割一致性须严格超过 80%。';
  return null;
}

function reviewHistory(record) {
  const {final, boundaryDecision: boundary} = record;
  if (!object(boundary) || !positive(boundary.round) || !text(boundary.method,500) ||
      !timestamp(boundary.at) || !text(boundary.reviewerId,100) || !text(boundary.reviewerName,100) ||
      typeof boundary.reason !== 'string' || boundary.reason.length > 5000 ||
      !(boundary.agreement === null || (Number.isFinite(boundary.agreement) && boundary.agreement >= 0 && boundary.agreement <= 1))) {
    return '历史边界裁定记录缺失或无效。';
  }
  if (!object(final) || !text(final.reason,5000) || !timestamp(final.at) || !positive(final.version) ||
      !validId(final.reviewerId) || !text(final.reviewerName,100) || final.guideVersion !== record.guide.version) {
    return '历史定稿的裁定者、理由、版本或时间无效。';
  }
  const versions = final.submittedVersions;
  if (!Array.isArray(versions) || versions.length === 0 ||
      versions.some(v => !object(v) || !validId(v.userId) || v.userId === final.reviewerId ||
        !positive(v.version) || v.version >= final.version || !timestamp(v.at))) return '历史定稿的提交版本引用无效。';
  const authors = new Set(versions.map(v => v.userId));
  if (authors.size !== versions.length) return '历史提交标注者重复。';
  const error=checkMembers(record,authors);
  if (error) return error;
  if (record.itemized!==undefined && (record.itemized!==true || final.choice!=='relabel')) return '历史逐项裁定方式无效。';
  if (record.anonymous!==undefined && (record.anonymous!==true || record.participants!==undefined ||
      finalParticipants(record).some(id=>!/^成员[1-9]\d*$/.test(id)))) return '历史匿名记录无效。';
  if (final.choice === 'accept' && authors.has(final.sourceUserId)) return null;
  if (final.choice === 'relabel' && final.sourceUserId === null) return null;
  return '历史定稿的采用版本或重标方式无效。';
}

function annotations(record, labels, relationTypes) {
  const {text: source, unified, final} = record;
  if (!Array.isArray(unified) || unified.length === 0 || !Array.isArray(final.props) ||
      final.props.length !== unified.length || !Array.isArray(final.rels)) return '历史统一边界与标注数量不匹配。';
  const boundaries = new Map();
  let end = 0;
  for (const span of unified) {
    if (!object(span) || !Number.isSafeInteger(span.start) || !Number.isSafeInteger(span.end) ||
        span.start < end || span.end <= span.start || span.end > source.length ||
        source.slice(end,span.start).trim() || !source.slice(span.start,span.end).trim()) return '历史统一边界越界、重叠或遗漏原文。';
    boundaries.set(span.start,span.end);
    end = span.end;
  }
  if (source.slice(end).trim()) return '历史统一边界未覆盖全文。';
  for (const p of final.props) {
    if (!object(p) || !validCaseNodeId(p.id) || !labels.has(p.label) ||
        !boundaries.has(p.start) || boundaries.get(p.start) !== p.end) return '历史要素的编号、标签或文本位置无效。';
    boundaries.delete(p.start);
  }
  for (const r of final.rels) {
    if (!object(r) || !validCaseNodeId(r.id) || !relationTypes.has(r.type) || !Array.isArray(r.sources) ||
        !r.sources.every(validCaseNodeId) || !(r.target === null || validCaseNodeId(r.target))) return '历史论证关系的类型、成员或目标无效。';
  }
  if (final.identityPolicy!==undefined && final.identityPolicy!=='closure-v1') return '历史同一关系处理版本无效。';
  return validateRelations(final.props,final.rels,{guide:record.guide,stored:final.identityPolicy===undefined});
}

// Validate the exact coordinate convention and versioned snapshot used by both the browser and the API.
export function validateCaseReference(record) {
  if (!object(record) || record.schema !== 'legal-argument.final/v1') return '请选择由案件工作区导出的定稿 JSON 或 ZIP。';
  if (record.offsetEncoding !== 'UTF-16' || record.interval !== '[start,end)') return '历史定稿未使用 UTF-16 半开字符区间。';
  if (!text(record.caseId,100) || !text(record.title,500) || !text(record.type,80) ||
      !text(record.text,1_000_000) || !validCaseMetadata(record.metadata)) return '历史定稿的案件编号、文书信息或原文无效。';
  if (record.creatorId!==undefined && !validId(record.creatorId)) return '历史定稿的创建者无效。';
  const members=record.sourceMembers;
  if (members!==undefined && (!Array.isArray(members) || !members.every(validId) ||
      new Set(members).size!==members.length)) return '历史定稿的参与者列表无效。';
  if (!object(record.guide) || !text(record.guide.version,100) || !text(record.guide.name,500)) return '历史定稿缺少有效的指南快照。';
  const tags = guideCodes(record.guide.tags);
  const subtypes = guideCodes(record.guide.subtypes);
  const relations = guideCodes(record.guide.relations);
  if (!tags?.size || !subtypes || !relations?.size || [...subtypes].some(code => tags.has(code))) return '历史指南中的标签或关系定义无效。';
  let checked;
  try {
    checked=guideSnapshot(record.guide);
    if(record.guide.tags.some(t=>t.base!=null || t.parent!=null))return '历史一级标签不能继承其他规则。';
    if(checked.subtypes.some((t,i)=>record.guide.subtypes[i].base!=null && t.base!==record.guide.subtypes[i].base))
      return '历史子标签与上级定义不一致。';
  } catch(error){return '历史指南无效。'+error.message;}
  return reviewHistory(record) || annotations({...record,guide:checked},new Set([...tags,...subtypes]),relations);
}

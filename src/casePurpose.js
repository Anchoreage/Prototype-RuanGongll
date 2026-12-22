export const purposeNames={
  formal:'正式标注',
  'team-pilot':'团队试标',
  'solo-pilot':'单人试标'
};

export const outcomeNames={
  formal:'正式成果',
  'team-pilot':'团队试标',
  'solo-pilot':'单人试标',
  single:'单稿审查',
  unverified:'提交凭据不足'
};

export function purposeError(purpose,count){
  if(typeof purpose!=='string'||!Object.hasOwn(purposeNames,purpose))return '请选择有效的标注用途。';
  if(purpose==='solo-pilot')return count===1?null:'单人试标只能分派一名标注员。';
  return count>=2?null:purposeNames[purpose]+'至少需要两名独立标注员。';
}

// The actual reviewers and earlier contributors must never inflate the
// count. A private view may omit other authors' drafts, so count the frozen
// submission receipts and not the draft map on the client.
export function caseResult(item,{stored=false}={}){
  const versions=item.final?.submittedVersions||[];
  const excluded=new Set([item.final?.reviewerId,item.reviewerId,...(item.reviewerIds||[])]);
  const ids=new Set(versions.filter(v=>{
    if(!v.userId || excluded.has(v.userId) || (item.annotatorIds && !item.annotatorIds.includes(v.userId)))return false;
    const saved=item.annotations?.[v.userId];
    return !stored || !item.annotations || (saved?.submitted && saved.version===v.version);
  }).map(v=>v.userId));
  const count=ids.size;
  const initial=item.memberHistory?.[0]?.before.annotatorIds.length??item.annotatorIds?.length??count;
  const purpose=item.purpose??item.boundaryDecision?.purpose??(initial===1?'solo-pilot':'formal');
  if(!item.final)return {purpose};
  const outcome=!count?'unverified':count===1 && purpose!=='solo-pilot'?'single':purpose;
  return {purpose,submissionCount:count,outcome};
}

export function resultLabel(item){
  const {purpose,outcome,submissionCount}=item.outcome?item:caseResult(item);
  if(!outcome)return purposeNames[purpose];
  return (outcome===purpose?'':purposeNames[purpose]+' · ')+outcomeNames[outcome]+' · '+submissionCount+' 人提交';
}

// A trial records disagreements even below the threshold. Every unified
// boundary still needs a reviewer and complete coverage of the original.
export function canUnify(item){
  return item.annotatorIds.length===1 || item.purpose==='team-pilot' || item.agreement>0.8;
}

export function inspectsPilot(item,user){
  return item.purpose==='team-pilot' && (item.reviewerIds?.includes(user.id) ||
    (user.canCreate && item.creatorId===user.id && (item.stage==='final'||!item.annotatorIds.includes(user.id))));
}

export const calibrationStages={unify:'cuts',elementReview:'elements',review:'annotations',final:'annotations'};

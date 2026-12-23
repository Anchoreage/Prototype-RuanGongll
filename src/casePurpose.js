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

// Older cases have no explicit purpose. Once two authors were assigned
// together, subsequent reductions are single submissions in a formal case.
// Swapping one solo author for another never creates a multi-author round.
export function largestTeam(item,submitted){
  const current=Math.max(submitted,item.annotatorIds?.length??0,item.boundaryDecision?.annotatorIds?.length??0);
  return (item.memberHistory||[]).reduce((size,h)=>
    Math.max(size,h.before.annotatorIds.length,h.after.annotatorIds.length),current);
}

export function membershipError(item,count){
  if(!item.purpose || item.inferredPurpose || item.purpose==='formal')return null;
  return purposeError(item.purpose,count);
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
  const purpose=item.purpose??item.boundaryDecision?.purpose??(largestTeam(item,count)>1?'formal':'solo-pilot');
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

// Links are ordered by publication, independent of version names and note dates.
// A newly published, unlinked guide is only a suggestion within this session.
export function retryGuideVersion(item,guides,recent){
  const available=new Set(guides.map(g=>g.version));
  const adopted=item.adoptedGuides?.findLast(link=>available.has(link.version));
  return adopted?.version || [recent,item.guide.version].find(version=>available.has(version)) || '';
}

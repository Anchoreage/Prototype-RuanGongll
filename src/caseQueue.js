export const STAGES = {cut:'独立切割', unify:'边界裁定', elements:'要素标注', elementReview:'要素复核', annotate:'关系标注', review:'标注裁定', final:'已定稿'};

const stageOrder=Object.keys(STAGES);
export function compareCases(a,b,{key,desc}) {
  const order=key==='stage'
    ? stageOrder.indexOf(a.stage)-stageOrder.indexOf(b.stage)
    : String(a[key]??'').localeCompare(String(b[key]??''),'zh-CN',{numeric:true});
  return desc?-order:order;
}

const drafts={cut:'cuts',elements:'elements',annotate:'annotations'};
const reviewStages=new Set(['unify','elementReview','review']);
const reviewers=c=>c.reviewerIds ?? (c.reviewerId ? [c.reviewerId] : []);

export function caseDuty(c,id) {
  if (reviewers(c).includes(id)) return 'review';
  return c.annotatorIds.includes(id) ? 'annotate' : '';
}

const roleNames={review:'裁定者',annotate:'标注者','':'创建者'};
export const caseRole=(c,id)=>roleNames[caseDuty(c,id)];

// Compute on the server. The list needs no draft contents or peer status.
export function caseTodo(c,user) {
  if (c.supersededBy) return '';
  if (c.pendingSourceReports && user.canCreate && user.id===c.creatorId) return '核对原文';
  if (c.stage==='final') return '';
  const key=drafts[c.stage];
  if (key && c.annotatorIds.includes(user.id) && !c[key]?.[user.id]?.submitted) return STAGES[c.stage];
  const candidates=reviewers(c);
  if (reviewStages.has(c.stage) && candidates.includes(user.id)) return STAGES[c.stage];
  if (!candidates.length && user.canCreate && c.creatorId===user.id) return '补派裁定者';
  return '';
}

// GET /cases returns newest first. Process a batch in document order and
// rotate past the open case even when submitting it just removed its todo.
export function caseQueue(cases,type='',currentId=null) {
  const ordered=cases.filter(c=>!type || c.type===type).reverse();
  const at=ordered.findIndex(c=>c.id===currentId);
  const rotated=at<0 ? ordered : [...ordered.slice(at+1),...ordered.slice(0,at)];
  return rotated.filter(c=>c.todo);
}

// Queues keep all seven precise states. Only the case header groups them.
export const casePhases=[
  {title:'切割',stages:['cut','unify'],round:'round'},
  {title:'要素',stages:['elements','elementReview'],round:'elementRound'},
  {title:'关系',stages:['annotate','review'],round:'annotationRound'},
  {title:'定稿',stages:['final']}
];

export function caseProgress(item,user) {
  const index=casePhases.findIndex(phase=>phase.stages.includes(item.stage));
  const phase=casePhases[index];
  const round=phase.round?'第 '+(item[phase.round]||1)+' 轮':'';
  let status=STAGES[item.stage];
  if(item.supersededBy)status='旧版只读';
  else if(item.stage!=='final'){
    const task=caseTodo(item,user);
    if(task)status=task;
    else if(drafts[item.stage])status=item[drafts[item.stage]]?.[user.id]?.submitted?'本人已交':'等待交齐';
    else status='等待'+status;
  }
  return {index,title:phase.title,status,round};
}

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

export function caseRole(c,id) {
  if (reviewers(c).includes(id)) return '裁定者';
  return c.annotatorIds.includes(id) ? '标注员' : '创建者';
}

// Compute on the server. The list needs no draft contents or peer status.
export function caseTodo(c,user) {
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

export const dimensions={cuts:'切割边界',labels:'要素标签',relations:'论证关系'};

export function dice(left,right,matched) {
  return left+right ? 2*matched/(left+right) : null;
}

// Aggregate the actual counts in the selected comparisons, never rounded scores.
// Missing evidence and pairs of empty relation sets contribute no denominator.
function totals(cases,mode) {
  const pairs=cases.flatMap(c=>c[mode]);
  const metrics={};
  for (const key of Object.keys(dimensions)) {
    let left=0,right=0,matched=0,samples=0;
    for (const pair of pairs) {
      const m=pair[key];
      if (!m || m.score===null) continue;
      left+=m.left;right+=m.right;matched+=m.matched;samples++;
    }
    metrics[key]={left,right,matched,samples,score:dice(left,right,matched)};
  }
  return {cases:cases.length,single:cases.filter(c=>c.single).length,pairs:pairs.length,metrics};
}

export function qualitySummary(cases,mode) {
  const months=new Map();
  for (const c of cases) {
    const month=c.date.slice(0,7);
    if (!months.has(month)) months.set(month,[]);
    months.get(month).push(c);
  }
  return {...totals(cases,mode),trend:[...months.keys()].sort().map(month=>({month,...totals(months.get(month),mode)}))};
}

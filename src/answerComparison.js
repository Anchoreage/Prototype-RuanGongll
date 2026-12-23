import {transferSpans} from './textEdits.js';
// Evaluates one validated, submitted answer against its pinned exercise version.
// The caller controls access. Never include teacher notes or the source snapshot.
import {numbering} from './annotationRules.js';
import {buckets,compareRelations} from './relationComparison.js';

function orderedElements(text, props, numbers) {
  return [...props].sort((a,b)=>a.start-b.start || a.end-b.end).map(p=>({
    id:p.id, number:numbers[p.id], start:p.start, end:p.end, label:p.label, text:text.slice(p.start,p.end)
  }));
}

const rangeKey=p=>p.start+':'+p.end;

// Among still-unpaired spans, maximize the number paired, then total overlap.
// Valid cuts on each side are disjoint, so overlapping pairs never cross.
// A prefix-maximum tree tracks the best pairing ending before each answer span.
function alignOverlaps(expected, actual) {
  const tree = Array(actual.length+1).fill(null);
  const better = (a,b) => !b || (a && (a.count>b.count || (a.count===b.count && a.overlap>b.overlap))) ? a : b;
  function prefix(end) {
    let best=null;
    for (let n=end;n>0;n-=n&-n) best=better(tree[n],best);
    return best;
  }
  function update(index,state) {
    for (let n=index+1;n<tree.length;n+=n&-n) tree[n]=better(state,tree[n]);
  }
  let first=0;
  for (const e of expected) {
    while (first<actual.length && actual[first].end<=e.start) first++;
    const candidates=[];
    for (let j=first;j<actual.length && actual[j].start<e.end;j++) {
      const a=actual[j], overlap=Math.min(e.end,a.end)-Math.max(e.start,a.start);
      if (overlap<=0) continue;
      const previous=prefix(j);
      candidates.push({j,expected:e,actual:a,previous,count:(previous?.count||0)+1,overlap:(previous?.overlap||0)+overlap});
    }
    // Candidates from the same row must never be predecessors of one another.
    for (const candidate of candidates) update(candidate.j,candidate);
  }
  const result=new Map();
  for (let s=prefix(actual.length);s;s=s.previous) result.set(s.expected,s.actual);
  return result;
}

function compareElements(expected,actual) {
  const available=buckets(actual,rangeKey);
  const matches=new Map(), used=new Set();
  for (const e of expected) {
    const i=available.get(rangeKey(e))?.pop();
    if (i!==undefined) {matches.set(e,actual[i]);used.add(actual[i]);}
  }
  const overlaps=alignOverlaps(expected.filter(e=>!matches.has(e)),actual.filter(a=>!used.has(a)));
  for (const [e,a] of overlaps) {matches.set(e,a);used.add(a);}
  const rows=expected.map(e=>{
    const a=matches.get(e) || null;
    let status='missing';
    if (a) status=rangeKey(e)!==rangeKey(a)?'boundary':e.label===a.label?'correct':'label';
    return {status,expected:e,actual:a};
  });
  for (const a of actual) if (!used.has(a)) rows.push({status:'extra',expected:null,actual:a});
  return rows;
}

export function compareTeachingAnswer(text,standard,answer,guide=standard.guide) {
  const stdNumbers=numbering(standard.props,standard.rels), answerNumbers=numbering(answer.props,answer.rels);
  const elements=compareElements(orderedElements(text,standard.props,stdNumbers),orderedElements(text,answer.props,answerNumbers));
  const relations=compareRelations(standard,answer,guide);
  const count=(rows,status)=>rows.filter(row=>row.status===status).length;
  const labelCorrect=count(elements,'correct');
  return {
    summary:{
      elements:{expected:standard.props.length,actual:answer.props.length,boundaryCorrect:labelCorrect+count(elements,'label'),
        labelCorrect,missing:count(elements,'missing'),extra:count(elements,'extra')},
      relations:{expected:relations.filter(r=>r.expected).length,actual:relations.filter(r=>r.actual).length,correct:count(relations,'correct'),
        missing:count(relations,'missing'),extra:count(relations,'extra')}
    },elements,relations
  };
}

export function compareWorkingCopy(standard,answer,copy) {
  if (!copy.text) return compareTeachingAnswer(standard.text,standard.final,answer,standard.guide);
  const positions=transferSpans(answer.props,copy.textRuns);
  const display=new Map();
  let cursor=0;
  const projected=answer.props.map((p,i)=>{
    const mapped=positions[i];
    display.set(p.id,{start:p.start,end:p.end,text:copy.text.slice(p.start,p.end),
      originalRange:mapped ? {start:mapped.start,end:mapped.end} : null});
    if (mapped) {cursor=mapped.end;return mapped;}
    // Internal comparison only. An empty interval cannot match or overlap a
    // teacher span, even as a nested endpoint. Preserve the student's order.
    return {...p,start:cursor,end:cursor};
  });
  const feedback=compareTeachingAnswer(standard.text,standard.final,{...answer,props:projected},standard.guide);
  for (const row of feedback.elements) if (row.actual) Object.assign(row.actual,display.get(row.actual.id));
  return feedback;
}

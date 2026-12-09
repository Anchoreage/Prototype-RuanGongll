// Evaluates one validated, submitted answer against its pinned exercise version.
// The caller controls access. Never include teacher notes or the source snapshot.
import {expression, numbering} from '../src/annotationRules.js';

function orderedElements(text, props, numbers) {
  return [...props].sort((a,b)=>a.start-b.start || a.end-b.end).map(p=>({
    id:p.id, number:numbers[p.id], start:p.start, end:p.end, label:p.label, text:text.slice(p.start,p.end)
  }));
}

const rangeKey=p=>p.start+':'+p.end;

function buckets(items, key) {
  const map=new Map();
  items.forEach((item,index)=>{
    const k=key(item);
    if (!map.has(k)) map.set(k,[]);
    map.get(k).push(index);
  });
  // Pop indices in original order, even when two items have the same key.
  for (const indices of map.values()) indices.reverse();
  return map;
}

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

// A shared interning table gives equivalent subtrees the same token on both sides.
// Only original text coordinates identify leaves. Local IDs, displayed numbers and
// accidental repetition of the same words elsewhere in the case cannot create matches.
function relationKeys(version, intern) {
  const nodes=new Map(version.props.map(p=>[p.id,intern(['span',p.start,p.end])]));
  const byId=new Map(version.rels.map(r=>[r.id,r]));
  const visiting=new Set();
  function key(id) {
    if (nodes.has(id)) return nodes.get(id);
    const r=byId.get(id);
    if (!r || visiting.has(id)) throw Error('教学关系含未解析的端点或循环引用。');
    visiting.add(id);
    const members=r.sources.map(key);
    if (r.type==='J' || r.type==='I') members.sort((a,b)=>a-b);
    const target=r.target==null ? null : key(r.target);
    const result=intern([r.type,members,target]);
    nodes.set(id,result);
    visiting.delete(id);
    return result;
  }
  return version.rels.map(r=>key(r.id));
}

function relationsForDisplay(version,numbers) {
  return version.rels.map(r=>({id:r.id,number:numbers[r.id],type:r.type,expression:expression(r.id,version.props,version.rels)}));
}

function compareRelations(standard,answer,standardNumbers,answerNumbers) {
  const tokens=new Map();
  const intern=value=>{
    const serialized=JSON.stringify(value);
    if (!tokens.has(serialized)) tokens.set(serialized,tokens.size);
    return tokens.get(serialized);
  };
  const expectedKeys=relationKeys(standard,intern);
  const actualKeys=relationKeys(answer,intern);
  const actual=relationsForDisplay(answer,answerNumbers);
  const available=buckets(actualKeys,k=>k);
  const used=new Set();
  const rows=relationsForDisplay(standard,standardNumbers).map((e,i)=>{
    const index=available.get(expectedKeys[i])?.pop();
    if (index===undefined) return {status:'missing',expected:e,actual:null};
    used.add(index);
    return {status:'correct',expected:e,actual:actual[index]};
  });
  actual.forEach((a,i)=>{if (!used.has(i)) rows.push({status:'extra',expected:null,actual:a});});
  return rows;
}

export function compareTeachingAnswer(text,standard,answer) {
  const stdNumbers=numbering(standard.props,standard.rels), answerNumbers=numbering(answer.props,answer.rels);
  const elements=compareElements(orderedElements(text,standard.props,stdNumbers),orderedElements(text,answer.props,answerNumbers));
  const relations=compareRelations(standard,answer,stdNumbers,answerNumbers);
  const count=(rows,status)=>rows.filter(row=>row.status===status).length;
  const labelCorrect=count(elements,'correct');
  return {
    summary:{
      elements:{expected:standard.props.length,actual:answer.props.length,boundaryCorrect:labelCorrect+count(elements,'label'),
        labelCorrect,missing:count(elements,'missing'),extra:count(elements,'extra')},
      relations:{expected:standard.rels.length,actual:answer.rels.length,correct:count(relations,'correct'),
        missing:count(relations,'missing'),extra:count(relations,'extra')}
    },elements,relations
  };
}

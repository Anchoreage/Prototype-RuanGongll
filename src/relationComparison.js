import {canonicalizeRelations,expressionFormatter,identityIndex,numbering} from './annotationRules.js';

// One I group may be written as several overlapping statements. Keep their
// original numbers for the audit trail, but count the group once when grading.
function relationView(version) {
  const {props,rels}=version;
  const numbers=numbering(props,rels);
  const {root,order}=identityIndex(props,rels);
  const groups=new Map();
  for (const r of rels) if (r.type==='I') {
    const id=root(r.sources[0]);
    if (!groups.has(id)) groups.set(id,{first:r.id,numbers:[],sources:[]});
    groups.get(id).numbers.push(numbers[r.id]);
  }
  for (const id of order.keys()) groups.get(root(id))?.sources.push(id);
  const format=expressionFormatter(props,rels,{stored:true});
  const rows=[],semantic=[];
  for (const r of canonicalizeRelations(props,rels)) {
    const group=r.type==='I' ? groups.get(root(r.sources[0])) : null;
    if (group && group.first!==r.id) continue;
    semantic.push(group ? {...r,sources:group.sources} : r);
    rows.push({id:r.id,type:r.type,number:group ? group.numbers.join('、') : numbers[r.id],
      expression:group ? 'I('+group.sources.map(id=>numbers[id]).join(', ')+')' : format(r.id)});
  }
  return {props,rels:semantic,rows};
}

export function buckets(items, key) {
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

export function compareRelations(reference,submitted) {
  const standard=relationView(reference),answer=relationView(submitted);
  const tokens=new Map();
  const intern=value=>{
    const serialized=JSON.stringify(value);
    if (!tokens.has(serialized)) tokens.set(serialized,tokens.size);
    return tokens.get(serialized);
  };
  const expectedKeys=relationKeys(standard,intern);
  const actualKeys=relationKeys(answer,intern);
  const actual=answer.rows;
  const available=buckets(actualKeys,k=>k);
  const used=new Set();
  const rows=standard.rows.map((e,i)=>{
    const index=available.get(expectedKeys[i])?.pop();
    if (index===undefined) return {status:'missing',expected:e,actual:null};
    used.add(index);
    return {status:'correct',expected:e,actual:actual[index]};
  });
  actual.forEach((a,i)=>{if (!used.has(i)) rows.push({status:'extra',expected:null,actual:a});});
  return rows;
}

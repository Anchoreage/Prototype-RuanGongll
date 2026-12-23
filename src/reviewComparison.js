import {canonicalizeRelations,identityIndex,numbering,relationBase,validateRelations} from './annotationRules.js';
import {compareRelations} from './relationComparison.js';

export const spanKey=p=>p.start+':'+p.end;

export const reviewKind={
  label:'标签不同',direction:'方向相反',type:'类型不同',both:'方向和类型不同',
  one:'单方关系',same:'一致'
};

// Each version has a private ID namespace. Use text ranges at leaves and
// semantic keys at internal nodes. A key never contains a local p/r number.
export function indexVersion(version,guide) {
  const {props,rels}=version;
  const numbers=numbering(props,rels);
  const elements=new Map(props.map(p=>[p.id,{id:p.id,number:numbers[p.id],label:p.label,
    key:spanKey(p),ranges:[spanKey(p)],ids:[p.id]}]));
  const canonical=canonicalizeRelations(props,rels,guide);
  const byId=new Map(canonical.map(r=>[r.id,r]));
  const nodes=new Map(elements);
  const groups=new Map();
  const identities=new Map();
  for(const r of canonical) {
    if(relationBase(r.type,guide)!=='I')continue;
    if(!identities.has(r.type))identities.set(r.type,[]);
    identities.get(r.type).push(r);
  }
  // A single comparison row can represent several overlapping identity
  // statements. Adopt or remove the whole displayed group together.
  for(const list of identities.values()) {
    const {root}=identityIndex(props,list,guide);
    const grouped=new Map();
    for(const r of list) {
      const representative=root(r.sources[0]);
      if(!grouped.has(representative))grouped.set(representative,{ids:[],sources:new Set()});
      const group=grouped.get(representative);
      group.ids.push(r.id);
      for(const id of r.sources)group.sources.add(id);
      groups.set(r.id,group);
    }
  }
  function node(id) {
    if(nodes.has(id))return nodes.get(id);
    const r=byId.get(id);
    const group=groups.get(id);
    const sources=(group?[...group.sources]:r.sources).map(node);
    const target=r.target==null?null:node(r.target);
    const children=target?[...sources,target]:sources;
    // The allowed guide code alphabet excludes parentheses, commas and arrows.
    const signature=target ? sources[0].key+'>'+target.key : sources.map(n=>n.key).sort().join(',');
    const key=r.type+'('+signature+')';
    const ids=group?.ids||[id];
    const value={id,ids,key,number:numbers[id],type:r.type,sources,target,signature,
      reverse:target ? target.key+'>'+sources[0].key : null,
      ranges:[...new Set(children.flatMap(n=>n.ranges))],
      related:[...new Set([...ids,...children.flatMap(n=>n.related||n.ids)])]};
    for(const key of ids)nodes.set(key,value);
    return value;
  }
  const relations=new Map(canonical.map(r=>[node(r.id).key,node(r.id)]));
  return {node,relations,bySpan:new Map([...elements.values()].map(p=>[p.key,p]))};
}

function relationRows(left,right,guide,a,b) {
  // Keep the shared exact matches intact. Only the reviewer view pairs up
  // missing and extra entries for closer inspection. Scoring stays unchanged.
  const rows=compareRelations(left,right,guide).map(({expected,actual})=>({
    field:'relation',kind:expected && actual?'same':'one',
    left:expected && {...a.node(expected.id),...expected},
    right:actual && {...b.node(actual.id),...actual}
  }));
  const missing=rows.filter(row=>!row.right);
  const extra=rows.filter(row=>!row.left);
  const paired=new Set();
  // Prefer a reversal of the same type over a change of type. Both sides
  // must still reference exactly the same subexpressions.
  for(const kind of ['direction','type','both']) {
    const reverse=kind!=='type';
    const pool=new Map();
    for(const row of extra) {
      if(paired.has(row))continue;
      const r=row.right;
      const key=kind==='direction'?r.type+'|'+r.signature:r.signature;
      if(!pool.has(key))pool.set(key,[]);
      pool.get(key).push(row);
    }
    for(const row of missing) {
      if(row.right)continue;
      const l=row.left;
      if(reverse && !l.reverse)continue;
      const signature=reverse?l.reverse:l.signature;
      const key=kind==='direction'?l.type+'|'+signature:signature;
      const other=pool.get(key)?.shift();
      if(!other)continue;
      row.right=other.right;
      row.kind=kind;
      paired.add(other);
    }
  }
  return rows.filter(row=>!paired.has(row)).map(row=>({...row,
    key:row.left?'left-'+row.left.id:'right-'+row.right.id,
    ranges:[...new Set([...(row.left?.ranges||[]),...(row.right?.ranges||[])])]}));
}

export function reviewRows(left,right,guide) {
  const a=indexVersion(left,guide),b=indexVersion(right,guide);
  const spans=new Map([...left.props,...right.props].map(p=>[spanKey(p),p]));
  const elements=[...spans.values()].sort((p,q)=>p.start-q.start||p.end-q.end).map(p=>{
    const key=spanKey(p),l=a.bySpan.get(key),r=b.bySpan.get(key);
    return {key:'span-'+key,field:'element',kind:l?.label===r?.label?'same':'label',
      start:p.start,end:p.end,left:l,right:r,ranges:[key]};
  });
  return [...elements,...relationRows(left,right,guide,a,b)];
}

// This operation is atomic. Copy each referenced subtree once, reusing
// matching draft subtrees. A replacement keeps the target's local ID so
// parent relations remain connected. Never edit either signed submission.
export function adoptReviewRow(draft,row,side,guide) {
  const fail=error=>({error,version:draft});
  if(!row || !['left','right'].includes(side))return fail('请选择要采纳的版本。');
  const chosen=row[side],other=row[side==='left'?'right':'left'];
  const current=indexVersion(draft,guide);
  const props=draft.props.map(p=>({...p}));
  const bySpan=new Map(props.map(p=>[spanKey(p),p]));
  let rels=draft.rels.slice();
  let dependentCount=0;
  if(row.field==='element') {
    const target=chosen && bySpan.get(chosen.key);
    if(!target || !chosen.label)return fail('要素未标注或与本案统一边界不符。');
    target.label=chosen.label;
  } else {
    const old=other && chosen?.key!==other.key && current.relations.get(other.key);
    const removed=new Set(old?.ids||[]);
    const used=new Set([...props,...rels].map(n=>n.id));
    const existing=new Map([...current.relations].map(([key,value])=>[key,value.id]));
    if(old)existing.delete(old.key);
    let sequence=0;
    function nextId() {
      let id;
      do {id='review-'+(++sequence);} while(used.has(id));
      used.add(id);
      return id;
    }
    const additions=[];
    function copy(n,preferred) {
      if(!n.sources) {
        const p=bySpan.get(n.key);
        if(!p)throw Error('关系涉及的原文片段不在统一边界内。');
        if(!p.label)p.label=n.label;
        return p.id;
      }
      if(existing.has(n.key))return existing.get(n.key);
      const id=preferred||nextId();
      const sources=n.sources.map(child=>copy(child));
      const target=n.target?copy(n.target):null;
      additions.push({id,type:n.type,sources,target});
      existing.set(n.key,id);
      return id;
    }
    let replacement;
    try { replacement=chosen && copy(chosen,old?.id); }
    catch(error) { return fail(error.message); }
    if(removed.size) {
      const depends=r=>r.sources.some(id=>removed.has(id))||removed.has(r.target);
      const dependents=rels.filter(r=>!removed.has(r.id) && depends(r));
      dependentCount=dependents.length;
      if(dependentCount && !replacement)return fail('另有 '+dependentCount+' 条关系引用它，请先处理外层关系。');
      const redirect=id=>removed.has(id)?replacement:id;
      rels=rels.filter(r=>!removed.has(r.id)).map(r=>depends(r)?
        {...r,sources:r.sources.map(redirect),target:redirect(r.target)}:r);
    }
    for(const r of additions) {
      const oldIndex=draft.rels.findIndex(x=>x.id===r.id);
      if(oldIndex<0)rels.push(r);else rels.splice(oldIndex,0,r);
    }
  }
  const problem=validateRelations(props,rels,{guide});
  if(problem)return fail(problem+' 请先核对重标稿的标签和关联关系。');
  if(props.every((p,i)=>p.label===draft.props[i].label) && rels.length===draft.rels.length &&
    rels.every((r,i)=>r===draft.rels[i]))return {version:draft,error:null,dependentCount};
  const version={props,rels};
  // A different identity closure can silently redirect an imported endpoint.
  if(row.field==='relation' && chosen && !indexVersion(version,guide).relations.has(chosen.key))
    return fail('重标稿的同一组会改变所选关系，请先核对同一关系。');
  return {version,error:null,dependentCount};
}

export function draftMatches(version,guide) {
  const index=indexVersion(version,guide);
  return node=>node && (node.sources?index.relations.has(node.key):index.bySpan.get(node.key)?.label===node.label);
}

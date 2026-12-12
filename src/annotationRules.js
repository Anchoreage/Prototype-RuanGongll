// Offsets and displayed p-numbers always refer to the entire, ordered element list.
const propositionLabels = new Set(['SF','GF','SM','GM','SM-C','GM-L','GM-I','GM-U','GM-M','GM-O']);
export const isPropositionLabel = label => propositionLabels.has(label);
const directed = new Set(['S','A','M']);
const unordered = new Set(['J','I']);

export function numbering(props, rels) {
  const map = Object.create(null);
  [...props].sort((a,b) => a.start-b.start || a.end-b.end).forEach((p,i) => {map[p.id] = 'p'+(i+1);});
  rels.forEach((r,i) => {map[r.id] = 'r'+(i+1);});
  return map;
}

// Compute the closure once, independent of relation order. All members, including
// those connected by overlapping I rows, share the last element in text order.
export function identityIndex(props,rels) {
  const order = new Map([...props].sort((a,b) => a.start-b.start || a.end-b.end).map((p,i) => [p.id,i]));
  const representative = new Map();
  function root(id) {
    let parent = id;
    while (representative.has(parent)) parent = representative.get(parent);
    if (id !== parent) representative.set(id,parent);
    return parent;
  }
  for (const r of rels) {
    if (r.type !== 'I' || !Array.isArray(r.sources)) continue;
    const members = r.sources.filter(id => order.has(id)).map(root);
    if (!members.length) continue;
    const last = members.reduce((a,b) => order.get(a) > order.get(b) ? a : b);
    for (const id of members) if (id !== last) representative.set(id,last);
  }
  return {order,root};
}

function canonicalizer(props, rels, graph=rels) {
  const {order,root} = identityIndex(props,rels);
  const byId = new Map(graph.map(r => [r.id,r]));
  const cache = new Map();
  function firstPosition(id, path=new Set()) {
    if (order.has(id)) return order.get(root(id));
    if (cache.has(id)) return cache.get(id);
    const r = byId.get(id);
    if (!r || path.has(id) || !Array.isArray(r.sources)) return Infinity;
    path.add(id);
    let first = Infinity;
    for (const member of r.sources) first = Math.min(first,firstPosition(member,path));
    if (r.target) first = Math.min(first,firstPosition(r.target,path));
    path.delete(id);
    cache.set(id,first);
    return first;
  }
  return r => {
    const normalize = id => r.type === 'I' ? id : root(id);
    const sources = r.sources.map(normalize);
    if (r.type === 'I') sources.sort((a,b) => order.get(a)-order.get(b));
    if (r.type === 'J') sources.sort((a,b) => firstPosition(a)-firstPosition(b) || String(a).localeCompare(String(b)));
    return {...r,sources,target:r.target == null ? null : normalize(r.target)};
  };
}

export function canonicalizeRelation(r, props, rels=[]) {
  return canonicalizer(props,rels)(r);
}

export function canonicalizeRelations(props, rels) {
  return rels.map(canonicalizer(props,rels));
}

// New drafts are displayed by effective endpoint. A frozen historical answer or
// export must continue showing the literal IDs recorded in that version.
export function expressionFormatter(props, rels, {stored=false}={}) {
  const nums = numbering(props,rels);
  const byId = new Map(rels.map(r => [r.id,r]));
  const rendered = new Map();
  const canonical = canonicalizer(props,stored ? [] : rels,rels);
  function render(ref, path) {
    if (rendered.has(ref)) return rendered.get(ref);
    if (path.has(ref)) return '[循环]';
    const r = byId.get(ref);
    if (!r) return nums[ref] || '[已删除]';
    const next = new Set(path).add(ref);
    const {sources,target}=canonical(r);
    const members = sources.map(x => render(x,next));
    if (target) members.push(render(target,next));
    const result = r.type+'('+members.join(', ')+')';
    rendered.set(ref,result);
    return result;
  }
  return id => render(id,new Set());
}

export function expression(id, props, rels, options) {
  return expressionFormatter(props,rels,options)(id);
}

function checkEndpoints(r, prop, rel, legacy=false) {
  if (!r || (!directed.has(r.type) && !unordered.has(r.type))) return '请选择有效的关系类型。';
  if (!Array.isArray(r.sources) || !r.sources.length || r.sources.some(id => !prop.has(id) && !rel.has(id))) return '请选择有效的起点或成员。';
  if (directed.has(r.type) && r.sources.length !== 1) return '有向关系须选择一个起点，多个前提请先建立组合 J。';
  if (directed.has(r.type) && ((!prop.has(r.target) && !rel.has(r.target)) || r.sources.includes(r.target))) return '请选择不同于起点的有效终点。';
  if (unordered.has(r.type) && (r.sources.length < 2 || r.target != null)) return '组合或同一关系至少需要两个成员，且没有终点。';
  if (new Set(r.sources).size !== r.sources.length) return '关系成员不能重复。';
  const refs = r.target == null ? r.sources : [...r.sources,r.target];
  if (refs.some(id => prop.has(id) && !isPropositionLabel(prop.get(id).label))) return '非命题或待定要素不能参与论证关系。';
  if (!legacy && refs.some(id => rel.get(id)?.type === 'I')) return '同一关系建立后，请使用组内最大序号的命题继续标注。';
  if (r.type === 'S' && !prop.has(r.target)) return '支持关系的终点须为命题。';
  if (r.type === 'A' && rel.has(r.target) && !['S','A'].includes(rel.get(r.target).type)) return '反对关系可指向命题、已有支持关系或转折论证中的反对关系。';
  if (r.type === 'I' && r.sources.some(id => !prop.has(id))) return '同一关系只能连接命题。';
  if (r.type === 'M') {
    const source = r.sources[0];
    const target = prop.get(r.target);
    const individual = id => ['SF','SM'].includes(prop.get(id)?.label?.slice(0,2));
    if (!['GM','GF'].includes(target?.label?.slice(0,2))) return '匹配的终点须为一般规范或一般事实判断。';
    if (prop.has(source) && !individual(source)) return '匹配的起点须为个别判断。';
    if (rel.has(source) && (rel.get(source).type !== 'J' || !rel.get(source).sources.every(individual))) return '匹配的组合起点须由个别判断组成。';
  }
  return null;
}

function signature(r) {
  return JSON.stringify([r.type,r.sources,r.target]);
}

export function checkRelation(r, props, rels=[]) {
  if (!r) return '请选择有效的关系类型。';
  // The expression parser assigns a permanent ID only after successful validation.
  let candidate=r;
  if (r.id==null) {
    const ids=new Set([...props,...rels].map(x=>x.id));
    let id='candidate';
    while (ids.has(id)) id+='_';
    candidate={...r,id};
  }
  return validateRelations(props,[...rels,candidate]);
}

export function validateRelations(props, rels, {legacy=false,stored=false}={}) {
  if (!Array.isArray(props) || !Array.isArray(rels)) return '要素与关系列表须为数组。';
  const ids = new Set();
  for (const item of [...props,...rels]) {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id)) return '要素或关系编号无效或重复。';
    ids.add(item.id);
  }
  if (rels.some(r => !Array.isArray(r.sources))) return '关系缺少成员列表。';
  const prop = new Map(props.map(p => [p.id,p]));
  const byId = new Map(rels.map(r => [r.id,r]));
  const done = new Set();
  function cyclic(id, path) {
    if (!byId.has(id) || done.has(id)) return false;
    if (path.has(id)) return true;
    path.add(id);
    const r = byId.get(id);
    if ([...r.sources,r.target].some(ref => cyclic(ref,path))) return true;
    path.delete(id);
    done.add(id);
    return false;
  }
  if (rels.some(r => cyclic(r.id,new Set()))) return '关系包含循环引用。';
  for (const r of rels) {
    const error = checkEndpoints(r,prop,byId,legacy);
    if (error) return error;
  }
  if (legacy) return null;

  // Only read-only snapshots can use the old chronological identity semantics.
  // Never reuse this mode to validate a draft, edit, submission or new standard.
  const normalized = stored && rels.some(r=>r.type==='I')
    ? rels.map((r,i)=>canonicalizer(props,rels.slice(0,i),rels)(r))
    : canonicalizeRelations(props,rels);
  const resolved = new Map(normalized.map(r => [r.id,r]));
  // J and M can make the conclusion one of its own premises after a merge.
  // Keep attacks against a relation distinct from attacks against its target.
  function containsPremise(id,target,visited) {
    if (id===target) return true;
    if (visited.has(id)) return false;
    visited.add(id);
    const r=resolved.get(id);
    if (!r || (r.type!=='J' && r.type!=='M')) return false;
    return r.target===target || r.sources.some(source=>containsPremise(source,target,visited));
  }
  let seen = new Set();
  for (const [index,r] of normalized.entries()) {
    const error = checkEndpoints(r,prop,resolved);
    if (error) return error;
    if (!stored && prop.has(r.target) && containsPremise(r.sources[0],r.target,new Set())) {
      return '关系终点不能同时是其组合或匹配前提中的命题。';
    }
    const key = signature(r);
    if (seen.has(key)) return '这个关系已存在。';
    seen.add(key);
    if (stored && r.type === 'I') {
      const earlier = normalized.slice(0,index+1);
      const canonical = canonicalizer(props,earlier,normalized);
      seen = new Set(earlier.map(existing => signature(canonical(existing))));
    }
  }
  if (!stored) {
    const identities=normalized.filter(r=>r.type==='I');
    // A link already implied by the remaining identity links is redundant.
    // Checking each against the rest also handles a later I that subsumes an
    // earlier one, without making the result depend on insertion order.
    const counts=new Map();
    for (const r of identities) for (const id of r.sources) counts.set(id,(counts.get(id)||0)+1);
    for (const r of identities) {
      if (r.sources.some(id=>counts.get(id)===1)) continue;
      const {root}=identityIndex(props,identities.filter(other=>other!==r));
      if (r.sources.every(id=>root(id)===root(r.sources[0]))) return '这个同一关系已存在于其他同一组中。';
    }
  }
  return null;
}

import {identityIndex,isPropositionLabel,numbering} from './annotationRules.js';

const names={premise:'前提',intermediate:'子结论',conclusion:'结论',opposed:'被反对命题',cycle:'环路待核',undetermined:'未定'};

function baseCodes(entries) {
  const bases=new Map(entries.filter(e=>e.base).map(e=>[e.code,e.base]));
  return code=>{
    const seen=new Set();
    while (bases.has(code) && !seen.has(code)) {
      seen.add(code);code=bases.get(code);
    }
    return code;
  };
}

// Only nodes in a strongly connected component are cyclic. Topological
// leftovers would incorrectly classify every conclusion downstream of a cycle.
function cycleMembers(graph) {
  const seen=new Set(),order=[],cyclic=new Set();
  for (const id of graph.keys()) {
    if (seen.has(id)) continue;
    const stack=[[id,false]];
    while (stack.length) {
      const [current,done]=stack.pop();
      if (done) {order.push(current);continue;}
      if (seen.has(current)) continue;
      seen.add(current);
      stack.push([current,true]);
      for (const next of graph.get(current).out) if (!seen.has(next)) stack.push([next,false]);
    }
  }
  seen.clear();
  for (const id of order.reverse()) {
    if (seen.has(id)) continue;
    const group=new Set([id]);
    for (const member of group) {
      seen.add(member);
      for (const prior of graph.get(member).in) if (!seen.has(prior)) group.add(prior);
    }
    if (group.size>1 || graph.get(id).out.has(id)) for (const member of group) cyclic.add(member);
  }
  return cyclic;
}

// J and M are joint reasons, not inferences into their members. A nested
// supported claim can in turn act as a reason. Never treat an attack's target
// as a premise advanced by the attacking side.
function reasons(sources,relations,root,graph) {
  const result=new Set(),pending=new Set(sources);
  for (const id of pending) {
    const r=relations.get(id);
    if (!r) {
      const key=root(id);
      if (graph.has(key)) result.add(key);
    } else if (r.type==='S') pending.add(r.target);
    else if (['M','J','I','A'].includes(r.type)) {
      for (const member of r.sources) pending.add(member);
      if (r.type==='M') pending.add(r.target);
    }
  }
  return result;
}

function classify(node,cyclic) {
  if (cyclic) return 'cycle';
  if (node.supportedBy.length) return node.asReason.length ? 'intermediate' : 'conclusion';
  if (node.asReason.length) return 'premise';
  return node.opposedBy.length ? 'opposed' : 'undetermined';
}

// These roles describe the recorded argument structure. No role is a user
// annotation, and an attack alone does not establish the targeted claim.
export function deriveArgumentRoles({props,rels},guide) {
  const kind=baseCodes(guide?.relations || []);
  const label=baseCodes([...(guide?.tags || []),...(guide?.subtypes || [])]);
  const normalized=rels.map(r=>({...r,type:kind(r.type)}));
  const relations=new Map(normalized.map(r=>[r.id,r]));
  const {root}=identityIndex(props,normalized);
  const propositions=props.filter(p=>isPropositionLabel(label(p.label))).sort((a,b)=>a.start-b.start);
  const graph=new Map();
  for (const p of propositions) graph.set(root(p.id),{
    in:new Set(),out:new Set(),asReason:[],supportedBy:[],opposedBy:[]
  });
  for (const r of normalized) {
    if (r.type!=='S' && r.type!=='A') continue;
    const target=root(r.target);
    const destination=graph.get(target);
    if (destination) (r.type==='S' ? destination.supportedBy : destination.opposedBy).push(r.id);
    for (const id of reasons(r.sources,relations,root,graph)) {
      const node=graph.get(id);
      node.asReason.push(r.id);
      // An attack on a relation does not attack either of its propositions.
      if (destination) {node.out.add(target);destination.in.add(id);}
    }
  }
  const cycles=cycleMembers(graph);
  const numbers=numbering(props,rels);
  return propositions.map(({id})=>{
    const representativeId=root(id),node=graph.get(representativeId);
    const code=classify(node,cycles.has(representativeId));
    return {id,number:numbers[id],representativeId,code,role:names[code],
      asReason:node.asReason,supportedBy:node.supportedBy,opposedBy:node.opposedBy};
  });
}

export function roleEvidence(row,numbers) {
  const parts=[];
  if (row.id!==row.representativeId) parts.push('与 '+numbers[row.representativeId]+' 同一');
  for (const [ids,meaning] of [[row.supportedBy,'受到支持'],[row.opposedBy,'受到反对'],[row.asReason,'作为理由']]) {
    if (ids.length) parts.push(meaning+' '+ids.map(id=>numbers[id]).join('、'));
  }
  return parts.join(' · ') || '尚无支持或反对关系';
}

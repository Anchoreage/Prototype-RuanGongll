import {withoutDependents} from './textEdits.js';
import {canonicalizeRelation, canonicalizeRelations, identityIndex, expressionFormatter, isPropositionLabel, labelBase, numbering, relationBase, validateRelations} from './annotationRules.js';
import {validCaseNodeId} from './caseReference.js';

// The edit projection exposes every semantic object, even if the publication
// diagram combines two objects (e.g. a J and M) or omits an isolated premise.
export function graphEditorNodes(props,rels,guide,{stored=false}={}) {
  const numbers=numbering(props,rels);
  const format=expressionFormatter(props,rels,{guide,stored});
  const propositions=[...props].sort((a,b)=>a.start-b.start || a.end-b.end)
    .filter(p=>isPropositionLabel(p.label,guide))
    .map(p=>({id:p.id,kind:'prop',number:numbers[p.id],label:p.label,base:labelBase(p.label,guide),start:p.start,end:p.end,members:[p.id]}));
  const relations=(stored?rels:canonicalizeRelations(props,rels,guide)).map(r=>({
    id:r.id,kind:'relation',number:numbers[r.id],label:format(r.id),type:r.type,base:relationBase(r.type,guide),
    sources:[...r.sources],target:r.target ?? null,members:r.target==null ? [...r.sources] : [...r.sources,r.target]
  }));
  return [...propositions,...relations];
}

// Expand a nested relation once per node, preserving the order of its ends.
// Use the same set of original passages in the reader and the tool pane.
export function relatedPropositions(byId,id){
  const seen=new Set(),props=[];
  function visit(key){
    const node=byId.get(key);
    if(!node || seen.has(key))return;
    seen.add(key);
    if(node.kind==='prop')props.push(node);
    else node.members.forEach(visit);
  }
  visit(id);
  return props;
}

export function editGraphRelation(props,rels,candidate,guide) {
  if (!candidate || !validCaseNodeId(candidate.id)) return {error:'请提供有效的关系 ID。',rels};
  const {id,type,sources,target}=candidate;
  // Only semantic fields enter an annotation. Screen positions and handles belong to the view.
  const edited={id,type,sources:Array.isArray(sources)?[...sources]:sources,target:target??null};
  const index=rels.findIndex(r=>r.id===id);
  const next=[...rels];
  if (index===-1) next.push(edited);
  else next[index]=edited;
  const error=validateRelations(props,next,{guide});
  if (error) return {error,rels};
  // Resolve a newly chosen endpoint against the current identity groups. Keep
  // older draft references intact so splitting a group restores their meaning.
  const normalized=canonicalizeRelation(edited,props,next,guide);
  const previous=rels[index];
  if(previous && relationBase(edited.type,guide)!=='I' && relationBase(previous.type,guide)!=='I'){
    // A reconnect must not silently rebind the untouched end to today's
    // representative. Keep original references for unchanged group members too.
    const {root}=identityIndex(props,next,guide);
    const retained=new Map(previous.sources.map(key=>[root(key),key]));
    normalized.sources=normalized.sources.map(key=>retained.get(key)??key);
    if(previous.target && root(previous.target)===normalized.target)normalized.target=previous.target;
  }
  next[index===-1 ? next.length-1 : index]=normalized;
  return {error:null,rels:next};
}

export function removeGraphRelation(props,rels,id,guide) {
  if (!rels.some(r=>r.id===id)) return {error:'要删除的关系不存在。',rels};
  const dependent=rels.find(r=>r.sources.includes(id)||r.target===id);
  if (dependent) {
    const nums=numbering(props,rels);
    return {error:nums[dependent.id]+' 仍引用 '+nums[id]+'，请先调整或移除该关系。',rels};
  }
  const next=rels.filter(r=>r.id!==id);
  const error=validateRelations(props,next,{guide});
  return error ? {error,rels} : {error:null,rels:next};
}

// A candidate has two ordered endpoints until a concrete guide code is chosen.
// With a group we can preserve the entire set, but never silently drop members.
export function connectionCandidate(id,type,endpoints,guide){
  const group=['J','I'].includes(relationBase(type,guide));
  return {id,type,sources:group?endpoints:endpoints.slice(0,-1),target:group?null:endpoints.at(-1)};
}

export function pendingConnection(current,from,to){
  const start=from ?? current.from;
  if(!to)return {step:'idle'};
  if(!start)return {step:'target',from:to};
  return start===to?{step:'idle'}:{step:'choose',from:start,to};
}

export function toggleMember(members,id){
  return members.includes(id)?members.filter(x=>x!==id):[...members,id];
}

// Include changes to effective endpoints even if no row directly references I.
// A display number can change after deletion, so compare and report stable IDs.
export function changedEndpoints(props,before,after,guide){
  const old=new Map(canonicalizeRelations(props,before,guide).map(r=>[r.id,r]));
  const changes=[];
  for(const row of canonicalizeRelations(props,after,guide)){
    const prior=old.get(row.id);
    if(!prior || relationBase(row.type,guide)==='I')continue;
    if(prior.target!==row.target || prior.sources.some((s,i)=>s!==row.sources[i])){
      changes.push({id:row.id,before:prior,after:row});
    }
  }
  return changes;
}

export function planRelationRemoval(props,rels,id,guide){
  if(!rels.some(r=>r.id===id))return {error:'要删除的关系不存在。'};
  const remaining=withoutDependents(rels,[id]);
  const kept=new Set(remaining.map(r=>r.id));
  const dependents=rels.filter(r=>r.id!==id && !kept.has(r.id)).map(r=>r.id);
  const changes=changedEndpoints(props,rels,remaining,guide);
  return {rels:remaining,dependents,changes,error:validateRelations(props,remaining,{guide})};
}

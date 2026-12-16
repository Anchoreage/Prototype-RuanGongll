import {canonicalizeRelation, canonicalizeRelations, expressionFormatter, isPropositionLabel, labelBase, numbering, relationBase, validateRelations} from './annotationRules.js';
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
  next[index===-1 ? next.length-1 : index]=canonicalizeRelation(edited,props,next,guide);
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

import {useMemo,useState} from 'react';
import {relationBase,relationOptions} from './annotationRules.js';

// One creation type per editor. Opening a pane is navigation, not a type
// change. Keep unfinished form choices by type while the editor is mounted.
export function useRelationDraft(guide,props,rels) {
  const [selected,setSelected]=useState('S');
  const [drafts,setDrafts]=useState(new Map());
  const [error,setError]=useState('');
  const relation=guide.relations.find(r=>r.code===selected) || guide.relations[0];
  const type=relation?.code;
  const base=relationBase(type,guide);
  const grouped=base==='J'||base==='I';
  const draft=drafts.get(type);
  const first=draft?.sources[0];
  const {sources:options,targets}=useMemo(()=>relationOptions(type,props,rels,guide,first),
    [type,props,rels,guide,first]);
  // Recheck cached choices against edits, deletions and identity merges.
  const available=new Set(options.map(n=>n.id));
  const sources=draft?.sources.filter(id=>available.has(id)) || [];
  const target=targets.some(n=>n.id===draft?.target)?draft.target:'';
  function selectType(code){setSelected(code);setError('');}
  function update(next){
    setDrafts(previous=>new Map(previous).set(type,next));
    setError('');
  }
  function pickSource(id,checked){
    if(!grouped)update({sources:id?[id]:[],target:''});
    else update({sources:checked?[...sources,id]:sources.filter(x=>x!==id),target:''});
  }
  function pickTarget(id){update({sources,target:id});}
  function clear(){update({sources:[],target:''});}
  const ready=grouped?sources.length>=2:!!(sources.length && target);
  return {type,relation,base,grouped,options,targets,sources,target,ready,
    selectType,pickSource,pickTarget,clear,error,setError};
}

import {useMemo,useState} from 'react';
import {checkRelation,identityIndex,relationBase} from './annotationRules.js';
import {changedEndpoints,connectionCandidate,editGraphRelation,graphEditorNodes,pendingConnection,planRelationRemoval,toggleMember} from './graphEditing.js';
import {makeId} from './makeId.js';

const idle={step:'idle'};
const grouped=base=>base==='J'||base==='I';

// The list and canvas dispatch to one operation, scoped to one draft snapshot.
// Every mutation crosses the same onChange boundary once, after full validation.
export function useRelationDraft(guide,props,rels,{onChange,onFocus,readOnly=false,record}){
  const [tool,setTool]=useState('create');
  const [saved,setSaved]=useState(null);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const nodes=useMemo(()=>graphEditorNodes(props,rels,guide,{stored:readOnly}),[props,rels,guide,readOnly]);
  const byId=useMemo(()=>new Map(nodes.map(n=>[n.id,n])),[nodes]);
  const name=id=>byId.get(id)?.number;
  const identities=useMemo(()=>identityIndex(props,rels,guide),[props,rels,guide]);
  // A same-draft save returns fresh JSON for the pinned guide. Only a change
  // to its version or the rules that govern endpoints invalidates a preview.
  const rules=useMemo(()=>JSON.stringify([guide?.version,...[guide?.tags,guide?.subtypes,guide?.relations]
    .map(rows=>rows?.map(({code,parent,base})=>[code,parent,base]))]),[guide]);
  // Never allow an old confirmation to delete newly added dependents.
  const stale=saved && (saved.rels!==rels || saved.props!==props || saved.rules!==rules || saved.record!==record || readOnly);
  if(stale){setSaved(null);setError('');}
  const op=stale?idle:saved?.op??idle;
  const {step,id,from,to}=op;
  const current=rels.find(r=>r.id===id);
  const isGroup=current && grouped(relationBase(current.type,guide));
  const pending=!['idle','view'].includes(step);
  function ready(){
    if(pending)setError('请先完成或取消正在编辑的关系。');
    return !pending;
  }
  function move(next=idle,snapshot=rels){
    setSaved(next.step==='idle'?null:{op:next,props,rels:snapshot,rules,record});
    setError('');setNotice('');
  }
  function reset(next='create'){
    setTool(next);
    move();
  }
  function inspect(key){
    onFocus(key);
    if(readOnly || byId.get(key)?.kind!=='relation')return;
    setTool('edit');
    move({step:'view',id:key});
  }
  function cancel(){
    if(current && step!=='view')inspect(id);
    else {move();onFocus(null);}
  }
  function apply(result,key,message,next=idle){
    if(readOnly)return;
    if(result.error){setError(result.error);return;}
    // Bind continued edits to the exact snapshot given to the parent. An
    // undo, external replacement or record change still invalidates it.
    move(next,result.rels);
    if(next.step==='view')setTool('edit');
    else if(!result.rels.length)setTool('create');
    setNotice(message);
    onChange(result.rels,key);
  }
  function save(candidate){
    if(readOnly)return;
    const result=editGraphRelation(props,rels,candidate,guide);
    const existing=rels.find(r=>r.id===candidate.id);
    if(!result.error && existing){
      const next=result.rels.find(r=>r.id===existing.id);
      if(next.type===existing.type && next.target===existing.target &&
        next.sources.length===existing.sources.length && next.sources.every((x,i)=>x===existing.sources[i])){
        inspect(existing.id);
        return;
      }
    }
    apply(result,candidate.id,existing?name(candidate.id)+' 已修改':'已建立 r'+result.rels.length,
      existing?{step:'view',id:candidate.id}:idle);
  }
  const choices=useMemo(()=>{
    if(step!=='choose' && step!=='type')return [];
    const endpoints=step==='choose'?[from,to]:isGroup?current.sources:[current.sources[0],current.target];
    return guide.relations.map(r=>{
      const base=relationBase(r.code,guide);
      const group=grouped(base);
      const candidate=connectionCandidate(id,r.code,endpoints,guide);
      const pickDirection=isGroup&&!group && endpoints.length===2;
      const validate=row=>current?editGraphRelation(props,rels,row,guide).error:checkRelation(row,props,rels,guide);
      let reason=validate(candidate);
      if(pickDirection && reason)reason=validate(connectionCandidate(id,r.code,[...endpoints].reverse(),guide));
      const endpointsShown=base==='I'?endpoints:endpoints.map(key=>identities.root(key));
      return {...r,group,reason,pickDirection,candidate,endpointsShown};
    });
  },[step,from,to,id,current,isGroup,props,rels,guide,identities]);
  function choose(item){
    if(item.reason || readOnly)return;
    if(item.pickDirection){move({step:'direction',id,type:item.code});return;}
    save({...item.candidate,id:item.candidate.id??makeId()});
  }
  function reconnect(part,key){
    if(!current || (part!=='source' && part!=='target'))return;
    const displayed=byId.get(id);
    if(key===(part==='source'?displayed.sources[0]:displayed.target)){inspect(id);return;}
    const candidate=part==='source'?{...current,sources:[key]}:{...current,target:key};
    move({step:'view',id});
    save(candidate);
  }
  function connect(a,b,locate=true){
    if(readOnly)return;
    if(a===b || !b){cancel();return;}
    if([a,b].some(key=>byId.get(key)?.base==='I')){
      setError('请使用同一组中的命题。');
      return;
    }
    const next=pendingConnection(op,a,b);
    move(next);
    if(locate)onFocus(next.step==='idle'?null:b);
  }
  function pick(key){
    if(readOnly || tool==='layout'){onFocus(key);return;}
    if(step==='members'){
      if(key===id || byId.get(key)?.base==='I' || (byId.get(id)?.base==='I' && byId.get(key)?.kind!=='prop')){
        setError('该节点不能作为本组成员。');return;
      }
      move({...op,members:toggleMember(op.members,key)});
    }else if(step==='reconnect')reconnect(op.part,key);
    else if(tool==='create')connect(null,key);
    else if(step==='view' || step==='idle'){
      if(byId.get(key)?.kind==='relation')inspect(key);
      else {move();onFocus(key);}
    }
  }
  function remove(key){
    if(readOnly)return;
    const plan=planRelationRemoval(props,rels,key,guide);
    if(plan.error){setError(plan.error);return;}
    if(plan.dependents.length || plan.changes.length){
      setTool('edit');onFocus(key);
      move({step:'remove',id:key,plan});
    }else apply(plan,null,name(key)+' 已删除');
  }
  function confirmRemoval(){
    if(step==='remove')apply(planRelationRemoval(props,rels,id,guide),null,'已删除 '+(op.plan.dependents.length+1)+' 条关系');
  }
  const membership=useMemo(()=>{
    if(step!=='members')return null;
    const candidate={...current,sources:op.members};
    const result=editGraphRelation(props,rels,candidate,guide);
    const unchanged=current.sources.length===op.members.length && current.sources.every(x=>op.members.includes(x));
    return {candidate,unchanged,error:result.error,changes:result.error||relationBase(current.type,guide)!=='I'?[]:changedEndpoints(props,rels,result.rels,guide)};
  },[current,op,step,guide,props,rels]);
  return {nodes,byId,name,op,current,isGroup,tool,choices,membership,pending,ready,readOnly,notice,error,
    reset,move,cancel,inspect,pick,connect,reconnect,choose,save,remove,confirmRemoval,locate:onFocus};
}

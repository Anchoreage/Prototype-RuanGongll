import React,{useLayoutEffect,useRef,useState} from 'react';
import {Tool} from './GraphTools';

function Impact({changes,name}){
  const endpoints=r=>[...r.sources,...(r.target?[r.target]:[])].map(name).join(' · ');
  return changes.map(({id,before,after})=><span key={id}>
    {name(id)}　{endpoints(before)} → {endpoints(after)}
  </span>);
}

function TypeOptions({draft}){
  const [reason,setReason]=useState('');
  const legal=draft.choices.some(item=>!item.reason);
  return <>
    {draft.choices.map(item=><Tool key={item.code} className="ge-button relation-type" data-relation-type={item.code}
      aria-disabled={!!item.reason} title={item.reason||item.description}
      aria-description={item.reason||item.description}
      onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))setReason(item.reason);}}
      onBlur={()=>setReason('')} onClick={()=>item.reason?setReason(item.reason):draft.choose(item)}>
      <b>{item.code}</b> {item.name}
    </Tool>)}
    {(reason || !legal) && <span className="graph-editor-error" role="alert">{reason||'这两个端点没有可用关系，请更换终点。'}</span>}
  </>;
}

export function RelationControls({draft}){
  const {op,current,isGroup,choices,membership,name,move,cancel,save,remove,pick,error}=draft;
  const {step,id,part,members,plan}=op;
  const controls=useRef(null);
  useLayoutEffect(()=>{
    const el=controls.current;
    if(!el.clientWidth)return;
    el.scrollTop=0;
    if(step==='remove')el.querySelector('[data-tool=close]')?.focus({preventScroll:true});
    if(step==='type' && document.activeElement?.matches(':focus-visible')){
      el.querySelector('[data-relation-type][aria-disabled=false]')?.focus({preventScroll:true});
    }
  },[step]);
  return <div className="ge-selection" ref={controls} data-step={step} role="group" aria-label="当前关系操作"
    onKeyDown={e=>{if(e.key==='Escape' && !e.nativeEvent.isComposing){e.preventDefault();cancel();}}}>
    {current && <strong>{name(id)} · {current.type}</strong>}
    {step==='type' && !!choices.length && <TypeOptions draft={draft}/>}
    {step==='direction' && current.sources.map((key,i)=><Tool key={key}
      onClick={()=>save({id,type:op.type,sources:[key],target:current.sources[1-i]})}>
      {name(key)} → {name(current.sources[1-i])}
    </Tool>)}
    {step==='view' && <>
      {isGroup?<Tool onClick={()=>move({step:'members',id,members:current.sources})}>编辑成员</Tool>:<>
        <Tool onClick={()=>move({step:'reconnect',id,part:'source'})}>换起点</Tool>
        <Tool onClick={()=>move({step:'reconnect',id,part:'target'})}>换终点</Tool>
        <Tool onClick={()=>save({...current,sources:[current.target],target:current.sources[0]})}>交换方向</Tool>
      </>}
      <Tool onClick={()=>move({step:'type',id})}>改类型</Tool>
      <Tool icon="remove" label={isGroup?'解散关系':'移除选中的关系'} onClick={()=>remove(id)}>{isGroup?'解散':''}</Tool>
    </>}
    {step==='reconnect' && <span>{part==='source'?'选择新起点':'选择新终点'}</span>}
    {step==='members' && <>
      {members.map(key=><Tool key={key} label={'从 '+name(id)+' 移出 '+name(key)} aria-pressed="true"
        onClick={()=>pick(key)}>{name(key)} ×</Tool>)}
      <Tool icon="check" disabled={!!membership.error || membership.unchanged} onClick={()=>save(membership.candidate)}>完成</Tool>
      <Impact changes={membership.changes} name={name}/>
      {membership.error && <span className="graph-editor-error" role="alert">{membership.error}</span>}
    </>}
    {step==='remove' && <>
      {plan.dependents.length>0 && <>被引用于 {plan.dependents.map(key=>
        <Tool key={key} label={'定位引用 '+name(key)} onClick={()=>draft.locate(key)}>{name(key)}</Tool>)}</>}
      <Impact changes={plan.changes} name={name}/>
      <Tool icon="remove" onClick={draft.confirmRemoval}>{plan.dependents.length?'连同引用删除 '+(1+plan.dependents.length)+' 条':'确认解散'}</Tool>
    </>}
    {error && <span className="graph-editor-error" role="alert">{error}</span>}
    <Tool icon="close" label="取消图上操作" onClick={cancel}>{step==='remove'?'取消':''}</Tool>
  </div>;
}

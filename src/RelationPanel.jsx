import React,{useLayoutEffect,useRef,useState} from 'react';
import {Tool} from './GraphTools';

function Impact({changes,name}){
  const endpoints=r=>[...r.sources,...(r.target?[r.target]:[])].map(name).join(' · ');
  return changes.map(({id,before,after})=><span key={id}>
    {name(id)}　{endpoints(before)} → {endpoints(after)}
  </span>);
}

function TypeOptions({draft,onPreview}){
  const [reason,setReason]=useState('');
  const legal=draft.choices.some(item=>!item.reason);
  return <>
    {draft.choices.map(item=><Tool key={item.code} className="ge-button relation-type" data-relation-type={item.code}
      aria-disabled={!!item.reason} title={item.reason||item.description}
      aria-description={item.reason||item.description}
      onPointerEnter={()=>onPreview?.(item.code)} onPointerLeave={()=>onPreview?.(null)}
      onFocus={e=>{if(e.currentTarget.matches(':focus-visible')){setReason(item.reason);onPreview?.(item.code);}}}
      onBlur={()=>{setReason('');onPreview?.(null);}} onClick={()=>item.reason?setReason(item.reason):draft.choose(item)}>
      <b>{item.code}</b> {item.name}
    </Tool>)}
    {(reason || !legal) && <span className="graph-editor-error" role="alert">{reason||'这两个端点没有可用关系，请更换终点。'}</span>}
  </>;
}

export function RelationControls({draft,children,traceControl,preview,onPreview}){
  const {op,current,isGroup,choices,membership,name,move,cancel,save,remove,pick,error}=draft;
  const {step,id,part,from,to,members,plan}=op;
  const controls=useRef(null);
  const pair=preview?.endpointsShown || [from,to];
  useLayoutEffect(()=>{
    const el=controls.current;
    if(!el.clientWidth)return;
    el.scrollTop=0;
    if(step==='remove')el.querySelector('[data-tool=close]')?.focus({preventScroll:true});
    if((step==='choose'||step==='type') && document.activeElement?.matches(':focus-visible')){
      el.querySelector('[data-relation-type][aria-disabled=false]')?.focus({preventScroll:true});
    }
  },[step]);
  return <div className="ge-selection" ref={controls} data-step={step} role="group" aria-label="当前关系操作"
    onKeyDown={e=>{if(e.key==='Escape' && !e.nativeEvent.isComposing){e.preventDefault();cancel();}}}>
    {step==='idle' && children}
    {step==='target' && <strong>{name(from)} → …</strong>}
    {step==='choose' && <strong>{pair.map(name).join(preview?.group?' + ':' → ')}</strong>}
    {current && <strong>{name(id)} · {current.type}</strong>}
    {(step==='choose'||step==='type') && !!choices.length && <TypeOptions key={from+':'+to} draft={draft} onPreview={onPreview}/>}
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
      {traceControl}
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
    {(step!=='idle' || error) && <Tool icon="close" label="取消图上操作" onClick={cancel}>{step==='remove'?'取消':''}</Tool>}
    <span className="ge-sr" role="status">{draft.notice || (step==='target'?'已选起点 '+name(from):step==='choose'?'请选择关系类型':'')}</span>
  </div>;
}

export default function RelationPanel({draft,text,focusId,selected}){
  const {nodes,op,tool,readOnly,pending}=draft;
  const relations=nodes.filter(n=>n.kind==='relation');
  const [query,setQuery]=useState('');
  const label=n=>n.kind==='prop'?n.label+' · '+text.slice(n.start,n.end):n.label;
  const filtered=nodes.filter(n=>n.base!=='I' && (n.number+' '+label(n)).toLowerCase().includes(query.trim().toLowerCase()));
  const action=op.step==='members'?'切换成员':op.step==='reconnect'?'替换端点':op.from?'作为终点':'作为起点';
  return <>
    <ul className="case-list version-relations">
      {relations.map(n=><li key={n.id} aria-current={focusId===n.id||undefined} ref={focusId===n.id?selected:null}>
        <button type="button" className="unit-locate" onClick={()=>draft.locate(n.id)}>
          <b>{n.number}</b><code>{n.label}</code>
        </button>
        {!readOnly && focusId===n.id && !pending && <Tool label={'编辑关系 '+n.number} icon="select" onClick={()=>draft.inspect(n.id)}>编辑</Tool>}
      </li>)}
      {!relations.length && <li className="ge-quiet">尚未建立关系</li>}
    </ul>
    {!readOnly && <>
      <div className="relation-panel-controls"><RelationControls draft={draft}/></div>
      <details className="version-form">
        <summary>从列表连线</summary>
        <input type="search" placeholder="编号、标签或原文" aria-label="筛选端点" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className="relation-endpoints">
          {filtered.map(n=><button type="button" key={n.id} aria-label={n.number+' '+action}
            aria-pressed={op.members?.includes(n.id) || op.from===n.id || op.to===n.id}
            disabled={pending && !['members','reconnect','target','choose'].includes(op.step)}
            onClick={()=>{
              if(op.step==='members'||op.step==='reconnect')draft.pick(n.id);
              else {if(tool!=='create')draft.reset();draft.connect(null,n.id,false);}
            }}>
            <b>{n.number}</b> {label(n)}
          </button>)}
        </div>
      </details>
    </>}
  </>;
}

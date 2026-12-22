import React from 'react';
import {previewEdit,stepBoundary} from './editSession';
import './boundaryControls.css';

export default function BoundaryControls({session,target,range,onRange,onApply,onCancel}){
  const {text,props,rels=[]}=session;
  const index=props.indexOf(target);
  const preview=previewEdit(session,{kind:'adjust',target,range});
  const changed=range.start!==target.start || range.end!==target.end;
  const refs=rels.flatMap((r,i)=>r.target===target.id||r.sources.includes(target.id)?['r'+(i+1)]:[]);
  function controls(edge,name){
    return <span>{name}{[-1,1].map(delta=>{
      const next=stepBoundary(text,range,edge,delta);
      const label=name+(delta<0?'左':'右')+'移一字';
      return <button type="button" key={delta} className="button" aria-label={label} title={label}
        disabled={next===range} onClick={()=>onRange(next)}>{delta<0?'←':'→'}</button>;
    })}</span>;
  }
  return <section className="boundary-editor" aria-label="修改片段范围" onKeyDown={e=>{
    if(e.key==='Escape'){e.preventDefault();onCancel();}
  }}>
    <strong>调整 p{index+1} · 重新拖选或微调首尾</strong>
    <div className="boundary-diff">
      <div>原文　{text.slice(target.start,target.end)}</div>
      <div aria-live="polite">调整　<mark>{text.slice(range.start,range.end)}</mark></div>
      {!!refs.length && <div>保留引用　{refs.join('、')}</div>}
    </div>
    <div className="boundary-shift">{controls('start','起点')}{controls('end','终点')}</div>
    {preview.error && <p className="case-error" role="alert">{preview.error}</p>}
    <div className="boundary-actions">
      <button type="button" className="button" onClick={onCancel}>取消调整</button>
      <button type="button" className="button primary" disabled={!changed || !!preview.error}
        onClick={()=>onApply(preview.after,range.start)}>确认调整</button>
    </div>
  </section>;
}

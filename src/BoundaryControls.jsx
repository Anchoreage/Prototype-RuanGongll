import React,{useEffect,useRef} from 'react';
import Dialog from './Dialog';
import {previewEdit,stepBoundary} from './editSession';
import {punctuationSteps} from './cutSelection';
import './boundaryControls.css';

export default function BoundaryControls({session,target,range,onRange,onApply,onCancel,modal=false,extra=null}){
  const {text,props,rels=[]}=session;
  const index=props.indexOf(target);
  const preview=previewEdit(session,{kind:'adjust',target,range});
  const changed=range.start!==target.start || range.end!==target.end;
  const canApply=changed && !!preview.after;
  const refs=rels.flatMap((r,i)=>r.target===target.id||r.sources.includes(target.id)?['r'+(i+1)]:[]);
  const editor=useRef(null);
  const limit=props.reduce((end,p)=>p!==target && p.end>range.start?Math.min(end,p.start):end,text.length);
  const {expand,shrink}=punctuationSteps(text,range,limit);
  useEffect(()=>{
    editor.current?.focus({preventScroll:true});
  },[]);
  function apply(){
    if(canApply)onApply(preview.after,range.start);
  }
  function key(e){
    if(e.defaultPrevented || e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey)return;
    if(e.key==='Escape'){e.preventDefault();onCancel();return;}
    if(e.target.closest('button,textarea,input,select') || e.target.isContentEditable)return;
    if(e.key==='Enter' && !e.shiftKey){
      if(canApply && !e.repeat){e.preventDefault();apply();}
      return;
    }
    if(e.key!=='ArrowLeft' && e.key!=='ArrowRight')return;
    e.preventDefault();
    const next=stepBoundary(text,range,e.shiftKey?'start':'end',e.key==='ArrowLeft'?-1:1);
    if(next!==range)onRange(next);
  }
  function controls(edge,name){
    return <span>{name}{[-1,1].map(delta=>{
      const next=stepBoundary(text,range,edge,delta);
      const label=name+(delta<0?'左':'右')+'移一字';
      return <button type="button" key={delta} className="button" aria-label={label} title={label}
        disabled={next===range} onClick={()=>onRange(next)}>{delta<0?'←':'→'}</button>;
    })}</span>;
  }
  const content=<section ref={editor} tabIndex={0} className="boundary-editor" aria-label="修改片段范围" onKeyDown={key}>
    <strong>调整 p{index+1} · 微调首尾范围</strong>
    {modal && <div className="boundary-context" aria-label="原文上下文">
      {text.slice(0,range.start)}<mark>{text.slice(range.start,range.end)}</mark>{text.slice(range.end)}
    </div>}
    <div className="boundary-diff">
      <div>原文　{text.slice(target.start,target.end)}</div>
      <div aria-live="polite">调整　<mark>{text.slice(range.start,range.end)}</mark></div>
      {!!refs.length && <div>保留引用　{refs.join('、')}</div>}
    </div>
    <div className="boundary-shift">{controls('start','起点')}{controls('end','终点')}
      <span>
        <button type="button" className="button" disabled={!shrink} onClick={()=>onRange(shrink)} title="终点移至上一处标点">缩至标点</button>
        <button type="button" className="button" disabled={!expand} onClick={()=>onRange(expand)} title="终点移至下一处标点">扩至标点</button>
      </span>
    </div>
    {extra}
    <small>← → 移动终点，按住 Shift 移动起点，Enter 确认调整</small>
    {preview.error && <p className="case-error" role="alert">{preview.error}</p>}
    <div className="boundary-actions">
      <button type="button" className="button" onClick={onCancel}>取消调整</button>
      <button type="button" className="button primary" disabled={!canApply} onClick={apply}>确认调整</button>
    </div>
  </section>;
  return modal ? <Dialog className="cut-boundary" title="调整边界" onClose={onCancel}>{content}</Dialog> : content;
}

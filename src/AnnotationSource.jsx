import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Runs,useMarkCaptions} from './MarkedText';
import {useReadingSource,SourceActionsSlot} from './CaseControls';
import {labelBase} from './annotationRules';
import {cutGaps} from './textEdits';
import {surfaceRange} from './textPointer';
import MarkStrength from './MarkStrength';
import Icon from './Icon';
import './annotationSource.css';

export function showRange(el,range){
  const rect=range?.getClientRects()[0];
  if(!rect || !el.clientHeight)return;
  const bounds=el.getBoundingClientRect();
  if(rect.top<bounds.top+14 || rect.bottom>bounds.bottom-5)
    el.scrollTop+=rect.top-bounds.top-el.clientHeight*.27;
}

// Store the two positions independently. Jump only after a new selection,
// never just because the user has switched views.
export function useReadingView(ref,{text,spans,focusId,related}){
  const [open,setOpen]=useState(false);
  const positions=useRef({});
  const request=useRef(null);
  const [gap,setGap]=useState(null);
  const gaps=useMemo(()=>cutGaps(text,spans),[text,spans]);
  const expanded=open && !!spans.length;
  useMarkCaptions(ref,spans,expanded);
  function toggle(next=!expanded){
    if(next===expanded)return;
    positions.current[expanded]={top:ref.current.scrollTop,id:focusId};
    request.current=positions.current[next]||{top:0,id:null};
    setOpen(next);
  }
  function locate(){
    const next=gaps[(gaps.findIndex(g=>g.start===gap?.start)+1)%gaps.length];
    toggle(false);
    setGap({...next});
  }
  useLayoutEffect(()=>{
    if(!spans.length)setOpen(false);
    setGap(null);
  },[spans]);
  useLayoutEffect(()=>{
    const el=ref.current;
    const restore=request.current;
    request.current=null;
    if(restore)el.scrollTop=restore.top;
    if(restore && restore.id===focusId)return;
    const mark=el.querySelector('[aria-current=true],[data-related]');
    if(!mark)return;
    function reveal(){
      if(!el.clientHeight)return;
      const row=mark.getBoundingClientRect(),box=el.getBoundingClientRect();
      if(row.top<box.top || row.bottom>box.bottom)el.scrollTop+=row.top-box.top-12;
    }
    reveal();
    const observer=new ResizeObserver(reveal);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[ref,focusId,related,expanded]);
  useLayoutEffect(()=>{
    const el=ref.current;
    if(!gap || expanded)return;
    const range=surfaceRange(el,gap.start,gap.end);
    showRange(el,range);
    if(!range || !CSS.highlights)return;
    CSS.highlights.set('reading-gap',new Highlight(range));
    const timer=setTimeout(()=>CSS.highlights.delete('reading-gap'),2200);
    return ()=>{clearTimeout(timer);CSS.highlights.delete('reading-gap');};
  },[ref,expanded,gap]);
  // A fresh edit animates only its cue, never the previous label's colors.
  const previous=useRef(spans);
  useLayoutEffect(()=>{
    const before=new Map(previous.current.map(p=>[p.id,p]));
    previous.current=spans;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const elements=ref.current.querySelectorAll('[data-number]');
    const animations=[];
    for(const el of elements){
      const item=spans[Number(el.dataset.number.slice(1))-1];
      if(!item)continue;
      const old=before.get(item.id);
      const paint=el.querySelector('.line-paint')||el;
      if(!old || old.start!==item.start || old.end!==item.end){
        animations.push(paint.animate([{boxShadow:'inset 0 -4px #5383cf'},{boxShadow:'inset 0 -1px transparent'}],{duration:350}));
      }else if(item.label && old.label!==item.label){
        animations.push(paint.animate([{boxShadow:'inset 0 0 0 2px #ffffffa8'},{boxShadow:'inset 0 0 0 0 transparent'}],{duration:280}));
      }
    }
    return ()=>animations.forEach(a=>a.cancel());
  },[spans,ref,expanded]);
  return {expanded,toggle,locate,gaps};
}

export function ReadingTools({spans,view,brush,toggles,showMarked=!!toggles,children,onLocate,onToggle,disabled}){
  const {expanded,gaps}=view;
  const total=spans.length,marked=spans.filter(p=>p.label).length;
  return <div className="reader-tools">
    <div className="reader-modes">
      {children}
      <button type="button" disabled={!brush.enabled || disabled} aria-label="格式刷" aria-pressed={!!brush.active}
        title={brush.active?'停用当前工具 (Esc)':'连续刷标'} onClick={brush.active?brush.stop:brush.start}>
        <Icon name="roller" size={16}/>{brush.active?brush.caption:'格式刷'}
      </button>
      <MarkStrength/>
      <button type="button" className="fold-lines" disabled={!total || disabled} aria-expanded={expanded}
        onClick={()=>{onToggle?.();view.toggle();}}>
        <Icon name={expanded?'paragraph':'lines'} size={16}/>{expanded?'收回命题':'展开命题'}
      </button>
    </div>
    {toggles}
    <div className="reading-progress" aria-live="polite">
      <span>已切 {total}</span>{showMarked && <span>已标 {marked}/{total}</span>}
      {gaps.length?<button type="button" className="remaining" aria-label="定位未切原文"
        title="定位下一处未切原文" onClick={()=>{onLocate?.();view.locate();}}>
        {gaps.length} 处未切 <Icon name="arrow" size={13}/>
      </button>:<span>原文已切完</span>}
    </div>
  </div>;
}

export function PropositionRows({text,spans,selected,focusId,onLocate,guide,related,hideLabels}){
  return spans.map((p,i)=>{
    const id=p.id??p.start;
    const label=p.label||'';
    return <button type="button" key={id} className="proposition-line" data-number={'p'+(i+1)}
      data-label-base={labelBase(label,guide)} data-label={label} data-start={p.start}
      aria-pressed={selected?.has(id)} aria-current={focusId===id||undefined}
      data-related={related?.has(id)||undefined} onClick={e=>onLocate(id,e)}>
      <b>p{i+1}</b><span><span className="line-paint">{text.slice(p.start,p.end)}</span></span>
      {!hideLabels && <small>{label||'待标注'}</small>}
    </button>;
  });
}

export default function AnnotationSource({brush,showMarked,...props}){
  const ref=useRef(null);
  useReadingSource(ref);
  const view=useReadingView(ref,props);
  return <div className="marked-original annotation-source">
    <ReadingTools spans={props.spans} view={view} brush={brush} showMarked={showMarked}/>
    <div ref={ref} className="marked-prose annotation-paper" data-list={view.expanded||undefined}
      data-brush={brush.active||undefined} tabIndex={0} role="region" aria-label={view.expanded?'已切命题列表':'编号原文'}>
      {view.expanded?<PropositionRows {...props}/>:<Runs {...props}/>}
    </div>
    <SourceActionsSlot/>
  </div>;
}

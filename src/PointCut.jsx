import React,{useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {PropositionRows} from './AnnotationSource';
import {autoSplitByPunctuation,pick,nextStart,candidate,cutOperation} from './cutSelection';
import {SelectableText,useMarkCaptions} from './MarkedText';
import MarkStrength from './MarkStrength';
import {sourceRange,fieldOffset} from './sourceRanges';
import {hitOffset} from './textPointer';
import {useAnnotationKeys} from './useAnnotationKeys';
import './pointCut.css';

// The input handles native drags and keyboard selection. Only while measuring
// a glyph, let the browser hit-test its identical, non-interactive backdrop.
function glyph(mirror,event){
  const field=mirror.parentElement;
  field.dataset.measuring='';
  try{return hitOffset(mirror,event.clientX,event.clientY);}
  finally{delete field.dataset.measuring;}
}

// Only split the affected text nodes. No extra characters, per-letter DOM or
// normalized newline offsets are introduced into the native selection layer.
function highlighted(text,anchor,range){
  const start=range?.start??anchor,end=range?.end??anchor+(text.codePointAt(anchor)>65535?2:1);
  const auto=end-(range?.extra.length||0);
  return (left,right)=>{
    if(right<=start || left>=end)return text.slice(left,right);
    const a=Math.max(left,start),b=Math.min(right,end),stop=Math.max(a,Math.min(b,auto));
    return <React.Fragment key={'range'+left}>{text.slice(left,a)}
      <span className="cut-shade" data-invalid={!!range?.error||undefined} data-cursor={a===anchor||undefined}>
        {text.slice(a,stop)}{stop<b && <span className="cut-auto">{text.slice(stop,b)}</span>}
      </span>{text.slice(b,right)}</React.Fragment>;
  };
}

export default function PointCut({ref,session,inputRef,mirrorRef,locate,edit,current,setCurrent,error,setError,
  gaps,gap,onAnnotate,cutView,children,allowAutoSplit=false,onAutoSplit}){
  const {text,props:spans,guide,rels=[]}=session;
  const [saved]=useState(()=>cutView?.current?.text===text?cutView.current:null);
  const [chain,setChain]=useState(saved?.chain??false);
  const [smart,setSmart]=useState(saved?.smart??true);
  const [open,setOpen]=useState(false);
  const [hover,setHover]=useState(null);
  const [selection,setSelection]=useState(null);
  const [step,setStep]=useState(()=>{
    const anchor=saved?.anchor;
    if(anchor==null || spans.some(p=>p.start<=anchor && anchor<p.end))return null;
    return {owner:spans,anchor,auto:saved.auto};
  });
  const expanded=open && spans.length>0;
  useMarkCaptions(mirrorRef,spans,expanded);
  const sourceTop=useRef(saved?.top||0),rowsTop=useRef(saved?.rows||0);
  const rows=useRef(null),afterClose=useRef(null),touch=useRef(null);
  const selected=spans.find(p=>p.start===current);
  const busy=step && step.owner===spans;
  const target=busy?step.target:null;
  const additions=useMemo(()=>allowAutoSplit===true?autoSplitByPunctuation(text,spans):[],
    [allowAutoSplit,text,spans]);
  const split=busy && step.split;
  const anchor=busy?step.anchor:null;
  const referenced=selected && rels.some(r=>r.target===selected.id || r.sources.includes(selected.id));
  const marked=spans.filter(p=>p.label).length;

  function clear(){
    setStep(null);setHover(null);setSelection(null);setError('');
  }
  function cancel(){
    clear();
    setCurrent(null);
    const el=inputRef.current;
    el.setSelectionRange(el.selectionStart,el.selectionStart);
  }
  function show(action){
    if(expanded){afterClose.current=action;setOpen(false);}
    else action();
  }
  useImperativeHandle(ref,()=>({clear,show}));
  useAnnotationKeys({onClear:()=>{
    if(expanded)setOpen(false);
    else if(!document.querySelector('.lesson-cut-options:popover-open'))cancel();
  }});
  useLayoutEffect(()=>{
    if(step && step.owner!==spans)clear();
    setSelection(null);
    if(!spans.length)setOpen(false);
  },[spans]);
  useLayoutEffect(()=>{
    const field=inputRef.current;
    if(expanded){
      rows.current.scrollTop=rowsTop.current;
    }else{
      field.scrollTop=sourceTop.current;
      afterClose.current?.();afterClose.current=null;
    }
  },[expanded]);
  // A saved draft contains only edits. Keep these reading coordinates local
  // to this assignment when visiting the label and relation stages.
  useLayoutEffect(()=>{
    if(!cutView)return;
    cutView.current={text,chain,smart,anchor:target?null:anchor,auto:step?.auto,top:sourceTop.current,rows:rowsTop.current};
  },[text,chain,smart,anchor,target,expanded,cutView]);
  useLayoutEffect(()=>{
    if(expanded || anchor==null || !step?.auto)return;
    const mark=mirrorRef.current.querySelector('[data-cursor]');
    if(!mark)return;
    const field=inputRef.current;
    const top=mark.getBoundingClientRect().top-field.getBoundingClientRect().top;
    if(top<0 || top>field.clientHeight-32)field.scrollTop+=top-field.clientHeight/3;
    field.setSelectionRange(fieldOffset(text,anchor),fieldOffset(text,anchor));
  },[anchor,expanded]);

  function commit(range){
    if(range.error){setError(range.error);return;}
    const {start,end}=range;
    const op=cutOperation({split,target},range);
    const after=edit(op,split?target.start:start);
    if(!after)return;
    clear();
    const field=inputRef.current;
    field.setSelectionRange(fieldOffset(text,end),fieldOffset(text,end));
    const next=chain && !target?nextStart(text,end,after.props):null;
    if(next!=null)setStep({owner:after.props,anchor:next,auto:true});
  }
  function choose(index){
    if(index==null || index>=text.length)return;
    setError('');setSelection(null);setHover(null);
    const i=spans.findIndex(p=>p.start<=index && index<p.end);
    if(i!==-1 && !target && (anchor==null || step.auto)){locate(i,true);return;}
    if(anchor==null){
      if(i!==-1 && target!==spans[i]){setError('请选择尚未切割的原文或当前命题。');return;}
      if(/\s/u.test(text[index]))return;
      if(!target)setCurrent(null);
      setStep({owner:spans,anchor:index,target});return;
    }
    commit(candidate(text,spans,step,index,smart));
  }
  function revise(split){
    clear();
    inputRef.current.focus({preventScroll:true});
    inputRef.current.setSelectionRange(fieldOffset(text,current),fieldOffset(text,current));
    setStep({owner:spans,target:selected,split,anchor:split?selected.start:null});
  }
  function drag(field,includeStops=smart){
    const {start,end}=sourceRange(text,field.selectionStart,field.selectionEnd);
    if(start===end || split)return null;
    return pick(text,start,end-1,target?spans.filter(p=>p!==target):spans,includeStops);
  }
  const events={
    onPointerDown:e=>{touch.current=e.pointerType==='touch'?glyph(mirrorRef.current,e):null;},
    onPointerCancel:()=>{touch.current=null;},
    onMouseDown:e=>{if(e.detail>1 && busy)e.preventDefault();},
    onPointerMove:e=>{
      if(e.pointerType==='touch'||e.buttons||anchor==null)return;
      setHover(glyph(mirrorRef.current,e));
    },
    onPointerLeave:()=>setHover(null),
    onClick:e=>{
      const field=e.currentTarget;
      if(!e.shiftKey && field.selectionStart===field.selectionEnd)choose(touch.current??glyph(mirrorRef.current,e));
      touch.current=null;
    },
    onKeyDown:e=>{
      if(e.key!=='Enter'||e.isComposing||e.repeat)return;
      e.preventDefault();
      const field=e.currentTarget;
      const range=drag(field);
      if(range)commit(range);
      else choose(sourceRange(text,field.selectionStart,field.selectionStart).start);
    },
    onContextMenu:e=>{if(busy){e.preventDefault();cancel();}},
    onScrollCapture:e=>{
      if(!expanded){
        sourceTop.current=e.currentTarget.scrollTop;
        if(cutView?.current)cutView.current.top=sourceTop.current;
      }
    }
  };
  const preview=anchor!=null && hover!=null?candidate(text,spans,step,hover,smart):null;
  const hint=split?'点左段的最后一个字'+(target.label?'，拆分后需重新标注':''):
    anchor!=null?'起点「'+String.fromCodePoint(text.codePointAt(anchor))+'」 · 点末字'+(preview?.extra?'，将补「'+preview.extra+'」':''):
    target?'重新点击首字、末字，保留原标签与关系。':'点首字，再点末字。也可以拖选后加入。';
  return <div className="point-cut" data-expanded={expanded||undefined}>
    <div className="cut-tools">
      <button type="button" role="switch" disabled={expanded || !!target} aria-checked={chain}
        onClick={()=>{if(chain && step?.auto)clear();setChain(!chain);}}>连续切割<i/></button>
      <button type="button" role="switch" disabled={expanded} aria-checked={smart}
        onClick={()=>{if(selection)setSelection(drag(inputRef.current,!smart));setSmart(!smart);}}>智能标点<i/></button>
      {allowAutoSplit===true && <button type="button" className="button"
        disabled={expanded || !!target || !additions.length}
        title="只切分未切正文，保留已有片段，可一次撤销"
        onClick={()=>{cancel();onAutoSplit(additions);}}>按标点预分句</button>}
      <button type="button" className="button" disabled={!spans.length || !!target} aria-expanded={expanded}
        onClick={()=>{if(!expanded)sourceTop.current=inputRef.current.scrollTop;setOpen(!expanded);}}>
        {expanded?'收回命题':'展开命题'}
      </button>
    </div>
    <div className="cut-counts reader-tools">
      <span>已切 {spans.length} 段</span>
      <span>{!spans.length?'尚未切割':gaps.length?'原文 '+gaps.length+' 处未切':'原文已覆盖'}</span>
      {guide && <span>已标 {marked}/{spans.length}</span>}
      {guide && marked>0 && <MarkStrength/>}
    </div>
    <div hidden={expanded}>
      <SelectableText text={text} spans={spans} guide={guide} current={current} gap={gap}
        inputRef={inputRef} mirrorRef={mirrorRef} events={events}
        slice={anchor==null?undefined:highlighted(text,anchor,preview?.start!=null?preview:null)}
        onSelect={e=>{
          const next=drag(e.currentTarget);
          setSelection(next?.error?null:next);
        }}/>
      <div className="cut-tools cut-edit">
        <button type="button" className="button" disabled={!!split} onClick={()=>commit(drag(inputRef.current)||{error:'请拖选原文，或直接点击首尾两字。'})}>加入所选片段</button>
        <button type="button" className="button" disabled={!selected || !!busy} onClick={()=>revise(false)}>重切</button>
        <button type="button" className="button" disabled={!selected || !!busy || referenced || selected.end-selected.start<2}
          title={referenced?'本段已被引用，调整关系后可拆分':'选择左段末字拆成两段'} onClick={()=>revise(true)}>拆分</button>
        {busy && <button type="button" className="case-link" onClick={cancel}>取消</button>}
      </div>
      {error?<p className="case-error" role="alert">{error}</p>:selection && !selection.error?
        <small className="case-hint cut-preview" role="status">将加入「{text.slice(selection.start,selection.end)}」</small>:
        <p className="case-hint" role="status">{preview?.error||hint}</p>}
    </div>
    {expanded && <>
      <div ref={rows} className="annotation-paper cut-rows" data-list role="region" aria-label="已切命题" onScroll={e=>{rowsTop.current=e.currentTarget.scrollTop;}}>
        <PropositionRows text={text} spans={spans} guide={guide} hideLabels={!guide}
          focusId={selected?.id??current} onLocate={id=>show(()=>locate(spans.findIndex(p=>(p.id??p.start)===id),true))}/>
      </div>
      <div className="cut-tools"><p className="case-hint">点命题回到原文，收回后可继续切割。</p>
        {onAnnotate && <button className="button" type="button" onClick={onAnnotate}>标注已切命题</button>}
      </div>
    </>}
    {children}
  </div>;
}

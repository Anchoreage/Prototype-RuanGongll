import React,{useState,useLayoutEffect,useRef,useImperativeHandle} from 'react';
import {ReadingTools,PropositionRows,useReadingView,showRange} from './AnnotationSource';
import {candidate,cutOperation,nextStart} from './cutSelection';
import {hitOffset,surfaceRange} from './textPointer';
import {LABEL_KEYS} from './useAnnotationKeys';
import {previewEdit} from './editSession';
import Icon from './Icon';

function Toggle({name,on,disabled,toggle}){
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={toggle}>{name}<i/></button>;
}

function charSize(text,i){return text.codePointAt(i)>65535?2:1;}

// The browser paints transient selections over the real document. No extra
// characters or nodes are inserted into the user's copyable text.
function usePreview(ref,text,point,range,caret,autoStart){
  // Don't pull the reader back to the first click while previewing the other end.
  useLayoutEffect(()=>{
    const i=caret??autoStart;
    if(i!=null)showRange(ref.current,surfaceRange(ref.current,i,i+charSize(text,i)));
  },[ref,text,autoStart,caret]);
  useLayoutEffect(()=>{
    const root=ref.current;
    const names=[];
    function show(name,start,end){
      const part=surfaceRange(root,start,end);
      if(!part)return;
      if(!CSS.highlights)return;
      CSS.highlights.set(name,new Highlight(part));
      names.push(name);
    }
    if(range && range.start<range.end){
      show(range.error?'cut-invalid':'cut-preview',range.start,range.end);
      if(range.extra)show('cut-stop',range.end-range.extra.length,range.end);
    }
    if(point!=null)show('cut-point',point,point+charSize(text,point));
    if(caret!=null)show('cut-key',caret,caret+charSize(text,caret));
    return ()=>names.forEach(name=>CSS.highlights.delete(name));
  },[ref,text,point,range,caret]);
}

export default function PracticePaper({ref,content,session,brush,current,selected,onLocate,reset,apply,adjust,
  onDrag,dragged,children,editable,adjusting,selecting,details}){
  const {text,props:spans,guide,rels}=session;
  const [chain,setChain]=useState(false);
  const [smart,setSmart]=useState(true);
  const [step,setStep]=useState(null);
  const [hover,setHover]=useState(null);
  const [caret,setCaret]=useState(null);
  const [warning,warn]=useState('');
  const touch=useRef(null);
  const view=useReadingView(content,{text,spans,focusId:current?.id});
  const {expanded}=view;
  const cutting=editable && !brush.active && !expanded;
  // Selecting a row is a single assignment. Pause any pending cut so a click
  // on uncut text cannot accidentally finish a range from a hidden anchor.
  const paused=current && !step?.target && step?.anchor!=null;
  const point=cutting && !paused?step?.anchor:null;
  const range=point!=null && hover!=null?candidate(text,spans,step,hover,smart):null;
  const referenced=current && rels.some(r=>r.sources.includes(current.id) || r.target===current.id);
  usePreview(content,text,point,range,cutting?caret:null,step?.auto?step.anchor:null);

  function clear(){
    setStep(null);setHover(null);setCaret(null);warn('');
  }
  function stop(){
    clear();brush.stop();reset();
  }
  useImperativeHandle(ref,()=>({clear,smart,expanded,start(){stop();view.toggle(false);}}));
  useLayoutEffect(()=>{warn('');},[brush.active,brush.code]);
  useLayoutEffect(()=>{
    if(!editable || step?.target && current!==step.target)clear();
  },[editable,current]);
  function resume(){
    reset();setHover(null);warn('');
    view.toggle(false);
    if(!expanded)showRange(content.current,surfaceRange(content.current,step.anchor,step.anchor+charSize(text,step.anchor)));
  }
  function revise(split){
    clear();
    setStep({target:current,anchor:split?current.start:null,split});
    content.current.focus({preventScroll:true});
  }
  function clickAt(i,event){
    if(i==null || !editable)return;
    setHover(null);warn('');
    const hit=spans.find(p=>p.start<=i && i<p.end);
    if(brush.active && !hit){warn('请先停用格式刷，再切割未标原文。');return;}
    if(!step?.target && hit && (brush.active || point==null || step.auto)){
      if(!brush.active)clear();
      onLocate(hit.id,event);return;
    }
    if(!cutting)return;
    if(point==null){
      if(hit && hit!==step?.target){warn('请选择当前命题或尚未切割的原文。');return;}
      if(/\s/u.test(text[i]))return;
      if(!step?.target)reset();
      setStep({anchor:i,target:step?.target});
      return;
    }
    const picked=candidate(text,spans,step,i,smart);
    if(picked.error){warn(picked.error);return;}
    const result=previewEdit(session,cutOperation(step,picked));
    if(result.error){warn(result.error);return;}
    const next=chain && !step.target?nextStart(text,picked.end,result.after.props):null;
    clear();reset();
    apply(result.after,step.split?'已拆分为两段，请分别标注。':step.target?'已重切，原标签与引用已保留。':
      '已切出命题'+(picked.extra?'，已补「'+picked.extra+'」':'')+'。',!chain && !step.target?picked.start:null);
    if(next!=null)setStep({anchor:next,auto:true});
  }
  function pointer(e){
    const mark=e.target.closest('mark[data-number]');
    if(mark && !step?.target && (point==null || step.auto))return Number(mark.dataset.start);
    return hitOffset(content.current,e.clientX,e.clientY);
  }
  function key(e){
    if(brush.active && e.target.dataset.propositionId && (e.key==='Enter'||e.key===' ')){
      e.preventDefault();
      if(!e.repeat)onLocate(e.target.dataset.propositionId,e);
      return;
    }
    if(!cutting || e.altKey || e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey)return;
    const k=e.key;
    let i=caret??point??0;
    if(k==='Enter'||k===' '){
      e.preventDefault();
      if(e.repeat)return;
      if(caret==null && !step?.target && (point==null || step.auto) && e.target.dataset.propositionId){
        clear();
        onLocate(e.target.dataset.propositionId,e);
      }else clickAt(i,e);
      return;
    }
    if(k==='Home')i=0;
    else if(k==='End')i=text.length-1;
    else if(k==='ArrowRight')i=Math.min(text.length-1,i+charSize(text,i));
    else if(k==='ArrowLeft')i=Math.max(0,i-1);
    else return;
    if(/[\uDC00-\uDFFF]/.test(text[i]))i--;
    e.preventDefault();setCaret(i);setHover(i);
  }
  const events={
    onPointerDown:e=>{
      touch.current=e.pointerType==='touch'?pointer(e):null;
      setCaret(null);dragged.current=false;
    },
    onMouseDown:e=>{if(e.detail>1 || e.shiftKey)e.preventDefault();},
    onPointerCancel:()=>{touch.current=null;},
    onPointerMove:e=>{
      if(!e.buttons && e.pointerType!=='touch' && point!=null)setHover(pointer(e));
    },
    onPointerLeave:()=>setHover(null),
    onMouseUp:onDrag,onTouchEnd:onDrag,onKeyUp:onDrag,onKeyDown:key,
    onBlur:()=>setCaret(null),
    onClick:e=>{
      if(dragged.current){dragged.current=false;return;}
      const i=touch.current??pointer(e);
      touch.current=null;
      clickAt(i,e);
    },
    onContextMenu:e=>{if(brush.active||step){e.preventDefault();stop();}}
  };
  const message=warning||range?.error||(brush.active?brush.caption+' · 点命题连续操作，再点工具停用。':
    expanded?'每行一条已切命题，收回后可重切。':
    step?.split?'点左段末字拆分，两段需重新标注。':
    point!=null?'起点「'+String.fromCodePoint(text.codePointAt(point))+'」 · 点末字'+(range?.extra?'，将补「'+range.extra+'」':''):
    step?.target?'重切 · 重新点选首尾，保留标签及引用。':
    view.gaps.length?'点首字，再点末字切割。也可以拖选。':'点命题选择标签，或先选标签连续刷标。');
  const toggles=<div className="cut-toggles" data-expanded={expanded||undefined}>
    <Toggle name="连续切割" on={chain} disabled={!cutting||!!step?.target} toggle={()=>{setChain(!chain);if(chain)clear();}}/>
    <Toggle name="智能标点" on={smart} disabled={!cutting} toggle={()=>setSmart(!smart)}/>
    {spans.length>0 && <div className="paper-shortcuts">
      {LABEL_KEYS.filter(k=>guide.tags.some(t=>t.code===k)).map(k=>
        <button key={k} type="button" data-label-base={k} disabled={!brush.enabled} title={guide.tags.find(t=>t.code===k).name}
          aria-pressed={brush.active?brush.code===k:current?.label===k} onClick={()=>brush.choose(k)}>{k}</button>)}
    </div>}
  </div>;
  return <section className="practice-original annotation-source">
    {!adjusting && <ReadingTools spans={spans} view={view} brush={brush} toggles={toggles} disabled={!!step?.target}
      onToggle={()=>{setHover(null);warn('');}} onLocate={stop}>
      <button type="button" aria-pressed={cutting && !step?.target && !paused} onClick={paused?resume:()=>{stop();view.toggle(false);}}>
        <Icon name="scissors" size={16}/>切割</button>
    </ReadingTools>}
    <div ref={content} className="case-content annotation-paper" data-list={expanded||undefined}
      data-brush={brush.active||undefined} tabIndex={0} role="region" aria-label={expanded?'已切命题列表':'标注原文'}
      {...(expanded?{}:events)}>
      {expanded?<PropositionRows {...{text,spans,guide,selected,onLocate}} focusId={current?.id}/>:children}
    </div>
    {!adjusting && <div className="cut-actions">
      {current && !expanded && !step?.target && selected.size===1?<>
        <button type="button" onClick={adjust}>调整边界</button>
        <button type="button" onClick={()=>revise(false)}>重切</button>
        <button type="button" disabled={referenced||current.end-current.start<2}
          title={referenced?'已有关系引用，请先调整关系':'点左段末字，保留两侧文字'} onClick={()=>revise(true)}>拆分</button>
      </>:<span role="status" className={warning||range?.error?'cut-warning':''}>{message}</span>}
      {paused?<button type="button" onClick={resume}>继续切割</button>:
       (brush.active||step||selecting||current) && <button type="button" onClick={brush.active?brush.stop:stop}>{brush.active?'停止刷标':'取消'}</button>}
    </div>}
    {(!expanded || adjusting) && !step?.target && details}
  </section>;
}

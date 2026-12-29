import React,{useState,useLayoutEffect,useRef,useImperativeHandle} from 'react';
import {ReadingTools,PropositionRows,useReadingView,showRange} from './AnnotationSource';
import {labelBase} from './annotationRules';
import {candidate,cutOperation} from './cutSelection';
import {hitOffset,paperTarget,surfaceRange} from './textPointer';
import {previewEdit} from './editSession';
import Icon from './Icon';
import './practice.css';

const spanKey=p=>p.id??p.start;
function charSize(text,i){return text.codePointAt(i)>65535?2:1;}

export function PaperText({session,nums,current,selected,preview,gap,editable}){
  const {text,guide,props}=session;
  function run(start,end){
    if(gap && start<=gap.start && gap.end<=end){
      return <>{text.slice(start,gap.start)}<span data-cut-gap="">{gap.value}</span>{text.slice(gap.end,end)}</>;
    }
    if(!preview || end<=preview.start || start>=preview.end)return text.slice(start,end);
    const left=Math.max(start,preview.start),right=Math.min(end,preview.end);
    return <>{text.slice(start,left)}<span className="draft-selection" data-selection-preview="true">{text.slice(left,right)}</span>{text.slice(right,end)}</>;
  }
  return <>{props.map((p,i)=>{
    const key=spanKey(p);
    const number=nums?.[p.id]??'p'+(i+1);
    const label=p.label||'';
    return <React.Fragment key={key}>
      {run(props[i-1]?.end??0,p.start)}
      <mark data-proposition-id={p.id} data-number={number} data-start={p.start}
        data-label={label} data-label-base={label?labelBase(label,guide):undefined}
        role={editable?'button':undefined} tabIndex={editable?0:undefined}
        aria-current={current===p||undefined} aria-pressed={editable && selected?selected.has(key):undefined}
        title={number+(label?' · '+label:guide?' · 待标':'')}>{run(p.start,p.end)}</mark>
    </React.Fragment>;
  })}{run(props.at(-1)?.end??0,text.length)}</>;
}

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

export default function PracticePaper({ref,content,session,current,selected,onLocate,reset,apply,adjust,
  onDrag,dragged,children,editable=true,adjusting=false,selecting=false,details,
  autoSplit=null,actionExtra=null,onConfirmSelection=null,onAnnotate=null,scrollCache=null}){
  const {text,props:spans,guide,rels=[]}=session;
  const [step,setStep]=useState(null);
  const [hover,setHover]=useState(null);
  const [caret,setCaret]=useState(null);
  const [warning,warn]=useState('');
  const touch=useRef(null);
  const focusKey=current?spanKey(current):null;
  const view=useReadingView(content,{text,spans,focusId:focusKey,scrollCache});
  const {expanded}=view;
  const cutting=editable && !expanded;
  // Selecting a row is a single assignment. Pause any pending cut so a click
  // on uncut text cannot accidentally finish a range from a hidden anchor.
  const paused=current && !step?.target && step?.anchor!=null;
  const point=cutting && !paused?step?.anchor:null;
  const range=point!=null && hover!=null?candidate(text,spans,step,hover,true):null;
  const referenced=current && rels.some(r=>r.sources.includes(current.id) || r.target===current.id);
  usePreview(content,text,point,range,cutting?caret:null,null);

  function clear(){
    setStep(null);setHover(null);setCaret(null);warn('');
  }
  function stop(){
    clear();reset();
  }
  useImperativeHandle(ref,()=>({
    clear,smart:true,expanded,
    start(){stop();view.toggle(false);},
    collapse(){view.toggle(false);},
    showGap(g){stop();view.showGap(g);}
  }));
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
    if(!step?.target && hit && point==null){
      clear();
      onLocate(spanKey(hit),event);return;
    }
    if(!cutting)return;
    if(point==null){
      if(hit && hit!==step?.target){warn('请选择当前命题或尚未切割的原文。');return;}
      if(/\s/u.test(text[i]))return;
      if(!step?.target)reset();
      setStep({anchor:i,target:step?.target});
      return;
    }
    const picked=candidate(text,spans,step,i,true);
    if(picked.error){warn(picked.error);return;}
    const result=previewEdit(session,cutOperation(step,picked));
    if(result.error){warn(result.error);return;}
    clear();reset();
    apply(result.after,step.split?'已拆分为两段，请分别标注。':step.target?'已重切，原标签与引用已保留。':
      '已切出命题'+(picked.extra?'，已补「'+picked.extra+'」':'')+'。',!step.target?picked.start:null);
  }
  function pointer(e){
    const mark=paperTarget(e).closest('mark[data-number]');
    if(mark && !step?.target && point==null)return Number(mark.dataset.start);
    return hitOffset(content.current,e.clientX,e.clientY);
  }
  function key(e){
    if(!cutting || e.altKey || e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey)return;
    const k=e.key;
    if(k==='Enter' && !e.repeat && selecting && onConfirmSelection){
      e.preventDefault();
      onConfirmSelection();
      return;
    }
    let i=caret??point??0;
    if(k==='Enter'||k===' '){
      e.preventDefault();
      if(e.repeat)return;
      const keyAttr=e.target.dataset.propositionId??(e.target.dataset.start!=null?Number(e.target.dataset.start):null);
      if(caret==null && !step?.target && point==null && keyAttr!=null){
        clear();
        onLocate(keyAttr,e);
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
    onContextMenu:e=>{if(step){e.preventDefault();stop();}}
  };
  const message=warning||range?.error||(
    expanded?'每行一条已切命题，收回后可继续切割。':
    step?.split?'点左段末字拆分，两段需重新标注。':
    point!=null?'起点「'+String.fromCodePoint(text.codePointAt(point))+'」 · 点末字'+(range?.extra?'，将补「'+range.extra+'」':''):
    step?.target?'重切 · 重新点选首尾，保留标签及引用。':
    view.gaps.length?'点首字再点末字切割，或拖选原文（自动补句末标点）。':
    guide?'点击任意命题可查看或标注。':'原文已切完，点击片段可调整边界、重切或拆分。');
  const singleSelected=current && !expanded && !step?.target && (!selected || selected.size===1);
  return <section className="practice-original annotation-source">
    {!adjusting && <ReadingTools spans={spans} view={view} showMarked={Boolean(guide)} disabled={!!step?.target}
      onToggle={()=>{setHover(null);warn('');}} onLocate={stop}>
      <button type="button" aria-pressed={cutting && !step?.target && !paused} onClick={paused?resume:()=>{stop();view.toggle(false);}}>
        <Icon name="scissors" size={16}/>切割</button>
      {autoSplit && <button type="button" disabled={expanded || !!step?.target || autoSplit.disabled}
        title="只切分未切正文，保留已有片段，可一次撤销" onClick={()=>{stop();autoSplit.onClick();}}>
        按标点预分句</button>}
    </ReadingTools>}
    <div ref={content} className="case-content annotation-paper" data-list={expanded||undefined}
      tabIndex={0} role="region" aria-label={expanded?'已切命题列表':'标注原文'}
      {...(expanded?{}:events)}>
      {expanded?<PropositionRows {...{text,spans,guide,selected,onLocate}} hideLabels={!guide} focusId={focusKey}/>:children}
    </div>
    {!adjusting && <div className="cut-actions">
      {actionExtra ? actionExtra : singleSelected ? <>
        <button type="button" onClick={adjust}>调整边界</button>
        <button type="button" onClick={()=>revise(false)}>重切</button>
        <button type="button" disabled={referenced||current.end-current.start<2}
          title={referenced?'已有关系引用，请先调整关系':'点左段末字，保留两侧文字'} onClick={()=>revise(true)}>拆分</button>
      </> : <span role="status" className={warning||range?.error?'cut-warning':''}>{message}</span>}
      {expanded && onAnnotate && <button type="button" onClick={onAnnotate}>标注已切命题</button>}
      {paused?<button type="button" onClick={resume}>继续切割</button>:
       (step||selecting||current) && <button type="button" onClick={stop}>取消</button>}
    </div>}
    {(!expanded || adjusting) && !step?.target && details}
  </section>;
}

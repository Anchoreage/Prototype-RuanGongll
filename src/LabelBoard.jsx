import React,{useLayoutEffect,useRef,useState} from 'react';
import Icon from './Icon';
import {labelBase} from './annotationRules.js';
import {LABEL_KEYS} from './useAnnotationKeys';
import {labelHint} from './labelGuidance';
import './labelBoard.css';

// Selection follows stable object IDs. Keep the anchor separate from the
// most recently focused item so Shift can extend or shrink a contiguous range.
export function useLabelSelection(props,initialId=null){
  const [ids,setIds]=useState(()=>initialId?[initialId]:[]);
  const [anchor,setAnchor]=useState(initialId);
  const [multiple,setMultiple]=useState(false);
  const [more,expand]=useState(false);
  const [autoAdvance,setAutoAdvance]=useState(false);
  const selected=new Set(ids);
  const items=props.filter(p=>selected.has(p.id));
  const value=items.length && items.every(p=>p.label===items[0].label)?items[0].label:'';
  // Both editors supply document order. Skip the just-labeled span even
  // before React renders the edit, then wrap like the manual progress button.
  function nextUnlabeled(start=-1){
    return props.find(p=>p.start>start && !p.label) || props.find(p=>p.start<start && !p.label);
  }
  function select(id,event){
    const from=props.findIndex(p=>p.id===anchor);
    const to=props.findIndex(p=>p.id===id);
    let next=[];
    if(id && event?.shiftKey && from!==-1 && to!==-1){
      next=props.slice(Math.min(from,to),Math.max(from,to)+1).map(p=>p.id);
    }else{
      setAnchor(id);
      if(id && event && (multiple || event.metaKey || event.ctrlKey)){
        next=selected.has(id)?ids.filter(i=>i!==id):[...ids,id];
      }else if(id)next=[id];
    }
    setIds(next);
    if(!id)setMultiple(false);
    return next.includes(id)?id:next.at(-1);
  }
  return {selected,items,select,value,multiple,setMultiple,multi:multiple || items.length>1,
    more,expand,autoAdvance,setAutoAdvance,nextUnlabeled};
}

// No brush state is stored in a draft. A selected span (or a native selection
// in practice) always receives a single edit, even when several items are selected.
export function useLabelBrush({guide,enabled,choice,hasSelection=!!choice.items.length,onLabel,onClear}){
  const [tool,setTool]=useState(null);
  const last=useRef('SF');
  const valid=code=>guide.tags.some(t=>t.code===code) || guide.subtypes?.some(t=>t.code===code);
  const available=!!enabled;
  const canChoose=available && (!choice.multiple || hasSelection);
  const canPaint=canChoose && !hasSelection;
  const active=canPaint && tool!==null && (!tool || valid(tool));
  const caption=active?(tool?'格式刷 · '+tool:'橡皮擦'):'';
  function stop(){setTool(null);}
  // Changing editing stages, locking the draft, or selecting a span externally
  // must not leave a tool waiting to paint after the next view switch.
  useLayoutEffect(()=>{if(!active && tool!==null)stop();},[active,tool]);
  function start(){
    if(!available)return;
    if(active && tool){stop();return;}
    if(hasSelection || choice.multiple)onClear();
    setTool(valid(last.current)?last.current:guide.tags[0]?.code??null);
  }
  function choose(code){
    if(code && !valid(code))return false;
    if(!canChoose)return false;
    if(code)last.current=code;
    if(hasSelection)return onLabel(code);
    setTool(tool===code?null:code);
  }
  function stamp(id,event){
    if(!active)return false;
    if(event?.shiftKey || event?.ctrlKey || event?.metaKey){stop();return false;}
    onLabel(tool,[id]);
    return true;
  }
  return {modern:true,enabled:available,canChoose,active,code:active?tool:'',caption,choose,start,stop,stamp};
}

const heights=['摘要','常规','展开'];
const heightKey='argument-label-board-height-v1';
function savedHeight(){
  try{
    const level=heights.indexOf(localStorage.getItem(heightKey));
    if(level>=0)return level;
  }catch{/* Storage can be disabled. */}
  return 1;
}

// Only the stacked source/label workspace offers a sliding divider. Its
// presentation never goes through annotation history or the autosave queue.
export function LabelHeading({choice,subject,brush,children}){
  const [level,setLevel]=useState(savedHeight);
  const heading=useRef(null),drag=useRef(null),skipClick=useRef(false),scroll=useRef(0);
  const {items,value}=choice;
  const selected=items.length>1?'已选 '+items.length+' 项':subject||'选择片段';
  function change(next,previousScroll){
    if(next<0 || next>=heights.length || next===level)return;
    if(level)scroll.current=previousScroll??heading.current.nextElementSibling.scrollTop;
    setLevel(next);
    try{localStorage.setItem(heightKey,heights[next]);}catch{/* Keep the in-memory preference. */}
  }
  useLayoutEffect(()=>{
    if(level)heading.current.nextElementSibling.scrollTop=scroll.current;
  },[level]);
  function start(e){
    if(!e.isPrimary || e.button!==0)return;
    const panes=heading.current.closest('.panes-labels');
    skipClick.current=false;
    drag.current={id:e.pointerId,y:e.clientY,panes,scroll:heading.current.nextElementSibling.scrollTop,
      top:panes.querySelector('.original-pane').offsetHeight};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e){
    const gesture=drag.current;
    if(!gesture || gesture.id!==e.pointerId)return;
    const delta=e.clientY-gesture.y;
    if(Math.abs(delta)<5 && !skipClick.current)return;
    skipClick.current=true;
    gesture.panes.dataset.dragging='true';
    gesture.panes.style.setProperty('--drag-top',gesture.top+delta+'px');
  }
  function finish(e){
    const gesture=drag.current;
    if(!gesture || gesture.id!==e.pointerId)return;
    drag.current=null;
    delete gesture.panes.dataset.dragging;
    gesture.panes.style.removeProperty('--drag-top');
    const dy=gesture.y-e.clientY;
    if(level)heading.current.nextElementSibling.scrollTop=gesture.scroll;
    if(e.type!=='pointerup' || Math.abs(dy)<18)return;
    skipClick.current=true;
    const step=Math.abs(dy)>gesture.panes.clientHeight*.55?2:1;
    change(Math.max(0,Math.min(2,level+Math.sign(dy)*step)),gesture.scroll);
  }
  function keyDown(e){
    const next={ArrowUp:level+1,ArrowDown:level-1,Home:0,End:2}[e.key];
    if(typeof next!=='number')return;
    e.preventDefault();e.stopPropagation();change(next);
  }
  return <h3 ref={heading} className="label-heading" data-level={level} data-brush={brush?.active||undefined}>
    <span className="label-heading-title">要素标签</span>
    <button className="label-grip" type="button" aria-label={'标签板高度，'+heights[level]}
      aria-description="拖动、点按或按上下方向键调整标签板高度" aria-expanded={level!==0}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
      onClick={e=>{if(!skipClick.current || !e.detail)change(level===2?1:level+1);}} onKeyDown={keyDown}>
      <strong>要素标签</strong><span aria-live="polite">{level?heights[level]:brush?.caption || selected+(value?' · '+value:'')}</span>
    </button>
    {children}
    <span className="label-sizes">
      {[-1,1].map(direction=><button key={direction} type="button" aria-label={direction===1?'升高标签板':'降低标签板'}
        aria-disabled={level+direction<0 || level+direction>2} onClick={()=>change(level+direction)}>
        <Icon name="chevron"/>
      </button>)}
    </span>
  </h3>;
}

export default function LabelBoard({guide,choice,onLabel,disabled,subject,clearable=false,onClear,brush}){
  const {items,multiple,setMultiple,multi,more,expand,autoAdvance,setAutoAdvance}=choice;
  const active=brush?.active;
  const value=active?brush.code:choice.value;
  const canChoose=brush.canChoose;
  const board=useRef(null);
  const hasSelection=!!items.length || !!subject;
  const extra=items.find(p=>p.label && !LABEL_KEYS.includes(p.label));
  useLayoutEffect(()=>{
    if(extra || (value && !LABEL_KEYS.includes(value)))expand(true);
  },[extra?.id,extra?.label,value,expand]);
  useLayoutEffect(()=>{
    const pane=board.current;
    if(!more){pane.scrollTop=0;return;}
    // On short screens the first two rows fill the palette. Reveal the
    // extra choices inside the palette without scrolling the source.
    const target=pane.querySelector('[data-extra] button[aria-pressed=true]')||pane.querySelector('[data-extra] button');
    if(!target || !pane.clientHeight)return;
    const top=pane.firstElementChild.getBoundingClientRect().bottom;
    const rect=target.getBoundingClientRect();
    if(rect.top<top || rect.bottom>pane.getBoundingClientRect().bottom)pane.scrollTop+=rect.top-top-5;
  },[more]);
  const caption=subject||'选择片段';
  const tags=new Map(guide.tags.map(t=>[t.code,t]));
  const order=['SM-C','GM-L','GM-I','GM-U','GM-M','GM-O'];
  const subtypes=[...(guide.subtypes||[])].sort((a,b)=>rank(a)-rank(b));
  function rank(tag){const index=order.indexOf(tag.code);return index<0?order.length:index;}
  const groups=[
    ['命题',LABEL_KEYS.map(code=>tags.get(code)).filter(Boolean)],
    ['细分',subtypes],
    ['其他',guide.tags.filter(t=>!LABEL_KEYS.includes(t.code))]
  ];
  function group([name,options],index){
    if(!options.length)return null;
    return <div key={name} className="label-group" hidden={!!index && !more} data-extra={!!index||undefined} aria-label={name} role="group">
        {options.map(tag=>{
          const key=LABEL_KEYS.indexOf(tag.code)+1;
          return <button key={tag.code} type="button" data-label={tag.code}
            data-label-base={labelBase(tag.code,guide)} aria-pressed={tag.code===value}
            aria-label={tag.code+' '+tag.name} disabled={!canChoose} title={labelHint(tag.code,guide)}
            aria-keyshortcuts={key?String(key):undefined} onClick={()=>brush.choose(tag.code)}>
            <b>{tag.code}</b><span>{tag.name}</span>{key>0 && <kbd>{key}</kbd>}
          </button>;
        })}
      </div>;
  }
  const tools=!hasSelection && !multiple;
  return <div ref={board} className="label-board" role="group" aria-label="要素标签" data-paint={true}>
    <div className="label-board-head">
      <strong aria-live="polite" className={multi?'label-count':undefined} data-label-base={active&&value?labelBase(value,guide):undefined}>
        {multi?'已选 '+items.length+' 项':active?brush.caption:tools&&canChoose?'点标签刷标':subject?caption+' · 单次':caption}
      </strong>
      {active?<button type="button" onClick={brush.stop} title="停用当前工具 (Esc)">停用</button>
        :<button type="button" aria-pressed={multiple} disabled={!brush.enabled} onClick={()=>setMultiple(!multiple)}>多选</button>}
      {tools?<><button type="button" className="label-start" disabled={!canChoose} onClick={brush.start} aria-label="连续刷标"
          aria-pressed={!!(active && brush.code)} title="格式刷 · 连续点击命题标注">格式刷</button>
        <button type="button" disabled={!canChoose} onClick={()=>brush.choose('')} aria-pressed={active && !brush.code}
          title="只清除标签，保留切割">橡皮擦</button></>:<>
        {(clearable || items.length>1 || multiple || hasSelection) && <button type="button" aria-label="取消选择"
          disabled={!hasSelection && !multiple} onClick={onClear}>取消<span>选择</span></button>}
        {clearable && <button type="button" aria-label="清除标签" disabled={disabled || !items.some(p=>p.label)} onClick={()=>onLabel('')}>清除<span>标签</span></button>}
      </>}
      {groups.slice(1).some(([,tags])=>tags.length) && <button type="button" className="label-more"
        aria-label={more?'收起标签':'更多标签'} aria-expanded={more} onClick={()=>expand(!more)}>
        {more?'收起':'更多'}<span>标签</span><Icon name="chevron" size={14}/>
      </button>}
    </div>
    {group(groups[0],0)}
    <button type="button" className="label-advance" role="switch" aria-checked={autoAdvance}
      title="单次贴标后跳过已标命题，文末回到首处未标命题" onClick={()=>setAutoAdvance(!autoAdvance)}>
      <i/>贴标后跳下一未标
    </button>
    {groups.slice(1).map((entry,i)=>group(entry,i+1))}
    {value && <details className="label-description"><summary>{value} · 查看释义</summary>
      <p>{labelHint(value,guide)}</p></details>}
  </div>;
}

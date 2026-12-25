import {sourceRange} from './sourceRanges';
import React,{useLayoutEffect,useRef,useState} from 'react';
import {labelBase} from './annotationRules.js';
import {SourceActionsSlot} from './CaseControls';
import './markedText.css';

export const orderedSpans=spans=>[...spans].sort((a,b)=>a.start-b.start || a.end-b.end);

// Compact a caption to its number at a wrap or when the next cut is very
// close. Measurements are batched and never affect text layout or offsets.
export function useMarkCaptions(ref,spans,expanded){
  useLayoutEffect(()=>{
    const paper=ref.current;
    if(expanded || !spans.length)return;
    function fit(){
      if(!paper.clientWidth)return;
      const right=paper.getBoundingClientRect().left+paper.clientWidth-2;
      const marks=[...paper.querySelectorAll('mark[data-number]')];
      const boxes=marks.map(m=>m.getClientRects()[0]);
      marks.forEach((m,i)=>{
        const start=boxes[i],next=boxes[i+1];
        if(!start)return;
        const limit=next && Math.abs(next.top-start.top)<3?next.left-2:right;
        const room=Math.max(0,Math.floor(limit-start.left));
        const caption=m.dataset.number.length+(m.dataset.label?.length||0);
        m.toggleAttribute('data-compact',room<14+caption*8);
        m.style.setProperty('--badge-room',room+'px');
      });
    }
    fit();
    const observer=new ResizeObserver(fit);
    observer.observe(paper);
    return ()=>observer.disconnect();
  },[ref,spans,expanded]);
}

// Keep the text nodes identical to the original, including all gaps and
// whitespace. Numbering is painted by CSS and never counts towards offsets.
export function Runs({text,spans,focusId,related,selected,onLocate,guide,current,gap,slice=(a,b)=>text.slice(a,b)}) {
  const content=[];
  function appendGap(left,right){
    if(!gap || gap.start<left || gap.end>right){content.push(slice(left,right));return;}
    content.push(slice(left,gap.start),<span key="gap" data-cut-gap={gap.value.length<=28?'short':'long'}>{slice(gap.start,gap.end)}</span>,slice(gap.end,right));
  }
  let last=0;
  const ordered=React.useMemo(()=>orderedSpans(spans),[spans]);
  for (const [index,{start,end,label,id}] of ordered.entries()) {
    if (start>last) appendGap(last,start);
    content.push(<mark key={start} data-number={'p'+(index+1)} data-start={start} data-end={end}
      data-label={label} data-label-base={label?labelBase(label,guide):undefined} data-located={start===current||undefined}
      {...(onLocate && {role:'button',tabIndex:0,'aria-current':focusId===id||undefined,'data-related':related?.has(id)||undefined,
        'aria-pressed':selected?.has(id),'aria-label':'p'+(index+1)+' '+(label||'待标')+' '+text.slice(start,end),
        onMouseDown:e=>{if(e.shiftKey)e.preventDefault();},onClick:e=>onLocate(id,e),onKeyDown:e=>{
          if(e.key==='Enter'||e.key===' '){e.preventDefault();onLocate(id,e);}
        }})}
      title={'p'+(index+1)+(label?' · '+label:'')+' ['+start+', '+end+')'}>{slice(start,end)}</mark>);
    last=end;
  }
  if (last<text.length) appendGap(last,text.length);
  return content;
}

export function MarkedText({text,spans,focusId,related,selected,onLocate,guide}) {
  const prose=useRef(null);
  useLayoutEffect(()=>{
    if(!focusId)return;
    const pane=prose.current;
    const mark=pane.querySelector('mark[aria-current],mark[data-related]');
    if(!mark)return;
    function reveal(){
      if(!pane.clientHeight)return;
      const top=mark.getBoundingClientRect().top-pane.getBoundingClientRect().top;
      if(top<0 || top+mark.offsetHeight>pane.clientHeight)pane.scrollTop+=top-Math.min(12,pane.clientHeight/6);
    }
    reveal();
    if(!pane.closest('.panes-labels'))return;
    const observer=new ResizeObserver(reveal);
    observer.observe(pane);
    return ()=>observer.disconnect();
  },[focusId,related]);
  return <div className="marked-original">
    <h3>裁判理由原文</h3>
    <div ref={prose} className="marked-prose" tabIndex={0} role="region" aria-label="编号原文"><Runs text={text} spans={spans} guide={guide} focusId={focusId} selected={selected} related={related} onLocate={onLocate}/></div>
    {onLocate && <SourceActionsSlot/>}
  </div>;
}
export default MarkedText;

// A read-only textarea supplies the browser's native selection semantics. A
// non-interactive backdrop uses its client box (excluding the scrollbar), not
// its outer width, so resizing cannot shift a highlighted boundary.
export function SelectableText({text,spans,inputRef,mirrorRef,onLocate,onSelect,current,gap,guide,slice,events}) {
  useLayoutEffect(()=>{
    const field=inputRef.current, mirror=mirrorRef.current;
    function sync() {
      // The mirror sets the content height. Only match the usable width,
      // which can shrink by the native scrollbar on long documents.
      const scrollbar=field.offsetWidth-field.clientWidth;
      mirror.style.width='calc(100% - '+scrollbar+'px)';
      mirror.scrollTop=field.scrollTop;
      mirror.scrollLeft=field.scrollLeft;
    }
    sync();
    const observer=new ResizeObserver(sync);
    observer.observe(field);
    return ()=>observer.disconnect();
  },[inputRef,mirrorRef,text]);
  function pick(e) {
    const {selectionStart,selectionEnd}=e.currentTarget;
    if(selectionStart!==selectionEnd || e.shiftKey)return;
    const {start}=sourceRange(text,selectionStart,selectionEnd);
    const index=spans.findIndex(s=>s.start<=start && start<s.end);
    if(index!==-1)onLocate(index);
  }
  return <label>裁判理由原文
    <span className="marked-field">
      <span aria-hidden="true" ref={mirrorRef} className="marked-prose marked-mirror">
        <Runs text={text} spans={spans} current={current} gap={gap} guide={guide} slice={slice}/>{text.endsWith('\n')?'\u200b':null}
      </span>
      <textarea aria-label="裁判理由原文" className="case-source" rows={10} ref={inputRef}
        readOnly value={text} onClick={pick} onSelect={onSelect} {...events} onScroll={e=>{
          mirrorRef.current.scrollTop=e.currentTarget.scrollTop;
          mirrorRef.current.scrollLeft=e.currentTarget.scrollLeft;
        }}/>
    </span>
  </label>;
}

// Positions are cumulative percentages of the available space, excluding the
// separator handles. Keep the third pane stable while moving the first handle.
const layouts={
  cut:{initial:[58],minimum:[30,30]},
  labels:{initial:[56],minimum:[30,30]},
  graph:{initial:[30,48],minimum:[18,16,32]},
  reading:{initial:[66],minimum:[35,26]},
  practice:{initial:[32,60],minimum:[21,23,32]}
};
function storageKey(kind) { return 'argument-columns-v1-'+kind; }
function loadLayout(kind) {
  const {initial,minimum}=layouts[kind];
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey(kind)));
    if (Array.isArray(saved) && saved.length===initial.length && saved.every(Number.isInteger)
      && [...saved,100].every((p,i)=>p-(saved[i-1]||0)>=minimum[i])) return saved;
  } catch { /* Local storage may be unavailable. */ }
  return initial;
}

const paneNames=['原文','要素','论证图'];
const bothVisible=[false,false];

function Workspace({kind,editing,original,annotations,graph,excerpt,practice,initialPane,onPaneChange,paneRef,reading}) {
  const grid=useRef(null),drag=useRef(null);
  const [widthMode,setWidthMode]=useState('wide');
  const compact=widthMode==='tabs';
  const focused=reading && !compact;
  const layout=focused?'reading':practice?'practice':kind;
  const [expanded,setExpanded]=useState(false);
  const [pane,setActive]=useState(initialPane??(practice?0:2));
  useLayoutEffect(()=>{if(compact)onPaneChange?.(pane);},[compact,pane,onPaneChange]);
  React.useImperativeHandle(paneRef,()=>({showGraph:()=>setActive(2)}),[]);
  const active=editing?0:pane;
  const uid=React.useId();
  // Observe the actual pane width: editors can also be embedded in narrower
  // review layouts. Hidden panes stay mounted to keep drafts and selection.
  useLayoutEffect(()=>{
    if(kind!=='graph')return;
    const box=grid.current.parentElement;
    const measure=width=>setWidthMode(width<760?'tabs':width<=1060?'split':'wide');
    const observer=new ResizeObserver(([entry])=>measure(entry.contentRect.width));
    observer.observe(box);
    measure(box.getBoundingClientRect().width);
    return ()=>observer.disconnect();
  },[kind]);
  function tabKey(e,i){
    const last=paneNames.length-1;
    const next={ArrowLeft:i?i-1:last,ArrowRight:i===last?0:i+1,Home:0,End:last}[e.key];
    if(next==null)return;
    e.preventDefault();
    setActive(next);
    e.currentTarget.parentElement.children[next].focus();
  }
  function panel(i){
    const remember=()=>setActive(i);
    const actions={onPointerDownCapture:remember,onFocusCapture:remember};
    if(!compact)return actions;
    return {...actions,role:'tabpanel',id:uid+'-pane-'+i,'aria-labelledby':uid+'-tab-'+i,hidden:i!==active};
  }

  const {initial,minimum}=layouts[layout];
  const [widths,setWidths]=useState(()=>practice?
    {practice:loadLayout('practice'),reading:loadLayout('reading')}:{[kind]:loadLayout(kind)});
  const edges=widths[layout];
  // Keep manual folds per width range. Resizing within a range must never
  // close a column the user just opened, and tabs always show their content.
  const [folds,setFolds]=useState({wide:bothVisible,split:[false,true]});
  const folded=focused || compact?bothVisible:folds[widthMode];
  function setFolded(update){
    if(!compact && !focused)setFolds(prev=>({...prev,[widthMode]:update(prev[widthMode])}));
  }
  function showAnnotations(){
    setFolded(([original])=>[original,false]);
    setActive(1);
    requestAnimationFrame(()=>{
      const form=grid.current?.querySelector('.annotation-pane .version-form');
      if(!form)return;
      form.open=true;
      const search=form.querySelector('input[type=search]');
      search?.focus();
      search?.select();
    });
  }
  useLayoutEffect(()=>{
    if(kind!=='graph')return;
    // A selection made on the map while a pane was folded could not scroll
    // the hidden list. Bring that item back without scrolling the document.
    for(const pane of grid.current.querySelectorAll('.marked-prose,.case-unit-list,.version-relations,.practice-props')){
      if(!pane.clientHeight)continue;
      const item=pane.querySelector('[aria-current],[data-related]');
      if(!item)continue;
      const top=item.getBoundingClientRect().top-pane.getBoundingClientRect().top;
      if(top<0 || top+item.offsetHeight>pane.clientHeight)pane.scrollTop+=top-12;
    }
  },[kind,folded,compact,active]);
  function toggle(i,label) {
    if(kind!=='graph'||compact||focused)return null;
    const name=(folded[i]?'展开':'收起')+label+'栏';
    return <button type="button" className="pane-toggle" aria-label={name} title={name}
      aria-expanded={!folded[i]} onClick={()=>setFolded(before=>before.map((v,j)=>j===i?!v:v))}>
      <svg viewBox="0 0 20 20" width="18" height="18" stroke="currentColor" fill="none" strokeWidth="1.5"
        strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M3 3v14M16 4l-6 6 6 6"/>
      </svg>
      {folded[i] && <span>{label}</span>}
    </button>;
  }
  function apply(next,remember) {
    setWidths(prev=>({...prev,[layout]:next}));
    if(remember) {
      try {localStorage.setItem(storageKey(layout),JSON.stringify(next));} catch { /* session only */ }
    }
  }
  function handle(i,name) {
    const min=(edges[i-1]||0)+minimum[i],max=(edges[i+1]||100)-minimum[i+1];
    const change=(value,remember)=>apply(edges.map((p,n)=>n===i?Math.max(min,Math.min(max,Math.round(value))):p),remember);
    function move(e,done) {
      const start=drag.current;
      if(!start || start.pointerId!==e.pointerId)return;
      change(start.edge+100*(e.clientX-start.x)/start.width,done);
      if(done)drag.current=null;
    }
    function key(e) {
      const step=e.shiftKey?5:1;
      const value={ArrowLeft:edges[i]-step,ArrowRight:edges[i]+step,Home:min,End:max}[e.key];
      if(e.key==='Enter')apply(initial,true);
      else if(typeof value==='number')change(value,true);
      else return;
      e.preventDefault();
    }
    return <div className="pane-separator" tabIndex={0} role="separator" aria-orientation="vertical"
      aria-label={name} aria-valuemin={min} aria-valuemax={max} aria-valuenow={edges[i]} aria-valuetext={edges[i]+'%'}
      title="拖动或按左右键调节宽度，双击或按回车恢复默认比例" onKeyDown={key} onDoubleClick={()=>apply(initial,true)}
      onPointerDown={e=>{
        if(!e.isPrimary || e.button!==0)return;
        const width=grid.current.clientWidth-edges.length*e.currentTarget.offsetWidth;
        drag.current={pointerId:e.pointerId,x:e.clientX,width,edge:edges[i]};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>move(e,false)} onPointerUp={e=>move(e,true)}
      onPointerCancel={()=>{drag.current=null;}}/>;
  }
  // A folded column lends its width to the graph. Keep both editors mounted
  // so a half-completed relation form survives opening and closing a column.
  const columns=edges.map((p,i)=>{
    if(folded[i])return '36px 0px';
    const fraction=(p-(edges[i-1]||0))/100;
    return `minmax(0,calc((100% - ${edges.length*12}px) * ${fraction})) 12px`;
  }).concat('minmax(0,1fr)').join(' ');
  const onGraph=compact && active===2;
  return <div className="pane-viewport" data-graph-chrome={onGraph?(expanded?'full':'compact'):undefined}>
    {compact && <>
      <div className="pane-tabs" inert={editing} role="tablist" aria-label="标注工作区">
        {paneNames.map((name,i)=><button type="button" role="tab" key={name}
          id={uid+'-tab-'+i} aria-controls={uid+'-pane-'+i} aria-selected={active===i}
          tabIndex={active===i?0:-1} onKeyDown={e=>tabKey(e,i)} onClick={()=>setActive(i)}>{name}</button>)}
      </div>
      {onGraph && <button type="button" className="pane-chrome" aria-expanded={expanded}
        onClick={()=>setExpanded(!expanded)}>{expanded?'精简界面':'展开界面'}</button>}
      {active===2 && <button type="button" className="pane-excerpt" onClick={()=>{
        setActive(0);
        document.getElementById(uid+'-tab-0')?.focus();
      }}><span>{excerpt || '点选命题可定位原文'}</span>查看原文</button>}
    </>}
    <div ref={grid} data-reading={focused||undefined} className={'adjustable-panes panes-'+kind} style={compact?undefined:{gridTemplateColumns:columns}}>
      <div {...panel(0)} className="workspace-pane original-pane" data-folded={folded[0]||undefined}>{toggle(0,'原文')}{original}</div>
      {!compact && handle(0,'调整原文栏宽度')}
      <div {...panel(1)} inert={editing} className="workspace-pane annotation-pane" data-folded={folded[1]||undefined}>{toggle(1,'要素与关系')}{annotations}</div>
      {kind==='graph' && <>{!compact && !focused && handle(1,'调整论证图栏宽度')}<div hidden={focused} {...panel(2)} inert={editing} className="workspace-pane diagram-pane">{typeof graph==='function'?graph(showAnnotations):graph}</div></>}
    </div>
    {practice && compact && active===0 && excerpt && <button type="button" className="button primary pane-mark" onClick={()=>{
      setActive(1);
      document.getElementById(uid+'-tab-1')?.focus();
    }}>标注所选文字</button>}
  </div>;
}
export function AdjustableWorkspace({editing=false,original,annotations,graph,excerpt,cut=false,practice=false,initialPane,onPaneChange,paneRef,reading=false}) {
  const kind=graph?'graph':cut?'cut':'labels';
  return <Workspace key={kind} reading={reading} paneRef={paneRef} kind={kind} editing={editing} practice={practice} initialPane={initialPane} onPaneChange={onPaneChange} original={original} annotations={annotations} graph={graph} excerpt={excerpt}/>;
}

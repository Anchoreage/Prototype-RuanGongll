import React,{useLayoutEffect,useRef,useState} from 'react';
import './markedText.css';

// Keep the text nodes identical to the original, including all gaps and
// whitespace. Numbering is painted by CSS and never counts towards offsets.
function Runs({text,spans,focusId,related,onLocate}) {
  const content=[];
  let last=0;
  for (const [index,{start,end,label,id}] of spans.entries()) {
    if (start>last) content.push(text.slice(last,start));
    content.push(<mark key={start} data-number={'p'+(index+1)} data-start={start} data-end={end}
      {...(onLocate && {role:'button',tabIndex:0,'aria-current':focusId===id||undefined,'data-related':related?.has(id)||undefined,
        onClick:()=>onLocate(id),onKeyDown:e=>{
          if(e.key==='Enter'||e.key===' '){e.preventDefault();onLocate(id);}
        }})}
      title={'p'+(index+1)+(label?' · '+label:'')+' ['+start+', '+end+')'}>{text.slice(start,end)}</mark>);
    last=end;
  }
  if (last<text.length) content.push(text.slice(last));
  return content;
}

export function MarkedText({text,spans,focusId,related,onLocate}) {
  const prose=useRef(null);
  useLayoutEffect(()=>{
    if(!focusId)return;
    const pane=prose.current;
    const mark=pane.querySelector('mark[aria-current],mark[data-related]');
    if(!mark)return;
    const top=mark.getBoundingClientRect().top-pane.getBoundingClientRect().top;
    if(top<14 || top+mark.offsetHeight>pane.clientHeight)pane.scrollTop+=top-22;
  },[focusId,related]);
  return <div className="marked-original">
    <h3>裁判理由原文</h3>
    <div ref={prose} className="marked-prose" tabIndex={0} role="region" aria-label="编号原文"><Runs text={text} spans={spans} focusId={focusId} related={related} onLocate={onLocate}/></div>
  </div>;
}
export default MarkedText;

// A read-only textarea supplies the browser's native selection semantics. A
// non-interactive backdrop uses its client box (excluding the scrollbar), not
// its outer width, so resizing cannot shift a highlighted boundary.
export function SelectableText({text,spans,inputRef,mirrorRef,onLocate}) {
  useLayoutEffect(()=>{
    const field=inputRef.current, mirror=mirrorRef.current;
    function sync() {
      mirror.style.width=field.clientWidth+'px';
      mirror.style.height=field.clientHeight+'px';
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
    const index=spans.findIndex(s=>s.start<=selectionStart && selectionStart<s.end);
    if(index!==-1)onLocate(index);
  }
  return <label>裁判理由原文
    <span className="marked-field">
      <span aria-hidden="true" ref={mirrorRef} className="marked-prose marked-mirror">
        <Runs text={text} spans={spans}/>{text.endsWith('\n')?'\u200b':null}
      </span>
      <textarea aria-label="裁判理由原文" className="case-source" rows={10} ref={inputRef}
        readOnly value={text} onClick={pick} onScroll={e=>{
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
  labels:{initial:[45],minimum:[30,30]},
  graph:{initial:[31,56],minimum:[18,20,32]}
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

function Workspace({kind,original,annotations,graph}) {
  const {initial,minimum}=layouts[kind];
  const [edges,setEdges]=useState(()=>loadLayout(kind));
  const grid=useRef(null),drag=useRef(null);
  function apply(next,remember) {
    setEdges(next);
    if(remember) {
      try {localStorage.setItem(storageKey(kind),JSON.stringify(next));} catch { /* session only */ }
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
  const columns=[...edges,100].map((p,i)=>'minmax(0,'+(p-(edges[i-1]||0))+'fr)').join(' 12px ');
  return <div className="pane-viewport">
    <div ref={grid} className={'adjustable-panes panes-'+kind} style={{gridTemplateColumns:columns}}>
      <div className="workspace-pane original-pane">{original}</div>
      {handle(0,'调整原文栏宽度')}
      <div className="workspace-pane annotation-pane">{annotations}</div>
      {kind==='graph' && <>{handle(1,'调整论证图栏宽度')}<div className="workspace-pane diagram-pane">{graph}</div></>}
    </div>
  </div>;
}
export function AdjustableWorkspace({original,annotations,graph,cut=false}) {
  const kind=graph?'graph':cut?'cut':'labels';
  return <Workspace key={kind} kind={kind} original={original} annotations={annotations} graph={graph}/>;
}

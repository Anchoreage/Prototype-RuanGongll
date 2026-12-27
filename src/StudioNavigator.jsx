import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {labelBase} from './annotationRules';
import {ToolIcon} from './StudioTools';
import {relatedPropositions} from './graphEditing';
import {paperRuns} from './StudioPaper';

function Divider({panel}){
  const handle=useRef(null),drag=useRef(null);
  useLayoutEffect(()=>{
    const node=panel.current,slider=handle.current;
    function measure(){
      const max=parseFloat(getComputedStyle(node).maxWidth);
      if(!Number.isFinite(max))return;
      slider.setAttribute('aria-valuemax',Math.round(max));
      slider.setAttribute('aria-valuenow',node.offsetWidth);
    }
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(node.parentElement);
    return ()=>observer.disconnect();
  },[panel]);
  function resize(value){
    const node=panel.current;
    const max=parseFloat(getComputedStyle(node).maxWidth);
    if(value>=max-.5)node.style.removeProperty('--nav-width');
    else node.style.setProperty('--nav-width',Math.max(104,Math.round(value))+'px');
  }
  return <div ref={handle} className="aw-divider" tabIndex={0} role="separator" aria-orientation="vertical"
    aria-valuemin={104} aria-controls="aw-nav" aria-label="命题栏宽度" title="拖动调整命题栏宽度，双击复原"
    onPointerDown={e=>{
      if(e.button!==0||!e.isPrimary)return;
      drag.current={id:e.pointerId,left:e.clientX,width:panel.current.offsetWidth};
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerMove={e=>{
      const start=drag.current;
      if(start?.id===e.pointerId)resize(start.width+e.clientX-start.left);
    }}
    onLostPointerCapture={()=>{drag.current=null;}} onDoubleClick={()=>resize(Infinity)}
    onKeyDown={e=>{
      const step=e.shiftKey?32:8,w=panel.current.offsetWidth;
      const next={ArrowLeft:w-step,ArrowRight:w+step,Home:104,End:Infinity}[e.key];
      if(next!==undefined){e.preventDefault();resize(next);}
    }}/>;
}

// A review keeps the original in reading order. Markers are annotations on
// the text, not part of it, even for a proposition crossing a paragraph.
function ReviewSource({session,nums,current,byId,onLocate,onPreview,open}){
  const {props,text,guide}=session;
  const root=useRef(null);
  const groups=useMemo(()=>paperRuns(text,props),[text,props]);
  const related=new Set([current,...relatedPropositions(byId,current).map(p=>p.id)]);
  useLayoutEffect(()=>{
    const first=root.current.querySelector('mark[aria-current]');
    first?.scrollIntoView({block:'nearest'});
  },[current,open]);
  function passage(part){
    if(typeof part==='string')return part;
    const {target:p,start,end}=part;
    const number=nums[p.id],code=p.label||'待标';
    return <mark key={p.id} role="button" tabIndex={p.start===start?0:-1}
      data-ink={labelBase(p.label,guide)} data-number={number} data-caption={p.start===start?number:undefined}
      aria-label={number+' '+code+' '+text.slice(p.start,p.end)} title={number+' · '+code}
      aria-current={related.has(p.id)||undefined}
      onPointerEnter={e=>{if(e.pointerType!=='touch')onPreview(p.id);}}
      onPointerLeave={()=>onPreview(null)} onFocus={()=>onPreview(p.id)} onBlur={()=>onPreview(null)}
      onClick={()=>onLocate(p.id)}
      onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onLocate(p.id);}}}>
      {text.slice(start,end)}
    </mark>;
  }
  return <div ref={root} className="aw-scroll aw-review-source" role="region" aria-label="复核原文">
    {groups.map((runs,i)=><p key={i}>{runs.map(passage)}</p>)}
  </div>;
}

export default function StudioNavigator({session,nums,mode,current,onLocate,onPreview,open,onClose,reviewGraph,byId}){
  const {props,text,guide}=session;
  const panel=useRef(null),selected=useRef(null);
  const [onlyMissing,setFilter]=useState(false);
  const graph=mode==='graph',cut=mode==='cut';
  const filtered=onlyMissing && !cut;
  const rows=filtered?props.filter(p=>!p.label || (graph && current===p.id)):props;
  const filterLabel=filtered?'查看全部命题':'只看待标命题';
  useLayoutEffect(()=>{
    selected.current?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[current,open,mode,filtered]);
  return <>
    <aside className="aw-dock aw-nav" id="aw-nav" ref={panel} aria-label="命题浏览">
      <header><h2>{reviewGraph?'原文':'命题'}</h2>{!reviewGraph && <span className="aw-count">{rows.length}</span>}
        {!reviewGraph && !cut && <button className="aw-filter" title={filterLabel} aria-label={filterLabel}
          aria-pressed={filtered} onClick={()=>setFilter(!onlyMissing)}><ToolIcon name="filter"/></button>}
        <button className="aw-close" aria-label="关闭浏览" onClick={onClose}><ToolIcon name="close"/></button>
      </header>
      {reviewGraph?<ReviewSource {...{session,nums,current,byId,onLocate,onPreview,open}}/>:
      <div className="aw-scroll aw-list" onPointerLeave={()=>onPreview(null)} onBlur={()=>onPreview(null)}>
        {rows.map(p=>{
          const chosen=p.id===current,summary=text.slice(p.start,p.end);
          const subtype=guide.subtypes?.find(t=>t.code===p.label);
          return <button className="aw-entry" key={p.id} data-number={nums[p.id]}
            ref={chosen?selected:null} aria-current={chosen||undefined}
            data-ink={labelBase(p.label,guide)}
            onPointerMove={e=>{if(graph && e.pointerType!=='touch')onPreview(p.id);}}
            onFocus={e=>{if(graph && e.target.matches(':focus-visible'))onPreview(p.id);}}
            onClick={()=>onLocate(p.id)}>
            <span className="aw-num">{nums[p.id]}</span><span className="aw-summary">{summary}</span>
            <strong>{p.label || '—'}</strong>
            {subtype && <span className="aw-subtype">{subtype.name}</span>}
          </button>;
        })}
        {!rows.length && <p>{props.length?'没有待标命题':'尚未切割'}</p>}
      </div>}
    </aside>
    <Divider panel={panel}/>
  </>;
}

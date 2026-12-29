import React,{useLayoutEffect,useRef,useState} from 'react';
import {labelBase} from './annotationRules';
import {ToolIcon} from './StudioTools';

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

// Measure the actual wrapped sentence, keeping it wrapped while the old row
// closes. An interrupted transition continues from its current visible height.
function unfold(row,expanded,animate){
  if(!row?.isConnected)return;
  const from=row.getBoundingClientRect().height;
  for(const motion of row.getAnimations())if(motion.id==='aw-unfold')motion.cancel();
  row.toggleAttribute('data-unfolded',expanded);
  if(!animate || !from)return;
  const to=row.getBoundingClientRect().height;
  if(Math.abs(to-from)<.5)return;
  if(!expanded)row.setAttribute('data-unfolded','');
  const frames=[{height:from+'px',easing:'cubic-bezier(.23,.68,.25,1)'}];
  if(expanded && to>from){
    const settle=Math.min(2,(to-from)*.04);
    frames.push({height:(to+settle)+'px',offset:.76,easing:'ease-in-out'});
  }
  frames.push({height:to+'px'});
  const motion=row.animate(frames,{id:'aw-unfold',duration:expanded?320:240,fill:'forwards'});
  motion.onfinish=()=>{
    if(!row.hasAttribute('aria-current'))row.removeAttribute('data-unfolded');
    motion.cancel();
  };
}

export default function StudioNavigator({session,nums,mode,showLabels,canFilter,current,onLocate,onPreview,open,onClose}){
  const {props,text,guide}=session;
  const panel=useRef(null),selected=useRef(null),previous=useRef();
  const [onlyMissing,setFilter]=useState(false);
  const graph=mode==='graph',cut=mode==='cut';
  const filtered=canFilter && onlyMissing && !cut;
  const rows=filtered?props.filter(p=>!p.label || (graph && current===p.id)):props;
  const filterLabel=filtered?'查看全部命题':'只看待标命题';
  useLayoutEffect(()=>{
    const row=selected.current,last=previous.current;
    previous.current=row;
    if(last!==row){
      const animate=last!==undefined && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      unfold(last,false,animate);
      unfold(row,true,animate);
    }
    if(!row)return;
    const reveal=()=>row.scrollIntoView({block:'nearest',inline:'nearest'});
    reveal();
    const observer=new ResizeObserver(reveal);
    observer.observe(row);
    if(last?.isConnected && last!==row)observer.observe(last);
    return ()=>observer.disconnect();
  },[current,open,mode,filtered]);
  return <>
    <aside className="aw-dock aw-nav" id="aw-nav" ref={panel} aria-label="命题浏览">
      <header><h2>命题</h2><span className="aw-count">{rows.length}</span>
        {canFilter && !cut && <button className="aw-filter" title={filterLabel} aria-label={filterLabel}
          aria-pressed={filtered} onClick={()=>setFilter(!onlyMissing)}><ToolIcon name="filter"/></button>}
        <button className="aw-close" aria-label="关闭浏览" onClick={onClose}><ToolIcon name="close"/></button>
      </header>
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
            {showLabels && <strong>{p.label || '—'}</strong>}
            {showLabels && subtype && <span className="aw-subtype">{subtype.name}</span>}
          </button>;
        })}
        {!rows.length && <p>{props.length?'没有待标命题':'尚未切割'}</p>}
      </div>
    </aside>
    <Divider panel={panel}/>
  </>;
}

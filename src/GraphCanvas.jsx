import React,{useId,useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {usePanZoom} from './DiagramView';
import {Tool} from './GraphTools';
import {alignedPoint,clamp,editorLayout,editorPath,nodeCaption,placedLayout,traceNodes} from './graphEditorLayout';

function remembered(key){
  try{return key ? new Map(JSON.parse(localStorage.getItem(key))) : new Map();}
  catch{return new Map();}
}

const arrows={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};

function Overview({points,edges,bounds,offset,zoom,view,viewport,active}) {
  const {width,height}=bounds;
  function seek(e){
    const box=viewport.current,screen=e.currentTarget.getScreenCTM();
    if(!box || !screen)return;
    // A hidden or collapsing SVG can have a singular matrix. Some browsers
    // throw on inversion while others return a matrix filled with NaN.
    let point;
    try{
      point=new DOMPoint(e.clientX,e.clientY).matrixTransform(screen.inverse());
    }catch{return;}
    if(!Number.isFinite(point.x) || !Number.isFinite(point.y))return;
    box.scrollTo(point.x*zoom-view.width/2,point.y*zoom-view.height/2);
    if(e.type==='pointerdown')e.currentTarget.setPointerCapture(e.pointerId);
  }
  function key(e){
    const delta=arrows[e.key];
    if(!delta)return;
    e.preventDefault();
    viewport.current?.scrollBy(delta[0]*view.width/2,delta[1]*view.height/2);
  }
  return <svg viewBox={'0 0 '+width+' '+height} className="ge-overview" tabIndex={0} role="group"
    aria-label="小地图，点击定位或按方向键平移" onKeyDown={key}
    onPointerDown={e=>{if(e.button===0)seek(e);}}
    onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))seek(e);}}>
    <g transform={'translate(0 '+offset+')'}>
      {edges.map((e,i)=><path key={i} d={e.path}/>)}
      {Array.from(points.values(),({node,x,y,hw,hh})=><rect key={node.id} x={x-hw} y={y-hh}
        width={2*hw} height={2*hh} rx={node.kind==='prop'?5:hh} className={node.id===active?'active':''}/>)}
    </g>
    <rect x={view.x/zoom} y={view.y/zoom} width={Math.min(view.width/zoom,width)} height={Math.min(view.height/zoom,height)}/>
  </svg>;
}

function Preview({point,view,zoom,offset,bounds,text,guide}) {
  const {node,x,y,hh}=point;
  const code=node.kind==='prop'?node.label:node.type;
  const entry=(node.kind==='prop'?[...guide.tags,...(guide.subtypes||[])]:guide.relations).find(n=>n.code===code);
  const width=Math.min(255,view.width-16);
  const px=x*zoom-view.x+Math.max(0,view.width-bounds.width*zoom)/2;
  const py=(y+offset)*zoom-view.y+Math.max(0,view.height-bounds.height*zoom)/2;
  const above=py>view.height/2;
  return <div role="tooltip" className="ge-preview" style={{width,left:clamp(px-width/2,8,view.width-width-8),
    top:py+(above?-1:1)*(hh*zoom+9),transform:above?'translateY(-100%)':undefined}}>
    <strong>{node.number} · {code}　{entry?.name}</strong>
    <p>{node.kind==='prop'?text.slice(node.start,node.end):node.label}</p>
  </div>;
}

export default function GraphCanvas({ref,layoutKey,nodes,text,guide,visible=true,selected,editingId,focusId,moving,snap,disabled,directed,onPick,onConnect,fitOnResize=false}) {
  const {controls,pan,viewport,view,zoom,scale,keyboard,fit}=usePanZoom();
  const key=layoutKey?'graph-layout-v1:'+layoutKey:null;
  const [positions,setPositions]=useState(()=>remembered(key));
  const [line,setLine]=useState(null),[guides,setGuides]=useState(null),[hover,setHover]=useState(null);
  const vertical=!fitOnResize || view.width<780;
  const base=useMemo(()=>editorLayout(nodes,view.width,vertical),[nodes,view.width,vertical]);
  const layout=useMemo(()=>placedLayout(base,positions),[base,positions]);
  const {points,width}=layout;
  // Anchor the unmoved graph. Extending the canvas for a dragged node must
  // not recenter every other node or consume part of the pointer movement.
  const frame=fitOnResize ? view.height/zoom : view.height/Math.min(zoom,1);
  const offset=Math.max(0,(frame-base.height)/2);
  const height=Math.max(frame,layout.height+offset);
  // Keep symmetric space around the original center when fitting moved nodes.
  const content={width,height:fitOnResize ? base.height : Math.max(view.height,2*layout.height-base.height)};
  const edges=useMemo(()=>layout.edges.map(edge=>({
    ...edge,path:editorPath(edge,points.get(edge.from),points.get(edge.to))
  })),[layout.edges,points]);
  const bounds={width,height};
  const labelSize=fitOnResize?14:clamp(11/zoom,14,18);
  const plane=useRef(null),drag=useRef(null),suppressClick=useRef(false);
  const automatic=useRef({level:1,width:0});
  const marker='graph-arrow-'+useId().replace(/[^a-z0-9_-]/gi,'');
  const active=points.has(focusId)?focusId:editingId;
  // A hover previews the chain without moving the viewport or replacing a pinned selection.
  const traceId=active ?? (points.has(hover)?hover:null);
  const trace=useMemo(()=>traceId?traceNodes(edges,traceId):null,[edges,traceId]);
  const direction=id=>id===traceId?'current':trace?.up.has(id)?'upstream':trace?.down.has(id)?'downstream':trace?'unrelated':'';
  useImperativeHandle(ref,()=>({
    reset(){
      store(new Map());
      automatic.current.width=0;
      scale(Math.min(1,view.width/base.width,view.height/base.height),true);
      setHover(null);
    },
    keyboard(e){keyboard(e,content);}
  }));
  // Start with every node visible, also after opening a previously hidden panel.
  useLayoutEffect(()=>{
    if(!visible || !view.width || !view.height || !viewport.current.clientWidth)return;
    if(fitOnResize){fit(width,base.height);return;}
    // A selection toolbar changes only the viewport height. Preserve both
    // zoom and pan unless the graph or its containing column changed size.
    const last=automatic.current;
    const keepPosition=selected.length || editingId || moving || viewport.current.scrollTop || viewport.current.scrollLeft;
    if(drag.current || (last.width===view.width &&
      (zoom!==last.level || (keepPosition && last.graphWidth===width && last.graphHeight===base.height))))return;
    const level=Math.min(1,view.width/width,view.height/content.height);
    automatic.current={level,width:view.width,graphWidth:width,graphHeight:base.height};
    scale(level,true);
  },[fitOnResize,visible,view.width,view.height,width,base.height]);
  // The lecture's “阅读节点” zoom follows the current step. In the editor
  // keep the user's pan/zoom anchor until they choose another node.
  const lectureZoom=fitOnResize ? zoom : null;
  const canLocate=visible && view.width>0 && view.height>0;
  useLayoutEffect(()=>{
    if(!canLocate || !active)return;
    const box=viewport.current;
    const node=plane.current.querySelector('[data-graph-node="'+CSS.escape(active)+'"]');
    if(!node || !box.clientWidth)return;
    // Only pan the clipped axis, leaving some context beyond the chosen node.
    const bounds=node.getBoundingClientRect(),area=box.getBoundingClientRect();
    function amount(start,size,available){
      const margin=Math.min(38,Math.max(0,(available-size)/2));
      if(size>available)return start+(size-available)/2;
      if(start<4)return start-margin;
      if(start+size>available-4)return start+size+margin-available;
      return 0;
    }
    const dx=amount(bounds.left-area.left,bounds.width,box.clientWidth);
    const dy=amount(bounds.top-area.top,bounds.height,box.clientHeight);
    if(dx||dy)box.scrollBy(dx,dy);
  },[active,canLocate,lectureZoom]);
  function store(next){
    setPositions(next);
    try{if(key)localStorage.setItem(key,JSON.stringify([...next]));}catch{/* Session-only layout */}
  }
  function shift(id,x,y,align=false){
    const {hw,hh}=points.get(id);
    const point=alignedPoint(points,id,x,y,align?7/zoom:0);
    const next=new Map(positions);
    next.set(id,{x:clamp(point.x,hw+6,width-hw-6)/width,y:clamp(point.y,hh+6,base.height+800)});
    setGuides(align?point.guides:null);
    return next;
  }
  function keydown(e,id){
    if(e.currentTarget.closest('fieldset:disabled'))return;
    if(e.key==='Enter'||e.key===' '){
      if(!e.ctrlKey && !e.metaKey){e.preventDefault();onPick(id);}
      return;
    }
    const delta=arrows[e.key];
    if(!delta)return;
    const {x,y}=points.get(id);
    e.preventDefault();
    if(moving && !disabled){
      const step=e.shiftKey?32:8;
      store(shift(id,x+delta[0]*step,y+delta[1]*step));
      return;
    }
    let near=null,best=Infinity;
    for(const p of points.values()){
      const dx=p.x-x,dy=p.y-y,along=dx*delta[0]+dy*delta[1];
      const distance=along+2*Math.abs(dx*delta[1]-dy*delta[0]);
      if(along>0 && distance<best){near=p.node.id;best=distance;}
    }
    if(near)plane.current.querySelector('[data-graph-node="'+CSS.escape(near)+'"]')?.focus();
  }
  function begin(e,id){
    if(e.currentTarget.closest('fieldset:disabled') || !e.isPrimary || e.button!==0)return;
    suppressClick.current=false;setHover(null);
    if(disabled)return;
    drag.current={id,origin:points.get(id),positions,pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e){
    const start=drag.current;
    if(!start || start.pointer!==e.pointerId)return;
    if(!start.moved && Math.hypot(e.clientX-start.x,e.clientY-start.y)<5)return;
    start.moved=true;
    if(moving){
      start.next=shift(start.id,start.origin.x+(e.clientX-start.x)/zoom,start.origin.y+(e.clientY-start.y)/zoom,snap&&!e.altKey);
      setPositions(start.next);
      return;
    }
    const rect=plane.current.getBoundingClientRect();
    setLine({id:start.id,x:(e.clientX-rect.left)/zoom,y:(e.clientY-rect.top)/zoom-offset});
  }
  function end(e){
    const start=drag.current;
    if(!start || start.pointer!==e.pointerId)return;
    drag.current=null;setLine(null);setGuides(null);
    if(!start.moved)return;
    suppressClick.current=true;
    if(start.next){store(start.next);return;}
    const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-graph-node]');
    if(!disabled && hit && plane.current?.contains(hit))onConnect(start.id,hit.dataset.graphNode);
  }
  function cancel(){
    if(drag.current?.next)setPositions(drag.current.positions);
    drag.current=null;setLine(null);setGuides(null);
  }
  const origin=line && points.get(line.id);
  return <div className="ge-canvas" onKeyDown={e=>{
    if(e.key==='Escape'){
      setHover(null);
      if(drag.current){cancel();e.preventDefault();}
    }
  }}>
    <div {...pan} className={'graph-editor-scroll'+(moving?' reposition':'')} aria-label="论证图画布"
      onScroll={e=>{pan.onScroll(e);setHover(null);}}>
      <div ref={plane} className="graph-editor-plane" style={{height:height*zoom,width:width*zoom,'--node-label-size':labelSize+'px'}}
        onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}>
        <svg viewBox={'0 '+(-offset)+' '+width+' '+height} preserveAspectRatio="none" role="group" aria-label="命题与关系图节点">
          <defs><marker id={marker} markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11"
            viewBox="0 0 8 8" refX="7.5" refY="4" orient="auto">
            <path d="M0 0 L8 4 L0 8Z" fill="context-stroke"/>
          </marker></defs>
          {edges.map(({from,to,owner,type,arrow,path},i)=>{
            const highlighted=owner===editingId || (trace && ((trace.up.has(from)&&trace.up.has(to)) || (trace.down.has(from)&&trace.down.has(to))));
            return <path key={i} className={'ge-edge edge-'+type+(highlighted?' is-active':trace?' ge-dim':'')} d={path}
              markerEnd={arrow?'url(#'+marker+')':undefined}/>;
          })}
          {guides?.x!=null && <path className="ge-align" d={'M'+guides.x+' '+(-offset)+'v'+height}/>}
          {guides?.y!=null && <path className="ge-align" d={'M0 '+guides.y+'h'+width}/>}
          {Array.from(points.values(),({x,y,hw,hh,node})=><g key={node.id} role="button" data-graph-node={node.id} data-node-id={node.id}
            data-label-base={node.kind==='prop'?node.base:undefined}
            data-trace={direction(node.id)} className={'graph-object '+node.kind+(editingId===node.id?' editing':'')}
            transform={'translate('+x+' '+y+')'} aria-label={'图节点 '+node.number}
            aria-description={node.kind==='prop'?text.slice(node.start,node.end):node.label}
            tabIndex={0} aria-pressed={selected.includes(node.id)} aria-current={node.id===active||undefined}
            onPointerEnter={()=>{if(!drag.current)setHover(node.id);}} onPointerLeave={()=>setHover(null)}
            onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))setHover(node.id);}} onBlur={()=>setHover(null)}
            onPointerDown={e=>begin(e,node.id)} onKeyDown={e=>keydown(e,node.id)}
            onClick={e=>{
              if(e.detail>0 && suppressClick.current){suppressClick.current=false;return;}
              if(!e.currentTarget.closest('fieldset:disabled'))onPick(node.id);
            }}>
            <rect x={-hw} y={-hh} width={2*hw} height={2*hh} rx={node.kind==='relation'?hh:7}/>
            {node.kind==='prop' && <line className="ge-type-mark" aria-hidden="true"
              x1={-hw+3} x2={-hw+3} y1={6-hh} y2={hh-6}/>}
            <text x="0" y="5" textAnchor="middle">{nodeCaption(node)}</text>
          </g>)}
          {origin && <path className="graph-editor-drag" d={'M '+origin.x+' '+origin.y+' L '+line.x+' '+line.y} markerEnd={directed?'url(#'+marker+')':undefined}/>}
        </svg>
      </div>
    </div>
    {points.has(hover) && !drag.current && <Preview point={points.get(hover)} {...{view,zoom,offset,bounds,text,guide}}/>}
    <div className="ge-bottom">
      {controls(content,fitOnResize && (width>view.width || base.height>view.height) && <Tool title={zoom<1?'放大并定位当前节点':'适应画布'}
        onClick={()=>zoom<1 ? scale(1) : fit(width,base.height)}>{zoom<1?'阅读节点':'查看全图'}</Tool>)}
      <Overview {...{points,edges,bounds,offset,zoom,view,viewport,active}}/>
    </div>
  </div>;
}

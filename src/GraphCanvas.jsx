import React,{useId,useLayoutEffect,useMemo,useRef,useState} from 'react';

import {usePanZoom} from './DiagramView';

function remembered(key){
  try{return key ? new Map(JSON.parse(localStorage.getItem(key))) : new Map();}
  catch{return new Map();}
}

const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));

// This view keeps separate targets for every stored object, including members that
// share a symbol in the guide's printed diagram. Edges are derived from the relations.
function diagram(nodes,width,positions) {
  const points=new Map();
  const elements=nodes.filter(n=>n.kind==='prop');
  const relations=nodes.filter(n=>n.kind==='relation');
  const firstY=46,rowHeight=54;
  elements.forEach((node,i)=>points.set(node.id,{x:Math.round(width*0.18),y:firstY+i*rowHeight,node}));
  const usedRows=new Set();
  const edges=[];
  for(const node of relations) {
    const adjacent=[...node.sources,node.target].map(id=>points.get(id)).filter(Boolean);
    // Keep the relationship and its endpoints visible together while editing a long text.
    const middle=adjacent.length ? adjacent.reduce((sum,p)=>sum+p.y,0)/adjacent.length : firstY;
    const preferred=Math.max(0,Math.round((middle-firstY)/rowHeight));
    let row=preferred;
    for(let offset=1;usedRows.has(row);offset++) {
      row=preferred>=offset && !usedRows.has(preferred-offset) ? preferred-offset : preferred+offset;
    }
    usedRows.add(row);
    points.set(node.id,{x:Math.round(width*0.74),y:firstY+row*rowHeight,node});
    for(const id of node.sources)edges.push({from:id,to:node.id,owner:node.id,type:node.base||node.type,directed:!['J','I'].includes(node.base||node.type)});
    if(node.target)edges.push({from:node.id,to:node.target,owner:node.id,type:node.base||node.type,directed:true});
  }
  for(const [id,position] of positions){
    const point=points.get(id);
    if(!point || !Number.isFinite(position?.x) || !Number.isFinite(position.y))continue;
    point.x=clamp(Math.round(position.x*width),46,width-46);
    point.y=clamp(position.y,22,firstY+rowHeight*nodes.length+200);
  }
  const height=Math.max(125,...Array.from(points.values(),p=>p.y+42));
  return {points,edges,height};
}
function pathBetween(a,b) {
  if (a.x!==b.x && Math.abs(a.x-b.x)<82 && Math.abs(a.y-b.y)>35){
    const dir=b.y>a.y?1:-1;
    return 'M '+a.x+' '+(a.y+16*dir)+' C '+a.x+' '+(a.y+32*dir)+' '+b.x+' '+(b.y-32*dir)+' '+b.x+' '+(b.y-16*dir);
  }
  if (a.x===b.x){
    const bend=a.x+Math.min(104,62+Math.abs(b.y-a.y)/8);
    return 'M '+(a.x+38)+' '+a.y+' C '+bend+' '+a.y+' '+bend+' '+b.y+' '+(b.x+38)+' '+b.y;
  }
  const dir=b.x>a.x?1:-1;
  return 'M '+(a.x+38*dir)+' '+a.y+' C '+(a.x+110*dir)+' '+a.y+' '+(b.x-110*dir)+' '+b.y+' '+(b.x-38*dir)+' '+b.y;
}

export default function GraphCanvas({layoutKey,nodes,text,selected,editingId,disabled,directed,onPick,onConnect}) {
  const {controls,pan,viewport,zoom,scale}=usePanZoom();
  const key=layoutKey?'graph-layout-v1:'+layoutKey:null;
  const [positions,setPositions]=useState(()=>remembered(key));
  const [moving,setMoving]=useState(false);
  const [width,setWidth]=useState(500);
  const {points,edges,height}=useMemo(()=>diagram(nodes,width,positions),[nodes,width,positions]);
  const plane=useRef(null),drag=useRef(null),suppressClick=useRef(false);
  const [line,setLine]=useState(null);
  const marker='graph-arrow-'+useId().replace(/[^a-z0-9_-]/gi,'');
  useLayoutEffect(()=>{
    const element=viewport.current;
    const measure=()=>setWidth(Math.max(285,element.clientWidth));
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(element);
    return ()=>observer.disconnect();
  },[viewport]);
  function store(next){
    setPositions(next);
    try{if(key)localStorage.setItem(key,JSON.stringify([...next]));}catch{/* Session-only layout */}
  }
  function shift(id,x,y,persist){
    const next=new Map(positions);
    next.set(id,{x:clamp(x,46,width-46)/width,y:clamp(Math.round(y),22,height+120)});
    if(persist)store(next);else setPositions(next);
  }
  function keydown(e,id){
    if(disabled || e.currentTarget.closest('fieldset:disabled'))return;
    if(moving){
      const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
      if(!delta)return;
      const {x,y}=points.get(id);
      e.preventDefault();shift(id,x+delta[0]*10,y+delta[1]*10,true);
    }else if(e.key==='Enter'||e.key===' '){e.preventDefault();onPick(id);}
  }
  function begin(e,id){
    if(disabled || e.currentTarget.closest('fieldset:disabled') || !e.isPrimary || e.button!==0)return;
    suppressClick.current=false;
    drag.current={id,origin:points.get(id),positions,pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function move(e){
    const start=drag.current;
    if(!start || start.pointer!==e.pointerId)return;
    if(!start.moved && Math.hypot(e.clientX-start.x,e.clientY-start.y)<5)return;
    const rect=plane.current.getBoundingClientRect();
    start.moved=true;
    if(moving){
      shift(start.id,start.origin.x+(e.clientX-start.x)/zoom,start.origin.y+(e.clientY-start.y)/zoom,false);
      return;
    }
    setLine({id:start.id,x:(e.clientX-rect.left)*width/rect.width,y:(e.clientY-rect.top)*height/rect.height});
  }
  function end(e){
    const start=drag.current;
    if(!start || start.pointer!==e.pointerId)return;
    drag.current=null;setLine(null);
    if(!start.moved)return;
    suppressClick.current=true;
    if(moving){store(positions);return;}
    const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-graph-node]');
    if(!disabled && hit && plane.current?.contains(hit))onConnect(start.id,hit.dataset.graphNode);
  }
  function cancel(){if(moving&&drag.current)setPositions(drag.current.positions);drag.current=null;setLine(null);}
  const origin=line && points.get(line.id);
  return <>
    <div className="graph-editor-actions">
      {!disabled && <button type="button" className="button" onClick={()=>setMoving(v=>!v)} aria-pressed={moving}>{moving?'返回连线':'调整布局'}</button>}
      {controls}<button type="button" className="button" onClick={()=>{store(new Map());scale(1,true);}}>重置布局</button>
    </div>
    <p className="graph-editor-key">{moving?'拖动节点或用方向键移动。布局只影响本机视图。':'拖动空白处平移，点击百分比恢复原始大小。'}</p>
    <div {...pan} className={'graph-editor-scroll'+(moving?' reposition':'')}>
    <div ref={plane} className="graph-editor-plane" style={{height:height*zoom,width:width*zoom}} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}>
      <svg viewBox={'0 0 '+width+' '+height} preserveAspectRatio="none" role="group" aria-label="命题与关系图节点">
        <defs><marker id={marker} markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M 0 0 L 6 3 L 0 6" fill="none" stroke="currentColor"/></marker></defs>
        {edges.map(({from,to,owner,type,directed},i)=>{
          const a=points.get(from),b=points.get(to);
          return a && b && <path key={owner+'-'+i} className={'edge-'+type+(owner===editingId?' is-active':'')} d={pathBetween(a,b)} markerEnd={directed?'url(#'+marker+')':undefined}><title>{a.node.number+(directed?' → ':' — ')+b.node.number+' · '+type}</title></path>;
        })}
        {origin && <path className="graph-editor-drag" d={'M '+origin.x+' '+origin.y+' L '+line.x+' '+line.y} markerEnd={directed?'url(#'+marker+')':undefined}/>}
        {Array.from(points.values(),({x,y,node})=><g key={node.id} role="button" data-graph-node={node.id} data-node-id={node.id}
          className={'graph-object '+node.kind+(editingId===node.id?' editing':'')}
          transform={'translate('+x+' '+y+')'} aria-label={'图节点 '+node.number}
          tabIndex={disabled?-1:0} aria-disabled={disabled} aria-pressed={selected.includes(node.id)}
          onPointerDown={e=>begin(e,node.id)}
          onKeyDown={e=>keydown(e,node.id)}
          onClick={e=>{if(moving)return;if(e.detail>0 && suppressClick.current){suppressClick.current=false;return;}if(!disabled&&!e.currentTarget.closest('fieldset:disabled'))onPick(node.id);}}>
          <title>{node.number+' · '+(node.kind==='prop'?node.label+' · '+text.slice(node.start,node.end):node.label)}</title>
          <rect x="-38" y="-16" width="76" height="32" rx={node.kind==='relation'?16:4}/>
          <text x="0" y="5" textAnchor="middle" textLength={node.number.length+(node.kind==='prop'?node.label:node.type).length>7?68:undefined} lengthAdjust="spacingAndGlyphs">{node.number+' · '+(node.kind==='prop'?node.label:node.type)}</text>
        </g>)}
      </svg>
    </div>
  </div></>;
}

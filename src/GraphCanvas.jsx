import React,{useId,useLayoutEffect,useMemo,useRef,useState} from 'react';

// This view keeps separate targets for every stored object, including members that
// share a symbol in the guide's printed diagram. Edges are derived from the relations.
function diagram(nodes,width) {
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
    for(const id of node.sources)edges.push({from:id,to:node.id,owner:node.id,type:node.type,directed:!['J','I'].includes(node.type)});
    if(node.target)edges.push({from:node.id,to:node.target,owner:node.id,type:node.type,directed:true});
  }
  const height=Math.max(125,...Array.from(points.values(),p=>p.y+42));
  return {points,edges,height};
}
function pathBetween(a,b) {
  if (a.x===b.x){
    const bend=a.x+Math.min(104,62+Math.abs(b.y-a.y)/8);
    return 'M '+(a.x+38)+' '+a.y+' C '+bend+' '+a.y+' '+bend+' '+b.y+' '+(b.x+38)+' '+b.y;
  }
  const dir=b.x>a.x?1:-1;
  return 'M '+(a.x+38*dir)+' '+a.y+' C '+(a.x+110*dir)+' '+a.y+' '+(b.x-110*dir)+' '+b.y+' '+(b.x-38*dir)+' '+b.y;
}

export default function GraphCanvas({nodes,text,selected,editingId,disabled,directed,onPick,onConnect}) {
  const [width,setWidth]=useState(500);
  const {points,edges,height}=useMemo(()=>diagram(nodes,width),[nodes,width]);
  const plane=useRef(null),drag=useRef(null),suppressClick=useRef(false);
  const [line,setLine]=useState(null);
  const marker='graph-arrow-'+useId().replace(/[^a-z0-9_-]/gi,'');
  useLayoutEffect(()=>{
    const element=plane.current;
    const measure=()=>setWidth(Math.max(1,element.clientWidth));
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  function begin(e,id){
    if(disabled || e.currentTarget.closest('fieldset:disabled') || !e.isPrimary || e.button!==0)return;
    suppressClick.current=false;
    drag.current={id,pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function move(e){
    const start=drag.current;
    if(!start || start.pointer!==e.pointerId)return;
    if(!start.moved && Math.hypot(e.clientX-start.x,e.clientY-start.y)<5)return;
    const rect=plane.current.getBoundingClientRect();
    start.moved=true;
    setLine({id:start.id,x:(e.clientX-rect.left)*width/rect.width,y:(e.clientY-rect.top)*height/rect.height});
  }
  function end(e){
    const start=drag.current;
    if(!start || start.pointer!==e.pointerId)return;
    drag.current=null;setLine(null);
    if(!start.moved)return;
    suppressClick.current=true;
    const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-graph-node]');
    if(!disabled && hit && plane.current?.contains(hit))onConnect(start.id,hit.dataset.graphNode);
  }
  function cancel(){drag.current=null;setLine(null);}
  const origin=line && points.get(line.id);
  return <div className="graph-editor-scroll">
    <div ref={plane} className="graph-editor-plane" style={{height}} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}>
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
          onKeyDown={e=>{if((e.key==='Enter'||e.key===' ')&&!disabled&&!e.currentTarget.closest('fieldset:disabled')){e.preventDefault();onPick(node.id);}}}
          onClick={e=>{if(e.detail>0 && suppressClick.current){suppressClick.current=false;return;}if(!disabled&&!e.currentTarget.closest('fieldset:disabled'))onPick(node.id);}}>
          <title>{node.number+' · '+(node.kind==='prop'?node.label+' · '+text.slice(node.start,node.end):node.label)}</title>
          <rect x="-38" y="-16" width="76" height="32" rx={node.kind==='relation'?16:4}/>
          <text x="0" y="5" textAnchor="middle">{node.number+' · '+(node.kind==='prop'?node.label:node.type)}</text>
        </g>)}
      </svg>
    </div>
  </div>;
}

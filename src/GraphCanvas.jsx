import React,{useId,useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {usePanZoom} from './DiagramView';
import {Tool} from './GraphTools';
import {arrangeJoints,compactCards,moveWorkspaceCards,workspaceDragIds,workspaceSize,workspaceLayout,workspacePositions} from './workspaceLayout';
import useWorkspaceCards from './useWorkspaceCards';
import {workspacePaths} from './workspacePaths';
import {alignedPoint,clamp,editorLayout,editorPath,nodeCaption,placedLayout,traceNodes,workspaceFrame} from './graphEditorLayout';

function remembered(key,legacyKey){
  try{
    const value=key && localStorage.getItem(key);
    if(value)return new Map(JSON.parse(value));
    const legacy=legacyKey && JSON.parse(localStorage.getItem(legacyKey));
    if(legacy)return new Map(legacy.map(([id,at])=>[id,{...at,legacy:true}]));
  }catch{/* Ignore unavailable or corrupt local preferences. */}
  return new Map();
}

function persist(key,positions){
  try{if(key)localStorage.setItem(key,JSON.stringify([...positions]));}catch{/* Session-only layout */}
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

export default function GraphCanvas({ref,layoutKey,nodes,text,guide,selected,editingId,focusId,moving,snippets=false,disabled,draft,grouping,onPick,onConnect,
  zoomPercent,onZoomChange,onPreview,previewId,revealId,renderLabel,onPickEdge,workspaceScale,Motion,JointMotion,creating=false}) {
  const {controls,pan,viewport,view,zoom:level,scale,keyboard,fit,fitted}=usePanZoom({onWheelZoom:onZoomChange});
  const free=workspaceScale!=null;
  const unit=workspaceScale??1,zoom=level*unit;
  const oldKey=layoutKey?'graph-layout-v1:'+layoutKey:null;
  const columns=free?workspaceSize(view.width/unit):null;
  const key=free && layoutKey?'graph-layout-v2:'+columns+':'+layoutKey:oldKey;
  const [layouts,setLayouts]=useState(()=>new Map());
  const positions=useMemo(()=>layouts.get(key)??remembered(key,free && oldKey),[layouts,key,free,oldKey]);
  const setPositions=next=>setLayouts(old=>new Map(old).set(key,next));
  const [relocation,setRelocation]=useState(null);
  const [line,setLine]=useState(null),[guides,setGuides]=useState(null),[hover,setHover]=useState(null);
  const vertical=free || view.width<780;
  const base=useMemo(()=>editorLayout(nodes,view.width/unit,vertical,free),[nodes,view.width,unit,vertical,free]);
  // Only a newly connected pair needs the current scroll window. Panning a
  // completed diagram must not recalculate or constrain the saved layout.
  const placing=useMemo(()=>free && !disabled && nodes.some(n=>n.base==='J' && !positions.has(n.id)),
    [nodes,positions,free,disabled]);
  const windowAtJoin=placing?view:null,scaleAtJoin=placing?zoom:null,compactAtJoin=placing && !snippets;
  const layout=useMemo(()=>{
    if(!free)return placedLayout(base,positions);
    const placed=workspaceLayout(base,positions,{width:view.width/unit,height:view.height/unit});
    if(disabled)return placed;
    let area;
    if(windowAtJoin){
      const prior=new Map([...placed.points].filter(([id])=>positions.has(id)));
      const frame=workspaceFrame({width:0,height:0},compactAtJoin?compactCards(prior):prior,windowAtJoin);
      const left=windowAtJoin.x/scaleAtJoin-frame.offsetX,top=windowAtJoin.y/scaleAtJoin-frame.offset;
      area={left,top,right:left+view.width/scaleAtJoin,bottom:top+view.height/scaleAtJoin};
    }
    return arrangeJoints(placed,positions,area,!windowAtJoin || compactAtJoin);
  },[base,positions,free,view.width,view.height,unit,disabled,windowAtJoin,scaleAtJoin,compactAtJoin]);
  // Record the proposed centres once, after the real viewport is measured.
  // Keep the old centres of folded propositions so a split can restore them
  // even after reopening the draft.
  useLayoutEffect(()=>{
    if(!free || disabled || !view.width || !view.height)return;
    const {updated,saved}=workspacePositions(layout.points,positions);
    if(updated)setPositions(updated);
    else persist(key,saved);
  },[free,disabled,view.width,view.height,key,layout,positions]);
  const {cards,captions:excerpts,progress}=useWorkspaceCards(layout.points,free,snippets,text,viewport,view.width/unit);
  // Move the selected card or J group freely until the pointer is released.
  const points=useMemo(()=>{
    if(!relocation || !cards.has(relocation.id))return cards;
    return moveWorkspaceCards(cards,relocation);
  },[cards,relocation]);
  const frame=view.height/zoom;
  const centered=Math.max(0,(frame-base.height)/2);
  const {offsetX,offset,width,height}=free?workspaceFrame({width:0,height:0},points,view):{
    offsetX:0,offset:centered,width:layout.width,height:Math.max(frame,layout.height+centered)
  };
  const previousFrame=useRef(null);
  useLayoutEffect(()=>{
    if(!free || !view.width || !view.height)return;
    const box=viewport.current,prev=previousFrame.current;
    // Keep the same world point under the viewport centre even when new
    // nodes extend the plane, or resizing a side pane changes its margins.
    if(!prev || prev.columns!==columns){
      box.scrollTo(offsetX*zoom-view.width/2,offset*zoom-view.height/2);
    }else if(prev.zoom===zoom){
      box.scrollBy((offsetX-prev.offsetX)*zoom+(prev.width-view.width)/2,
        (offset-prev.offset)*zoom+(prev.height-view.height)/2);
    }
    previousFrame.current={width:view.width,height:view.height,offsetX,offset,zoom,columns};
  },[free,view.width,view.height,offsetX,offset,zoom,viewport,columns]);
  // Keep symmetric space around the original center when fitting moved nodes.
  const content={width,height:base.height};
  const edges=useMemo(()=>free?workspacePaths(layout.edges,points):layout.edges.map(edge=>({
    ...edge,path:editorPath(edge,points.get(edge.from),points.get(edge.to))
  })),[layout.edges,points,free]);
  const bounds={width,height};
  const labelSize=free?clamp(11/zoom,14,18):14;
  const plane=useRef(null),drag=useRef(null),suppressClick=useRef(false);
  const automatic=useRef({width:0});
  const marker='graph-arrow-'+useId().replace(/[^a-z0-9_-]/gi,'');
  const active=points.has(focusId)?focusId:editingId;
  // A hover previews the chain without moving the viewport or replacing a pinned selection.
  const traceId=onPreview?null:active ?? (points.has(hover)?hover:null);
  const trace=useMemo(()=>traceId?traceNodes(edges,traceId):null,[edges,traceId]);
  const direction=id=>id===traceId?'current':trace?.up.has(id)?'upstream':trace?.down.has(id)?'downstream':trace?'unrelated':'';
  useImperativeHandle(ref,()=>({keyboard(e){keyboard(e,content);}}));
  useLayoutEffect(()=>{
    if(zoomPercent!=null){scale(zoomPercent/100);return;}
    if(!view.width || !view.height || !viewport.current.clientWidth)return;
    const last=automatic.current;
    const sameGraph=last.graphWidth===width && last.graphHeight===base.height;
    // Preserve manual lecture zoom when only the browser bars change height.
    if(fitted.current || last.width!==view.width || !sameGraph)fit(width,base.height);
    automatic.current={width:view.width,graphWidth:width,graphHeight:base.height};
  },[view.width,view.height,width,base.height,zoomPercent]);
  // The lecture's “阅读节点” zoom follows the current step. In the editor
  // keep the user's pan/zoom anchor until they choose another node.
  const lectureZoom=free?null:zoom;
  const lectureHeight=free?null:view.height;
  const canLocate=view.width>0 && view.height>0;
  // An external navigator can highlight nodes in both directions. Only a
  // request from the navigator should scroll the canvas under the pointer.
  const locateId=revealId===undefined?active:revealId;
  useLayoutEffect(()=>{
    if(!canLocate || !locateId || (onPreview && drag.current))return;
    const box=viewport.current;
    const node=plane.current.querySelector('[data-graph-node="'+CSS.escape(locateId)+'"]');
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
  },[locateId,canLocate,lectureZoom,lectureHeight,base]);
  function store(change){
    if(layout.points.has(change.id))setPositions(moveWorkspaceCards(layout.points,change,positions));
  }
  function shift(id,x,y,align=false){
    const ids=workspaceDragIds(cards,id);
    const point=alignedPoint(points,id,x,y,align?7/zoom:0,ids);
    setGuides(align?point.guides:null);
    return {id,ids,x:point.x,y:point.y};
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
      const node=e.currentTarget;
      requestAnimationFrame(()=>node.scrollIntoView({block:'nearest',inline:'nearest'}));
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
  const background=useRef(null);
  const op=draft?.op || {};
  const routing=op.step==='target'||op.step==='reconnect';
  const originId=op.step==='reconnect'?editingId:op.from;
  function begin(e,id,part){
    if(e.currentTarget.closest('fieldset:disabled') || !e.isPrimary || e.button!==0)return;
    suppressClick.current=false;setHover(null);
    if(disabled)return;
    // After choosing an endpoint, dragging any node has the same origin
    // and direction as grabbing that endpoint's handle.
    if(op.step==='reconnect'){id=editingId;part=op.part;}
    const blocked=!moving && !creating && !part;
    if(blocked && !draft?.pending)return;
    drag.current={id,part,blocked,origin:points.get(id),pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function project(clientX,clientY){
    const rect=plane.current.getBoundingClientRect();
    const x=(clientX-rect.left)/zoom-offsetX,y=(clientY-rect.top)/zoom-offset;
    let nearest=null,best=7/zoom;
    for(const p of points.values()){
      const distance=Math.hypot(Math.max(0,Math.abs(p.x-x)-p.hw),Math.max(0,Math.abs(p.y-y)-p.hh));
      if(distance<best){nearest=p;best=distance;}
    }
    return nearest||{x,y};
  }
  function moveNode(start,{clientX,clientY,altKey}){
    const x=start.origin.x+(clientX-start.x)/zoom,y=start.origin.y+(clientY-start.y)/zoom;
    start.next=shift(start.id,x,y,!altKey);
    setRelocation(start.next);
  }
  function move(e){
    const start=drag.current;
    if(!start){
      if(routing && !e.buttons)setLine({id:originId,clientX:e.clientX,clientY:e.clientY});
      return;
    }
    if(start.pointer!==e.pointerId)return;
    if(!start.moved && Math.hypot(e.clientX-start.x,e.clientY-start.y)<5)return;
    start.moved=true;
    // Capture a drag even in click-only steps so the synthetic click on
    // release cannot toggle a member or abandon a confirmation.
    if(start.blocked)return;
    // An endpoint handle reconnects an edge even while the selection tool can move nodes.
    if(moving && !start.part){
      moveNode(start,e);
      setLine({clientX:e.clientX,clientY:e.clientY,altKey:e.altKey});
      return;
    }
    // Pointer capture keeps events on the source while dragging. Resolve
    // the hovered target without replacing the draft operation.
    if(onPreview){
      const hit=project(e.clientX,e.clientY).node?.id??null;
      if(hit!==start.hovered){start.hovered=hit;onPreview(hit);}
    }
    setLine({id:start.id,clientX:e.clientX,clientY:e.clientY});
  }
  // Only a held drag can scroll the canvas. A click-to-connect pointer is
  // free to leave, zoom or use the minimap without losing its source.
  useLayoutEffect(()=>{
    if(!line || !drag.current?.moved)return;
    const box=viewport.current,rect=box.getBoundingClientRect();
    const speed=(pos,size)=>Math.max(0,30-size+pos)-Math.max(0,30-pos);
    const x=line.clientX-rect.left,y=line.clientY-rect.top;
    if(x<0 || y<0 || x>rect.width || y>rect.height)return;
    const dx=speed(x,rect.width)/2,dy=speed(y,rect.height)/2;
    if(!dx && !dy)return;
    let frame;
    function tick(){
      const start=drag.current;
      if(!start)return;
      const left=box.scrollLeft,top=box.scrollTop;
      box.scrollBy(dx,dy);
      if(start.next){
        // Keep the grabbed point under the pointer while the viewport pans.
        start.x-=box.scrollLeft-left;
        start.y-=box.scrollTop-top;
        moveNode(start,line);
      }
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[line,viewport,zoom]);
  function end(e){
    const start=drag.current;
    if(!start || start.pointer!==e.pointerId)return;
    drag.current=null;setLine(null);setGuides(null);
    if(!start.moved)return;
    suppressClick.current=true;
    if(start.blocked)return;
    if(start.next){setRelocation(null);store(start.next);return;}
    const rect=viewport.current.getBoundingClientRect();
    const inside=e.clientX>=rect.left && e.clientX<=rect.right && e.clientY>=rect.top && e.clientY<=rect.bottom;
    const hit=inside && project(e.clientX,e.clientY).node?.id;
    onPreview?.(null);
    if(disabled)return;
    if(!hit){if(!start.part)draft.cancel();return;}
    if(start.part)draft.reconnect(start.part,hit);
    else onConnect(start.id,hit);
  }
  function cancel(){
    if(drag.current?.moved)onPreview?.(null);
    setRelocation(null);
    drag.current=null;setLine(null);setGuides(null);
  }
  const from=points.get(line?.id);
  const to=from && line && (drag.current || (routing && line.id===originId))?
    project(line.clientX,line.clientY):null;
  const preview=from && to && from!==to;
  const group=op.step==='members'?points.get(editingId):null;
  const added=group?selected.filter(id=>!group.node.sources.includes(id)):[];
  const inspect=onPreview || setHover;
  const part=drag.current?.part || op.part;
  const endpoints=op.step==='view' && !draft?.isGroup?edges.filter(e=>e.owner===editingId):[];
  function blankDown(e){
    if(e.target.closest('[data-handle]'))return;
    if(!e.target.closest('[data-graph-node]') && e.isPrimary && e.button===0){
      background.current={id:e.pointerId,x:e.clientX,y:e.clientY};
    }
    pan.onPointerDown(e);
  }
  function blankUp(e){
    const start=background.current;
    background.current=null;
    pan.onPointerUp(e);
    if(start?.id===e.pointerId && Math.hypot(e.clientX-start.x,e.clientY-start.y)<5 &&
      !['members','remove'].includes(op.step))draft?.cancel();
  }
  return <div className="ge-canvas" onKeyDown={e=>{
    if(e.key==='Escape'){
      setHover(null);
      if(drag.current){
        // A cancelled pointer gesture can still synthesize a click on release.
        if(onPreview)suppressClick.current=true;
        cancel();e.preventDefault();
      }
    }
  }}>
    <div {...pan} className={'graph-editor-scroll'+(moving?' reposition':'')} aria-label="论证图画布"
      onScroll={e=>{pan.onScroll(e);setHover(null);}}
      onPointerDown={blankDown} onPointerUp={blankUp}
      onPointerMove={e=>{pan.onPointerMove(e);move(e);}}
      onPointerLeave={()=>{if(!drag.current)setLine(null);}}>
      <div ref={plane} className="graph-editor-plane" style={{height:height*zoom,width:width*zoom,'--node-label-size':labelSize+'px'}}
        onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}>
        <svg viewBox={[-offsetX,-offset,width,height].join(' ')} preserveAspectRatio="none" role="group" aria-label="命题与关系图节点"
          data-caption-motion={free && progress!==Number(snippets) || undefined}>
          <defs><marker id={marker} markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11"
            viewBox="0 0 8 8" refX="7.5" refY="4" orient="auto">
            <path d="M0 0 L8 4 L0 8Z" fill="context-stroke"/>
          </marker></defs>
          {JointMotion && !disabled && <JointMotion key={key} points={points} edges={edges} renderLabel={renderLabel}/>}
          {edges.map(({from,to,owner,type,arrow,path},i)=>{
            const highlighted=owner===editingId ||
              (free && (owner===previewId || owner===active)) ||
              (trace && ((trace.up.has(from)&&trace.up.has(to)) || (trace.down.has(from)&&trace.down.has(to))));
            if(owner===editingId && ((group && !selected.includes(from)) ||
              (preview && (part==='source'?to===editingId:part==='target' && from===editingId))))return null;
            return <React.Fragment key={i}>
              <path className={'ge-edge edge-'+type+(highlighted?' is-active':trace?' ge-dim':'')} d={path}
                markerEnd={arrow?'url(#'+marker+')':undefined}/>
              {onPickEdge && <path d={path} className="ge-edge-hit" fill="none" stroke="transparent" strokeWidth="14"
                onPointerEnter={e=>{if(e.pointerType!=='touch' && !drag.current)onPreview?.(owner);}}
                onPointerLeave={()=>onPreview?.(null)}
                onPointerDown={e=>e.stopPropagation()} onClick={()=>onPickEdge(owner)}/>}
            </React.Fragment>;
          })}
          {guides?.x!=null && <path className="ge-align" d={'M'+guides.x+' '+(-offset)+'v'+height}/>}
          {guides?.y!=null && <path className="ge-align" d={'M'+(-offsetX)+' '+guides.y+'h'+width}/>}
          {preview && <TemporaryLine from={from} to={to} reverse={part==='source'} marker={grouping && !part?null:marker}/>}
          {added.map(id=><TemporaryLine key={id} from={points.get(id)} to={group} member/>)}
          {Array.from(points.values(),({x,y,hw,hh,node})=><g key={node.id} role="button" data-graph-node={node.id} data-node-id={node.id}
            data-number={node.number} data-preview={node.id===previewId && node.id!==active || undefined}
            data-label-base={node.kind==='prop'?node.base:undefined}
            data-snap={preview && to.node?.id===node.id || undefined} data-trace={direction(node.id)} className={'graph-object '+node.kind+(editingId===node.id?' editing':'')}
            transform={'translate('+x+' '+y+')'} aria-label={'图节点 '+node.number}
            aria-description={node.description??(node.kind==='prop'?text.slice(node.start,node.end):node.label)}
            tabIndex={0} aria-pressed={selected.includes(node.id)} aria-current={node.id===active||undefined}
            onPointerEnter={()=>{if(!drag.current)inspect(node.id);}} onPointerLeave={()=>inspect(null)}
            onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))inspect(node.id);}} onBlur={()=>inspect(null)}
            onPointerDown={e=>begin(e,node.id)} onKeyDown={e=>keydown(e,node.id)}
            onClick={e=>{
              if(e.detail>0 && suppressClick.current){suppressClick.current=false;return;}
              if(!e.currentTarget.closest('fieldset:disabled'))onPick(node.id);
            }}>
            <rect x={-hw} y={-hh} width={2*hw} height={2*hh} rx={node.kind==='relation'?hh:7}/>
            {node.kind==='prop' && <line className="ge-type-mark" aria-hidden="true"
              x1={-hw+3} x2={-hw+3} y1={6-hh} y2={hh-6}/>}
            {renderLabel?renderLabel(node,hw,excerpts?.get(node.id),progress):<text x="0" y="5" textAnchor="middle">{nodeCaption(node)}</text>}
          </g>)}
          {Motion && <Motion points={points} edges={edges} excerpts={excerpts} renderLabel={renderLabel}/>}
          {endpoints.map(edge=>{
            const source=edge.to===editingId;
            const part=source?'source':'target';
            const p=points.get(source?edge.from:edge.to),r=points.get(editingId);
            const point=(source?edge.startHandle:edge.endHandle)??boundary(p,r,5/zoom);
            return <g key={part} data-handle={part} className="ge-handle" transform={'translate('+point.x+' '+point.y+')'}
              onPointerDown={e=>begin(e,editingId,part)}
              onClick={()=>{
                if(!suppressClick.current)draft.move({step:'reconnect',id:editingId,part});
                suppressClick.current=false;
              }}>
              {!source?<circle r={14/zoom} style={{fill:'transparent',stroke:'none'}}/>:
                <><circle r={12/zoom} fill="transparent"/><circle r={5/zoom} strokeWidth={2/zoom}/></>}
            </g>;
          })}
        </svg>
      </div>
    </div>
    {points.has(hover) && !drag.current && !draft?.pending && <Preview point={points.get(hover)} {...{view,zoom,offset,bounds,text,guide}}/>}
    {zoomPercent==null && <div className="ge-bottom">
      {controls(content,(width>view.width || base.height>view.height) && <Tool title={zoom<1?'放大并定位当前节点':'适应画布'}
        onClick={()=>zoom<1 ? scale(1) : fit(width,base.height)}>{zoom<1?'阅读节点':'查看全图'}</Tool>)}
      <Overview {...{points,edges,bounds,offset,zoom,view,viewport,active}}/>
    </div>}
  </div>;
}

function boundary(p,q,margin=0){
  const x=q.x-p.x,y=q.y-p.y;
  const ratio=Math.max(Math.abs(x)/(p.hw+margin),Math.abs(y)/(p.hh+margin));
  return ratio?{x:p.x+x/ratio,y:p.y+y/ratio}:p;
}

function TemporaryLine({from,to,reverse,marker,member}){
  // Route a distant proposed member alongside the chain. All previews sit
  // behind the nodes so even crossing edges leave the text legible.
  if(member && Math.abs(from.y-to.y)>120 && Math.abs(from.x-to.x)<from.hw+to.hw){
    const side=from.x>=to.x?1:-1;
    const start=from.x+side*from.hw,end=to.x+side*to.hw;
    const outer=(side>0?Math.max(start,end):Math.min(start,end))+side*50;
    return <path className="graph-editor-drag" d={'M'+start+' '+from.y+' C'+outer+' '+from.y+' '+outer+' '+to.y+' '+end+' '+to.y}/>;
  }
  const a=boundary(from,to),b=to.node?boundary(to,from):to;
  return <line className="graph-editor-drag" x1={reverse?b.x:a.x} y1={reverse?b.y:a.y}
    x2={reverse?a.x:b.x} y2={reverse?a.y:b.y} markerEnd={marker?'url(#'+marker+')':undefined}/>;
}

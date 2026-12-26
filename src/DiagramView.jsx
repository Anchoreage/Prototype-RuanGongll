import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {buildGraphFigures} from './caseGraph';
import {clamp} from './graphEditorLayout';
import {Tool,useGraphFullscreen} from './GraphTools';

// Downloads use the guide palette.
const diagramInk='#1e3a5f';
export function useDiagramFigures(props,rels,guide){
  return useMemo(()=>rels.length?buildGraphFigures(props,rels,guide,diagramInk):[],[props,rels,guide]);
}

export function fitZoom(zoom,width,height,{clientWidth,clientHeight}) {
  if(clientWidth<=4 || clientHeight<=4 || !width || !height)return null;
  const next=Math.min((clientWidth-4)/width,(clientHeight-4)/height,1.5);
  const delta=Math.abs(next-zoom);
  // Ignore subpixel drift only for fits. Focus restoration needs exact zoom.
  return delta<.001 && delta*Math.max(width,height)<1 ? zoom : next;
}

// The scroll position is physical. Content bounds and node positions stay in
// unscaled diagram coordinates, also when a pane is resized or maximized.
export function usePanZoom({observeFrame=false,onWheelZoom}={}) {
  const viewport=useRef(null),pointer=useRef(null),anchor=useRef(null);
  const fitted=useRef(false);
  const [zoom,setZoom]=useState(1);
  const [view,setView]=useState({width:0,height:0,x:0,y:0});
  const measure=()=>{
    const box=viewport.current;
    if(!box)return;
    // Preview scrollbars change the available space, not the pane's size.
    // GraphCanvas needs the actual scrollport for its layout and minimap.
    const width=observeFrame?box.offsetWidth:box.clientWidth;
    const height=observeFrame?box.offsetHeight:box.clientHeight;
    const x=box.scrollLeft,y=box.scrollTop;
    setView(old=>old.width===width && old.height===height && old.x===x && old.y===y?old:{width,height,x,y});
  };
  useLayoutEffect(()=>{
    const box=viewport.current;
    const observer=new ResizeObserver(measure);
    observer.observe(box,{box:observeFrame?'border-box':'content-box'});
    measure();
    return ()=>observer.disconnect();
  },[observeFrame]);
  function scale(next,reset=false,at) {
    fitted.current=false;
    const box=viewport.current;
    const value=clamp(next,.001,3);
    if (value===zoom) {if(reset)box.scrollTo(0,0);return;}
    const x=at?.x??box.clientWidth/2,y=at?.y??box.clientHeight/2;
    const plane=box.firstElementChild.getBoundingClientRect(),rect=box.getBoundingClientRect();
    anchor.current=reset ? {reset:true} : {x,y,
      u:(x+rect.left-plane.left)/zoom,v:(y+rect.top-plane.top)/zoom};
    setZoom(value);
  }
  useLayoutEffect(()=>{
    const box=viewport.current,a=anchor.current;
    if (!a) return;
    anchor.current=null;
    if (a.reset) box.scrollTo(0,0);
    else {
      const plane=box.firstElementChild.getBoundingClientRect(),rect=box.getBoundingClientRect();
      box.scrollBy(plane.left-rect.left+a.u*zoom-a.x,plane.top-rect.top+a.v*zoom-a.y);
    }
  },[zoom]);
  useLayoutEffect(()=>{
    const box=viewport.current;
    function wheel(e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect=box.getBoundingClientRect();
      const level=clamp(zoom*Math.exp(-e.deltaY*.004),.05,3);
      const percent=onWheelZoom?.(Math.round(level*100));
      scale(percent==null?level:percent/100,false,{x:e.clientX-rect.left,y:e.clientY-rect.top});
    }
    box.addEventListener('wheel',wheel,{passive:false});
    return ()=>box.removeEventListener('wheel',wheel);
  },[zoom,onWheelZoom]);
  function fit(width,height) {
    const box=viewport.current;
    if(!box)return;
    const next=fitZoom(zoom,width,height,box);
    if(next===null)return;
    scale(next,true);
    fitted.current=true;
  }
  function keyboard(e,bounds) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('select,input,textarea')) return;
    switch(e.key.toLowerCase()) {
      case '+':case '=':scale(zoom+.25);break;
      case '-':scale(Math.max(.1,zoom-.25));break;
      case '0':scale(1);break;
      case 'f':fit(bounds.width,bounds.height);break;
      default:return;
    }
    e.preventDefault();
  }
  function controls(bounds,extra) {
    return <div className="ge-zoom">
      <Tool icon="minus" label="缩小" disabled={zoom<=.1} onClick={()=>scale(Math.max(.1,zoom-.25))}/>
      <Tool title="恢复原始大小 (0)" onClick={()=>scale(1)}>{Math.max(.1,Math.round(zoom*100))}%</Tool>
      <Tool icon="plus" label="放大" disabled={zoom>=3} onClick={()=>scale(zoom+.25)}/>
      <i className="ge-divider"/>
      <Tool icon="fit" label="适应画布" title="适应画布 (F)" onClick={()=>fit(bounds.width,bounds.height)}/>
      {extra}
    </div>;
  }
  function release(e){if(pointer.current?.id===e.pointerId)pointer.current=null;}
  const pan={
    ref:viewport,onScroll:measure,tabIndex:0,
    onPointerDown(e){
      if(!e.isPrimary||e.button!==0||e.target.closest('[data-graph-node]'))return;
      const {scrollLeft,scrollTop}=e.currentTarget;
      pointer.current={id:e.pointerId,x:e.clientX+scrollLeft,y:e.clientY+scrollTop};
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e){
      const origin=pointer.current;
      if(origin?.id===e.pointerId)e.currentTarget.scrollTo(origin.x-e.clientX,origin.y-e.clientY);
    },
    onPointerUp:release,onPointerCancel:release,onLostPointerCapture:release
  };
  return {viewport,view,controls,pan,zoom,scale,fit,fitted,keyboard};
}

export default function DiagramView({figure,index,embedded=false}) {
  const root=useRef(null);
  const {full,button,render}=useGraphFullscreen(root,embedded);
  const {controls,pan,zoom,keyboard,fit,view,fitted,scale}=usePanZoom({observeFrame:true});
  // A new figure starts fitted. A manual zoom survives fullscreen resizes.
  useLayoutEffect(()=>{fitted.current=true;},[index,figure.width,figure.height]);
  // Embedded figures are height-constrained. Standalone ones derive their
  // height from the image, so only refit those when their width changes.
  const height=embedded || full ? view.height : null;
  useLayoutEffect(()=>{
    if(!view.width || !fitted.current)return;
    if(embedded || full || figure.width>view.width)fit(figure.width,figure.height);
    else {
      scale(1,true);
      fitted.current=true;
    }
  },[embedded,full,index,figure.width,figure.height,view.width,height]);
  return render(<div className={'diagram-view'+(embedded?' ge-embedded':'')+(full?' ge-full':'')} ref={root}
    onKeyDown={e=>keyboard(e,figure)}>
    {!embedded && <div className="ge-diagram-heading"><strong>论证图 {index+1}</strong>{controls(figure,button)}</div>}
    <figure {...pan} aria-label={'论证图 '+(index+1)+'，拖动查看'}>
      <img draggable={false} style={{width:figure.width*zoom,height:figure.height*zoom}}
        alt={'论证图 '+(index+1)} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(figure.svg)}/>
    </figure>
    <div className="ge-diagram-footer">
      <span className="ge-legend" aria-label="图例"><span>● S 支持</span><span>○ A 反对</span><span>+ J 组合</span><span>M 匹配</span><span>/ I 同一</span></span>
      {embedded && controls(figure)}
    </div>
  </div>);
}

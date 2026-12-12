import React,{useRef,useState} from 'react';

// Scroll offsets belong to the viewport. Zoom and panning never change the
// document, coordinates in the published SVG, or relation endpoints.
export function usePanZoom() {
  const viewport=useRef(null),pointer=useRef(null);
  const [zoom,setZoom]=useState(1);
  function scale(next,reset=false) {
    const box=viewport.current;
    const x=(box.scrollLeft+box.clientWidth/2)/zoom,y=(box.scrollTop+box.clientHeight/2)/zoom;
    setZoom(next);
    requestAnimationFrame(()=>{
      box.scrollTo(reset?0:x*next-box.clientWidth/2,reset?0:y*next-box.clientHeight/2);
    });
  }
  const controls=<>
    <button type="button" className="button" disabled={zoom<=.25} onClick={()=>scale(zoom-.25)}>缩小</button>
    <button type="button" className="button" title="恢复原始大小" onClick={()=>scale(1)}>{Math.round(zoom*100)}%</button>
    <button type="button" className="button" disabled={zoom>=3} onClick={()=>scale(zoom+.25)}>放大</button>
  </>;
  const release=()=>{pointer.current=null;};
  const pan={
    ref:viewport,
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
  return {viewport,controls,pan,zoom,scale};
}

export default function DiagramView({figure,index}) {
  const {controls,pan,zoom}=usePanZoom();
  return <div className="diagram-view">
    <div className="graph-editor-actions"><strong>论证图 {index+1}</strong>{controls}</div>
    <figure {...pan} tabIndex={0} aria-label={'论证图 '+(index+1)+'，拖动查看'}>
      <img draggable={false} width={Math.round(figure.width*zoom)} height={Math.round(figure.height*zoom)}
        alt={'论证图 '+(index+1)} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(figure.svg)}/>
    </figure>
  </div>;
}

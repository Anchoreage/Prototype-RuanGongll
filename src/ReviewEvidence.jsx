import React,{useLayoutEffect,useMemo,useRef} from 'react';
import {buildGraphFigures} from './caseGraph';
import {relationBase} from './annotationRules';
import {spanKey} from './reviewComparison';

// Move only the evidence pane. Scrolling the entire page would hide the
// difference navigator on a long document.
function reveal(box,element) {
  if(!element || !box)return;
  const dy=element.getBoundingClientRect().top-box.getBoundingClientRect().top;
  box.scrollTop+=dy-Math.max(8,(box.clientHeight-element.offsetHeight)/2);
}

export function ReviewOriginal({text,spans,ranges}) {
  const box=useRef(null);
  const active=new Set(ranges);
  const content=[];
  let last=0;
  for(const [i,p] of spans.entries()) {
    if(!active.has(spanKey(p)))continue;
    if(last<p.start)content.push(text.slice(last,p.start));
    content.push(<mark data-number={'p'+(i+1)} key={p.start}>{text.slice(p.start,p.end)}</mark>);
    last=p.end;
  }
  if(last<text.length)content.push(text.slice(last));
  useLayoutEffect(()=>reveal(box.current,box.current?.querySelector('mark')),[ranges]);
  return <div className="rv-original" ref={box} role="region" aria-label="差异原文定位" tabIndex={0}>{content}</div>;
}

// Highlight a copy of the generated publication figure. Keep its real
// topology, including merged identity groups and M/J combination nodes.
// The original SVG and all saved annotations remain untouched.
function highlighted(figures,node) {
  if(!node || typeof DOMParser==='undefined')return null;
  const ids=new Set(node.related||node.ids);
  const primary=new Set(node.ids);
  for(const figure of figures) {
    const doc=new DOMParser().parseFromString(figure.svg,'image/svg+xml');
    const visible=new Set(ids);
    let focus=null;
    for(const group of doc.querySelectorAll('[data-prop-ids]')) {
      const props=JSON.parse(group.getAttribute('data-prop-ids'));
      if(!props.some(id=>ids.has(id)))continue;
      visible.add(group.getAttribute('data-prop-id'));
      const rect=group.querySelector('rect');
      rect.setAttribute('fill','#ffebbe');
      rect.setAttribute('stroke','#a15812');
      rect.setAttribute('stroke-width','2.5');
      focus??={x:Number(rect.getAttribute('x')),y:Number(rect.getAttribute('y'))};
    }
    for(const circle of doc.querySelectorAll('[data-node-id]')) {
      const id=circle.getAttribute('data-node-id');
      if(!visible.has(id))continue;
      circle.setAttribute('stroke','#a15812');
      circle.setAttribute('stroke-width','3');
      circle.setAttribute('fill',circle.getAttribute('fill')==='white'?'#ffebbe':'#a15812');
      if(!focus || primary.has(id))focus={x:Number(circle.getAttribute('cx')),y:Number(circle.getAttribute('cy'))};
    }
    if(!focus)continue;
    for(const path of doc.querySelectorAll('path[data-from]')) {
      if(!visible.has(path.getAttribute('data-from'))||!visible.has(path.getAttribute('data-to')))continue;
      path.setAttribute('stroke','#a15812');
      path.setAttribute('stroke-width','2.5');
      const arrow=path.nextElementSibling;
      if(arrow?.localName==='polygon')arrow.setAttribute('fill','#a15812');
    }
    return {...figure,focus,svg:new XMLSerializer().serializeToString(doc.documentElement)};
  }
  return null;
}

export function ReviewFigure({version,node,title,guide}) {
  const preview=useMemo(()=>{
    if(!node)return null;
    // The narrow preview follows the selected relation and its dependencies.
    // Keep every proposition for numbering and all aliases for identity labels.
    const ids=new Set(node.related);
    const rels=node.sources?version.rels.filter(r=>ids.has(r.id)||relationBase(r.type,guide)==='I'):version.rels;
    return highlighted(buildGraphFigures(version.props,rels,guide),node);
  },[version,node,guide]);
  function center(e) {
    const img=e.currentTarget, box=img.parentElement;
    const scale=img.clientWidth/preview.width;
    box.scrollLeft=preview.focus.x*scale-box.clientWidth/2;
    box.scrollTop=preview.focus.y*scale-box.clientHeight/2;
  }
  return preview ? <div className="rv-figure" tabIndex={0}>
    <img src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(preview.svg)}
      width={preview.width} height={preview.height} style={{minWidth:preview.width*.65}} alt={title+' 高亮论证图'} onLoad={center}/>
  </div> : <p className="rv-empty">{node?'该片段未在论证图中连接':'此版本没有该关系'}</p>;
}

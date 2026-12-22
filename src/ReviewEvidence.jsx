import React,{useLayoutEffect,useMemo,useRef} from 'react';
import {buildGraphFigures} from './caseGraph';
import {relationBase} from './annotationRules';
import {spanKey} from './reviewComparison';
import {useTheme} from './ThemeSwitch';
import {useReadingSource} from './CaseControls';

// Move only the evidence pane. Scrolling the entire page would hide the
// difference navigator on a long document.
function alignLines(box,element) {
  let target=box.scrollTop;
  const line=parseFloat(getComputedStyle(box).lineHeight);
  if(element){
    target+=element.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientTop;
    target-=Math.max(0,(box.clientHeight-element.offsetHeight)/2);
  }
  const next=Math.round(target/line)*line;
  // Avoid repeated scroll events from subpixel rounding at non-default zoom.
  if(Math.abs(next-box.scrollTop)>.75)box.scrollTop=next;
}

export function ReviewOriginal({text,spans,ranges}) {
  const box=useRef(null);
  useReadingSource(box);
  const active=new Set(ranges);
  const ordered=useMemo(()=>[...spans].sort((a,b)=>a.start-b.start||a.end-b.end),[spans]);
  const content=[];
  let last=0;
  for(const [i,p] of ordered.entries()) {
    if(!active.has(spanKey(p)))continue;
    if(last<p.start)content.push(text.slice(last,p.start));
    content.push(<mark data-number={'p'+(i+1)} key={p.start}>{text.slice(p.start,p.end)}</mark>);
    last=p.end;
  }
  if(last<text.length)content.push(text.slice(last));
  useLayoutEffect(()=>{
    const pane=box.current;
    const reveal=()=>alignLines(pane,pane.querySelector('mark'));
    reveal();
    const observer=new ResizeObserver(reveal);
    observer.observe(pane);
    // Let touch and wheel scrolling finish before aligning the first line.
    let timer;
    const settle=()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>alignLines(pane),140);
    };
    pane.addEventListener('scroll',settle);
    return ()=>{
      clearTimeout(timer);
      pane.removeEventListener('scroll',settle);
      observer.disconnect();
    };
  },[ranges,ordered]);
  return <div className="rv-original-frame">
    <div className="rv-original" ref={box} role="region" aria-label="差异原文定位" tabIndex={0}>{content}</div>
  </div>;
}

// Data-URL images do not inherit CSS custom properties from the host page.
// Keep the preview palette local so exports stay identical across themes.
const previewInk={
  classic:{paper:'#fff1cf',line:'#a15812',ink:'#334155'},
  legaltech:{paper:'#e4edff',line:'#294e89',ink:'#334155'},
  blueprint:{paper:'#e7f0f5',line:'#0b5f89',ink:'#0b2a45'},
  avantgarde:{paper:'#fff1c9',line:'#1d4ed8',ink:'#111111'}
};

// Highlight a copy of the generated publication figure. Keep its real
// topology, including merged identity groups and M/J combination nodes.
// The original SVG and all saved annotations remain untouched.
function highlighted(figures,node,types,{paper,line,ink}) {
  if(!node || typeof DOMParser==='undefined')return null;
  const ids=new Set(node.related||node.ids);
  const primary=new Set(node.ids);
  for(const figure of figures) {
    const doc=new DOMParser().parseFromString(figure.svg,'image/svg+xml');
    const visible=new Set(ids);
    let focus=null;
    const groups=doc.querySelectorAll('[data-prop-ids]');
    const relations=doc.querySelectorAll('[data-node-id]');
    for(const group of groups) {
      const props=JSON.parse(group.getAttribute('data-prop-ids'));
      if(!props.some(id=>ids.has(id)))continue;
      visible.add(group.getAttribute('data-prop-id'));
      const rect=group.querySelector('rect');
      rect.setAttribute('fill',paper);
      rect.setAttribute('stroke',line);
      rect.setAttribute('stroke-width','2.5');
      focus??={x:Number(rect.getAttribute('x')),y:Number(rect.getAttribute('y'))};
    }
    for(const circle of relations) {
      const id=circle.getAttribute('data-node-id');
      // The export uses filled / hollow circles and a plus sign. In this
      // small preview label the relation directly, including nested nodes.
      const type=types.get(id);
      const solid=type==='S';
      if(type){
        const old=circle.nextElementSibling;
        const label=old?.localName==='text'?old:doc.createElementNS(circle.namespaceURI,'text');
        label.textContent=type;
        label.setAttribute('x',circle.getAttribute('cx'));
        label.setAttribute('y',String(Number(circle.getAttribute('cy'))+5));
        label.setAttribute('text-anchor','middle');
        label.setAttribute('font-family','sans-serif');
        label.setAttribute('font-size','15');
        label.setAttribute('font-weight','700');
        label.setAttribute('fill',solid?'white':ink);
        if(!label.parentNode)circle.after(label);
      }
      if(!visible.has(id))continue;
      circle.setAttribute('stroke',line);
      circle.setAttribute('stroke-width','3');
      circle.setAttribute('fill',solid?line:paper);
      if(!focus || primary.has(id))focus={x:Number(circle.getAttribute('cx')),y:Number(circle.getAttribute('cy'))};
    }
    if(!focus)continue;
    for(const path of doc.querySelectorAll('path[data-from]')) {
      if(!visible.has(path.getAttribute('data-from'))||!visible.has(path.getAttribute('data-to')))continue;
      path.setAttribute('stroke',line);
      path.setAttribute('stroke-width','2.5');
      const arrow=path.nextElementSibling;
      if(arrow?.localName==='polygon')arrow.setAttribute('fill',line);
    }
    // Keep a single relation and its two endpoints in view together.
    // Larger diagrams retain a readable lower bound and keyboard scrolling.
    const compact=groups.length<=2 && relations.length<=1;
    return {...figure,focus,compact,svg:new XMLSerializer().serializeToString(doc.documentElement)};
  }
  return null;
}

export function ReviewFigure({version,node,title,guide}) {
  const {theme}=useTheme();
  const preview=useMemo(()=>{
    if(!node)return null;
    // The narrow preview follows the selected relation and its dependencies.
    // Keep every proposition for numbering and all aliases for identity labels.
    const ids=new Set(node.related);
    const rels=node.sources?version.rels.filter(r=>ids.has(r.id)||relationBase(r.type,guide)==='I'):version.rels;
    const types=new Map(rels.map(r=>[r.id,relationBase(r.type,guide)]));
    return highlighted(buildGraphFigures(version.props,rels,guide,previewInk[theme].ink),node,types,previewInk[theme]);
  },[version,node,guide,theme]);
  function center(e) {
    const img=e.currentTarget, box=img.parentElement;
    const scale=img.clientWidth/preview.width;
    box.scrollLeft=preview.focus.x*scale-box.clientWidth/2;
    box.scrollTop=preview.focus.y*scale-box.clientHeight/2;
  }
  return preview ? <div className="rv-figure" tabIndex={preview.compact?undefined:0}>
    <img src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(preview.svg)}
      width={preview.width} height={preview.height} style={{minWidth:preview.compact?0:preview.width*.85}} alt={title+' 高亮论证图'} onLoad={center}/>
  </div> : <p className="rv-empty">{node?'该片段未在论证图中连接':'此版本没有该关系'}</p>;
}

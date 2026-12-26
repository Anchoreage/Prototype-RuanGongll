import React,{useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {showRange} from './AnnotationSource';
import {labelBase} from './annotationRules';
import {COURSE_CASE} from './courseCase';
import {makeId} from './makeId';
import {cutPreview,studioBoundary,studioCut} from './studioCuts';
import {hitOffset,surfaceRange} from './textPointer';
import {ToolIcon} from './StudioTools';
import './studio-paper.css';

// The course document is stored as one continuous string. Keep its four
// reading paragraphs purely visual; an annotation can span a paragraph break.
const paragraphs=['本案中，','根据原告提交','原告主张另有'].map(s=>COURSE_CASE.text.indexOf(s));
function paperRuns(text,props){
  const groups=[[]];
  const breaks=text===COURSE_CASE.text?paragraphs:[];
  function gap(start,end){
    for(const offset of breaks){
      if(start>offset || offset>end)continue;
      if(offset>start)groups.at(-1).push(text.slice(start,offset));
      groups.push([]);
      start=offset;
    }
    if(start<end)groups.at(-1).push(text.slice(start,end));
  }
  props.forEach((target,index)=>{
    gap(props[index-1]?.end??0,target.start);
    const raw=text.slice(target.start,target.end);
    const last=raw.match(/.[。！？，；：、”]*$/u)?.index??raw.length;
    groups.at(-1).push({target,index,body:raw.slice(0,last),tail:raw.slice(last)});
  });
  gap(props.at(-1)?.end??0,text.length);
  return groups;
}

// Keep the guide and the fixed first click out of document flow so neither
// can move a glyph or change any UTF-16 positions in the original.
function placeMarker(root,node,text,offset,edge,scroll){
  if(/[\uDC00-\uDFFF]/.test(text[offset]))offset--;
  const end=offset+(text.codePointAt(offset)>65535?2:1);
  const range=surfaceRange(root,offset,end);
  if(scroll)showRange(scroll,range);
  const rect=range?.getClientRects()[0];
  if(!rect?.width){node.hidden=true;return;}
  const base=root.getBoundingClientRect();
  node.style.left=Math.round(rect[edge]-base.left)+'px';
  node.style.top=rect.top-base.top+'px';
  node.style.height=rect.height+'px';
  node.hidden=false;
}

export default function StudioPaper({ref,content,session,title,nums,mode,tool,focusId,cutStart,setCutStart,onPin,onEdit,onNotice,zoom}){
  const {text,props,guide,submitted}=session;
  const groups=useMemo(()=>paperRuns(text,props),[text,props]);
  const prose=useRef(null),line=useRef(null),press=useRef(null),caret=useRef(null);
  const anchor=useRef(null);
  const [pending,setPending]=useState(null);
  const cutting=mode==='cut' && !submitted;
  const adjusting=cutting && tool==='adjust';
  const scissors=cutting && tool==='cut';
  const moving=adjusting && pending;

  function hideLine(){
    line.current.hidden=true;
    if(cutStart!=null)placeMarker(prose.current,anchor.current,text,cutStart,'left');
  }
  function clear(){
    press.current=null;
    caret.current=null;
    line.current.hidden=true;
    anchor.current.hidden=true;
    setCutStart(null);
    setPending(null);
  }
  useLayoutEffect(clear,[mode,tool,text,props,submitted]);
  useLayoutEffect(()=>{
    hideLine();
    if(cutStart==null)return;
    const root=prose.current;
    // Waiting for a click lets touch scrolling pass without cancelling.
    function outside(e){if(!root.contains(e.target))clear();}
    // The first ResizeObserver notification can arrive after the user has
    // already moved the scissors. Only a real reflow invalidates that preview.
    let {width,height}=root.getBoundingClientRect();
    const observer=new ResizeObserver(([{contentRect:rect}])=>{
      if(width===rect.width && height===rect.height)return;
      width=rect.width;
      height=rect.height;
      hideLine();
    });
    observer.observe(root);
    document.addEventListener('click',outside,true);
    return ()=>{
      observer.disconnect();
      document.removeEventListener('click',outside,true);
    };
  },[cutStart,zoom]);
  useImperativeHandle(ref,()=>({
    clear,
    reveal(id){
      const p=props.find(item=>item.id===id);
      if(p)showRange(content.current,surfaceRange(prose.current,p.start,p.end));
    }
  }));

  function commit(edit,id){
    if(edit.error){onNotice(edit.error);return;}
    if(edit.unchanged){clear();return;}
    if(onEdit(edit,id))clear();
  }
  function cut(offset){
    if(offset==null || /\s/u.test(text[offset])){clear();return;}
    if(cutStart==null){
      onPin(null);
      onNotice('');
      setCutStart(offset);
      return;
    }
    const edit=studioCut(session,cutStart,offset);
    clear();
    if(edit.error)onNotice(edit.error);
    else if(!edit.unchanged)onEdit(edit,edit.id);
  }
  function chooseEdge(target,edge){
    hideLine();
    if(pending?.target===target && pending.edge===edge){clear();return;}
    onPin(target.id);
    setPending({target,edge});
    onNotice(edge==='start'?'点新的段首字。':'点新的段尾字。');
  }
  function activate(target,offset,edge){
    if(submitted || tool==='select'){onPin(target?.id??null);return;}
    if(adjusting && edge){chooseEdge(target,edge);return;}
    if(moving && offset!=null){
      commit(studioBoundary(session,pending,offset),pending.target.id);
      return;
    }
    if(scissors){cut(offset);return;}
    if(!target){onNotice(cutting?'请选择已切片段。':'请先切割这段原文。');return;}
    if(mode==='label'){
      commit({kind:'labels',ids:[target.id],label:tool==='erase'?'':tool},target.id);
    }else if(tool==='merge'){
      if(!pending){onPin(target.id);setPending({target});onNotice('再点相邻的另一段。');return;}
      if(target===pending.target){clear();return;}
      const i=props.indexOf(target),j=props.indexOf(pending.target);
      if(Math.abs(i-j)!==1){onNotice('请点相邻的片段。');return;}
      const id=makeId();
      commit({kind:'merge',target:props[Math.min(i,j)],id},id);
    }else if(adjusting){
      const i=props.indexOf(target);
      if(target.end<text.length)chooseEdge(target,'end');
      else if(target.start>(props[i-1]?.end??0))chooseEdge(target,'start');
      else if(i)chooseEdge(props[i-1],'end');
      else onNotice('请选择可调整的界线。');
    }
  }

  function preview(offset,keyboard=false,part=moving){
    if(offset==null || (scissors && /\s/u.test(text[offset]))){hideLine();return;}
    let edge='left';
    if(part){
      const result=studioBoundary(session,part,offset);
      if(!result.kind){hideLine();return;}
      if(part.edge==='start')offset=result.range.start;
      else {edge='right';offset=(result.offset??result.range.end)-1;}
    }else if(cutStart!=null){
      const {range}=cutPreview(session,cutStart,offset);
      const reverse=offset<cutStart;
      const start=range?.start??Math.min(offset,cutStart);
      const last=range?range.end-1:Math.max(offset,cutStart);
      placeMarker(prose.current,anchor.current,text,reverse?last:start,reverse?'right':'left');
      offset=reverse?start:last;
      edge=reverse?'left':'right';
    }
    line.current.toggleAttribute('data-pointer',!keyboard);
    placeMarker(prose.current,line.current,text,offset,edge,keyboard?content.current:null);
  }
  function point(e,drag=false){
    const root=prose.current;
    const offset=hitOffset(root,e.clientX,e.clientY);
    if(offset!=null || !drag)return offset;
    // The dot is below the baseline. Dragging it horizontally can put the
    // pointer in a line gap even when the intended character is directly above.
    const y=e.clientY-parseFloat(getComputedStyle(root).fontSize)*.65;
    return hitOffset(root,e.clientX,y);
  }
  function down(e){
    if(!e.isPrimary || e.button!==0)return;
    caret.current=null;
    // A phone may retarget a tap to the next, shorter proposition.
    const hit=e.pointerType==='touch'?document.elementFromPoint(e.clientX,e.clientY)??e.target:e.target;
    const handle=hit.closest('.aw-boundary');
    const index=hit.closest('mark')?.dataset.index;
    const target=props[index];
    const edge=handle?.dataset.edge;
    press.current={pid:e.pointerId,x:e.clientX,y:e.clientY,offset:scissors||moving?point(e):null,target,edge};
    if(handle)handle.setPointerCapture(e.pointerId);
  }
  function move(e){
    const held=press.current;
    if(held?.edge && held.pid===e.pointerId){
      if(!held.dragged && Math.hypot(held.x-e.clientX,held.y-e.clientY)<4)return;
      if(!held.dragged){
        held.dragged=true;
        onPin(held.target.id);
        setPending({target:held.target,edge:held.edge});
      }
      preview(point(e,true),false,held);
    }else if(scissors && held?.pid===e.pointerId && e.buttons){
      if(Math.hypot(held.x-e.clientX,held.y-e.clientY)>6)held.moved=true;
    }else if(!e.buttons && e.pointerType!=='touch' && (scissors||moving))preview(point(e));
  }
  function release(e){
    const held=press.current;
    if(!held || held.pid!==e.pointerId)return;
    press.current=null;
    hideLine();
    if(held.dragged){
      const offset=point(e,true);
      setPending(null);
      if(offset!=null)commit(studioBoundary(session,held,offset),held.target.id);
      return;
    }
    if(held.moved || ((scissors || e.pointerType==='mouse') && Math.hypot(held.x-e.clientX,held.y-e.clientY)>6))return;
    activate(held.target,held.offset,held.edge);
  }
  function key(e){
    if(e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.isComposing)return;
    const target=props[e.target.dataset.index];
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();
      if(e.repeat)return;
      const i=caret.current??(scissors?target?.start??cutStart??0:null);
      if(scissors)caret.current=i;
      activate(i==null?target:props.find(p=>p.start<=i && i<p.end),i);
      return;
    }
    if(!(scissors||moving))return;
    let i=caret.current??cutStart??(moving?pending.target[pending.edge]-(pending.edge==='end'?1:0):target?.start??0);
    if(e.key==='ArrowRight')i=Math.min(text.length-1,i+(text.codePointAt(i)>65535?2:1));
    else if(e.key==='ArrowLeft')i=Math.max(0,i-1);
    else if(e.key==='Home')i=0;
    else if(e.key==='End')i=text.length-1;
    else return;
    if(/[\uDC00-\uDFFF]/.test(text[i]))i--;
    e.preventDefault();
    caret.current=i;
    preview(i,true);
  }

  function handle(target,edge){
    if(!adjusting)return null;
    const caption='调整 '+nums[target.id]+(edge==='start'?' 起点':' 终点');
    return <span className="aw-boundary" data-edge={edge} title={caption} aria-hidden="true"
      data-current={pending?.target===target && pending.edge===edge||undefined}/>;
  }
  function fragment(run){
    if(typeof run==='string')return run;
    const {target:p,index,body,tail}=run;
    const number=nums[p.id];
    const ink=mode==='label' && p.label?labelBase(p.label,guide):'';
    const selected=focusId===p.id;
    return <mark key={p.id} role="button" tabIndex={0} data-index={index} data-start={p.start}
      data-number={number} data-proposition-id={p.id} data-ink={ink} data-label={mode==='label'?p.label:undefined}
      aria-label={[number,mode==='label'?p.label||'待标':'',body+tail].filter(Boolean).join(' ')}
      aria-current={selected||undefined} data-source={pending?.target===p||undefined}>
      {p.start>(props[index-1]?.end??0) && handle(p,'start')}{body}<span className="aw-tail" data-caption={number}>
        {tail}{p.end<text.length && handle(p,'end')}</span>
    </mark>;
  }
  return <section ref={content} className="aw-paper-view" aria-label="裁判文书">
    <article className="aw-page" style={{'--paper-size':zoom/100}}>
      <h1>{title}</h1>
      <h2>裁判理由</h2>
      <div className="aw-prose" ref={prose} aria-label="标注原文" role="region" tabIndex={0}
        data-mode={mode} data-adjust={adjusting||undefined} data-cutting={scissors||undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerLeave={hideLine}
        onPointerCancel={()=>{if(press.current?.dragged)clear();else press.current=null;}} onKeyDown={key}
        onClick={e=>{
          if(e.detail===0 && !scissors)activate(props[e.target.closest('mark')?.dataset.index],null);
        }} onBlur={()=>{caret.current=null;hideLine();}}>
        {groups.map((runs,i)=><p key={i}>{runs.map(fragment)}</p>)}
        <span ref={anchor} hidden className="aw-cut-anchor" aria-hidden="true">
          {scissors && <ToolIcon name="cut" size={15}/>}
        </span>
        <span ref={line} hidden className="aw-cut-line" aria-hidden="true">
          {scissors && <ToolIcon name="cut" size={15}/>}
        </span>
      </div>
    </article>
  </section>;
}

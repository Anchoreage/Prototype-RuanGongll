import React,{useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {showRange} from './AnnotationSource';
import {labelBase} from './annotationRules';
import {COURSE_CASE} from './courseCase';
import {makeId} from './makeId';
import {cutPreview,studioBoundary,studioCut} from './studioCuts';
import {hitOffset,selectionOffsets,surfaceRange} from './textPointer';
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

export default function StudioPaper({ref,content,session,title,nums,mode,tool,focusId,onPin,onEdit,onNotice,zoom}){
  const {text,props,guide,submitted}=session;
  const groups=useMemo(()=>paperRuns(text,props),[text,props]);
  const prose=useRef(null),line=useRef(null),press=useRef(null),caret=useRef(null);
  const [pending,setPending]=useState(null);
  const cutting=mode==='cut' && !submitted;
  const adjusting=cutting && tool==='adjust';
  const scissors=cutting && tool==='cut';
  const moving=adjusting && pending;

  function hideLine(){if(line.current)line.current.hidden=true;}
  function clear(){
    press.current=null;
    caret.current=null;
    hideLine();
    setPending(null);
  }
  useLayoutEffect(clear,[mode,tool,props,submitted]);
  useLayoutEffect(hideLine,[zoom]);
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
  function cut(offset,selection){
    const edit=studioCut(session,offset,selection);
    commit(edit,edit.id??edit.ids?.[0]);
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
    if(scissors){
      if(offset!=null)cut(offset);
      return;
    }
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

  // Position the indicator without changing the text. A live drag cannot alter
  // native selection offsets or split surrogate pairs in the DOM.
  function preview(offset,keyboard=false,part=moving){
    if(offset==null){hideLine();return;}
    if(/[\uDC00-\uDFFF]/.test(text[offset]))offset--;
    const end=offset+(text.codePointAt(offset)>65535?2:1);
    const range=surfaceRange(prose.current,offset,end);
    if(keyboard)showRange(content.current,range);
    const rect=range?.getClientRects()[0];
    if(!rect || !rect.width){hideLine();return;}
    const base=prose.current.getBoundingClientRect();
    const node=line.current;
    node.hidden=false;
    node.style.left=(part?.edge==='start'?rect.left:rect.right)-base.left+'px';
    node.style.top=rect.top-base.top+'px';
    node.style.height=rect.height+'px';
  }
  function pointerPreview(offset,part=moving){
    if(offset==null){hideLine();return;}
    if(part){
      const result=studioBoundary(session,part,offset);
      if(!result.kind){hideLine();return;}
      preview(part.edge==='start'?result.range.start:(result.offset??result.range.end)-1,false,part);
    }else{
      const {range}=cutPreview(session,offset);
      preview(range.error?null:range.end-1);
    }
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
      pointerPreview(point(e,true),held);
    }else if(!e.buttons && e.pointerType!=='touch' && (scissors||moving))pointerPreview(point(e));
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
    if(scissors && e.pointerType!=='touch'){
      const selection=selectionOffsets(prose.current);
      if(selection && Math.hypot(held.x-e.clientX,held.y-e.clientY)>4){
        window.getSelection().removeAllRanges();
        cut(null,selection);
        return;
      }
    }
    if(e.pointerType==='mouse' && Math.hypot(held.x-e.clientX,held.y-e.clientY)>6)return;
    activate(held.target,held.offset,held.edge);
  }
  function key(e){
    if(e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.isComposing)return;
    const target=props[e.target.dataset.index];
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();
      if(e.repeat)return;
      const i=caret.current;
      if(i==null && scissors){caret.current=target?.start??0;preview(caret.current,true);return;}
      activate(i==null?target:props.find(p=>p.start<=i && i<p.end),i);
      return;
    }
    if(!(scissors||moving))return;
    let i=caret.current??(moving?pending.target[pending.edge]-(pending.edge==='end'?1:0):target?.start??0);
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
        <span ref={line} hidden className="aw-cut-line" aria-hidden="true"/>
      </div>
    </article>
  </section>;
}

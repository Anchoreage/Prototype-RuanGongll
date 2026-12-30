import React,{useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {labelBase} from './annotationRules';
import {COURSE_CASE} from './courseCase';
import {makeId} from './makeId';
import {studioBoundary,studioCut} from './studioCuts';
import {insideNumber} from './cutSelection';
import {adjacentRow,hitGlyph,hitOffset,paperTarget,showRange,surfaceRange} from './textPointer';
import {ToolIcon} from './StudioTools';
import './studio-paper.css';

// The course document is stored as one continuous string. Keep its four
// reading paragraphs purely visual; an annotation can span a paragraph break.
const paragraphs=['本案中，','根据原告提交','原告主张另有'].map(s=>COURSE_CASE.text.indexOf(s));
export function paperRuns(text,props){
  const ends=text===COURSE_CASE.text?[...paragraphs,text.length]:[text.length];
  let cursor=0,index=0;
  return ends.map(limit=>{
    const runs=[];
    while(index<props.length && props[index].start<limit){
      const target=props[index];
      const start=Math.max(cursor,target.start),end=Math.min(limit,target.end);
      if(start>cursor)runs.push(text.slice(cursor,start));
      runs.push({target,index,start,end});
      cursor=end;
      if(end!==target.end)break;
      index++;
    }
    if(cursor<limit)runs.push(text.slice(cursor,limit));
    cursor=limit;
    return runs;
  });
}

// Read the actual line boxes before writing positions. Neither the rule nor
// its number participates in wrapping, justification or paragraph layout.
function placeBoundaries(root){
  const base=root.getBoundingClientRect();
  const positions=[];
  for(const node of root.querySelectorAll('.aw-boundary')){
    const offset=Number(node.dataset.offset);
    const rects=Number.isInteger(offset)?surfaceRange(root,offset,offset+1).getClientRects():
      node.parentElement.firstElementChild.getClientRects();
    const start=node.dataset.edge==='start';
    const rect=rects[start?0:rects.length-1];
    if(!rect)continue;
    const x=start?rect.left:rect.right;
    const prev=positions.at(-1);
    // Share the seam only when the two strokes actually meet on screen.
    // A soft wrap, a new paragraph or a one-sided preview separates them.
    const pair=start && prev && !prev.start && Math.abs(x-prev.x)<1 && Math.abs(rect.top-prev.rect.top)<rect.height/2;
    if(pair)prev.double=true;
    positions.push({node,rect,start,x,double:!!pair});
  }
  for(const {node,rect,x,double} of positions){
    node.style.left=(x-base.left)+'px';
    node.style.top=(rect.top-base.top)+'px';
    node.style.height=rect.height+'px';
    node.toggleAttribute('data-double',double);
  }
}

// Keep the guide and the fixed first click out of document flow so neither
// can move a glyph or change any UTF-16 positions in the original.
function placeMarker(root,node,text,offset,edge,scroll){
  if(/[\uDC00-\uDFFF]/.test(text[offset]))offset--;
  const range=surfaceRange(root,offset,afterGlyph(text,offset));
  if(scroll)showRange(scroll,range);
  const rect=range?.getClientRects()[0];
  if(!rect?.width){node.hidden=true;return;}
  const base=root.getBoundingClientRect();
  node.style.left=Math.round(rect[edge]-base.left)+'px';
  node.style.top=rect.top-base.top+'px';
  node.style.height=rect.height+'px';
  node.hidden=false;
}

function beforeGap(text,gap){
  return gap-(/[\uDC00-\uDFFF]/.test(text[gap-1])?2:1);
}

function afterGlyph(text,i){
  return i+(text.codePointAt(i)>65535?2:1);
}

function edgeOffset(text,{target,edge}){
  return edge==='start'?target.start:beforeGap(text,target.end);
}

export default function StudioPaper({ref,content,session,title,nums,mode,tool,focusId,cutStart:firstClick,setCutStart,onPin,onEdit,onNotice,zoom}){
  const {text,props,guide,submitted}=session;
  const {offset:cutStart,exact:startAtGap}=firstClick??{};
  const groups=useMemo(()=>paperRuns(text,props),[text,props]);
  const prose=useRef(null),line=useRef(null),press=useRef(null),caret=useRef(null);
  const anchor=useRef(null),lastTap=useRef(null),restoreEdge=useRef(null);
  const [selection,setSelection]=useState(null);
  const [gap,setGap]=useState(null);
  const cutting=mode==='cut' && !submitted;
  const adjusting=cutting && tool==='adjust';
  const scissors=cutting && tool==='cut';
  const cancelling=cutting && tool==='cancel';
  // Each arrow edits the draft, replacing the affected proposition objects.
  // Track the line by identity so the next keystroke uses the latest range.
  const moving=useMemo(()=>{
    if(!adjusting || !selection)return null;
    const target=props.find(p=>p.id===selection.id);
    return target?{target,edge:selection.edge,paired:selection.paired}:null;
  },[adjusting,selection,props]);
  const previewGap=moving?selection.previewGap:undefined;

  function hideLine(){
    line.current.hidden=true;
    if(cutStart!=null)placeMarker(prose.current,anchor.current,text,cutStart,'left');
  }
  function leavePaper(){
    hideLine();
    if(adjusting && !press.current?.dragged){
      setSelection(current=>current?.follow && current.previewGap!=null?{...current,previewGap:undefined}:current);
    }
  }
  function clear(){
    press.current=null;
    lastTap.current=null;
    restoreEdge.current=null;
    caret.current=null;
    line.current.hidden=true;
    anchor.current.hidden=true;
    setCutStart(null);
    setSelection(null);
    setGap(null);
  }
  useLayoutEffect(()=>{
    if(!props.length)return;
    const root=prose.current;
    const layout=()=>placeBoundaries(root);
    layout();
    // Crossing a paragraph can replace the focused stroke. Restore the same
    // side of the seam, even if the other side anchors a paired edit.
    const focus=restoreEdge.current;
    restoreEdge.current=null;
    if(focus && !focus.node.isConnected){
      root.querySelector('mark[data-index="'+focus.index+'"] [data-edge="'+focus.edge+'"]')?.focus({preventScroll:true});
    }
    const observer=new ResizeObserver(layout);
    observer.observe(root);
    document.fonts.addEventListener('loadingdone',layout);
    return ()=>{
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone',layout);
    };
  },[groups,zoom]);
  useLayoutEffect(()=>{
    // Mouse placement is a preview. Keyboard steps update the saved ranges.
    if(props.length)placeBoundaries(prose.current);
  },[previewGap]);
  useLayoutEffect(clear,[mode,tool,text,submitted]);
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
  useLayoutEffect(()=>{
    if(!gap || !CSS.highlights)return;
    CSS.highlights.set('reading-gap',new Highlight(gap));
    const timer=setTimeout(()=>setGap(null),2200);
    return ()=>{clearTimeout(timer);CSS.highlights.delete('reading-gap');};
  },[gap]);
  function revealRange({start,end},highlight=false){
    const range=surfaceRange(prose.current,start,end);
    showRange(content.current,range);
    setGap(highlight?range:null);
  }
  useImperativeHandle(ref,()=>({
    clear,revealRange,
    reveal(id){
      const p=props.find(item=>item.id===id);
      if(p)revealRange(p);
    }
  }));

  function commit(edit,id){
    if(edit.error){onNotice(edit.error);return;}
    if(edit.unchanged){clear();return;}
    if(onEdit(edit,id))clear();
  }
  function cut(offset,exact){
    if(offset==null || /\s/u.test(text[offset])){clear();return;}
    if(cutStart==null){
      onPin(null);
      onNotice('');
      setCutStart({offset,exact});
      return;
    }
    // A gap stays fixed when the second click is to its left. A glyph,
    // on the other hand, is part of the selection in either direction.
    const start=startAtGap && offset<cutStart?beforeGap(text,cutStart):cutStart;
    const edit=studioCut(session,start,offset,!exact && !startAtGap);
    clear();
    if(edit.error)onNotice(edit.error);
    else if(!edit.unchanged)onEdit(edit,edit.id);
  }
  function chooseEdge(target,edge,paired=false,follow=true){
    hideLine();
    if(moving?.target===target && moving.edge===edge && moving.paired===paired && !!selection.follow===follow){clear();return;}
    if(follow)prose.current.focus({preventScroll:true});
    else lastTap.current=null;
    onPin(target.id);
    setSelection({id:target.id,edge,paired,follow});
    onNotice('');
  }
  function activate(target,offset,edge,exact=false,paired=false){
    if(submitted || tool==='select'){onPin(target?.id??null);return;}
    if(adjusting && edge){chooseEdge(target,edge,paired);return;}
    if(moving && offset!=null){
      commit(studioBoundary(session,moving,offset),moving.target.id);
      return;
    }
    if(scissors){cut(offset,exact);return;}
    if(cancelling){
      if(!target)return;
      if(!edge)commit({kind:'remove',target},null);
      else{
        const left=sharedLeft(target,edge);
        if(left){
          const id=makeId();
          commit({kind:'merge',target:left,id},id);
        }
      }
      return;
    }
    if(!target){onNotice(cutting?'请选择已切片段。':'请先切割这段原文。');return;}
    if(mode==='label'){
      commit({kind:'labels',ids:[target.id],label:tool==='erase'?'':tool},target.id);
    }else if(adjusting){
      chooseEdge(target,target.end===text.length && target.start>0?'start':'end');
    }
  }

  function preview(offset,keyboard=false){
    if(offset==null || /\s/u.test(text[offset])){hideLine();return;}
    let edge='left';
    if(cutStart!=null){
      // Resolve punctuation only on commit, never while pointing.
      const reverse=offset<cutStart;
      placeMarker(prose.current,anchor.current,text,cutStart,reverse && !startAtGap?'right':'left');
      edge=reverse?'left':'right';
    }
    line.current.toggleAttribute('data-pointer',!keyboard);
    placeMarker(prose.current,line.current,text,offset,edge,keyboard?content.current:null);
  }
  function scissorPoint(e){
    const hit=hitGlyph(prose.current,e.clientX,e.clientY);
    if(!hit)return {offset:null};
    const {offset,rect}=hit;
    const next=afterGlyph(text,offset);
    const near=Math.min(5,rect.width*.26);
    // Accept either side of the seam. The glyph centre keeps smart punctuation.
    const gap=e.clientX-rect.left<=near?offset:rect.right-e.clientX<=near?next:null;
    if(gap && /\p{P}/u.test(text.charAt(gap))){
      return {offset:cutStart!=null && cutStart<gap?beforeGap(text,gap):gap,exact:true};
    }
    return {offset};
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
  function sharedLeft(target,edge){
    const i=props.indexOf(target)-(edge==='start'?1:0);
    return i>=0 && props[i].end===props[i+1]?.start?props[i]:null;
  }
  function down(e){
    if(!e.isPrimary || e.button!==0)return;
    caret.current=null;
    const hit=paperTarget(e);
    const handle=hit.closest('.aw-boundary');
    const index=hit.closest('mark')?.dataset.index;
    let target=props[index],edge=handle?.dataset.edge;
    const last=lastTap.current;
    lastTap.current=null;
    // Recognise the second press before a possible drag, without delaying
    // the first click. Pointer events cover both mouse and touch.
    let paired=false;
    if(adjusting && handle && last && last.target===target && last.edge===edge &&
      last.pointer===e.pointerType && e.timeStamp-last.time<450 &&
      Math.hypot(last.x-e.clientX,last.y-e.clientY)<6){
      const left=sharedLeft(target,edge);
      if(left){target=left;edge='end';paired=true;}
    }
    if(cancelling && !edge && (!target || point(e)==null))return;
    const at=scissors?scissorPoint(e):{offset:moving?point(e):null};
    press.current={pid:e.pointerId,x:e.clientX,y:e.clientY,...at,target,edge,paired};
    if(adjusting && handle)handle.setPointerCapture(e.pointerId);
  }
  function previewEdge(part,offset,follow=false){
    const {target,edge,paired}=part;
    const result=offset==null?null:studioBoundary(session,part,offset);
    const gap=result?.offset??result?.range?.[edge];
    if(gap!==previewGap)setSelection({id:target.id,edge,paired,follow,previewGap:gap});
  }
  function move(e){
    const held=press.current;
    if(adjusting && held?.edge && held.pid===e.pointerId){
      if(!held.dragged && Math.hypot(held.x-e.clientX,held.y-e.clientY)<4)return;
      if(!held.dragged){
        held.dragged=true;
        // After a double click, grabbing either selected stroke still moves both.
        if(moving?.paired && sharedLeft(held.target,held.edge)===moving.target)Object.assign(held,moving);
        onPin(held.target.id);
        setSelection({id:held.target.id,edge:held.edge,paired:held.paired});
      }
      previewEdge(held,point(e,true));
    }else if((scissors || cancelling) && held?.pid===e.pointerId && e.buttons){
      if(Math.hypot(held.x-e.clientX,held.y-e.clientY)>6)held.moved=true;
    }else if(!e.buttons && e.pointerType!=='touch'){
      if(scissors)preview(scissorPoint(e).offset);
      else if(moving && selection.follow)previewEdge(moving,point(e),true);
    }
  }
  function release(e){
    const held=press.current;
    if(!held || held.pid!==e.pointerId)return;
    press.current=null;
    hideLine();
    if(held.dragged){
      const offset=point(e,true);
      setSelection(null);
      if(offset!=null)commit(studioBoundary(session,held,offset),held.target.id);
      return;
    }
    if(held.moved || ((scissors || cancelling || e.pointerType==='mouse') && Math.hypot(held.x-e.clientX,held.y-e.clientY)>6))return;
    activate(held.target,held.offset,held.edge,held.exact,held.paired);
    if(adjusting && held.edge && !held.paired){
      lastTap.current={...held,pointer:e.pointerType,time:e.timeStamp};
    }
  }
  function adjustKey(e){
    const {target,edge,paired}=moving;
    const offset=edgeOffset(text,moving);
    const key=e.key;
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','Enter',' ','Escape'].includes(key))return;
    e.preventDefault();
    if(key==='Escape'||key==='Enter'||key===' '){
      if(!e.repeat){clear();if(key==='Escape')onNotice('');}
      return;
    }
    if(press.current)return;
    // Switch to the committed edge even when the first arrow hits a limit.
    lastTap.current=null;
    if(selection.follow)setSelection({id:target.id,edge,paired});
    let next;
    if(key==='ArrowUp' || key==='ArrowDown'){
      next=adjacentRow(prose.current,offset,edge==='start'?'left':'right',key==='ArrowUp'?-1:1,
        selection.column,i=>!studioBoundary(session,moving,i).error);
    }else{
      const forward=key==='ArrowRight'||key==='Home';
      let i=key==='Home'?-1:key==='End'?text.length:offset;
      // Skip spaces and protected number interiors in a single step.
      do{
        i=forward?afterGlyph(text,i):beforeGap(text,i);
        if(i<0 || i>=text.length)return;
      }while(/\s/u.test(text[i]) || insideNumber(text,edge==='start'?i:afterGlyph(text,i)));
      next={offset:i};
    }
    if(!next || next.offset===offset)return;
    const edit=studioBoundary(session,moving,next.offset);
    if(edit.error){onNotice(edit.error);return;}
    if(!edit.kind || !onEdit(edit,target.id))return;
    if(e.target.dataset.edge){
      restoreEdge.current={node:e.target,index:e.target.closest('mark').dataset.index,edge:e.target.dataset.edge};
    }
    showRange(content.current,surfaceRange(prose.current,next.offset,afterGlyph(text,next.offset)));
    // Closing a gap must not silently switch a single selection to a pair.
    setSelection({id:target.id,edge,paired,column:next.column});
  }
  function key(e){
    if(e.altKey || e.metaKey || e.ctrlKey || e.isComposing)return;
    if(adjusting && e.key==='Tab' && moving && !press.current){clear();return;}
    const target=props[e.target.closest('mark')?.dataset.index];
    const edge=e.target.dataset.edge;
    if(adjusting && edge && (e.key==='Enter'||e.key===' ')){
      e.preventDefault();
      if(e.repeat)return;
      const left=e.shiftKey && sharedLeft(target,edge);
      if(left)chooseEdge(left,'end',true,false);
      else if(!e.shiftKey)chooseEdge(target,edge,false,false);
      return;
    }
    if(e.shiftKey)return;
    if(moving)return adjustKey(e);
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();
      if(e.repeat)return;
      const i=caret.current??(scissors?target?.start??cutStart??0:null);
      if(scissors)caret.current=i;
      activate(i==null?target:props.find(p=>p.start<=i && i<p.end),i,e.target.dataset.edge);
      return;
    }
    if(!scissors)return;
    let i=caret.current??cutStart??target?.start??0;
    if(e.key==='ArrowRight')i=Math.min(text.length-1,afterGlyph(text,i));
    else if(e.key==='ArrowLeft')i=Math.max(0,i-1);
    else if(e.key==='Home')i=0;
    else if(e.key==='End')i=text.length-1;
    else return;
    if(/[\uDC00-\uDFFF]/.test(text[i]))i--;
    e.preventDefault();
    caret.current=i;
    preview(i,true);
  }

  function handle(target,edge,index){
    const leftIndex=edge==='end'?index:index-1;
    const left=props[leftIndex],right=props[leftIndex+1];
    const shared=left && right && left.end===right.start;
    const merge=cancelling && shared;
    const number=nums[target.id];
    const caption=merge?'合并 '+nums[left.id]+' 和 '+nums[right.id]:
      adjusting?'调整 '+number+(edge==='start'?' 起点':' 终点'):undefined;
    const current=moving?.paired?shared && moving.target===left:moving?.target===target && moving.edge===edge;
    const offset=current && previewGap!=null?(edge==='start'?previewGap:beforeGap(text,previewGap)):undefined;
    // In cancel mode both strokes merge the same pair, with one tab stop.
    const action=adjusting || (merge && edge==='end');
    return <span className="aw-boundary" data-edge={edge} data-shared={shared && edge==='end'||undefined}
      data-caption={edge==='end'?number:undefined} title={adjusting && shared?caption+'，双击一起调整':caption} data-merge={merge||undefined}
      role={action?'button':undefined} tabIndex={action?0:undefined} aria-label={action?caption:undefined}
      aria-pressed={adjusting?!!current:undefined} aria-keyshortcuts={adjusting && shared?'Shift+Enter Shift+Space':undefined}
      aria-description={adjusting && shared?'按 Shift 加回车或空格一起调整':undefined}
      aria-hidden={action?undefined:true} data-current={current||undefined} data-offset={offset}/>;
  }
  function fragment(run){
    if(typeof run==='string')return run;
    const {target:p,index,start,end}=run;
    const number=nums[p.id];
    const ink=mode==='label' && p.label?labelBase(p.label,guide):'';
    const selected=focusId===p.id;
    const first=start===p.start;
    const label=[number,mode==='label'?p.label||'待标':'',text.slice(p.start,p.end)].filter(Boolean).join(' ');
    const cancelAction=cancelling?{role:'button',tabIndex:first?0:-1,'aria-label':'取消切割 '+label}:null;
    const grouped=cancelling || adjusting;
    return <mark key={p.id} role={grouped?'group':'button'} tabIndex={grouped?undefined:first?0:-1} data-index={index} data-start={p.start}
      data-number={number} data-proposition-id={p.id} data-ink={ink} data-label={mode==='label'?p.label:undefined}
      aria-label={cancelling?number:label}
      aria-current={selected||undefined}>
      <span {...cancelAction}>{text.slice(start,end)}</span>
      {first && handle(p,'start',index)}
      {end===p.end && handle(p,'end',index)}
    </mark>;
  }
  return <section ref={content} className="aw-paper-view" aria-label="裁判文书">
    <article className="aw-page" style={{'--paper-size':zoom/100}}>
      <h1>{title}</h1>
      <h2>裁判理由</h2>
      <div className="aw-prose" ref={prose} aria-label="标注原文" role="region" tabIndex={adjusting && props.length?-1:0}
        data-mode={mode} data-adjust={adjusting||undefined} data-cutting={scissors||undefined}
        data-cancel={cancelling||undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerLeave={leavePaper}
        onPointerCancel={()=>{if(press.current?.dragged)clear();else press.current=null;}} onKeyDown={key}
        onClick={e=>{
          if(e.detail===0 && !scissors)activate(props[e.target.closest('mark')?.dataset.index],null,e.target.dataset.edge);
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

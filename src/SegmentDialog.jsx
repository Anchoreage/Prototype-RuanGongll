import React,{useRef,useState} from 'react';
import Dialog from './Dialog';
import {makeId} from './makeId';
import {previewEdit,stepBoundary} from './editSession';
import './boundaryControls.css';

// The marker has zero width. Moving it never changes line wrapping or the
// UTF-16 offsets of the two text runs used for pointer hit testing.
function BoundaryText({text,start,end,offset,setOffset}){
  const box=useRef(null);
  const drag=useRef(null);
  function pick(e){
    const caret=document.caretPositionFromPoint?.(e.clientX,e.clientY);
    const range=caret?null:document.caretRangeFromPoint?.(e.clientX,e.clientY);
    const node=caret?.offsetNode??range?.startContainer;
    if(!node || !box.current.contains(node))return;
    const before=document.createRange();
    before.selectNodeContents(box.current);
    before.setEnd(node,caret?.offset??range.startOffset);
    const next=start+before.toString().length;
    if(next>start && next<end)setOffset(next);
  }
  return <div className="boundary-text" ref={box}
    onPointerDown={e=>{
      if(e.button!==0 || !e.isPrimary)return;
      drag.current={id:e.pointerId,original:offset};
      box.current.setPointerCapture(e.pointerId);pick(e);
    }}
    onPointerMove={e=>{if(drag.current?.id===e.pointerId)pick(e);}}
    onPointerCancel={()=>{if(drag.current)setOffset(drag.current.original);drag.current=null;}}
    onPointerUp={()=>{drag.current=null;}}>
    <mark>{text.slice(start,offset)}</mark><i aria-hidden="true"/><mark>{text.slice(offset,end)}</mark>
  </div>;
}

export default function SegmentDialog({session,target,kind,onCancel,onApply}){
  const {props,text,rels=[]}=session;
  const index=props.indexOf(target);
  const next=props[index+1];
  const {start}=target;
  const divide=kind==='divide',merge=kind==='merge';
  const end=kind==='split'?target.end:next?.end;
  const [ids]=useState(()=>[makeId(),makeId()]);
  const [offset,setOffset]=useState(()=>divide||merge?target.end:Math.floor((start+end)/2));
  const title=merge?'合并片段':divide?'移动共享分界':'拆分片段';
  const unchanged=divide && offset===target.end;
  const preview=previewEdit(session,{kind,target,offset,ids,id:ids[0]});
  const refs=rels.flatMap((r,i)=>[r.target,...r.sources].some(id=>id===target.id || (divide && id===next?.id))?['r'+(i+1)]:[]);
  const left=stepBoundary(text,{start,end:offset},'end',-1).end;
  const right=stepBoundary(text,{start:offset,end},'start',1).start;
  const clearing=merge?target.label!==next?.label:!divide && target.label;
  return <Dialog title={title} className="cut-repartition" onClose={onCancel}>
    <strong>p{index+1}{kind!=='split'?' · p'+(index+2):''}</strong>
    {merge?<div className="boundary-text">{text.slice(start,end)}</div>:<>
      <BoundaryText text={text} start={start} end={end} offset={offset} setOffset={setOffset}/>
      <div className="boundary-shift">
        <button type="button" className="button" disabled={offset===left} onClick={()=>setOffset(left)}>左移一字</button>
        <span role="status">{offset-start} 字 · {end-offset} 字</span>
        <button type="button" className="button" disabled={offset===right} onClick={()=>setOffset(right)}>右移一字</button>
      </div>
    </>}
    {preview.error?<p className="case-error" role="alert">{preview.error}</p>:
      clearing?<p>新片段需要重新选择标签。</p>:!!refs.length && <p>保留引用　{refs.join('、')}</p>}
    <div className="boundary-actions">
      <button type="button" className="button" onClick={onCancel}>取消</button>
      <button type="button" className="button primary" disabled={unchanged || !!preview.error}
        onClick={()=>onApply(preview.after,start)}>确认{merge?'合并':divide?'移动':'拆分'}</button>
    </div>
  </Dialog>;
}

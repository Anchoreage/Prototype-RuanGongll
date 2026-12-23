import React,{useMemo,useState} from 'react';
import {correctionRounds,reviewDelta} from './reviewDelta';
import {containsFocus} from './reviewFocus';
import {authorName} from './CaseTeam';
import CaseComparison from './CaseComparison';

export default function ReviewRecheck({item,kind,selection,children,inspecting,onAuthor}){
  const rounds=useMemo(()=>correctionRounds(item,kind),[item,kind]);
  const [selected,setSelected]=useState(0);
  const [showAll,setAll]=useState(false);
  const all=onAuthor?inspecting===null:showAll;
  const revision=rounds[selected];
  const delta=useMemo(()=>revision && reviewDelta(revision.before,revision.after,item.guide,revision.anchors),[revision,item.guide]);
  if(!revision)return children;
  function inspect(index){
    setSelected(index);setAll(false);
    onAuthor?.(rounds[index].id);
    if(index!==selected || !delta.rows.some(row=>selection.focus && containsFocus(row,selection.focus)))selection.select(null);
  }
  const description=r=>authorName(item.annotatorIds.indexOf(r.id))+' · 第 '+r.entry.round+' 轮退回';
  return <>
    <div className="rv-line">
      <div className="rv-mode" role="group" aria-label="复查范围">
        <button type="button" aria-pressed={!all} onClick={()=>inspect(selected)}>本轮返工</button>
        <button type="button" aria-pressed={all} onClick={()=>{setAll(true);onAuthor?.(null);}}>全部对照</button>
      </div>
      {!all && (rounds.length===1?<strong>{description(revision)}</strong>:
        <select data-clean-control="true" aria-label="返工版本" value={selected} onChange={e=>inspect(Number(e.target.value))}>
          {rounds.map((r,i)=><option key={r.id+'-'+r.entry.round} value={i}>{description(r)}</option>)}
        </select>)}
    </div>
    {all?children:<>
      <p className="review-quote">{revision.entry.reason}</p>
      {delta.rows.length?<CaseComparison key={selected} guide={item.guide} text={item.text}
        title="返工前后对照" correctionRows={delta.rows} selection={selection}
        referenceTitle={'退回前 · v'+revision.before.version} submittedTitle={'重新提交 · v'+revision.after.version}
        reference={revision.before} submitted={revision.after}/>:<p className="rv-note">重新提交的稿件与退回前一致。</p>}
    </>}
  </>;
}

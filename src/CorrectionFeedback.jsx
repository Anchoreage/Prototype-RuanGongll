import React,{useMemo,useState} from 'react';
import {feedbackLocations,makeAnchors,returnTargets} from './reviewReturns';
import {authorName} from './CaseTeam';
import {useMarkDirty} from './CaseControls';
import Icon from './Icon';

export function useReturnLocations(item,kind,targets){
  const [focus,select]=useState(null);
  const [selections,setSelections]=useState([]);
  const dirty=useMarkDirty();
  const canAttach=focus && !selections.some(row=>row.key===focus.key);
  function attach(){
    if(!canAttach)return;
    setSelections([...selections,focus]);dirty();
  }
  const locations=useMemo(()=>returnTargets(item,kind,targets,selections),[item,kind,targets,selections]);
  const preview=useMemo(()=>makeAnchors(item,kind,targets,locations),[item,kind,targets,locations]);
  function remove(row){setSelections(selections.filter(r=>r!==row));dirty();}
  const chips=<div className="return-locations">
    <div className="case-actions">
      <button type="button" className="button" disabled={!canAttach} onClick={attach}>附上当前位置</button>
      {selections.map(row=><button type="button" className="button" key={row.key} aria-label={'移除定位 '+row.title}
        onClick={()=>remove(row)}>{row.title}<Icon name="close" size={14}/></button>)}
    </div>
    {targets.map(id=>preview[id]?.length?<small key={id}>{authorName(item.annotatorIds.indexOf(id))}
      { ' · v'+item[kind][id].version+' · '+preview[id].map(a=>a.number).join('、')}</small>:null)}
  </div>;
  return {selection:{focus,select},locations,attach,chips};
}

export function CorrectionFeedback({item,version,userId,kind,reason,onLocate}){
  const history=kind==='elements'?item.elementHistory:item.annotationHistory;
  const note=history?.findLast(h=>h.targets.includes(userId));
  const anchors=note?.anchors?.[userId];
  const locations=useMemo(()=>feedbackLocations(item,version,anchors),[item,version,anchors]);
  if(!reason)return null;
  return <div className="case-warning correction-feedback">
    <p>裁定者反馈　{reason}</p>
    {locations.map(({anchor,node})=><div key={anchor.id}>
      {node?<button type="button" className="button" onClick={()=>onLocate({id:node.id,kind:anchor.kind})}>
        定位 {node.number}</button>:<strong>原位置已变化</strong>}
      <span>第 {anchor.round} 轮 · v{anchor.version} · {anchor.excerpt}</span>
    </div>)}
  </div>;
}

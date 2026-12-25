import LabelBoard,{LabelHeading,useLabelSelection,useLabelBrush} from './LabelBoard';
import AnnotationSource from './AnnotationSource';
import {useAnnotationKeys} from './useAnnotationKeys';
import {labelBase} from './annotationRules.js';
import {useRelationDraft} from './useRelationDraft';
import RelationPanel from './RelationPanel';
import React, {useMemo, useState} from 'react';
import {expression, numbering} from './data';
import {previewEdit} from './editSession';
import {AdjustableWorkspace,MarkedText,orderedSpans} from './MarkedText';
import ArgumentRoles from './ArgumentRoles.jsx';
import DiagramView,{useDiagramFigures} from './DiagramView';
import GraphEditor from './GraphEditor';

export function versionFromSpans(spans,saved) {
  return {
    props:spans.map(({start,end})=>saved?.props?.find(p=>p.start===start && p.end===end) || {id:'unit-'+start+'-'+end,start,end,label:''}),
    rels:saved?.rels || []
  };
}

export function Figures({props,rels,guide}) {
  const figures=useDiagramFigures(props,rels,guide);
  return figures.length ? <div className="case-figures">{figures.map((f,i)=><DiagramView key={i} index={i} figure={f}/>)}</div> : null;
}

export function VersionView({version,text,guide}) {
  if(!version) return <p>尚无提交。</p>;
  const {props,rels}=version;
  return <div className="case-version"><ol>{orderedSpans(props).map(p=><li key={p.id}><strong>{p.label}</strong>　{text.slice(p.start,p.end)}</li>)}</ol>
    {rels.length ? <ul>{rels.map(r=><li key={r.id}><code>{expression(r.id,props,rels,{stored:true,guide:guide||version.guide})}</code></li>)}</ul>:<p className="case-hint">此版本含 0 条论证关系。</p>}
    {!!rels.length && <ArgumentRoles version={version} guide={guide||version.guide}/>}
  </div>;
}

function reveal(element) {
  if(!element)return;
  const pane=element.parentElement;
  const top=element.getBoundingClientRect().top-pane.getBoundingClientRect().top;
  if(top<0 || top+element.offsetHeight>pane.clientHeight)pane.scrollTop+=top-12;
}

export function VersionEditor({ref,item,actorId,version,setVersion,elementsOnly=false,labelsLocked=false,busy=false,initialRelationId='',initialPropId='',focusRequest,student=false,onInspectRelation}) {
  const {guide}=item;
  const root=React.useRef(null);
  const props=useMemo(()=>orderedSpans(version.props),[version.props]);
  const {rels}=version;
  const [labelError,setLabelError]=useState('');
  const [tab,setTab]=useState(initialRelationId?'rels':'props');
  const draft=useRelationDraft(guide,props,rels,{onChange:relations,onFocus:focus,readOnly:elementsOnly,record:item.id});
  // Final actions share one check, even when the graph is on a hidden mobile tab.
  const pane=React.useRef(null);
  React.useImperativeHandle(ref,()=>({
    ready(){
      if(draft.ready())return true;
      pane.current?.showGraph();
      requestAnimationFrame(()=>root.current?.querySelector('.ge-selection [role=alert]')?.scrollIntoView({block:'nearest'}));
      return false;
    }
  }));
  const [focusId,setFocus]=useState(initialRelationId||initialPropId);
  const selected=React.useRef(null);
  const nums=useMemo(()=>numbering(props,rels),[props,rels]);
  const related=useMemo(()=>{
    const relations=new Map(rels.map(r=>[r.id,r]));
    if(!relations.has(focusId))return;
    const ids=new Set([focusId]);
    for(const id of ids){
      const relation=relations.get(id);
      if(!relation)continue;
      for(const source of relation.sources)ids.add(source);
      if(relation.target)ids.add(relation.target);
    }
    return ids;
  },[rels,focusId]);
  const labels=[...guide.tags,...(guide.subtypes||[])];
  const choice=useLabelSelection(props);
  const activeProp=props.find(p=>p.id===focusId);
  const missing=props.filter(p=>!p.label).length;
  React.useLayoutEffect(()=>reveal(selected.current),[focusId,tab]);
  React.useLayoutEffect(()=>{
    if(initialRelationId)selected.current?.scrollIntoView({block:'center'});
  },[initialRelationId]);

  React.useLayoutEffect(()=>{
    const id=focusRequest?.id || initialPropId;
    if(!id)return;
    const relation=focusRequest?.kind==='relation';
    if(!(relation?rels:props).some(p=>p.id===id)){setLabelError('原标注已变化，请重新选择。');return;}
    focus(id);
    const frame=requestAnimationFrame(()=>{
      const container=root.current;
      const index=relation?1:0;
      container?.querySelectorAll('[role=tab]')[index]?.click();
      const area=container?.querySelector(relation?'.annotation-pane':'.original-pane');
      area?.querySelector('.pane-toggle[aria-expanded=false]')?.click();
      area?.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
    });
    return ()=>cancelAnimationFrame(frame);
  },[focusRequest,initialPropId]);
  const canLabel=!busy && !labelsLocked && tab==='props';
  const brush=useLabelBrush({guide,enabled:canLabel && props.length>0,choice,onLabel:label,onClear:()=>focus(null)});
  const Source=brush.modern && !labelsLocked?AnnotationSource:MarkedText;
  function locate(id,event){
    if(!brush.stamp(id,event))focus(id,event);
  }
  function focus(id,event) {
    brush.stop();
    const relation=rels.some(r=>r.id===id);
    if(id)setTab(relation?'rels':'props');
    if(relation || labelsLocked){
      if(brush.modern)choice.select(null);
      setFocus(id);
    }else setFocus(choice.select(id,event));
    setLabelError('');
  }
  function label(value,ids) {
    if(!canLabel || (!ids && !choice.items.length) || value && !labels.some(t=>t.code===value))return false;
    const result=previewEdit({props,rels,guide},{kind:'labels',ids:ids||choice.selected,label:value});
    if(result.error){
      const id=result.relationId;
      setLabelError(id && onInspectRelation?<>{result.error} <button type="button" className="case-link"
        onClick={()=>onInspectRelation(id)}>查看 {nums[id]}</button></>:result.error);
      return;
    }
    setLabelError('');
    if(result.unchanged)return;
    setVersion({...version,...result.after});
    if(choice.autoAdvance && value && !ids && choice.items.length===1)nextMissing();
  }
  function nextMissing(){
    const next=choice.nextUnlabeled(activeProp?.start);
    if(next)focus(next.id);
  }
  useAnnotationKeys({onLabel:canLabel?brush.choose:null,onClear:canLabel?()=>focus(null):null});
  function relations(next,key) {
    if(busy)return;
    if(brush.modern)choice.select(null);
    setLabelError('');
    setVersion({...version,rels:next});
    setTab('rels');setFocus(key || '');
  }
  return <div className="version-editor" ref={root} data-graph={!elementsOnly} data-multiple={choice.multi||undefined}>
    {labelError && <p className="case-error" role="alert">{labelError}</p>}
    <AdjustableWorkspace paneRef={pane} initialPane={initialRelationId?1:undefined}
      excerpt={activeProp && nums[activeProp.id]+' · '+item.text.slice(activeProp.start,activeProp.end)}
      original={<Source text={item.text} spans={props} guide={guide} focusId={focusId} selected={!labelsLocked && tab==='props'?choice.selected:null}
        related={related} onLocate={locate} brush={brush} showMarked={!elementsOnly}/>}
      annotations={<>
        {elementsOnly?<LabelHeading choice={choice} brush={brush} subject={activeProp && nums[activeProp.id]}>
          <button className="label-progress" type="button" disabled={busy || !missing}
            title="下一处未标" onClick={nextMissing}>已标 {props.length-missing}/{props.length}</button>
        </LabelHeading>:<h3 className="label-heading">要素与关系</h3>}
        {!elementsOnly && <div className="version-tabs" role="group" aria-label="标注列表">
          <button type="button" aria-pressed={tab==='props'} onClick={()=>setTab('props')}>要素 {props.length}</button>
          <button type="button" aria-pressed={tab==='rels'} onClick={()=>setTab('rels')}>关系 {rels.length}</button>
        </div>}
        {tab==='props' && !labelsLocked ? <LabelBoard guide={guide} choice={choice} brush={brush} clearable
          subject={activeProp && nums[activeProp.id]} onLabel={label} disabled={!canLabel || !choice.items.length}
          onClear={()=>focus(null)}/> : tab==='props' ? <div className="case-unit-list">{props.map((p,i)=>{
          const text=item.text.slice(p.start,p.end);
          const name='p'+(i+1);
          const labelName=labels.find(t=>t.code===p.label)?.name;
          return <div className="case-unit" key={p.id} data-label-base={labelBase(p.label,guide)} aria-current={focusId===p.id||undefined} ref={focusId===p.id?selected:null}>
            <button type="button" className="unit-locate" title={text} aria-label={name+' '+p.label+' '+text} onClick={()=>focus(p.id)}>
              <b>{name}</b><span className="unit-label">{p.label}</span><span>{labelName}</span>
              <span className="unit-text unit-excerpt">{text}</span>
            </button>
          </div>;
        })}</div> : <RelationPanel draft={draft} text={item.text} selected={selected} focusId={focusId}/>}
      </>}
      graph={elementsOnly?null:showAnnotations=><GraphEditor {...version} title={item.title} text={item.text} guide={guide} focusId={focusId} draft={draft}
        onOpenForm={()=>{setTab('rels');showAnnotations();}}
        layoutKey={actorId && item.id ? item.id+':'+actorId+':'+(item.round||1) : null}/>}/>
    {!elementsOnly && <div className="version-summary">
      <span>{props.length} 个要素{!elementsOnly && ' · '+rels.length+' 条关系'}</span>
      {!elementsOnly && !!rels.length && <ArgumentRoles version={version} guide={guide}/>}
      <span>{missing?'还有 '+missing+' 个要素待标注':student?'已完成全部标签':labelsLocked?'要素已复核并锁定':'已完成全部标签'}</span>
    </div>}
  </div>;
}

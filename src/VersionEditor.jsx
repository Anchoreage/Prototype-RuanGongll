import {LABEL_KEYS,useAnnotationKeys} from './useAnnotationKeys';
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
import {useMarkDirty} from './CaseControls';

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

export function VersionEditor({item,actorId,version,setVersion,elementsOnly=false,labelsLocked=false,busy=false,initialRelationId=''}) {
  const {guide}=item;
  const props=useMemo(()=>orderedSpans(version.props),[version.props]);
  const {rels}=version;
  const [labelError,setLabelError]=useState('');
  const [tab,setTab]=useState(initialRelationId?'rels':'props');
  const draft=useRelationDraft(guide,props,rels,{onChange:relations,onFocus:focus,readOnly:elementsOnly,record:item.id});
  const [focusId,setFocus]=useState(initialRelationId);
  const markDirty=useMarkDirty();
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
  const activeProp=props.find(p=>p.id===focusId);
  const missing=props.filter(p=>!p.label).length;
  React.useLayoutEffect(()=>reveal(selected.current),[focusId,tab]);
  React.useLayoutEffect(()=>{
    if(initialRelationId)selected.current?.scrollIntoView({block:'center'});
  },[initialRelationId]);

  function focus(id) {
    setFocus(id);
    if(id)setTab(rels.some(r=>r.id===id)?'rels':'props');
  }
  function label(id,value) {
    const target=props.find(p=>p.id===id);
    const {after,error}=previewEdit({props,rels,guide},{kind:'label',target,label:value});
    if(error){setLabelError(error);return;}
    setLabelError('');focus(id);markDirty();
    setVersion({...version,...after});
  }
  const canLabel=!busy && !labelsLocked && tab==='props';
  function quickLabel(value){
    if(!activeProp || !labels.some(t=>t.code===value))return false;
    if(activeProp.label!==value)label(activeProp.id,value);
  }
  useAnnotationKeys({onLabel:canLabel?quickLabel:null});
  function relations(next,key) {
    if(busy)return;
    setLabelError('');markDirty();
    setVersion({...version,rels:next});
    setTab('rels');setFocus(key || '');
  }
  return <div className="version-editor" data-graph={!elementsOnly}>
    {labelError && <p className="case-error" role="alert">{labelError}</p>}
    <AdjustableWorkspace initialPane={initialRelationId?1:undefined}
      excerpt={activeProp && nums[activeProp.id]+' · '+item.text.slice(activeProp.start,activeProp.end)}
      original={<MarkedText text={item.text} spans={props} guide={guide} focusId={focusId} related={related} onLocate={focus}/>}
      annotations={<>
        <h3>{elementsOnly?'要素与标签':'要素与关系'}</h3>
        {!elementsOnly && <div className="version-tabs" role="group" aria-label="标注列表">
          <button type="button" aria-pressed={tab==='props'} onClick={()=>setTab('props')}>要素 {props.length}</button>
          <button type="button" aria-pressed={tab==='rels'} onClick={()=>setTab('rels')}>关系 {rels.length}</button>
        </div>}
        {tab==='props' ? <div className="case-unit-list">{props.map((p,i)=>{
          const text=item.text.slice(p.start,p.end);
          const name='p'+(i+1);
          const labelName=labels.find(t=>t.code===p.label)?.name;
          return <div className="case-unit" key={p.id} data-label-base={labelBase(p.label,guide)} aria-current={focusId===p.id||undefined} ref={focusId===p.id?selected:null}>
            <button type="button" className="unit-locate" title={text} aria-label={name+' '+p.label+' '+text} onClick={()=>focus(p.id)}>
              <b>{name}</b>{labelsLocked && <><span className="unit-label">{p.label}</span><span>{labelName}</span></>}
              <span className={labelsLocked?'unit-text unit-excerpt':'unit-text'}>{text}</span>
            </button>
            {!labelsLocked && <select value={p.label} title={p.label && p.label+' · '+labelName} onChange={e=>label(p.id,e.target.value)} onFocus={()=>focus(p.id)} aria-label={name+' 标签'}>
              <option value="">选择标签</option>{labels.map(t=><option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}
            </select>}
          </div>;
        })}</div> : <RelationPanel draft={draft} text={item.text} selected={selected} focusId={focusId}/>}
      </>}
      graph={elementsOnly?null:showAnnotations=><GraphEditor {...version} title={item.title} text={item.text} guide={guide} focusId={focusId} draft={draft}
        onOpenForm={()=>{setTab('rels');showAnnotations();}}
        layoutKey={actorId && item.id ? item.id+':'+actorId+':'+(item.round||1) : null}/>}/>
    <div className="version-summary">
      <span>{props.length} 个要素{!elementsOnly && ' · '+rels.length+' 条关系'}</span>
      {!labelsLocked && tab==='props' && <span className="label-keys">
        {activeProp?'已选 '+nums[activeProp.id]:'点选片段后按键'}
        {LABEL_KEYS.map((code,i)=>labels.some(t=>t.code===code) && <kbd key={code} data-label-base={code}>{i+1} {code}</kbd>)}
      </span>}
      {!elementsOnly && !!rels.length && <ArgumentRoles version={version} guide={guide}/>}
      <span>{missing?'还有 '+missing+' 个要素待标注':labelsLocked?'要素已复核并锁定':'已完成全部标签'}</span>
    </div>
  </div>;
}

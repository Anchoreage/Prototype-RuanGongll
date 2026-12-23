import LabelBoard,{useLabelSelection} from './LabelBoard';
import {useAnnotationKeys} from './useAnnotationKeys';
import {labelBase} from './annotationRules.js';
import {useRelationDraft} from './useRelationDraft';
import {makeId} from './makeId.js';
import React, {useMemo, useState} from 'react';
import {expression, numbering} from './data';
import {previewEdit} from './editSession';
import {editGraphRelation,removeGraphRelation} from './graphEditing';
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

function RelationForm({guide,props,rels,onChange,draft}) {
  const {type,base,grouped,options,targets,sources,target,ready,selectType,pickSource,pickTarget,error}=draft;
  const nums=numbering(props,rels);
  function add() {
    const candidate={id:makeId(),type,sources,target:grouped?null:target};
    const result=editGraphRelation(props,rels,candidate,guide);
    if(result.error){draft.setError(result.error);return;}
    onChange(result.rels);draft.clear();
  }
  function nodeName(n) {return n.type ? nums[n.id]+' · '+expression(n.id,props,rels,{guide}) : nums[n.id]+' · '+n.label;}
  return <div>
    <div className="case-people"><label>关系类型<select aria-label="关系类型" value={type} onChange={e=>selectType(e.target.value)}>
      {guide.relations.map(r=><option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></label>
      {grouped ? <fieldset className="case-checks"><legend>成员（至少两个）</legend>
        {options.map(n=><label key={n.id}><input type="checkbox" checked={sources.includes(n.id)}
          onChange={e=>pickSource(n.id,e.target.checked)}/>{nodeName(n)}</label>)}</fieldset>
      : <>{[[sources[0]||'',pickSource,'起点',options],[target,pickTarget,'终点',targets]].map(([value,set,label,nodes])=><label key={label}>{label}
        <select aria-label={label} value={value} onChange={e=>set(e.target.value)}>
          <option value="">选择端点</option>{nodes.map(n=><option key={n.id} value={n.id}>{nodeName(n)}</option>)}
        </select></label>)}</>}
    </div>
    {base==='M' && (!options.length || !targets.length) && <p className="case-hint">匹配需要个别判断（SF、SM）和一般判断（GF、GM）。</p>}
    <button className="button" type="button" disabled={!ready} onClick={add}>加入关系</button>
    {error && <p className="case-error" role="alert">{error}</p>}
  </div>;
}

function reveal(element) {
  if(!element)return;
  const pane=element.parentElement;
  const top=element.getBoundingClientRect().top-pane.getBoundingClientRect().top;
  if(top<0 || top+element.offsetHeight>pane.clientHeight)pane.scrollTop+=top-12;
}

export function VersionEditor({item,actorId,version,setVersion,elementsOnly=false,labelsLocked=false,busy=false,initialRelationId='',initialPropId='',focusRequest,student=false,onInspectRelation}) {
  const {guide}=item;
  const root=React.useRef(null);
  const props=useMemo(()=>orderedSpans(version.props),[version.props]);
  const {rels}=version;
  const [labelError,setLabelError]=useState('');
  const [tab,setTab]=useState(initialRelationId?'rels':'props');
  const draft=useRelationDraft(guide,props,rels);
  const [focusId,setFocus]=useState(initialRelationId||initialPropId);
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
  function focus(id,event) {
    const relation=rels.some(r=>r.id===id);
    if(id)setTab(relation?'rels':'props');
    if(relation || labelsLocked)setFocus(id);
    else setFocus(choice.select(id,event));
    setLabelError('');
  }
  function label(value) {
    if(!canLabel || !choice.items.length || value && !labels.some(t=>t.code===value))return false;
    const result=previewEdit({props,rels,guide},{kind:'labels',ids:choice.selected,label:value});
    if(result.error){
      const id=result.relationId;
      setLabelError(id && onInspectRelation?<>{result.error} <button type="button" className="case-link"
        onClick={()=>onInspectRelation(id)}>查看 {nums[id]}</button></>:result.error);
      return;
    }
    setLabelError('');
    if(result.unchanged)return;
    markDirty();
    setVersion({...version,...result.after});
  }
  function nextMissing(){
    const index=props.indexOf(activeProp)+1;
    const next=props.slice(index).concat(props.slice(0,index)).find(p=>!p.label);
    if(next)focus(next.id);
  }
  useAnnotationKeys({onLabel:canLabel?label:null,onClear:canLabel?()=>focus(null):null});
  function relations(next) {
    const changed=next.find((r,i)=>r!==rels[i]);
    setLabelError('');markDirty();
    setVersion({...version,rels:next});
    setTab('rels');setFocus(changed?.id || '');
  }
  function remove(id) {
    const result=removeGraphRelation(props,rels,id,guide);
    if(result.error)setLabelError(result.error);
    else relations(result.rels);
  }
  return <div className="version-editor" ref={root} data-graph={!elementsOnly}>
    {labelError && <p className="case-error" role="alert">{labelError}</p>}
    <AdjustableWorkspace initialPane={initialRelationId?1:undefined}
      excerpt={activeProp && nums[activeProp.id]+' · '+item.text.slice(activeProp.start,activeProp.end)}
      original={<MarkedText text={item.text} spans={props} guide={guide} focusId={focusId} selected={!labelsLocked && tab==='props'?choice.selected:null} related={related} onLocate={focus}/>}
      annotations={<>
        <h3 className="label-heading">{elementsOnly?'要素标签':'要素与关系'}
          {elementsOnly && <button className="label-progress" type="button" disabled={busy || !missing}
            title="下一处未标" onClick={nextMissing}>已标 {props.length-missing}/{props.length}</button>}
        </h3>
        {!elementsOnly && <div className="version-tabs" role="group" aria-label="标注列表">
          <button type="button" aria-pressed={tab==='props'} onClick={()=>setTab('props')}>要素 {props.length}</button>
          <button type="button" aria-pressed={tab==='rels'} onClick={()=>setTab('rels')}>关系 {rels.length}</button>
        </div>}
        {tab==='props' && !labelsLocked ? <LabelBoard guide={guide} choice={choice} clearable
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
        })}</div> : <ul className="case-list version-relations">
          {rels.map(r=><li key={r.id} aria-current={focusId===r.id||undefined} ref={focusId===r.id?selected:null}>
            <button type="button" className="unit-locate" onClick={()=>focus(r.id)}>
              <b>{nums[r.id]}</b><code>{expression(r.id,props,rels,{guide})}</code>
            </button>
            <button type="button" className="case-link" onClick={()=>remove(r.id)}>移除关系</button>
          </li>)}
          {!rels.length && <li>在图上连接要素，或展开下方表单建立关系。</li>}
        </ul>}
        {!elementsOnly && <details className="version-form"><summary>表单建关系</summary>
          <RelationForm draft={draft} guide={guide} props={props} rels={rels} onChange={relations}/>
        </details>}
      </>}
      graph={elementsOnly?null:showAnnotations=><GraphEditor {...version} title={item.title} text={item.text} guide={guide} focusId={focusId} onFocusNode={focus}
        createType={draft.type} onTypeChange={draft.selectType}
        onOpenForm={()=>{setTab('rels');showAnnotations();}}
        layoutKey={actorId && item.id ? item.id+':'+actorId+':'+(item.round||1) : null}
        onChange={relations}/>}/>
    {!elementsOnly && <div className="version-summary">
      <span>{props.length} 个要素{!elementsOnly && ' · '+rels.length+' 条关系'}</span>
      {!elementsOnly && !!rels.length && <ArgumentRoles version={version} guide={guide}/>}
      <span>{missing?'还有 '+missing+' 个要素待标注':student?'已完成全部标签':labelsLocked?'要素已复核并锁定':'已完成全部标签'}</span>
    </div>}
  </div>;
}

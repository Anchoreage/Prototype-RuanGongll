import {LABEL_KEYS,useAnnotationKeys} from './useAnnotationKeys';
import {labelBase,relationBase,relationOptions} from './annotationRules.js';
import {makeId} from './makeId.js';
import React, {useMemo, useState} from 'react';
import {expression, numbering, validateRelations} from './data';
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

function RelationForm({guide,props,rels,onChange,type,setType}) {
  const [members,setMembers]=useState([]);
  const [first,setFirst]=useState('');
  const [target,setTarget]=useState('');
  const [error,setError]=useState('');
  const nums=numbering(props,rels);
  const base=relationBase(type,guide);
  const unordered=['J','I'].includes(base);
  const {sources:nodes,targets}=relationOptions(type,props,rels,guide,first);
  const validMembers=members.filter(id=>nodes.some(n=>n.id===id));
  const source=nodes.some(n=>n.id===first)?first:'';
  const end=targets.some(n=>n.id===target)?target:'';
  function pickFirst(id){setFirst(id);setTarget('');}
  function add() {
    const candidate={id:makeId(),type,sources:unordered?validMembers:[source],target:unordered?null:end};
    const result=editGraphRelation(props,rels,candidate,guide);
    if(result.error){setError(result.error);return;}
    onChange(result.rels);setError('');setMembers([]);setFirst('');setTarget('');
  }
  function nodeName(n) {return n.type ? nums[n.id]+' · '+expression(n.id,props,rels,{guide}) : nums[n.id]+' · '+n.label;}
  return <div>
    <div className="case-people"><label>关系类型<select aria-label="关系类型" value={type} onChange={e=>setType(e.target.value)}>
      {guide.relations.map(r=><option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></label>
      {unordered ? <fieldset className="case-checks"><legend>成员（至少两个）</legend>{nodes.map(n=><label key={n.id}><input type="checkbox" checked={members.includes(n.id)} onChange={e=>setMembers(e.target.checked?[...members,n.id]:members.filter(id=>id!==n.id))}/>{nodeName(n)}</label>)}</fieldset>
      : <>{[[source,pickFirst,'起点',nodes],[end,setTarget,'终点',targets]].map(([value,set,label,options])=><label key={label}>{label}<select aria-label={label} value={value} onChange={e=>{
        setError('');set(e.target.value);
      }}>
        <option value="">选择端点</option>{options.map(n=><option key={n.id} value={n.id}>{nodeName(n)}</option>)}</select></label>)}</>}
    </div>
    {base==='M' && (!nodes.length || !targets.length) && <p className="case-hint">匹配需要个别判断（SF、SM）和一般判断（GF、GM）。</p>}
    <button className="button" type="button" disabled={unordered?validMembers.length<2:!source||!end} onClick={add}>加入关系</button>
    {error && <p className="case-error" role="alert">{error}</p>}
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
  const [formType,setFormType]=useState('S');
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
    const next=props.map(p=>p.id===id?{...p,label:value}:p);
    const problem=validateRelations(next,rels,{guide});
    if(problem){setLabelError(problem+' 请先移除依赖此标签的关系。');return;}
    setLabelError('');focus(id);markDirty();
    setVersion({...version,props:next});
  }
  const canLabel=!busy && !labelsLocked && tab==='props';
  function quickLabel(value){
    if(!activeProp || !labels.some(t=>t.code===value))return false;
    if(activeProp.label!==value)label(activeProp.id,value);
  }
  useAnnotationKeys({onLabel:canLabel?quickLabel:null});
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
          <RelationForm key={formType} type={formType} setType={setFormType} guide={guide} props={props} rels={rels} onChange={relations}/>
        </details>}
      </>}
      graph={elementsOnly?null:showAnnotations=><GraphEditor {...version} title={item.title} text={item.text} guide={guide} focusId={focusId} onFocusNode={focus}
        onOpenForm={type=>{setFormType(type);setTab('rels');showAnnotations();}}
        layoutKey={actorId && item.id ? item.id+':'+actorId+':'+(item.round||1) : null}
        onChange={relations}/>}/>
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

import React,{useState,useRef,useEffect} from 'react';
import {caseForAttempt,SUBTYPES,numbering,validateRelations,tagDescription} from './data';
import Icon from './Icon';
import {Drawer} from './SharedUI';
import {AdjustableWorkspace} from './MarkedText';
import {LABEL_KEYS,useAnnotationKeys} from './useAnnotationKeys';
import GraphEditor from './GraphEditor';
import {editGraphRelation} from './graphEditing';
import {canonicalizeRelations,expressionFormatter,labelBase,relationBase,relationOptions} from './annotationRules';
import {downloadJSON} from './downloadJSON.js';
import {makeId} from './makeId.js';
import Workflow from './Workflow';
import './practice.css';

function renderCaseText(caseText,props,active,selection,nums,guide) {
  const draft=active?null:selection;
  const spans=draft?[...props,draft]:props;
  const boundaries=[...new Set([0,caseText.length,...spans.flatMap(p=>[p.start,p.end])])].sort((a,b)=>a-b);
  return boundaries.slice(0,-1).map((start,i)=>{
    const end=boundaries[i+1];
    const prop=props.find(p=>p.start<=start && p.end>=end);
    const pending=draft && draft.start<=start && draft.end>=end;
    const text=caseText.slice(start,end);
    if(!prop && !pending)return text;
    const base=prop&&labelBase(prop.label,guide);
    const classes=prop?'mark-'+base+(prop.id===active?' selected':''):'';
    return <mark key={start} data-proposition-id={prop?.id} data-label={prop?.label} data-label-base={base} aria-current={prop?.id===active||undefined} data-selection-preview={pending?'true':undefined}
      className={classes+(pending?' draft-selection':'')}
      title={pending?'待保存选区':nums[prop.id]+' · '+prop.label}>{text}</mark>;
  });
}

// A removed node may be the endpoint of another relation, including a nested one.
function removeWithDependents(rels,id) {
  const removed=new Set([id]);
  let previousSize;
  do {
    previousSize=removed.size;
    for(const r of rels){
      if(removed.has(r.target) || r.sources.some(x=>removed.has(x)))removed.add(r.id);
    }
  } while(removed.size!==previousSize);
  return rels.filter(r=>!removed.has(r.id));
}

function RelationFields({state,sorted,nums,caseText,format,draft,setDraft,onSave}) {
  const {guide,submitted,rels}=state;
  const relations=guide.relations;
  const relation=relations.find(r=>r.code===draft.type)??relations[0];
  if(!relation)return <p className="error" role="alert">当前指南没有可用的关系类型，请检查标注指南。</p>;

  const type=relation.code;
  const base=relationBase(type,guide);
  const grouped=base==='J'||base==='I';
  const {sources:options,targets}=relationOptions(type,sorted,rels,guide,draft.sources[0]);
  const available=new Set(options.map(p=>p.id));
  const sources=draft.type===type?draft.sources.filter(x=>available.has(x)):[];
  const target=draft.type===type && targets.some(n=>n.id===draft.target)?draft.target:'';
  const describe=p=>nums[p.id]+' · '+(p.type?format(p.id):caseText.slice(p.start,p.end));

  function pickSource(id,checked) {
    let next=id?[id]:[];
    if(grouped)next=checked?[...sources,id]:sources.filter(x=>x!==id);
    setDraft({type,sources:next,target:''});
  }

  return <div className="practice-fields">
    <label className="practice-field">关系类型
      <select aria-label="关系类型" disabled={submitted} value={type}
        onChange={e=>setDraft({type:e.target.value,sources:[],target:''})}>
        {relations.map(r=><option key={r.code} value={r.code}>{r.name} · {r.code}</option>)}
      </select>
    </label>
    <p>{relation.description}</p>
    {grouped?<fieldset disabled={submitted}>
      <legend>选择至少两个成员</legend>
      <div className="practice-endpoints">
        {options.map(p=><label key={p.id}>
          <input type="checkbox" name="source" checked={sources.includes(p.id)}
            onChange={e=>pickSource(p.id,e.target.checked)}/>
          <span>{describe(p)}</span>
        </label>)}
      </div>
    </fieldset>:<label className="practice-field">起点
      <select aria-label="起点" disabled={submitted} value={sources[0]||''}
        onChange={e=>pickSource(e.target.value)}>
        <option value="">请选择起点</option>
        {options.map(p=><option key={p.id} value={p.id}>{describe(p)}</option>)}
      </select>
    </label>}
    {!grouped && <label className="practice-field">终点
      <select aria-label="终点" disabled={submitted} value={target}
        onChange={e=>setDraft({type,sources,target:e.target.value})}>
        <option value="">请选择终点</option>
        {targets.map(p=>
          <option key={p.id} value={p.id}>{describe(p)}</option>)}
      </select>
    </label>}
    {base==='M' && (!options.length || !targets.length) && <p>匹配需要个别判断（SF、SM）和一般判断（GF、GM）。</p>}
    <button className="button primary full" disabled={submitted || (grouped?sources.length<2:!sources.length||!target)}
      onClick={()=>onSave({id:makeId(),type,sources,target:grouped?null:target})}>
      <Icon name="plus"/>建立关系
    </button>
    <details className="practice-tip">
      <summary>结构提示</summary>
      <p>多个前提缺一不可时，先建立组合 J，再将组合节点作为匹配或支持的起点。反对关系也可指向已有支持关系。</p>
    </details>
  </div>;
}

export default function Workbench({workspace,actorId,onGuide,onSubmit,onRestart,onSave,notify,notice}) {
  const {state,change,undo,redo,canUndo,canRedo}=workspace;
  const {props,rels,guide,submitted:locked,stage}=state;
  const {title,text:caseText}=caseForAttempt(state);
  const [selection,setSelection]=useState(null);
  const labelDisabled=locked||!selection;
  const [active,setActive]=useState(null);
  const [label,setLabel]=useState('SF');
  const [guideOpen,setGuideOpen]=useState(false);
  const [relationFocus,setRelationFocus]=useState(null);
  const [tab,setTab]=useState('proposition');
  const [error,setError]=useState('');
  const [draft,setDraft]=useState({type:'S',sources:[],target:''});
  const content=useRef(null);
  const dragged=useRef(false);
  const nums=numbering(props,rels);
  const sorted=[...props].sort((a,b)=>a.start-b.start);
  const format=expressionFormatter(props,rels,{stored:locked,guide});
  const structureError=locked?null:validateRelations(props,rels,{guide});
  const subtypes=guide.subtypes||SUBTYPES;
  const labels=[...guide.tags,...subtypes];
  const chosen=labels.find(t=>t.code===label);
  const base=labelBase(label,guide);
  const training=stage==='training';
  const list=useRef(null);
  const relations=useRef(null);

  useAnnotationKeys({
    onSave:!training&&!locked?onSave:null,
    onLabel:!training&&!locked&&tab==='proposition'?quickLabel:null
  });
  useEffect(()=>{
    const item=relationFocus?relations.current?.querySelector('[aria-current]'):list.current?.querySelector('[aria-current]');
    item?.scrollIntoView({block:'nearest'});
    const mark=content.current?.querySelector('[aria-current]');
    if(mark && content.current.clientHeight){
      const offset=mark.getBoundingClientRect().top-content.current.getBoundingClientRect().top;
      if(offset<0 || offset+mark.offsetHeight>content.current.clientHeight)content.current.scrollTop+=offset-12;
    }
  },[active,relationFocus]);

  function resetSelection() {
    setSelection(null);
    setActive(null);
    setRelationFocus(null);
    setError('');
    window.getSelection()?.removeAllRanges();
  }
  useEffect(()=>{
    if(!active)return;
    const current=props.find(p=>p.id===active);
    if(current)setLabel(current.label);
    else resetSelection();
  },[props,active]);
  useEffect(()=>{
    if(relationFocus&&!rels.some(r=>r.id===relationFocus))setRelationFocus(null);
  },[rels,relationFocus]);

  function switchTab(next) {
    setTab(next);
    setError('');
  }
  function selectProp(p) {
    setActive(p.id);
    setSelection({start:p.start,end:p.end});
    setRelationFocus(null);
    setLabel(p.label);
    switchTab('proposition');
  }
  function focusNode(id) {
    const prop=props.find(p=>p.id===id);
    if(prop)selectProp(prop);
    else {
      resetSelection();
      setRelationFocus(id);
      if(id)switchTab('relation');
    }
  }
  function pickText() {
    if(locked)return;
    const selected=window.getSelection();
    if(!selected?.rangeCount || selected.isCollapsed ||
      !content.current?.contains(selected.anchorNode) || !content.current.contains(selected.focusNode))return;
    const range=selected.getRangeAt(0);
    const before=range.cloneRange();
    before.selectNodeContents(content.current);
    before.setEnd(range.startContainer,range.startOffset);
    let start=before.toString().length;
    let end=start+range.toString().length;
    while(start<end && /\s/.test(caseText[start]))start++;
    while(end>start && /\s/.test(caseText[end-1]))end--;
    if(start===end)return;
    dragged.current=true;
    setSelection({start,end});
    setActive(null);
    setRelationFocus(null);
    switchTab('proposition');
    selected.removeAllRanges();
  }
  function clickText(e) {
    if(dragged.current){dragged.current=false;return;}
    const id=e.target.closest('[data-proposition-id]')?.dataset.propositionId;
    const p=props.find(p=>p.id===id);
    if(p)selectProp(p);
  }
  function newProp() {
    resetSelection();
    setTab('proposition');
    notify('在原文中拖选文字，开始创建命题。');
  }
  function quickLabel(code) {
    if(!selection || !guide.tags.some(t=>t.code===code))return false;
    setLabel(code);
    saveProp(code);
  }
  function saveProp(finalLabel) {
    setError('');
    if(!selection){setError('请先在左侧原文中选择文字。');return;}
    if(locked)return;
    const collision=props.find(p=>p.id!==active && p.start<selection.end && p.end>selection.start);
    if(collision){
      setError('选区与 '+nums[collision.id]+' 重叠，请调整边界或编辑已有命题。');
      return;
    }
    if(active&&props.some(p=>p.id===active&&p.label===finalLabel))return;
    const item={id:active||makeId(),...selection,label:finalLabel};
    const nextProps=[...props.filter(p=>p.id!==active),item].sort((a,b)=>a.start-b.start);
    const invalid=validateRelations(nextProps,rels,{guide});
    if(invalid){setError('请先调整已有关系。'+invalid);return;}
    change(s=>({...s,props:nextProps}));
    setActive(item.id);
    notify(finalLabel+' 要素已保存。');
  }
  function clearEndpoints() {
    setDraft({type:draft.type,sources:[],target:''});
    setError('');
  }
  function deleteProp(p) {
    const nextRels=removeWithDependents(rels,p.id);
    const removed=rels.length-nextRels.length;
    change(s=>({...s,props:s.props.filter(x=>x.id!==p.id),rels:nextRels}));
    resetSelection();
    clearEndpoints();
    notify('命题已删除'+(removed?'，同时删除 '+removed+' 个依赖关系':'')+'。');
  }
  function updateRelations(next) {
    const edited=next.length>=rels.length&&next.find((r,i)=>rels[i]!==r);
    change(s=>({...s,rels:next}));
    focusNode(edited?.id??null);
    clearEndpoints();
  }
  function addRelation(candidate) {
    const result=editGraphRelation(props,rels,candidate,guide);
    if(result.error){setError(result.error);return;}
    updateRelations(result.rels);
    notify('关系已创建，论证图已更新。');
  }
  function deleteRelation(id) {
    const nextRels=removeWithDependents(rels,id);
    const invalid=validateRelations(props,nextRels,{guide});
    if(invalid){setError(invalid);return;}
    updateRelations(nextRels);
    notify('关系及其依赖已删除。');
  }
  function exportResult() {
    downloadJSON({
      ...state,
      rels:locked||structureError?rels:canonicalizeRelations(props,rels,guide),
      caseTitle:title,caseText,offsetEncoding:'UTF-16',numbering:nums
    },'法律论证标注结果.json');
  }

  return <div className={'practice-shell'+(training?' training':'')}>
    <header className="practice-head">
      <h1 title={title}>{title}</h1>
      <div className="practice-actions">
        <button className="button" aria-label={training?'阅读标注指南':'查看指南'} aria-haspopup="dialog" onClick={()=>setGuideOpen(true)}>
          <Icon name="book"/>指南 {guide.version}
        </button>
        {!training && <>
          <button className="button" aria-label="开始新的独立练习" onClick={onRestart}><Icon name="refresh"/>重开</button>
          <button className="button" aria-label="导出标注" disabled={!props.length} onClick={exportResult}><Icon name="download"/>导出</button>
          {!locked && <button className="button" aria-label="保存标注草稿" title="保存到当前浏览器 (Ctrl / ⌘ + S)"
            aria-keyshortcuts="Control+s Meta+s" onClick={onSave}><Icon name="save"/>保存草稿</button>}
        </>}
      </div>
    </header>
    {structureError && <p className="error" role="alert">旧稿需复核。{structureError} 请修改关系后再提交。</p>}
    <Workflow workspace={workspace} onSubmit={onSubmit} resetSelection={resetSelection} notify={notify}/>
    {!training && <div className="case-ui practice-area">
      <div className="version-editor workbench" onPointerDownCapture={e=>{
        // Capture a touch selection before tapping the next pane collapses it.
        if(e.target.closest('[role=tab],.practice-keys,.practice-field'))pickText();
      }}>
        <AdjustableWorkspace practice excerpt={!locked&&selection&&caseText.slice(selection.start,selection.end)}
          original={<section className="practice-original">
            <header><h3>裁判理由原文</h3>
              <button className="icon-button" aria-label="撤销" title="撤销" disabled={!canUndo||locked} onClick={undo}>
                <Icon name="undo"/>
              </button>
              <button className="icon-button" aria-label="重做" title="重做" disabled={!canRedo||locked} onClick={redo}>
                <Icon name="redo"/>
              </button>
            </header>
            <div ref={content} className="case-content" tabIndex={0} role="region" aria-label="标注原文"
              onMouseDown={()=>{dragged.current=false;}} onMouseUp={pickText} onTouchEnd={pickText} onKeyUp={pickText} onClick={clickText}>
              {renderCaseText(caseText,sorted,active,selection,nums,guide)}
            </div>
            {selection && <div className="practice-selection">
              {`已选 ${selection.end-selection.start} 字 · [${selection.start}, ${selection.end})`}
            </div>}
          </section>}
          annotations={<>
            <h3>要素与关系</h3>
            <div className="version-tabs" role="group" aria-label="学习助手模式">
              <button aria-pressed={tab==='proposition'} onClick={()=>switchTab('proposition')}>命题标注</button>
              <button aria-pressed={tab==='relation'} onClick={()=>switchTab('relation')}>关系构建</button>
            </div>
            <div className="practice-assistant">
              {error && <p className="error" role="alert">{error}</p>}
              {tab==='proposition'?<>
                <div className="practice-fields practice-proposition">
                  {selection?<div className="selected-text">{caseText.slice(selection.start,selection.end)}</div>
                    :<p>{locked?'点选要素查看对应原文。':'先在原文中拖选文字，再选择标签。'}</p>}
                  <div className="practice-keys" role="group" aria-label="四类命题快捷键">
                    {LABEL_KEYS.map((code,i)=>{
                      const tag=guide.tags.find(t=>t.code===code);
                      return tag&&<button key={code} type="button" data-label-base={code} aria-pressed={base===code}
                        disabled={labelDisabled} onClick={()=>quickLabel(code)}
                        aria-keyshortcuts={String(i+1)} title={tag.name+' · 直接保存'}><kbd>{i+1}</kbd>{code}</button>;
                    })}
                  </div>
                  <select aria-label="要素标签" value={label} disabled={labelDisabled} data-label-base={base} onChange={e=>setLabel(e.target.value)}>
                    {labels.map(t=><option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}
                  </select>
                  <button className="button primary" disabled={labelDisabled||props.some(p=>p.id===active&&p.label===label)} onClick={()=>saveProp(label)}>
                    保存要素
                  </button>
                  {selection&&<p className="practice-meaning">{chosen?.description||guide.tags.find(t=>t.code===base)?.description}</p>}
                </div>
                <div className="practice-list-head"><strong>要素列表 · {sorted.length}</strong>
                  {!locked && <button className="plain-action" onClick={newProp}><Icon name="plus" size={15}/>新建</button>}
                </div>
                <div ref={list} className="practice-props">
                  {sorted.map(p=><div key={p.id} className="practice-item" aria-current={active===p.id||undefined} data-label-base={labelBase(p.label,guide)}>
                    <button className="unit-locate" onClick={()=>selectProp(p)} title={caseText.slice(p.start,p.end)}>
                      <b>{nums[p.id]}</b><span className="unit-label">{p.label}</span>
                      <span className="unit-text">{caseText.slice(p.start,p.end)}</span>
                    </button>
                    <button className="icon-button" aria-label={'删除命题 '+nums[p.id]}
                      disabled={locked} onClick={()=>deleteProp(p)}><Icon name="trash" size={15}/></button>
                  </div>)}
                </div>
              </>:<RelationFields state={state} sorted={sorted} nums={nums} caseText={caseText} format={format}
                draft={draft} setDraft={next=>{setDraft(next);setError('');}} onSave={addRelation}/>}
            </div>
          </>}
          graph={showAnnotations=><div className="practice-graph">
            <GraphEditor layoutKey={'practice:'+actorId+':'+state.startedAt+':'+(stage==='trial'?'trial':'formal')} title={title} props={props} rels={rels} text={caseText} guide={guide}
              onOpenForm={type=>{
                if(draft.type!==type)setDraft({type,sources:[],target:''});
                switchTab('relation');showAnnotations();
              }}
              readOnly={locked} focusId={relationFocus||active} onFocusNode={focusNode} onChange={updateRelations}/>
            {!!rels.length&&<div className="practice-relations" ref={relations}>
              {rels.map(r=><div key={r.id} className="practice-item" aria-current={relationFocus===r.id||undefined}>
                <button className="unit-locate" onClick={()=>focusNode(r.id)}><b>{nums[r.id]}</b><code>{format(r.id)}</code></button>
                <button className="icon-button" aria-label={'删除关系 '+nums[r.id]} disabled={locked}
                  onClick={()=>deleteRelation(r.id)}><Icon name="trash" size={15}/></button>
              </div>)}
            </div>}
          </div>}/>
        <footer className="version-summary">
          <span>{props.length} 个要素 · {rels.length} 条关系</span>
          {!locked && notice && <span role="status" className="practice-notice">{notice}</span>}
          {locked ? <span>已提交</span> : workspace.storageError ? <span>未保存，请导出备份</span> : null}
        </footer>
      </div>
    </div>}
    {guideOpen && <Drawer title={'标注指南 · '+guide.version} onClose={()=>setGuideOpen(false)}>
      <div className="case-ui case-detail">
        <div>
          <h3>{guide.name}</h3>
          <p className="case-hint">版本 {guide.version} · 来源 {guide.sourceName||'内置课程指南'}</p>
        </div>
        <dl className="case-meta">
          {[...guide.tags,...(guide.subtypes||[]),...guide.relations].map((t,i)=><React.Fragment key={i}>
            <dt data-label-base={labelBase(t.code,guide)}>{t.code}</dt>
            <dd><strong>{t.name}</strong>{t.parent?' · 上级 '+t.parent:t.base?' · 基础关系 '+t.base:''}
              {t.description && <div>{tagDescription(t)}</div>}
              {t.example && <small>示例：{t.example}</small>}</dd>
          </React.Fragment>)}
        </dl>
      </div>
      <div className="case-ui case-actions teach-drawer-actions">
        <button type="button" className="button" onClick={()=>{setGuideOpen(false);onGuide();}}>打开完整指南页<Icon name="arrow" size={16}/></button>
        <button type="button" className="button primary" onClick={()=>setGuideOpen(false)}>继续练习</button>
      </div>
    </Drawer>}
  </div>;
}

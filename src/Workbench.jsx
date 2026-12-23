import React,{useState,useRef,useEffect} from 'react';
import {caseForAttempt,numbering,validateRelations} from './data';
import Icon from './Icon';
import {Drawer} from './SharedUI';
import {AdjustableWorkspace} from './MarkedText';
import LabelBoard,{useLabelSelection} from './LabelBoard';
import {useAnnotationKeys} from './useAnnotationKeys';
import GraphEditor from './GraphEditor';
import {editGraphRelation} from './graphEditing';
import {canonicalizeRelations,expressionFormatter,labelBase} from './annotationRules';
import {useRelationDraft} from './useRelationDraft';
import {downloadJSON} from './downloadJSON.js';
import {makeId} from './makeId.js';
import Workflow from './Workflow';
import GuideLearning from './GuideLearning';
import {previewEdit,rangeError,selectedSpan} from './editSession';
import {withoutDependents} from './textEdits';
import BoundaryControls from './BoundaryControls';
import Dialog from './Dialog';
import SegmentDialog from './SegmentDialog';
import './practice.css';

function renderCaseText(caseText,props,active,selection,nums,guide,selected) {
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
    const classes=prop?'mark-'+base+(selected?.has(prop.id)?' selected':''):'';
    return <mark key={start} data-proposition-id={prop?.id} data-label={prop?.label} data-label-base={base} aria-current={prop?.id===active||undefined} data-selection-preview={pending?'true':undefined}
      className={classes+(pending?' draft-selection':'')}
      title={pending?'待保存选区':nums[prop.id]+' · '+prop.label}>{text}</mark>;
  });
}

function RelationFields({state,nums,caseText,format,draft,onSave}) {
  const {guide,submitted}=state;
  const {relation,type,base,grouped,options,targets,sources,target,pickSource,pickTarget,selectType,ready}=draft;
  if(!relation)return <p className="error" role="alert">当前指南没有可用的关系类型，请检查标注指南。</p>;
  const describe=p=>nums[p.id]+' · '+(p.type?format(p.id):caseText.slice(p.start,p.end));

  return <div className={'practice-fields'+(grouped?' practice-group':'')}>
    <label className="practice-field">关系类型
      <select aria-label="关系类型" disabled={submitted} value={type}
        onChange={e=>selectType(e.target.value)}>
        {guide.relations.map(r=><option key={r.code} value={r.code}>{r.name} · {r.code}</option>)}
      </select>
    </label>
    {!grouped && <p>{relation.description}</p>}
    {grouped?<fieldset disabled={submitted}>
      <legend>选择至少两个成员 · 已选 {sources.length} / {options.length}</legend>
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
        onChange={e=>pickTarget(e.target.value)}>
        <option value="">请选择终点</option>
        {targets.map(p=>
          <option key={p.id} value={p.id}>{describe(p)}</option>)}
      </select>
    </label>}
    {base==='M' && (!options.length || !targets.length) && <p>匹配需要个别判断（SF、SM）和一般判断（GF、GM）。</p>}
    <button className="button primary full" disabled={submitted || !ready}
      onClick={()=>onSave({id:makeId(),type,sources,target:grouped?null:target})}>
      <Icon name="plus"/>建立关系
    </button>
    <details className="practice-tip">
      <summary>结构提示</summary>
      {grouped && <p>{relation.description}</p>}
      <p>多个前提缺一不可时，先建立组合 J，再将组合节点作为匹配或支持的起点。反对关系也可指向已有支持关系。</p>
    </details>
  </div>;
}

export default function Workbench({workspace,actorId,onGuide,onSubmit,onRestart,onRecords,onSave,notify,notice}) {
  const {state,change,undo,redo,canUndo,canRedo}=workspace;
  const {props,rels,guide,submitted:locked}=state;
  const {title,text:caseText}=caseForAttempt(state);
  const [selection,setSelection]=useState(null);
  const [adjustment,setAdjustment]=useState(null);
  const [segment,setSegment]=useState('');
  const [removal,setRemoval]=useState(null);
  const session={text:caseText,guide,props,rels,submitted:locked};
  const labelDisabled=locked||!selection;
  const [active,setActive]=useState(null);
  const [guideOpen,setGuideOpen]=useState(false);
  const [relationFocus,setRelationFocus]=useState(null);
  const [tab,setTab]=useState('proposition');
  const [error,setError]=useState('');
  const content=useRef(null);
  const dragged=useRef(false);
  const nums=numbering(props,rels);
  const sorted=React.useMemo(()=>[...props].sort((a,b)=>a.start-b.start),[props]);
  const draft=useRelationDraft(guide,sorted,rels);
  const format=expressionFormatter(props,rels,{stored:locked,guide});
  const structureError=locked?null:validateRelations(props,rels,{guide});
  const choice=useLabelSelection(sorted);
  const current=props.find(p=>p.id===active);
  const list=useRef(null);
  const relations=useRef(null);
  const neighbor=current && sorted[sorted.indexOf(current)+1];
  const editable=!adjustment && !locked;
  function restore(action,message) {
    resetSelection();
    draft.setError('');
    action();
    notify(message);
  }
  const onUndo=editable && canUndo?()=>restore(undo,'已撤销。'):null;
  const onRedo=editable && canRedo?()=>restore(redo,'已重做。'):null;

  useAnnotationKeys({
    onUndo,onRedo,onClear:editable&&tab==='proposition'?resetSelection:null,
    onSave:editable?onSave:null,
    onLabel:editable&&tab==='proposition'?quickLabel:null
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
    setAdjustment(null);
    setSegment('');
    setSelection(null);
    setActive(null);
    choice.select(null);
    setRelationFocus(null);
    setError('');
    window.getSelection()?.removeAllRanges();
  }
  useEffect(()=>{
    if(!active)return;
    const current=props.find(p=>p.id===active);
    if(!current)resetSelection();
  },[props,active]);
  useEffect(()=>{
    if(relationFocus&&!rels.some(r=>r.id===relationFocus))setRelationFocus(null);
  },[rels,relationFocus]);

  function switchTab(next) {
    setTab(next);
    setError('');
  }
  function selectProp(item,event) {
    const id=choice.select(item.id,event);
    const p=props.find(p=>p.id===id);
    if(!p){resetSelection();return;}
    setActive(id);
    setSelection({start:p.start,end:p.end});
    setRelationFocus(null);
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
    const start=before.toString().length;
    const end=start+range.toString().length;
    const picked=selectedSpan(caseText,{start,end},props,adjustment?current:null);
    dragged.current=true;
    selected.removeAllRanges();
    if(adjustment){setAdjustment(picked);return;}
    resetSelection();
    switchTab('proposition');
    const problem=rangeError(caseText,picked);
    if(problem){setError(problem);notify(problem);return;}
    setSelection(picked);
  }
  function clickText(e) {
    if(dragged.current){dragged.current=false;return;}
    if(adjustment)return;
    const id=e.target.closest('[data-proposition-id]')?.dataset.propositionId;
    const p=props.find(p=>p.id===id);
    if(p)selectProp(p,e);
  }
  function newProp() {
    resetSelection();
    setTab('proposition');
    notify('在原文中拖选文字，开始创建命题。');
  }
  function quickLabel(code) {
    if(!selection || !guide.tags.some(t=>t.code===code))return false;
    saveProp(code);
  }
  function saveProp(finalLabel) {
    setError('');
    if(!selection){setError('请先在左侧原文中选择文字。');return;}
    if(locked)return;
    const id=active||makeId();
    const result=previewEdit(session,current?{kind:'labels',ids:choice.selected,label:finalLabel}
      :{kind:'add',id,range:selection,label:finalLabel});
    if(result.error){setError(result.error);return;}
    if(result.unchanged)return;
    change(s=>({...s,...result.after}));
    setActive(id);
    if(!current)choice.select(id);
    notify(finalLabel+' 要素已保存。');
  }
  function applySegment(after,start){
    change(s=>({...s,...after}));
    const next=after.props.find(p=>p.start===start);
    setSegment('');setAdjustment(null);setSelection({start:next.start,end:next.end});
    choice.select(next.id);setActive(next.id);
    setError('');
  }
  function applyBoundary(after){
    const item=after.props.find(p=>p.id===active);
    change(s=>({...s,...after}));
    setAdjustment(null);
    selectProp(item);
    notify('已调整边界，标签与关系已保留。');
  }
  function remove(result) {
    if(result.error){setError(result.error);return;}
    change(s=>({...s,...result.after}));
    resetSelection();
    setRemoval(null);
    notify('已删除，可撤销。');
  }
  function deleteProp(target) {
    const result=previewEdit(session,{kind:'remove',target,cascade:true});
    if(result.removedRelations)setRemoval(result);
    else remove(result);
  }
  function updateRelations(next) {
    const edited=next.length>=rels.length&&next.find((r,i)=>rels[i]!==r);
    change(s=>({...s,rels:next}));
    focusNode(edited?.id??null);
    setError('');
  }
  function addRelation(candidate) {
    const result=editGraphRelation(props,rels,candidate,guide);
    if(result.error){draft.setError(result.error);return;}
    draft.clear();
    updateRelations(result.rels);
    notify('关系已创建，论证图已更新。');
  }
  function deleteRelation(id) {
    const result=previewEdit(session,{kind:'relations',rels:withoutDependents(rels,[id])});
    if(result.removedRelations>1)setRemoval(result);
    else remove(result);
  }
  function exportResult() {
    downloadJSON({
      ...state,
      rels:locked||structureError?rels:canonicalizeRelations(props,rels,guide),
      caseTitle:title,caseText,offsetEncoding:'UTF-16',numbering:nums
    },'法律论证标注结果.json');
  }

  return <div className="practice-shell">
    <header className="practice-head">
      <h1 title={title}>{title}</h1>
      {!locked && <div className="practice-history" role="group" aria-label="练习编辑历史">
        <button type="button" className="icon-button" aria-label="撤销" title="撤销 (Ctrl / ⌘ + Z)"
          aria-keyshortcuts="Control+z Meta+z" disabled={!onUndo} onClick={onUndo}><Icon name="undo"/></button>
        <button type="button" className="icon-button" aria-label="重做" title="重做 (Ctrl / ⌘ + Shift + Z 或 Ctrl + Y)"
          aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y" disabled={!onRedo} onClick={onRedo}><Icon name="redo"/></button>
      </div>}
      <div className="practice-actions" inert={!!adjustment}>
        <button className="button" aria-label="查看指南" aria-haspopup="dialog" onClick={()=>setGuideOpen(true)}>
          <Icon name="book"/>指南 {guide.version}
        </button>
        <button className="button" aria-label="练习记录" aria-haspopup="dialog" onClick={onRecords}><Icon name="folder"/>记录</button>
        <button className="button" aria-label="开始新的独立练习" onClick={onRestart}>新建</button>
        <button className="button" aria-label="导出标注" disabled={!props.length} onClick={exportResult}><Icon name="download"/>导出</button>
        {!locked && <button className="button" aria-label="保存标注草稿" title="保存到当前浏览器 (Ctrl / ⌘ + S)"
          aria-keyshortcuts="Control+s Meta+s" onClick={onSave}><Icon name="save"/>保存草稿</button>}
      </div>
    </header>
    {structureError && <p className="error" role="alert">旧稿需复核。{structureError} 请修改关系后再提交。</p>}
    <div className="practice-stage" inert={!!adjustment}><Workflow workspace={workspace} onSubmit={onSubmit} notify={notify}/></div>
    <div className="case-ui practice-area">
      <div className="version-editor workbench" onPointerDownCapture={e=>{
        // Capture a touch selection before tapping the next pane collapses it.
        if(e.target.closest('[role=tab],.label-board,.practice-field'))pickText();
      }}>
        <AdjustableWorkspace practice editing={!!adjustment} excerpt={editable&&selection&&caseText.slice(selection.start,selection.end)}
          original={<section className="practice-original">
            <header><h3>裁判理由原文</h3>
              {editable && current && <button type="button" className="case-link" onClick={()=>{
                setAdjustment({start:current.start,end:current.end});setError('');
              }}>调整边界</button>}
            </header>
            {editable && !props.length && !selection && <p className="practice-intro">拖选原文，再选要素标签。句末标点会自动带上。</p>}
            <div ref={content} className="case-content" tabIndex={0} role="region" aria-label="标注原文"
              onMouseDown={()=>{dragged.current=false;}} onMouseUp={pickText} onTouchEnd={pickText} onKeyUp={pickText} onClick={clickText}>
              {renderCaseText(caseText,sorted,adjustment?null:active,adjustment||selection,nums,guide,adjustment?null:choice.selected)}
            </div>
            {adjustment && current && <div className="practice-segments">
              {neighbor?.start===current.end && <button type="button" className="case-link" onClick={()=>setSegment('divide')}>移动共享分界</button>}
              {current.end-current.start>1 && <button type="button" className="case-link" onClick={()=>setSegment('split')}>拆分片段</button>}
              {neighbor && !caseText.slice(current.end,neighbor.start).trim() &&
                <button type="button" className="case-link" onClick={()=>setSegment('merge')}>与下段合并</button>}
            </div>}
            {adjustment && current ? <BoundaryControls session={session} target={current} range={adjustment}
              onRange={setAdjustment} onApply={applyBoundary} onCancel={()=>setAdjustment(null)}/>
              : selection && <div className="practice-selection">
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
                {!locked && <LabelBoard choice={choice} onLabel={saveProp} guide={guide} disabled={labelDisabled}
                  subject={current?nums[current.id]:selection?'新片段':''} onClear={resetSelection}/>}
                <div className="practice-list-head"><strong>要素列表 · {sorted.length}</strong>
                  {!locked && <button className="plain-action" onClick={newProp}><Icon name="plus" size={15}/>新建</button>}
                </div>
                <div ref={list} className="practice-props">
                  {sorted.map(p=><div key={p.id} className="practice-item" aria-current={active===p.id||undefined} data-label-base={labelBase(p.label,guide)}>
                    <button className="unit-locate" onClick={event=>selectProp(p,event)} title={caseText.slice(p.start,p.end)}>
                      <b>{nums[p.id]}</b><span className="unit-label">{p.label||'待标'}</span>
                      <span className="unit-text">{caseText.slice(p.start,p.end)}</span>
                    </button>
                    <button className="icon-button" aria-label={'删除命题 '+nums[p.id]}
                      disabled={locked} onClick={()=>deleteProp(p)}><Icon name="trash" size={15}/></button>
                  </div>)}
                </div>
              </>:<>
                {draft.error && <p className="error" role="alert">{draft.error}</p>}
                <RelationFields state={state} nums={nums} caseText={caseText} format={format} draft={draft} onSave={addRelation}/>
              </>}
            </div>
          </>}
          graph={showAnnotations=><div className="practice-graph">
            <GraphEditor layoutKey={'practice:'+actorId+':'+state.startedAt+':formal'} title={title} props={props} rels={rels} text={caseText} guide={guide}
              createType={draft.type} onTypeChange={draft.selectType}
              onOpenForm={()=>{switchTab('relation');showAnnotations();}}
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
          {editable && notice && <span role="status" className="practice-notice">{notice}</span>}
          {locked ? <span>已提交</span> : workspace.storageError ? <span>未保存，请导出备份</span> : null}
        </footer>
      </div>
    </div>
    {segment && current && <SegmentDialog session={{...session,props:sorted}} target={current} kind={segment}
      onApply={applySegment} onCancel={()=>setSegment('')}/>}
    {removal && <Dialog title="确认删除及关联影响" onClose={()=>setRemoval(null)}>
      <p>本次将移除 {props.length-removal.after.props.length} 个要素、{removal.removedRelations} 条关系，包含依赖它们的嵌套关系。</p>
      <div className="case-actions">
        <button className="button" onClick={()=>setRemoval(null)}>取消</button>
        <button className="button primary" onClick={()=>remove(removal)}>确认删除</button>
      </div>
    </Dialog>}
    {guideOpen && <Drawer title={'标注指南 · '+guide.version} onClose={()=>setGuideOpen(false)}>
      <div className="case-ui case-detail">
        <div>
          <h3>{guide.name}</h3>
          <p className="case-hint">版本 {guide.version} · 来源 {guide.sourceName||'内置课程指南'}</p>
        </div>
        <GuideLearning guide={guide}/>
      </div>
      <div className="case-ui case-actions teach-drawer-actions">
        <button type="button" className="button" onClick={()=>{setGuideOpen(false);onGuide();}}>打开完整指南页<Icon name="arrow" size={16}/></button>
        <button type="button" className="button primary" onClick={()=>setGuideOpen(false)}>继续练习</button>
      </div>
    </Drawer>}
  </div>;
}

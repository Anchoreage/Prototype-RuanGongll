import React,{useState,useRef,useEffect,useLayoutEffect} from 'react';
import {caseForAttempt,numbering,validateRelations} from './data';
import Icon from './Icon';
import {Drawer} from './SharedUI';
import {AdjustableWorkspace} from './MarkedText';
import PracticePaper from './PracticePaper';
import {pick} from './cutSelection';
import LabelBoard,{useLabelBrush,useLabelSelection} from './LabelBoard';
import {useAnnotationKeys} from './useAnnotationKeys';
import usePracticePosition from './usePracticePosition';
import GraphEditor from './GraphEditor';
import RelationPanel from './RelationPanel';
import {canonicalizeRelations,labelBase} from './annotationRules';
import {useRelationDraft} from './useRelationDraft';
import {downloadJSON} from './downloadJSON.js';
import {makeId} from './makeId.js';
import Workflow from './Workflow';
import {PracticeTime} from './PracticeRecords';
import GuideLearning from './GuideLearning';
import {previewEdit,rangeError,selectedSpan} from './editSession';
import BoundaryControls from './BoundaryControls';
import Dialog from './Dialog';
import SegmentDialog from './SegmentDialog';
import './practice.css';

function renderCaseText(caseText,props,active,selection,nums,guide,selected,interactive) {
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
    const selectable=prop && interactive;
    const classes=prop?'mark-'+base+(selected?.has(prop.id)?' selected':''):'';
    return <mark key={start} data-proposition-id={prop?.id} data-number={prop&&nums[prop.id]} data-start={prop?.start}
      tabIndex={selectable?0:undefined} aria-pressed={selectable?selected?.has(prop.id):undefined}
      role={selectable?'button':undefined} data-label={prop?.label} data-label-base={base} aria-current={prop?.id===active||undefined} data-selection-preview={pending?'true':undefined}
      className={classes+(pending?' draft-selection':'')}
      title={pending?'待保存选区':nums[prop.id]+' · '+prop.label}>{text}</mark>;
  });
}

function SelectionSummary({text,selection}){
  const {start,end,autoStop}=selection;
  const selected=text.slice(start,end);
  const chars=Array.from(selected);
  // Keep both boundaries in view, including punctuation at the very end.
  const excerpt=chars.length>20?chars.slice(0,9).join('')+'…'+chars.slice(-9).join(''):selected;
  const stop=selected.match(/\p{P}+$/u)?.[0];
  const hint=autoStop?'自动补上“'+autoStop+'”':stop?'已含“'+stop+'”':'末尾无标点';
  return <details key={start+':'+end} className="practice-selection">
    <summary>
      <strong title={selected}>{excerpt}</strong>
      <span>已选 {chars.length} 字 · {hint}</span>
      <span>精确位置 <Icon name="chevron" size={14}/></span>
    </summary>
    <div>UTF-16 区间 [{start}, {end})，不含终点</div>
  </details>;
}

function NodeExcerpts({node,byId,text}){
  // Members are the same stable endpoints the graph draws, in source/target order.
  return <div className="practice-excerpts" role="status" aria-label={node.number+' 原句'} tabIndex={0}>
    {node.members.map(id=>{
      const item=byId.get(id);
      if(!item)return null;
      return <p key={id}>
        <b>{id===node.target?'→ ':''}{item.number}</b>
        {item.kind==='prop'?text.slice(item.start,item.end):item.label}
      </p>;
    })}
  </div>;
}

export default function Workbench({workspace,actorId,onGuide,onSubmit,onFeedback,onRestart,onRecords,onSave,notify,notice}) {
  const {state,change,undo,redo,canUndo,canRedo}=workspace;
  const {props,rels,guide,submitted:locked}=state;
  const {title,text:caseText}=caseForAttempt(state);
  const {start,content,tab,setTab,setPane,active,setActive,relationFocus,setRelationFocus}=
    usePracticePosition(actorId,workspace.recordId,state,true);
  const [selection,setSelection]=useState(()=>start.prop?{start:start.prop.start,end:start.prop.end}:null);
  const [adjustment,setAdjustment]=useState(null);
  const [segment,setSegment]=useState('');
  const [removal,setRemoval]=useState(null);
  const session={text:caseText,guide,props,rels,submitted:locked};
  const labelDisabled=locked||!selection;
  const [guideOpen,setGuideOpen]=useState(false);
  const [error,setError]=useState('');
  const dragged=useRef(false);
  const nums=numbering(props,rels);
  const sorted=React.useMemo(()=>[...props].sort((a,b)=>a.start-b.start),[props]);
  const draft=useRelationDraft(guide,sorted,rels,{onChange:updateRelations,onFocus:focusNode,readOnly:locked,record:state.startedAt});
  const structureError=locked?null:validateRelations(props,rels,{guide});
  const choice=useLabelSelection(sorted,start.prop?.id);
  const current=props.find(p=>p.id===active);
  const focused=draft.byId.get(relationFocus||active);
  const assistant=useRef(null);
  const list=useRef(null);
  const relations=useRef(null);
  const neighbor=current && sorted[sorted.indexOf(current)+1];
  const editable=!adjustment && !locked;
  const paper=useRef(null);
  const [showMap,setShowMap]=useState(()=>start.tab==='relation'||!!rels.length);
  const reading=!locked && !showMap && tab==='proposition';
  const brush=useLabelBrush({guide,enabled:editable && tab==='proposition' && (!!sorted.length||!!selection),
    choice,hasSelection:!!selection,onLabel:saveProp,onClear:resetSelection});
  function clearTools(){
    brush.stop();
    paper.current?.clear();
    resetSelection();
  }
  function restore(action,message) {
    clearTools();
    draft.reset();
    action();
    notify(message);
  }
  const onUndo=editable && canUndo?()=>restore(undo,'已撤销。'):null;
  const onRedo=editable && canRedo?()=>restore(redo,'已重做。'):null;

  useAnnotationKeys({
    onUndo,onRedo,onClear:editable&&tab==='proposition'?(brush.active?brush.stop:clearTools):null,
    onSave:editable?onSave:null,
    onLabel:editable&&tab==='proposition'?brush.choose:null
  });
  useLayoutEffect(()=>{
    const board=assistant.current.querySelector('.label-board');
    if(!board)return;
    function reveal(){
      if(!board.clientHeight)return;
      const selected=board.querySelector('.label-group [aria-pressed=true]');
      if(!selected || selected.hasAttribute('aria-keyshortcuts'))board.scrollTop=0;
      if(!selected)return;
      const top=board.querySelector('.label-board-head').getBoundingClientRect().bottom;
      const rect=selected.getBoundingClientRect();
      // Move only the palette, leaving the list and the document in place.
      if(rect.top<top || rect.bottom>board.getBoundingClientRect().bottom)board.scrollTop+=rect.top-top-5;
    }
    reveal();
    // A selection made in a mobile source tab has no layout until the labels reopen.
    const observer=new ResizeObserver(reveal);
    observer.observe(board);
    return ()=>observer.disconnect();
  },[selection,choice.value,tab,locked]);
  useEffect(()=>{
    const item=relationFocus?relations.current?.querySelector('[aria-current]'):list.current?.querySelector('[aria-current]');
    item?.scrollIntoView({block:'nearest'});
    const mark=content.current?.querySelector('[aria-current]');
    if(mark && !paper.current && content.current.clientHeight){
      const offset=mark.getBoundingClientRect().top-content.current.getBoundingClientRect().top;
      if(offset<0 || offset+mark.offsetHeight>content.current.clientHeight)content.current.scrollTop+=offset-12;
    }
  },[active,relationFocus,tab]);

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
    if(next==='relation')setShowMap(true);
    if(next!==tab){paper.current?.clear();brush.stop();}
    setTab(next);
    setError('');
  }
  function locate(id,event){
    if(!brush.stamp(id,event))selectProp(sorted.find(p=>p.id===id),event);
  }
  function selectProp(item,event) {
    if(!item)return;
    brush.stop();
    const id=choice.select(item.id,event);
    const p=id===item.id?item:props.find(p=>p.id===id);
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
    if(locked || paper.current?.expanded)return;
    const selected=window.getSelection();
    if(!selected?.rangeCount || selected.isCollapsed ||
      !content.current?.contains(selected.anchorNode) || !content.current.contains(selected.focusNode))return;
    const range=selected.getRangeAt(0);
    const before=range.cloneRange();
    before.selectNodeContents(content.current);
    before.setEnd(range.startContainer,range.startOffset);
    const start=before.toString().length;
    const end=start+range.toString().length;
    const picked=paper.current && !adjustment?pick(caseText,start,end-1,props,paper.current.smart):
      selectedSpan(caseText,{start,end},props,adjustment?current:null);
    dragged.current=true;
    selected.removeAllRanges();
    if(adjustment){setAdjustment(picked);return;}
    clearTools();
    switchTab('proposition');
    const problem=picked.error||rangeError(caseText,picked);
    if(problem){setError(problem);notify(problem);return;}
    setSelection({...picked,autoStop:caseText.slice(end,picked.end)});
  }
  function clickText(e) {
    if(dragged.current){dragged.current=false;return;}
    if(adjustment)return;
    const id=e.target.closest('[data-proposition-id]')?.dataset.propositionId;
    const p=props.find(p=>p.id===id);
    if(p)selectProp(p,e);
  }
  function newProp() {
    if(paper.current)paper.current.start();
    else resetSelection();
    setTab('proposition');
    notify('点原文首字和末字切割新命题。');
  }
  function saveProp(finalLabel,ids) {
    setError('');
    if(!selection && !ids){setError('请先在左侧原文中选择文字。');return;}
    if(locked)return;
    const id=active||(!ids && makeId());
    const result=previewEdit(session,current||ids?{kind:'labels',ids:ids||choice.selected,label:finalLabel}
      :{kind:'add',id,range:selection,label:finalLabel});
    if(result.error){setError(result.error);return;}
    if(result.unchanged)return;
    change(s=>({...s,...result.after}));
    if(ids)return;
    const next=choice.autoAdvance && finalLabel && choice.items.length<=1 && choice.nextUnlabeled(selection.start);
    if(next)selectProp(next);
    else if(!current)selectProp(result.after.props.find(p=>p.id===id));
    const renumbered=!current && sorted.some(p=>p.start>selection.start);
    notify(renumbered
      ? (rels.length?'已按原文顺序重新编号，原有关系已保留。':'已按原文顺序重新编号。')
      : finalLabel?finalLabel+' 要素已保存。':'已清除标签。');
  }
  function applySegment(after,start){
    change(s=>({...s,...after}));
    setSegment('');setAdjustment(null);
    selectProp(after.props.find(p=>p.start===start));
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
    paper.current?.clear();
    const result=previewEdit(session,{kind:'remove',target,cascade:true});
    if(result.removedRelations)setRemoval(result);
    else remove(result);
  }
  function updateRelations(next,key) {
    change(s=>({...s,rels:next}));
    focusNode(key);
    setError('');
  }
  function exportResult() {
    downloadJSON({
      ...state,
      rels:locked||structureError?rels:canonicalizeRelations(props,rels,guide),
      caseTitle:title,caseText,offsetEncoding:'UTF-16',numbering:nums
    },'法律论证标注结果.json');
  }

  function adjust(){
    paper.current?.clear();
    setAdjustment({start:current.start,end:current.end});setError('');
  }
  const original=renderCaseText(caseText,sorted,adjustment?null:active,adjustment||selection,nums,guide,adjustment?null:choice.selected,editable);
  const details=<>
    {adjustment && current && <div className="practice-segments">
      {neighbor?.start===current.end && <button type="button" className="case-link" onClick={()=>setSegment('divide')}>移动共享分界</button>}
      {current.end-current.start>1 && <button type="button" className="case-link" onClick={()=>setSegment('split')}>拆分片段</button>}
      {neighbor && !caseText.slice(current.end,neighbor.start).trim() &&
        <button type="button" className="case-link" onClick={()=>setSegment('merge')}>与下段合并</button>}
    </div>}
    {adjustment && current ? <BoundaryControls session={session} target={current} range={adjustment}
      onRange={setAdjustment} onApply={applyBoundary} onCancel={()=>setAdjustment(null)}/>
      : selection && <SelectionSummary text={caseText} selection={selection}/>}
  </>;
  return <div className="practice-shell">
    <header className="practice-head">
      <div className="practice-title">
        <h1 title={workspace.recordName||title}>{workspace.recordName||title}</h1>
        {workspace.recordName && <span className="practice-case" title={title}>{title}</span>}
        {workspace.savedAt && !workspace.unsaved
          ? <span>此浏览器 · 当前账号 · 已存 <PracticeTime value={workspace.savedAt} compact/></span>
          : <span>仅存当前浏览器 · 按账号区分</span>}
      </div>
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
        {locked ? <button className="button primary" onClick={onFeedback}>返回学习反馈</button> :
          <button className="button" aria-label="保存标注草稿" title="保存到当前浏览器，按账号区分 (Ctrl / ⌘ + S)"
          aria-keyshortcuts="Control+s Meta+s" onClick={onSave}><Icon name="save"/>保存草稿</button>}
      </div>
    </header>
    {structureError && <p className="error" role="alert">旧稿需复核。{structureError} 请修改关系后再提交。</p>}
    <div className="practice-stage" inert={!!adjustment}><Workflow workspace={workspace} onSubmit={draft.pending?()=>notify('请先完成或取消当前关系操作。'):onSubmit} notify={notify}/></div>
    <div className="case-ui practice-area">
      <div className="version-editor workbench" data-multiple={choice.multi||undefined} onPointerDownCapture={e=>{
        // Capture a touch selection before tapping the next pane collapses it.
        if(e.target.closest('[role=tab],.label-board,.practice-field'))pickText();
      }}>
        <AdjustableWorkspace practice reading={reading} initialPane={start.pane} onPaneChange={setPane}
          editing={!!adjustment} excerpt={editable&&selection&&caseText.slice(selection.start,selection.end)}
          original={!locked?<PracticePaper ref={paper} content={content}
            session={{...session,props:sorted}} brush={brush} selected={choice.selected} current={current}
            adjust={adjust} adjusting={!!adjustment} selecting={!!selection} editable={editable}
            onDrag={pickText} dragged={dragged} onLocate={locate} reset={resetSelection} details={details}
            apply={(after,message,start)=>{
              if(start!=null)applySegment(after,start);
              else {change(s=>({...s,...after}));switchTab('proposition');}
              notify(message);
            }}>
            {original}
          </PracticePaper>:<section className="practice-original">
            <header><h3>裁判理由原文</h3>
              {editable && current && <button type="button" className="case-link" onClick={adjust}>调整边界</button>}
            </header>
            <div ref={content} className="case-content" tabIndex={0} role="region" aria-label="标注原文"
              onMouseDown={()=>{dragged.current=false;}} onMouseUp={pickText} onTouchEnd={pickText} onKeyUp={pickText} onClick={clickText}>
              {original}
            </div>
            {editable && !props.length && !selection && <p className="practice-intro">拖选原文，再选要素标签。句末标点会自动带上。</p>}
            {details}
          </section>}
          annotations={<>
            <h3>{reading?'要素标注':'要素与关系'}
              {!locked && <button type="button" className="map-switch"
                disabled={draft.pending} title={draft.pending?'请先完成或取消当前关系操作':undefined}
                onClick={()=>{if(!reading)switchTab('proposition');setShowMap(reading);}}>
                <Icon name={reading?'graph':'book'} size={16}/>{reading?'显示论证图':'专注标注'}
              </button>}
            </h3>
            <div className="version-tabs" role="group" aria-label="学习助手模式">
              <button aria-pressed={tab==='proposition'} onClick={()=>switchTab('proposition')}>命题标注</button>
              <button aria-pressed={tab==='relation'} onClick={()=>switchTab('relation')}>关系构建</button>
            </div>
            <div className="practice-assistant" ref={assistant}>
              {error && <p className="error" role="alert">{error}</p>}
              {tab==='proposition'?<>
                {!locked && <LabelBoard choice={choice} brush={brush} clearable={!!current} onLabel={saveProp} guide={guide} disabled={labelDisabled}
                  subject={current?nums[current.id]:selection?'新片段':''} onClear={resetSelection}/>}
                <div className="practice-list-head"><strong>要素列表 · {sorted.length}</strong>
                  {!locked && <button className="plain-action" onClick={newProp}><Icon name="plus" size={15}/>新建</button>}
                </div>
                <div ref={list} className="practice-props">
                  {sorted.map(p=><div key={p.id} className="practice-item" aria-current={active===p.id||undefined} data-label-base={labelBase(p.label,guide)}>
                    <button className="unit-locate" aria-pressed={choice.selected.has(p.id)} onClick={event=>locate(p.id,event)} title={caseText.slice(p.start,p.end)}>
                      <b>{nums[p.id]}</b><span className="unit-label">{p.label||'待标'}</span>
                      <span className="unit-text">{caseText.slice(p.start,p.end)}</span>
                    </button>
                    <button className="icon-button" aria-label={'删除命题 '+nums[p.id]}
                      disabled={locked} onClick={()=>deleteProp(p)}><Icon name="trash" size={15}/></button>
                  </div>)}
                </div>
              </>:<div className="practice-relation-panel" ref={relations}>
                <RelationPanel draft={draft} text={caseText} focusId={relationFocus}/>
              </div>}
            </div>
          </>}
          graph={showAnnotations=><div className="practice-graph">
            <GraphEditor layoutKey={'practice:'+actorId+':'+state.startedAt+':formal'} title={title} props={props} rels={rels} text={caseText} guide={guide}
              draft={draft} reviewing={state.stage==='revision'}
              excerpt={focused && <NodeExcerpts key={focused.id} node={focused} byId={draft.byId} text={caseText}/>}
              onOpenForm={()=>{switchTab('relation');showAnnotations();}}
              focusId={relationFocus||active}/>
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

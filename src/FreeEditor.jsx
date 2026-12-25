import React,{useEffect,useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {labelBase,numbering} from './annotationRules';
import {pick} from './cutSelection';
import {previewEdit,rangeError,selectedSpan} from './editSession';
import {labelChildren} from './labelGuidance';
import {makeId} from './makeId';
import {cutGaps} from './textEdits';
import {showRange} from './AnnotationSource';
import BoundaryControls from './BoundaryControls';
import Dialog from './Dialog';
import GraphEditor from './GraphEditor';
import Icon from './Icon';
import LabelBoard,{isValidLabel,useLabelSelection} from './LabelBoard';
import {AdjustableWorkspace,orderedSpans} from './MarkedText';
import PracticePaper from './PracticePaper';
import RelationPanel from './RelationPanel';
import SegmentDialog from './SegmentDialog';
import {useAnnotationKeys} from './useAnnotationKeys';
import usePracticePosition from './usePracticePosition';
import {useRelationDraft} from './useRelationDraft';
import './practice.css';

function PaperText({session,nums,current,selected,preview,gap,editable}){
  const {text,guide,props}=session;
  function run(start,end){
    if(gap && start<=gap.start && gap.end<=end){
      return <>{text.slice(start,gap.start)}<span data-cut-gap="">{gap.value}</span>{text.slice(gap.end,end)}</>;
    }
    if(!preview || end<=preview.start || start>=preview.end)return text.slice(start,end);
    const left=Math.max(start,preview.start),right=Math.min(end,preview.end);
    return <>{text.slice(start,left)}<span className="draft-selection" data-selection-preview="true">{text.slice(left,right)}</span>{text.slice(right,end)}</>;
  }
  return <>{props.map((p,i)=><React.Fragment key={p.id}>
    {run(props[i-1]?.end??0,p.start)}
    <mark data-proposition-id={p.id} data-number={nums[p.id]} data-start={p.start}
      data-label={p.label} data-label-base={labelBase(p.label,guide)}
      role={editable?'button':undefined} tabIndex={editable?0:undefined}
      aria-current={current===p||undefined} aria-pressed={editable?selected.has(p.id):undefined}
      title={nums[p.id]+' · '+(p.label||'待标')}>{run(p.start,p.end)}</mark>
  </React.Fragment>)}{run(props.at(-1)?.end??0,text.length)}</>;
}

function NodeExcerpts({node,byId,text}){
  return <div className="practice-excerpts" role="status" aria-label={node.number+' 原句'} tabIndex={0}>
    {node.members.map(id=>{
      const item=byId.get(id);
      return item && <p key={id}><b>{id===node.target?'→ ':''}{item.number}</b>
        {item.kind==='prop'?text.slice(item.start,item.end):item.label}</p>;
    })}
  </div>;
}

export default function FreeEditor({
  ref,title,text,guide,props:rawProps,rels,onChange,actorId,recordKey,layoutKey,
  locked=false,disabled=false,reviewing=false,onUndo,onRedo,onSave,onNotify,
  header,footer,notice,className=''
}){
  const props=useMemo(()=>orderedSpans(rawProps),[rawProps]);
  const version=useMemo(()=>({props,rels}),[props,rels]);
  const session={props,rels,text,guide};
  const nums=useMemo(()=>numbering(props,rels),[props,rels]);
  const gaps=useMemo(()=>cutGaps(text,props),[text,props]);
  const {start,content,tab,setTab,setPane,active,setActive,relationFocus,setRelationFocus}=
    usePracticePosition(actorId,recordKey,version,true);
  const root=useRef(null),paper=useRef(null),pane=useRef(null),dragged=useRef(false);
  const [showMap,setShowMap]=useState(()=>start.tab==='relation' || !!rels.length);
  const [pending,setPending]=useState(null);
  const [located,setLocated]=useState(null);
  const [adjustment,setAdjustment]=useState(null);
  const [segment,setSegment]=useState('');
  const [removal,setRemoval]=useState(null);
  const [error,setError]=useState(null);
  const current=props.find(p=>p.id===active);
  const neighbor=current && props[props.indexOf(current)+1];
  const selection=current || pending;
  const reading=!locked && !showMap && tab==='proposition';
  const editable=!locked && !disabled && !adjustment;
  const choice=useLabelSelection(props,start.prop?.id);
  const subtypes=choice.value && !choice.more && labelChildren(choice.value,guide);
  const canLabel=editable && tab==='proposition' && (!!props.length || !!pending);
  const draft=useRelationDraft(guide,props,rels,{onChange:relations,onFocus:focusNode,readOnly:locked||disabled,record:recordKey});
  const focusId=relationFocus || active;
  const focused=draft.byId.get(focusId);

  function reset(){
    choice.select(null);
    setActive(null);setRelationFocus(null);
    setPending(null);setLocated(null);setAdjustment(null);setSegment('');
    setError(null);
    window.getSelection()?.removeAllRanges();
  }
  function clear(){
    paper.current?.clear();
    reset();
  }
  function switchTab(next){
    if(next==='relation')setShowMap(true);
    if(tab!==next)paper.current?.clear();
    setTab(next);
    setError(null);
  }
  function select(id,event){
    const picked=choice.select(id,event)??null;
    setActive(picked);
    setPending(null);setLocated(null);setRelationFocus(null);
    if(picked)switchTab('proposition');
  }
  function locate(id,event){
    if(editable)select(id,event);
  }
  function focusNode(id){
    if(props.some(p=>p.id===id)){select(id);return;}
    clear();
    if(id){setRelationFocus(id);switchTab('relation');}
  }
  function relations(next,id){
    if(locked || disabled)return;
    onChange({props,rels:next});
    focusNode(id);
  }

  useLayoutEffect(()=>{
    if((active && !current) || (relationFocus && !focused) || choice.items.length!==choice.selected.size ||
      (adjustment && adjustment.target!==current) || (pending && pending.owner!==props))clear();
  },[props,rels,active,relationFocus]);
  useEffect(()=>{
    const selected=root.current?.querySelector('.practice-assistant [aria-current]');
    selected?.scrollIntoView({block:'nearest'});
  },[focusId,tab]);

  function reveal(index){
    const area=root.current;
    if(!area)return;
    area.querySelectorAll('.pane-tabs [role=tab]')[index]?.click();
    const column=area.querySelector(index?'.annotation-pane':'.original-pane');
    column?.querySelector('.pane-toggle[aria-expanded=false]')?.click();
    requestAnimationFrame(()=>{
      if(!area.isConnected)return;
      const target=index?column?.querySelector('[aria-current] .unit-locate'):content.current;
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'nearest'});
      if(!index)showRange(target,target?.querySelector('[data-cut-gap]'));
    });
  }
  useImperativeHandle(ref,()=>({
    clear(){clear();draft.reset();},
    pending:draft.pending,
    ready(){
      if(draft.ready())return true;
      setShowMap(true);
      pane.current?.showGraph();
      return false;
    },
    jumpProp(p,expand=false){
      clear();select(p.id);
      if(expand)choice.expand(true);
      reveal(1);
    },
    jumpMissing(fallback){
      const next=choice.nextUnlabeled(current?.start) || fallback;
      if(!next)return;
      clear();select(next.id);reveal(1);
    },
    jumpGap(gap){
      paper.current?.start();
      switchTab('proposition');
      setLocated(gap || gaps[(gaps.findIndex(item=>item.start===located?.start)+1)%gaps.length]);
      reveal(0);
    }
  }));

  useAnnotationKeys({
    onUndo:editable?onUndo:null,
    onRedo:editable?onRedo:null,
    onSave:editable?onSave:null,
    onClear:editable && tab==='proposition'?clear:null,
    onLabel:canLabel && selection?code=>isValidLabel(guide,code) && label(code):null
  });

  function pickText(){
    if(locked || disabled || paper.current?.expanded)return;
    const selected=window.getSelection();
    if(!selected?.rangeCount || selected.isCollapsed || !content.current?.contains(selected.anchorNode) ||
      !content.current.contains(selected.focusNode))return;
    const range=selected.getRangeAt(0);
    const before=range.cloneRange();
    before.selectNodeContents(content.current);
    before.setEnd(range.startContainer,range.startOffset);
    const startOffset=before.toString().length,endOffset=startOffset+range.toString().length;
    dragged.current=true;
    selected.removeAllRanges();
    if(adjustment){
      setAdjustment({target:current,range:selectedSpan(text,{start:startOffset,end:endOffset},props,current)});
      return;
    }
    const picked=pick(text,startOffset,endOffset-1,props,true);
    clear();
    switchTab('proposition');
    const problem=picked.error || rangeError(text,picked);
    if(problem){setError({error:problem});onNotify?.(problem);return;}
    setPending({...picked,owner:props});
  }
  function label(code,ids){
    if(!editable || (!ids && !selection))return false;
    const adding=pending && !ids;
    const id=adding?makeId():active;
    const result=previewEdit(session,adding?{kind:'add',id,range:pending,label:code}
      :{kind:'labels',ids:ids || choice.selected,label:code});
    if(result.error){setError(result);return;}
    setError(null);
    if(result.unchanged)return;
    onChange(result.after,code?'已标注 '+code+'。':'已清除标签。');
    if(!ids && adding)select(id);
  }
  function apply(after,message,startOffset){
    onChange(after,message);
    setSegment('');setAdjustment(null);
    if(startOffset!=null)select(after.props.find(p=>p.start===startOffset)?.id);
    else switchTab('proposition');
  }
  function remove(result){
    clear();
    onChange(result.after,'已删除，可撤销。');
    setRemoval(null);
  }
  function deleteProp(target){
    paper.current?.clear();
    const result=previewEdit(session,{kind:'remove',target,cascade:true});
    if(result.error){setError(result);return;}
    if(result.removedRelations)setRemoval(result);
    else remove(result);
  }

  const details=!adjustment && selection ? <div className="practice-selection">
    <span>已选 {selection.end-selection.start} 字{pending?.extra?' · 已补「'+pending.extra+'」':''}</span>
  </div> : null;
  const segmentActions=adjustment && current && <div className="practice-segments">
    {neighbor?.start===current.end && <button type="button" className="case-link" onClick={()=>setSegment('divide')}>移动共享分界</button>}
    {current.end-current.start>1 && <button type="button" className="case-link" onClick={()=>setSegment('split')}>拆分片段</button>}
    {neighbor && !text.slice(current.end,neighbor.start).trim() &&
      <button type="button" className="case-link" onClick={()=>setSegment('merge')}>与下段合并</button>}
  </div>;

  const paperContent=<PaperText session={session} nums={nums} selected={choice.selected} current={current}
    editable={editable} gap={located && gaps.find(g=>g.start===located.start)} preview={adjustment?.range || pending}/>;

  return <div className={className} ref={root}>
    {header}
    {error && <p className="case-error" role="alert">{error.error}
      {error.relationId && <button className="case-link" onClick={()=>{draft.inspect(error.relationId);reveal(1);}}>查看 {nums[error.relationId]}</button>}
    </p>}
    <div className="practice-area">
      <div className="version-editor workbench" data-multiple={choice.multi||undefined} onPointerDownCapture={e=>{
        if(e.target.closest('[role=tab],.label-board'))pickText();
      }}>
        <AdjustableWorkspace practice reading={reading} initialPane={start.pane} onPaneChange={setPane} paneRef={pane}
          editing={!!adjustment} excerpt={editable && selection && text.slice(selection.start,selection.end)}
          original={!locked ? <PracticePaper ref={paper} content={content} session={session}
            current={current} selected={choice.selected} editable={editable} adjusting={!!adjustment}
            adjust={()=>{paper.current?.clear();setError(null);setAdjustment({target:current,range:{start:current.start,end:current.end}});}}
            selecting={!!selection} dragged={dragged} onDrag={pickText} onLocate={locate} reset={reset} apply={apply} details={details}>
            {paperContent}
          </PracticePaper> : <section className="practice-original annotation-source">
            <header><h3>裁判理由原文</h3></header>
            <div ref={content} className="case-content annotation-paper" tabIndex={0} role="region" aria-label="标注原文">
              {paperContent}
            </div>
          </section>}
          annotations={<>
            <h3>{reading?'要素标注':'要素与关系'}
              {!locked && <button type="button" className="map-switch" disabled={draft.pending}
                title={draft.pending?'请先完成或取消当前关系操作':undefined}
                onClick={()=>{if(!reading)switchTab('proposition');setShowMap(reading);}}>
                <Icon name={reading?'graph':'book'} size={16}/>{reading?'显示论证图':'专注标注'}
              </button>}
            </h3>
            <div className="version-tabs" role="group" aria-label="标注工具">
              <button aria-pressed={tab==='proposition'} onClick={()=>switchTab('proposition')}>要素标注</button>
              <button aria-pressed={tab==='relation'} onClick={()=>switchTab('relation')}>关系构建</button>
            </div>
            <div className="practice-assistant">
              {tab==='proposition'?<>
                {!locked && <LabelBoard choice={choice} enabled={canLabel} clearable={!!current} onLabel={label} guide={guide}
                  disabled={!editable || !selection} subject={current?nums[current.id]:pending?'新片段':''} onClear={clear}/>}
                <div className="practice-list-head"><strong>要素列表 · {props.length}</strong>
                  {!locked && !!subtypes?.length && <button type="button" className="case-link"
                    title={subtypes.map(t=>t.code+' '+t.name).join('、')} onClick={()=>choice.expand(true)}>
                    细分 {choice.value}
                  </button>}
                  {!locked && <button className="plain-action" onClick={()=>{paper.current?.start();reveal(0);onNotify?.('点原文首字和末字切割新命题。');}}>
                    <Icon name="plus" size={15}/>新建
                  </button>}
                </div>
                <div className="practice-props">
                  {props.map(p=><div key={p.id} className="practice-item" aria-current={active===p.id||undefined} data-label-base={labelBase(p.label,guide)}>
                    <button className="unit-locate" aria-pressed={choice.selected.has(p.id)} onClick={event=>locate(p.id,event)} title={text.slice(p.start,p.end)}>
                      <b>{nums[p.id]}</b><span className="unit-label">{p.label||'待标'}</span>
                      <span className="unit-text">{text.slice(p.start,p.end)}</span>
                    </button>
                    <button className="icon-button" aria-label={'删除命题 '+nums[p.id]} disabled={locked||disabled} onClick={()=>deleteProp(p)}>
                      <Icon name="trash" size={15}/>
                    </button>
                  </div>)}
                </div>
              </>:<div className="practice-relation-panel">
                <RelationPanel draft={draft} text={text} focusId={relationFocus}/>
              </div>}
            </div>
          </>}
          graph={showAnnotations=><div className="practice-graph">
            <GraphEditor layoutKey={layoutKey} title={title} props={props} rels={rels} text={text} guide={guide}
              draft={draft} reviewing={reviewing} focusId={focusId}
              excerpt={focused && <NodeExcerpts key={focused.id} node={focused} byId={draft.byId} text={text}/>}
              onOpenForm={()=>{switchTab('relation');showAnnotations();}}/>
          </div>}/>
        <footer className="version-summary">
          {footer}
          {editable && notice && <span role="status" className="practice-notice">{notice}</span>}
        </footer>
      </div>
    </div>
    {!locked && !disabled && adjustment && current && <BoundaryControls modal session={session} target={current} range={adjustment.range}
      onRange={range=>setAdjustment({target:current,range})} onCancel={()=>setAdjustment(null)}
      onApply={(after,startOffset)=>apply(after,'已调整边界，标签与关系已保留。',startOffset)} extra={segmentActions}/>}
    {!locked && !disabled && segment && current && <SegmentDialog session={session} target={current} kind={segment}
      onApply={(after,startOffset)=>apply(after,'已更新片段。',startOffset)} onCancel={()=>setSegment('')}/>}
    {!locked && !disabled && removal && <Dialog title="确认删除及关联影响" onClose={()=>setRemoval(null)}>
      <p>本次将移除 {props.length-removal.after.props.length} 个要素、{removal.removedRelations} 条关系，包含依赖它们的嵌套关系。</p>
      <div className="case-actions">
        <button className="button" onClick={()=>setRemoval(null)}>取消</button>
        <button className="button primary" onClick={()=>remove(removal)}>确认删除</button>
      </div>
    </Dialog>}
  </div>;
}

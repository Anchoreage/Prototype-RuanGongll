import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {caseForAttempt,numbering,practiceReview,validateRelations} from './data';
import {relationBase} from './annotationRules';
import {relatedPropositions} from './graphEditing';
import {previewEdit} from './editSession';
import {orderedSpans} from './MarkedText';
import {useAnnotationKeys} from './useAnnotationKeys';
import {useRelationDraft} from './useRelationDraft';
import usePracticePosition from './usePracticePosition';
import StudioToolbar,{StudioStatus} from './StudioToolbar';
import StudioNavigator from './StudioNavigator';
import Workflow from './Workflow';
import {PaperTools,QuickTools,toolCursor} from './StudioTools';
import StudioPaper from './StudioPaper';
import PracticeGraph,{PracticeRelationTools} from './PracticeGraph';
import Icon from './Icon';
import './annotation-workspace.css';

const modes={cut:'cut',proposition:'label',relation:'graph'};
const titles={cut:'切割工具',label:'标注工具',graph:'关系工具'};
const defaults={cut:'cut',label:'SF',graph:'S'};
const hints={cut:'点首字，再点末字',cancel:'点段取消，点线合并',adjust:'拖动界线，或点选后用方向键微调'};

export default function Workbench({workspace,actorId,onGuide,onSubmit,onFeedback,onRestart,onRecords,onSave,notify,notice}){
  const {state,change,undo,redo,canUndo,canRedo,recordId}=workspace;
  const {rels,guide,submitted:locked}=state;
  const {title,text}=caseForAttempt(state);
  const props=useMemo(()=>orderedSpans(state.props),[state.props]);
  const session=useMemo(()=>({props,rels,guide,text,submitted:locked}),[props,rels,guide,text,locked]);
  const nums=useMemo(()=>numbering(props,rels),[props,rels]);
  const structureError=useMemo(()=>!locked && validateRelations(props,rels,{guide}),[props,rels,guide,locked]);
  const {content,tab,setTab,active,setActive,relationFocus,setRelationFocus}=
    usePracticePosition(actorId,recordId,session,true,{separateCut:true});
  const mode=modes[tab],graph=mode==='graph';
  const root=useRef(null),paper=useRef(null),leaveGraph=useRef(null);
  const [tool,setTool]=useState(locked?'select':defaults[mode]);
  const [review,setReview]=useState(null);
  const reviewing=!locked && !!review;
  const [cutStart,setCutStart]=useState(null);
  const [side,setSide]=useState('');
  const [zoom,setScale]=useState({paper:100,graph:100});
  const [compact,setCompact]=useState(false);
  const [error,setError]=useState(null);
  const [glance,setGlance]=useState(null);
  const [located,setLocated]=useState(graph?relationFocus||active:null);
  const draft=useRelationDraft(guide,props,rels,{
    readOnly:locked,record:recordId,onFocus:pin,
    onChange(next,id){
      if(locked)return;
      change(s=>({...s,rels:next}));
      pin(id);
    }
  });

  // Looking at a proposition never changes the current operation or the saved draft.
  const pinned=nums[relationFocus||active]?relationFocus||active:null;
  const focusId=glance?.id??pinned;
  const listId=glance?.source==='list'?glance.row:focusId;
  const revealId=glance?.source==='list'?glance.id:located;
  function preview(id,source){
    // Keep the expanded row still when crossing from a node to the list.
    // Collapsing it here would move the next target between hover and click.
    if(id || source==='graph')clearTimeout(leaveGraph.current);
    if(!id){
      const release=()=>setGlance(old=>old?.source===source?null:old);
      if(source==='graph')leaveGraph.current=setTimeout(release,140);
      else release();
      return;
    }
    setGlance(old=>old?.source===source && old.id===id?old:
      {id,source,row:old?.source==='list'?old.row:old?.id??pinned});
  }
  function pin(id){
    clearTimeout(leaveGraph.current);
    setLocated(null);
    setGlance(null);
    setError(null);
    // A freshly added relation may not be in the previous snapshot's index.
    setActive(id??null);
    setRelationFocus(null);
  }
  // Reading the original while drawing a line never changes the operation.
  // When inspecting a relation, keep its actions only for its own passages.
  function includesPassage(relation,id){
    return relatedPropositions(draft.byId,relation).some(p=>p.id===id);
  }
  function locate(id){
    if(graph && !draft.pending && !locked){
      if(draft.byId.get(id)?.kind==='relation')draft.inspect(id);
      else if(draft.op.id && !includesPassage(draft.op.id,id))draft.reset();
    }
    pin(id);
    setSide('');
    if(graph)setLocated(id);
    else paper.current?.reveal(id);
  }
  function showTools(){
    if(root.current?.clientWidth<=878)setSide('tools');
  }
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>{
      if(entry.contentRect.width>878)setSide('');
    });
    observer.observe(root.current);
    return ()=>{observer.disconnect();clearTimeout(leaveGraph.current);};
  },[]);

  function setZoom(value){
    const level=Math.min(graph?180:150,Math.max(graph?40:80,Math.round(value)));
    const key=graph?'graph':'paper';
    setScale(z=>z[key]===level?z:{...z,[key]:level});
    return level;
  }
  function choose(next,{keepOpen=false}={}){
    if(locked)return;
    if(graph && (next!==tool || draft.op.step!=='target'))draft.reset();
    paper.current?.clear();
    setTool(next);
    setError(null);
    if(!keepOpen)setSide('');
    if(notice)notify('');
  }
  function switchMode(next){
    setSide('');
    if(next===mode)return;
    if(graph && !draft.ready())return;
    paper.current?.clear();
    draft.reset();
    if(reviewing && next==='graph'){
      const id=includesPassage(review.relation,pinned)?review.relation:pinned;
      focusReview(id);
      setLocated(id);
    }else if(reviewing){
      let id=pinned;
      if(graph){
        const relation=draft.op.id || (draft.byId.get(pinned)?.kind==='relation'?pinned:null);
        setReview({...review,relation});
        if(relation===pinned)id=relatedPropositions(draft.byId,relation)[0]?.id;
      }
      pin(id);
      if(id)requestAnimationFrame(()=>paper.current?.reveal(id));
    }else pin(null);
    setTab(next==='graph'?'relation':next==='label'?'proposition':'cut');
    setTool(locked||reviewing?'select':defaults[next]);
    if(notice)notify('');
  }
  function edit(command,id){
    if(locked)return false;
    const result=previewEdit(session,command);
    if(result.error){setError(result);return false;}
    pin(id);
    if(!result.unchanged)change(s=>({...s,...result.after}));
    if(notice)notify('');
    return true;
  }
  function inspectDependency(){
    const id=error.relationId;
    switchMode('graph');
    setTool('select');
    draft.inspect(id);
    setLocated(id);
  }
  function clear(){
    if(side){setSide('');return;}
    if(graph && draft.pending){draft.cancel();return;}
    paper.current?.clear();
    if(cutStart!=null)return;
    if(reviewing){leaveReview(false);return;}
    draft.reset();
    pin(null);
    setTool('select');
    if(notice)notify('');
  }
  // Restore only the selection, never a pending edit or deletion plan from
  // the previous snapshot. The restored relation may itself have disappeared.
  const resumeRelation=useRef(null);
  useLayoutEffect(()=>{
    const id=resumeRelation.current;
    resumeRelation.current=null;
    if(id && draft.byId.has(id))focusReview(id);
  },[props,rels]);
  function restore(action,message){
    paper.current?.clear();
    draft.reset();
    resumeRelation.current=graph && draft.op.step==='view'?draft.op.id:null;
    pin(reviewing || graph?pinned:null);
    action();
    notify(message);
  }
  const onUndo=!locked && canUndo?()=>restore(undo,'已撤销。'):null;
  const onRedo=!locked && canRedo?()=>restore(redo,'已重做。'):null;
  useAnnotationKeys({onUndo,onRedo,onClear:clear,onSave:locked?null:onSave,
    onLabel:!locked && mode==='label'?code=>choose(code):null});
  function reviewIssue(message){
    const missing=props.find(p=>!p.label);
    if(missing){
      switchMode('label');
      pin(missing.id);
      requestAnimationFrame(()=>paper.current?.reveal(missing.id));
    }else if(!props.length)switchMode('cut');
    setError({error:message});
  }
  function focusReview(id){
    // A programmatic selection must not cover the graph with the phone drawer.
    if(id && root.current.clientWidth>878)draft.inspect(id);
    else pin(id);
  }
  function enterReview(){
    if(!draft.ready())return;
    const {issue}=practiceReview(state);
    if(issue){reviewIssue(issue);return;}
    paper.current?.clear();
    setSide('');
    setError(null);
    setReview({mode,tool});
    // Reading a node or a passage in review must not apply the last brush.
    setTool('select');
    if(state.stage!=='revision')workspace.updateReview({stage:'revision'});
    if(graph)focusReview(draft.op.id || pinned || rels.at(-1)?.id);
    if(notice)notify('');
  }
  function leaveReview(back){
    if(!draft.ready())return;
    setSide('');
    setReview(null);
    if(back)workspace.updateReview({stage:'annotation'});
    if(review?.mode===mode && tool==='select' && review.tool!=='select'){
      draft.reset();
      setTool(review.tool);
    }
  }
  const level=graph?zoom.graph:zoom.paper;
  const graphProps={draft,session,reviewing,focusId:pinned,previewId:glance?.id,revealId,tool,setTool:choose,compact,zoom:level,setZoom,
    layoutKey:'practice:'+actorId+':'+state.startedAt+':formal',openTools:showTools,
    closeTools:()=>setSide(''),onPin:pin,onPreview:id=>preview(id,'graph')};
  const problem=workspace.storageError || error?.error || draft.error || structureError;
  const target=draft.op.from;
  const hint=graph?(target?nums[target]+(['J','I'].includes(relationBase(tool,guide))?' + 选择另一个成员':' → 选择第二个节点'):tool==='erase'?'点击连线或关系节点擦除':
    tool==='select'?'选择关系，或拖动节点调整位置':'依次点击两个节点，或拖动连线'):
    cutStart!=null?'点末字，点空白取消':hints[tool];
  const message=problem || (draft.pending && target?hint:null) || notice || (locked?'已提交 · 只读':draft.notice || hint ||
    (workspace.savedAt?'本机已保存':'仅存当前浏览器'));
  return <div className="aw-studio" ref={root} data-mode={mode} data-side={side} data-review={reviewing||undefined}>
    <StudioToolbar {...{workspace,title,text,nums,structureError,onGuide,onRecords,onRestart,onSave,
      onUndo,onRedo,onFeedback,mode,compact}} onMode={switchMode} onToggle={()=>setCompact(!compact)}
      review={{open:reviewing,onEnter:enterReview,onReturn:()=>leaveReview(true)}}/>
    <div className="aw-body">
      {side && <button className="aw-shade" aria-label="收起侧栏" onClick={()=>setSide('')}/>}
      <StudioNavigator {...{session,nums,mode}} current={listId} onLocate={locate}
        reviewGraph={graph && reviewing} byId={draft.byId}
        onPreview={id=>preview(id,'list')} open={side==='browse'} onClose={()=>setSide('')}/>
      <div className="aw-center" style={graph?undefined:{'--cursor':toolCursor(tool,guide)}}>
        {graph?<PracticeGraph {...graphProps}/>:
          <StudioPaper {...{content,session,title,nums,mode,tool,focusId,cutStart,setCutStart}} ref={paper} zoom={level}
            onPin={pin} onEdit={edit} onNotice={notify}/>}
      </div>
      {(!locked||graph) && <div className="aw-palette">
        {reviewing && <Workflow workspace={workspace} onSubmit={onSubmit}
          busy={draft.pending?'请先完成或取消正在编辑的关系。':cutStart!=null?'请先完成或取消切割。':''}/>}
        <aside className="aw-dock aw-tool-panel" aria-label="工具面板">
          <header><h2>{locked?'论证关系':titles[mode]}</h2>
            <button className="aw-close" aria-label="关闭工具" onClick={()=>setSide('')}><Icon name="close"/></button>
          </header>
          <div className="aw-scroll aw-tools" key={mode}>
            {graph?<PracticeRelationTools {...graphProps} onLocate={locate}/>:<PaperTools {...{mode,tool,guide}} onPick={choose}/>}
            {mode==='cut' && tool==='select' && active && <button className="aw-remove"
              onClick={()=>{if(edit({kind:'remove',target:props.find(p=>p.id===active)},null))setSide('');}}>
              <Icon name="trash" size={16}/>移除片段 {nums[active]}</button>}
          </div>
        </aside>
      </div>}
    </div>
    <QuickTools {...{mode,guide,tool,side,locked}} onPick={choose} onSide={next=>setSide(next===side?'':next)}/>
    <StudioStatus {...{mode,session,message,setZoom}} zoom={level} error={!!problem}
      onInspect={error?.relationId?inspectDependency:null}/>
  </div>;
}

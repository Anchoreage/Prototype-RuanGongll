import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {numbering,relationBase} from './annotationRules';
import {relatedPropositions} from './graphEditing';
import {workspaceIdentity} from './workspaceIdentity';
import {previewEdit} from './editSession';
import {orderedSpans} from './MarkedText';
import {useAnnotationKeys} from './useAnnotationKeys';
import {useRelationDraft} from './useRelationDraft';
import useStudioPosition from './useStudioPosition';
import StudioToolbar,{StudioStatus} from './StudioToolbar';
import StudioNavigator from './StudioNavigator';
import {PaperTools,QuickTools,toolCursor} from './StudioTools';
import StudioPaper from './StudioPaper';
import StudioGraph,{RelationTools} from './StudioGraph';
import Icon from './Icon';
import './annotation-workspace.css';

const modes={cut:'cut',proposition:'label',relation:'graph'};
const titles={cut:'切割工具',label:'标注工具',graph:'关系工具'};
const defaults={cut:'cut',label:'SF',graph:'S'};
const hints={cut:'点首字，再点末字',cancel:'点段取消，点线合并',adjust:'单击调一侧，双击联动'};

// The caller owns the document, history and persistence. Only completed
// edits cross this boundary. Tool selection and in-flight gestures stay here.
export default function AnnotationEditor({
  ref,title,text,guide,version,locked=false,disabled=false,actorId,recordId,layoutKey,
  onChange,undo,redo,onSave,notice,notify,problem:externalError,savedMessage,status,
  options,renderPrimary,historyLabel
}){
  const {rels}=version;
  const props=useMemo(()=>orderedSpans(version.props),[version.props]);
  const session=useMemo(()=>({props,rels,guide,text,submitted:locked}),[props,rels,guide,text,locked]);
  const nums=useMemo(()=>numbering(props,rels),[props,rels]);
  const {content,tab,setTab,active,setActive,relationFocus,setRelationFocus}=useStudioPosition(actorId,recordId,session);
  const mode=modes[tab],graph=mode==='graph';
  const root=useRef(null),paper=useRef(null),leaveGraph=useRef(null);
  const [tool,setTool]=useState(locked?'select':defaults[mode]);
  const [cutStart,setCutStart]=useState(null);
  const [side,setSide]=useState('');
  const [zoom,setScale]=useState({paper:100,graph:100});
  const [compact,setCompact]=useState(true);
  const textToggle=compact?'显示命题文字':'隐藏命题文字';
  const [error,setError]=useState(null);
  const [glance,setGlance]=useState(null);
  const [located,setLocated]=useState(graph?relationFocus||active:null);
  const draft=useRelationDraft(guide,props,rels,{
    readOnly:locked,record:recordId,onFocus:pin,
    onChange(next,id){
      if(locked || disabled)return;
      onChange({props:version.props,rels:next});
      pin(id);
    }
  });

  // Looking at a proposition never changes the current operation or the saved draft.
  const pinned=nums[relationFocus||active]?relationFocus||active:null;
  const focusId=glance?.id??pinned;
  const diagram=useMemo(()=>graph?workspaceIdentity(draft.nodes,text):null,[graph,draft.nodes,text]);
  const reading=glance?.source==='list'?glance.row:focusId;
  const listId=graph && draft.byId.get(reading)?.base==='I'?diagram.originalId(diagram.canvasId(reading)):reading;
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
    pin(null);
    setTab(next==='graph'?'relation':next==='label'?'proposition':'cut');
    setTool(locked?'select':defaults[next]);
    if(notice)notify('');
  }
  // A review link may open the paper from the graph. Reveal it only
  // after the destination view has mounted and restored its scroll position.
  const [jump,setJump]=useState(null);
  React.useImperativeHandle(ref,()=>({
    jumpProp(p,expand){
      switchMode('label');
      pin(p.id);
      setTool(expand?p.label:'select');
      setJump({passage:p});
    },
    jumpGap(gap){
      switchMode('cut');
      pin(null);
      setTool('cut');
      setJump({passage:gap,highlight:true});
    }
  }));
  useLayoutEffect(()=>{
    if(!jump)return;
    paper.current?.revealRange(jump.passage,jump.highlight);
    setJump(null);
  },[jump]);
  function edit(command,id){
    if(locked || disabled)return false;
    const result=previewEdit(session,command);
    if(result.error){setError(result);return false;}
    pin(id);
    if(!result.unchanged)onChange(result.after);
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
    if(!id || !draft.byId.has(id))return;
    // Restoring the selection on a phone must not open a drawer over the graph.
    if(root.current.clientWidth>878)draft.inspect(id);
    else pin(id);
  },[props,rels]);
  function restore(action,message){
    paper.current?.clear();
    draft.reset();
    resumeRelation.current=graph && draft.op.step==='view'?draft.op.id:null;
    pin(graph?pinned:null);
    action();
    notify(message);
  }
  const editable=!locked && !disabled;
  const onUndo=editable && undo?()=>restore(undo,'已撤销。'):null;
  const onRedo=editable && redo?()=>restore(redo,'已重做。'):null;
  useAnnotationKeys({onUndo,onRedo,onClear:disabled?null:clear,onSave:editable?onSave:null,
    onLabel:editable && mode==='label'?code=>choose(code):null});
  const submitBlocked=draft.pending?'请先完成或取消正在编辑的关系。':
    cutStart!=null?'请先完成或取消切割。':'';
  const level=graph?zoom.graph:zoom.paper;
  const graphProps={draft,session,focusId:pinned,previewId:glance?.id,revealId,tool,setTool:choose,compact,zoom:level,setZoom,
    layoutKey,openTools:showTools,
    closeTools:()=>setSide(''),onPin:pin,onPreview:id=>preview(id,'graph')};
  const problem=externalError || error?.error || draft.error;
  const target=draft.op.from;
  const hint=graph?(target?nums[target]+(['J','I'].includes(relationBase(tool,guide))?' + 选择另一个成员':' → 选择第二个节点'):tool==='erase'?'点击连线或关系节点擦除':
    tool==='select'?'选择关系，或拖动节点调整位置':'依次点击两个节点，或拖动连线'):
    cutStart!=null?'点末字，点空白取消':hints[tool];
  const message=problem || (draft.pending && target?hint:null) || notice || (locked?'已提交 · 只读':draft.notice || hint || savedMessage);
  return <div className="aw-studio" ref={root} data-mode={mode} data-side={side}>
    <StudioToolbar {...{locked,mode,onUndo,onRedo,options,historyLabel}} onMode={switchMode} primary={renderPrimary(submitBlocked)}/>
    <div className="aw-body">
      {side && <button className="aw-shade" aria-label="收起侧栏" onClick={()=>setSide('')}/>}
      <StudioNavigator {...{session,nums,mode}} current={listId} onLocate={locate}
        onPreview={id=>preview(id,'list')} open={side==='browse'} onClose={()=>setSide('')}/>
      <div className="aw-center" style={graph?undefined:{'--cursor':toolCursor(tool,guide)}}>
        {graph?<StudioGraph {...graphProps} diagram={diagram}/>:
          <StudioPaper {...{content,session,title,nums,mode,tool,focusId,cutStart,setCutStart}} ref={paper} zoom={level}
            onPin={pin} onEdit={edit} onNotice={notify}/>}
      </div>
      {(!locked||graph) && <div className="aw-palette">
        <aside className="aw-dock aw-tool-panel" aria-label="工具面板">
          <header><h2>{locked?'论证关系':titles[mode]}</h2>
            {graph && <button type="button" className="aw-compact" aria-label={textToggle} title={textToggle}
              aria-pressed={!compact} onClick={()=>{setCompact(value=>!value);setSide('');}}>
              <Icon name={compact?'eyeOff':'eye'} size={21}/>
            </button>}
            <button className="aw-close" aria-label="关闭工具" onClick={()=>setSide('')}><Icon name="close"/></button>
          </header>
          <div className="aw-scroll aw-tools" key={mode}>
            {graph?<RelationTools {...graphProps} onLocate={locate}/>:<PaperTools {...{mode,tool,guide}} onPick={choose}/>}
            {mode==='cut' && tool==='select' && active && <button className="aw-remove"
              onClick={()=>{if(edit({kind:'remove',target:props.find(p=>p.id===active)},null))setSide('');}}>
              <Icon name="trash" size={16}/>移除片段 {nums[active]}</button>}
          </div>
        </aside>
      </div>}
    </div>
    <QuickTools {...{mode,guide,tool,side,locked}} onPick={choose} onSide={next=>setSide(next===side?'':next)}/>
    <StudioStatus {...{mode,session,message,status,setZoom}} zoom={level} error={!!problem}
      onInspect={error?.relationId?inspectDependency:null}/>
  </div>;
}

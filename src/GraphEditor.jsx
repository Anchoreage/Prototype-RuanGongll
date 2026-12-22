import React,{useEffect,useMemo,useRef,useState} from 'react';
import {relationBase} from './annotationRules.js';
import {makeId} from './makeId.js';
import {editGraphRelation,removeGraphRelation,graphEditorNodes} from './graphEditing';
import LectureLaunch from './LectureLaunch';
import GraphCanvas from './GraphCanvas';
import DiagramView,{useDiagramFigures} from './DiagramView';
import {Tool,useGraphFullscreen} from './GraphTools';
import './graphEditor.css';

const grouped=type=>type==='J'||type==='I';

function GuidePreview({props,rels,guide}) {
  const figures=useDiagramFigures(props,rels,guide);
  const [page,setPage]=useState(0);
  const index=Math.min(page,figures.length-1);
  if(!rels.length || !figures.length)return <p className="ge-empty">建立关系后可查看指南标准图。</p>;
  return <>
    <div className="ge-toolbar">
      <Tool icon="prev" label="上一幅论证图" disabled={!index} onClick={()=>setPage(index-1)}/>
      <span>论证图 {index+1} / {figures.length}</span>
      <Tool icon="next" label="下一幅论证图" disabled={index===figures.length-1} onClick={()=>setPage(index+1)}/>
      <i className="ge-divider"/><span className="ge-quiet">与定稿导出图示一致</span>
    </div>
    <DiagramView embedded figure={figures[index]} index={index}/>
  </>;
}

export default function GraphEditor({title,layoutKey,props,rels,text='',guide,onChange,readOnly=false,focusId,onFocusNode,onOpenForm,createType,onTypeChange}) {
  const root=useRef(null),canvas=useRef(null);
  const {full,button}=useGraphFullscreen(root);
  const [preview,setPreview]=useState(false),[help,setHelp]=useState(false);
  const [moving,setMoving]=useState(false),[snap,setSnap]=useState(true);
  const [localFocus,setLocalFocus]=useState(null);
  const [mode,setMode]=useState('create'),[editingId,setEditingId]=useState(null);
  const [editType,setEditType]=useState(null),[sources,setSources]=useState([]),[target,setTarget]=useState(null),[part,setPart]=useState('source');
  const type=mode==='edit'?editType:createType;
  const [error,setError]=useState(''),[message,setMessage]=useState('');
  const nodes=useMemo(()=>graphEditorNodes(props,rels,guide),[props,rels,guide]);
  const byId=useMemo(()=>new Map(nodes.map(n=>[n.id,n])),[nodes]);
  const multi=grouped(relationBase(type,guide));
  const focus=focusId===undefined?localFocus:focusId;
  function locate(id){setLocalFocus(id);onFocusNode?.(id);}
  function clearFeedback(){setError('');setMessage('');}
  function toggleLayout(){
    clearFeedback();setMoving(v=>!v);setHelp(false);
  }
  function reset(which='create'){
    setMode(which);setEditingId(null);setSources([]);setTarget(null);setPart('source');
    setError('');setMessage('');setMoving(false);setHelp(false);
  }
  useEffect(()=>{
    if(mode==='create'){
      setSources([]);setTarget(null);setPart('source');clearFeedback();
    }
  },[createType]);
  useEffect(()=>{
    if([editingId,target,...sources].some(id=>id && !byId.has(id)))reset();
  },[editingId,target,sources,byId]);
  useEffect(()=>{
    if(!message)return;
    const timer=setTimeout(()=>setMessage(''),2400);
    return ()=>clearTimeout(timer);
  },[message]);
  function edit(id){
    const r=byId.get(id);
    if(r?.kind!=='relation'){setError('请选择图中的关系节点 r。');return;}
    setMode('edit');setEditingId(r.id);setEditType(r.type);setSources([...r.sources]);setTarget(r.target);setPart('target');setError('');setMessage('');
  }
  function changeType(next){
    if(mode!=='edit'){onTypeChange(next);return;}
    if(grouped(relationBase(next,guide))!==multi){setSources([]);setTarget(null);setPart('source');}
    setEditType(next);clearFeedback();
  }
  function commit(nextSources=sources,nextTarget=target){
    if(readOnly || mode==='pick' || moving)return;
    const id=mode==='edit'?editingId:makeId();
    const result=editGraphRelation(props,rels,{id,type,sources:nextSources,target:multi?null:nextTarget},guide);
    if(result.error){setMessage('');setError(result.error);return;}
    onChange(result.rels);
    setLocalFocus(id);
    const number='r'+(result.rels.findIndex(r=>r.id===id)+1);
    reset();setMessage(number+(mode==='edit'?' 已修改。':' 已建立。'));
  }
  function remove(){
    if(readOnly || !editingId)return;
    const result=removeGraphRelation(props,rels,editingId,guide);
    if(result.error){setMessage('');setError(result.error);return;}
    onChange(result.rels);reset();setLocalFocus(null);setMessage('已移除关系。');
  }
  function pick(id){
    locate(id);
    if(readOnly || moving)return;
    setError('');setMessage('');setHelp(false);
    if(mode==='pick'){edit(id);return;}
    if(multi){setSources(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);return;}
    if(part==='source'){setSources([id]);setPart('target');}else setTarget(id);
  }
  function connect(from,to){
    if(readOnly || moving)return;
    setError('');setMessage('');setHelp(false);
    if(mode==='pick'){setError('请先点选需要修改的关系节点。');return;}
    if(from===to){setError('请拖到另一个节点。');return;}
    if(multi){setSources(prev=>[...new Set([...prev,from,to])]);return;}
    setSources([from]);setTarget(to);setPart('target');
    if(mode==='create')commit([from],to);
  }
  function shortcut(e){
    if(e.defaultPrevented || e.target.closest('input,textarea,select,fieldset:disabled'))return;
    if(e.key==='Escape'){
      if(help)setHelp(false);
      else if(!preview){reset();locate(null);}
      return;
    }
    if(preview || e.altKey)return;
    canvas.current?.keyboard(e);
    if(e.defaultPrevented)return;
    if((e.ctrlKey || e.metaKey) && e.key==='Enter'){
      e.preventDefault();commit();return;
    }
    if(e.ctrlKey || e.metaKey)return;
    if(e.key==='?'){setHelp(v=>!v);return;}
    if(readOnly)return;
    switch(e.key.toLowerCase()){
      case 'l':toggleLayout();break;
      case 'c':reset();break;
      case 'e':if(rels.length){reset('pick');if(byId.get(focus)?.kind==='relation')edit(focus);}break;
      default:return;
    }
    e.preventDefault();
  }
  const names=ids=>ids.map(id=>byId.get(id)?.number||'已移除').join('、')||'未选';
  const selected=[...sources,...(target?[target]:[])];
  const drawing=!!selected.length || mode==='edit';
  return <section ref={root} className={'graph-editor'+(full?' ge-full':'')} aria-label="图上编辑关系" onKeyDown={shortcut}>
    <header className="ge-heading">
      <h3>论证图</h3>
      {!!rels.length && <LectureLaunch lesson={{title,nodes,text,guide}} focusId={focus} showMap/>}
      <div className="ge-tabs" role="group" aria-label="论证图视图">
        <Tool aria-pressed={!preview} onClick={()=>setPreview(false)}>编辑视图</Tool>
        <Tool aria-pressed={preview} onClick={()=>{clearFeedback();setPreview(true);setHelp(false);}}>指南标准图</Tool>
      </div>
      <i className="ge-divider"/>{button}
    </header>
    <div className="ge-edit" hidden={preview}>
      <div className="ge-toolbar" role="group" aria-label="图上关系工具">
        {!readOnly && <>
          <Tool icon="select" shortLabel="选择" label="选择图中关系修改" title="选择图中关系修改 (E)" disabled={!rels.length}
            aria-pressed={!moving && mode!=='create'} onClick={()=>reset('pick')}/>
          <Tool icon="move" shortLabel="移动" label={moving?'返回连线':'调整布局'} aria-pressed={moving}
            onClick={toggleLayout}/>
          <Tool icon="new" shortLabel="连线" label="新建图上关系" title="新建图上关系 (C)"
            aria-pressed={!moving && mode==='create'} onClick={()=>reset()}/>
          <i className="ge-divider"/>
        </>}
        <Tool icon="reset" shortLabel="重置" label="重置布局" disabled={!nodes.length} onClick={()=>{clearFeedback();canvas.current?.reset();}}/>
        {!readOnly && <Tool icon="align" shortLabel="吸附" label="吸附对齐" aria-pressed={snap} onClick={()=>setSnap(!snap)}/>}
        <i className="ge-divider"/>
        {readOnly ? <span className="ge-quiet">只读</span> : <select className="ge-type" aria-label="图上关系类型"
          disabled={moving || mode==='pick'} value={type} onChange={e=>changeType(e.target.value)}>
          {guide.relations.map(r=><option key={r.code} value={r.code}>{r.code}　{r.name}</option>)}
        </select>}
        <Tool icon="help" label="图上操作说明" aria-expanded={help} onClick={()=>setHelp(!help)}/>
      </div>
      {!readOnly && <div className="ge-selection">
        {moving?<span>拖动节点或按方向键移动，按住 Alt 暂停吸附。</span> :
          mode==='pick'?<span>请选择需要修改的关系节点 r。</span>:!drawing?<>{!error && !message && !rels.length &&
            <span>{nodes.length<2?'标注至少两个命题后可建立关系':multi?'选择至少两个成员后建立关系':'从起点拖到终点建立关系'}</span>}
            {message && <span className="graph-editor-message" role="status">{message}</span>}
            {onOpenForm && !full && !error && nodes.length>1 && <button type="button" className="ge-button ge-form" onClick={()=>{clearFeedback();onOpenForm();}}>用表单建立</button>}
          </>:<>
            {mode==='edit' && <strong>{names([editingId])}</strong>}
            {multi ? <span className="ge-members">已选成员　{names(sources)}</span> : <>
              <Tool aria-pressed={part==='source'} onClick={()=>setPart('source')}>选起点 · {names(sources)}</Tool>
              <Tool aria-pressed={part==='target'} onClick={()=>setPart('target')}>选终点 · {names(target?[target]:[])}</Tool>
            </>}
            <Tool icon="check" label={mode==='edit'?'保存图上修改':'确认建立图上关系'}
              disabled={multi?sources.length<2:!sources.length || !target} onClick={()=>commit()}>{mode==='edit'?'保存':'建立'}</Tool>
            {mode==='edit' && <Tool icon="remove" label="移除选中的关系" onClick={remove}/>}
          </>}
        {error && <span className="graph-editor-error" role="alert">{error}</span>}
        {(moving || mode==='pick' || drawing || error) && <Tool icon="close" label="取消图上操作" onClick={()=>{reset();locate(null);}}/>}
      </div>}
      {help && <div className="ge-help" role="region" aria-label="图上操作说明">
        <Tool icon="close" label="关闭操作说明" onClick={()=>setHelp(false)}/>
        <strong>图上操作</strong>
        <p>矩形表示命题，圆角框表示关系。拖动空白处平移。悬停查看原文，选择节点可追踪前提和结论。</p>
        {!readOnly && <p>按 C 新建，拖动起点到终点，或依次点选节点后确认。J、I 可多选。按 E 修改关系，L 调整布局，位置只保存在本机。</p>}
        <p>Tab 或方向键定位，回车选中。按 +、− 或 Ctrl 加滚轮缩放，0 恢复原始大小，F 适应画布，Esc 取消。{!readOnly && 'Ctrl + 回车确认关系。'}</p>
      </div>}
      {nodes.length ? <GraphCanvas ref={canvas} key={layoutKey} layoutKey={layoutKey} nodes={nodes} text={text} guide={guide} visible={!preview}
        selected={selected} editingId={editingId} focusId={focus} moving={moving} snap={snap} disabled={readOnly} directed={!multi}
        onPick={pick} onConnect={connect}/> : <p className="ge-empty">先给原文片段标注命题标签，即可在图中建立关系。</p>}
    </div>
    {preview && <GuidePreview props={props} rels={rels} guide={guide}/>}
  </section>;
}

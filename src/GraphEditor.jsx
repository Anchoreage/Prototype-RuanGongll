import React,{useLayoutEffect,useRef,useState} from 'react';
import {RelationControls} from './RelationPanel';
import LectureLaunch from './LectureLaunch';
import GraphCanvas from './GraphCanvas';
import DiagramView,{useDiagramFigures} from './DiagramView';
import {GraphHelp,Tool,useGraphFullscreen} from './GraphTools';
import './graphEditor.css';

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

export default function GraphEditor({title,layoutKey,props,rels,text='',guide,draft,focusId,onOpenForm}) {
  const root=useRef(null),canvas=useRef(null);
  const {full,button}=useGraphFullscreen(root);
  const [preview,setPreview]=useState(false),[help,setHelp]=useState(false),[snap,setSnap]=useState(true);
  const {nodes,byId,op,tool,readOnly,reset,cancel,pick}=draft;
  const moving=tool==='layout';
  const selected=op.members || [op.from,op.to].filter(Boolean);
  const previous=useRef(op);
  useLayoutEffect(()=>{
    const old=previous.current;
    if(old.step!=='idle' && op.step==='idle' && !document.activeElement?.closest('button,input,textarea')){
      canvas.current?.focus(focusId || old.id || old.from);
    }
    previous.current=op;
  },[op,focusId]);
  function switchTool(next){
    setHelp(false);
    reset(next);
    if(next==='edit' && byId.get(focusId)?.kind==='relation')draft.inspect(focusId);
  }
  function closeHelp(){
    setHelp(false);
    root.current.querySelector('[data-tool=help]')?.focus({preventScroll:true});
  }
  function shortcut(e){
    if(e.defaultPrevented || e.nativeEvent.isComposing || e.target.closest('input,textarea,select,[contenteditable],fieldset:disabled'))return;
    if(e.key==='Escape'){
      if(help)closeHelp();
      else if(!preview)cancel();
      e.preventDefault();return;
    }
    if(preview || e.altKey)return;
    canvas.current?.keyboard(e);
    if(e.defaultPrevented || e.ctrlKey || e.metaKey)return;
    if(e.key==='?'){setHelp(v=>!v);return;}
    if(readOnly)return;
    switch(e.key.toLowerCase()){
      case 'l':switchTool(moving?'create':'layout');break;
      case 'c':switchTool('create');break;
      case 'e':if(rels.length)switchTool('edit');break;
      case 'delete':if(op.step==='view')draft.remove(op.id);break;
      default:return;
    }
    e.preventDefault();
  }
  return <section ref={root} className={'graph-editor'+(full?' ge-full':'')} aria-label="图上编辑关系"
    data-unfinished-relation={draft.pending||undefined} onKeyDown={shortcut}>
    <header className="ge-heading">
      <h3>论证图</h3>
      {!!rels.length && <LectureLaunch lesson={{title,nodes,text,guide}} focusId={focusId} showMap/>}
      <div className="ge-tabs" role="group" aria-label="论证图视图">
        <Tool aria-pressed={!preview} onClick={()=>setPreview(false)}>编辑视图</Tool>
        <Tool aria-pressed={preview} onClick={()=>{reset();setPreview(true);setHelp(false);}}>指南标准图</Tool>
      </div>
      <i className="ge-divider"/>{button}
    </header>
    <div className="ge-edit" hidden={preview}>
      <div className="ge-toolbar" role="group" aria-label="图上关系工具">
        {readOnly?<span className="ge-quiet">只读</span>:<>
          {!moving && <>
            <Tool icon="new" shortLabel="连线" label="新建图上关系" title="新建图上关系 (C)"
              aria-pressed={tool==='create'} onClick={()=>switchTool('create')}/>
            <Tool icon="select" shortLabel="编辑" label="选择图中关系修改" title="选择图中关系修改 (E)" disabled={!rels.length}
              aria-pressed={tool==='edit'} onClick={()=>switchTool('edit')}/>
          </>}
          <Tool icon="move" shortLabel={moving?'返回':'布局'} label={moving?'返回连线':'调整布局'}
            title={moving?'返回连线':'调整布局 (L)'} aria-pressed={moving} onClick={()=>switchTool(moving?'create':'layout')}/>
          {moving && <Tool icon="align" shortLabel="吸附" label="吸附对齐" aria-pressed={snap} onClick={()=>setSnap(!snap)}/>}
        </>}
        {(readOnly || moving) && <Tool icon="reset" shortLabel="重置" label="重置布局" disabled={!nodes.length}
          onClick={()=>canvas.current?.reset()}/>}
        <Tool icon="help" label="图上操作说明" aria-expanded={help} onClick={()=>setHelp(!help)}/>
      </div>
      {!readOnly && <RelationControls draft={draft}>
        {moving?<span>拖动或按方向键移动节点</span>:<>
          {tool==='create' && nodes.length>=2 && <span>点选起点与终点</span>}
          {tool==='edit' && <span>选择关系节点</span>}
          {onOpenForm && !full && nodes.length>1 && <button type="button" className="ge-button ge-form" onClick={onOpenForm}>从列表连线</button>}
        </>}
      </RelationControls>}
      {help && <GraphHelp readOnly={readOnly} moving={moving} onClose={closeHelp}/>}
      {nodes.length ? <GraphCanvas ref={canvas} key={layoutKey} layoutKey={layoutKey} nodes={nodes} text={text} guide={guide} visible={!preview}
        selected={selected} editingId={op.id} focusId={focusId} moving={moving} snap={snap} disabled={readOnly}
        draft={draft} onPick={pick} onConnect={draft.connect}/> : <p className="ge-empty">先给原文片段标注命题标签，即可在图中建立关系。</p>}
    </div>
    {preview && <GuidePreview props={props} rels={rels} guide={guide}/>}
  </section>;
}

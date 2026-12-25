import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {isPropositionLabel} from './annotationRules';
import {RelationControls} from './RelationPanel';
import {findGraphNodes} from './graphEditorLayout';
import LectureLaunch from './LectureLaunch';
import GraphCanvas from './GraphCanvas';
import DiagramView,{useDiagramFigures} from './DiagramView';
import {GraphHelp,Tool,useGraphFullscreen} from './GraphTools';
import './graphEditor.css';

function GuidePreview({props,rels,guide}) {
  const figures=useDiagramFigures(props,rels,guide);
  const isolatedCount=useMemo(()=>{
    const connected=new Set(rels.flatMap(r=>[...r.sources,r.target]));
    return props.filter(p=>isPropositionLabel(p.label,guide) && !connected.has(p.id)).length;
  },[props,rels,guide]);
  const badge=isolatedCount>0 && <span className="ge-omitted" role="status">另有 {isolatedCount} 个未连线命题未画入</span>;
  const [page,setPage]=useState(0);
  const index=Math.min(page,figures.length-1);
  if(!figures.length)return <p className="ge-empty">建立关系后可查看规范图示。{badge}</p>;
  return <>
    <div className="ge-toolbar">
      <Tool icon="prev" label="上一幅论证图" disabled={!index} onClick={()=>setPage(index-1)}/>
      <span>论证图 {index+1} / {figures.length}</span>
      <Tool icon="next" label="下一幅论证图" disabled={index===figures.length-1} onClick={()=>setPage(index+1)}/>
      <i className="ge-divider"/><span className="ge-quiet">与定稿导出图示一致</span>
      {badge}
    </div>
    <DiagramView embedded figure={figures[index]} index={index}/>
  </>;
}

export default function GraphEditor({title,layoutKey,props,rels,text='',guide,draft,focusId,onOpenForm,reviewing=false,excerpt}) {
  const root=useRef(null),canvas=useRef(null);
  const {full,button,render}=useGraphFullscreen(root);
  const [preview,setPreview]=useState(false),[help,setHelp]=useState(false),[snap,setSnap]=useState(true);
  const [snippets,setSnippets]=useState(false);
  const {nodes,byId,op,tool,readOnly,reset,cancel,pick}=draft;
  // The list can start an operation while the editing canvas is hidden.
  if(preview && op.step!=='idle')setPreview(false);
  const [intent,setIntent]=useState(null);
  const choice=op.step==='choose' && intent?.op===op?draft.choices.find(item=>item.code===intent.code):null;
  const [search,setSearch]=useState(null),[branch,setBranch]=useState(null);
  const isolated=branch && branch===op.id && op.step==='view'?branch:null;
  if(branch && !isolated)setBranch(null);
  const results=useMemo(()=>findGraphNodes(nodes,text,search??''),[search,nodes,text]);
  const matches=useMemo(()=>new Set(results.map(n=>n.id)),[results]);
  const index=results.findIndex(n=>n.id===focusId);
  const moving=tool==='layout';
  function nextHit(delta){
    const pos=index<0?(delta<0?results.length-1:0):(index+delta+results.length)%results.length;
    if(results[pos])draft.locate(results[pos].id);
  }
  function hideSearch(){
    setSearch(null);
    requestAnimationFrame(()=>root.current?.querySelector('[data-tool=search]')?.focus({preventScroll:true}));
  }
  function toggleSearch(){
    if(search!=null)hideSearch();
    else {setBranch(null);setSearch('');setHelp(false);}
  }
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
    setHelp(false);setSearch(null);setBranch(null);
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
      if(search!=null)hideSearch();
      else if(help)closeHelp();
      else if(isolated)setBranch(null);
      else if(!preview)cancel();
      e.preventDefault();return;
    }
    if(preview || e.altKey)return;
    canvas.current?.keyboard(e);
    if(e.defaultPrevented || e.ctrlKey || e.metaKey)return;
    if(e.key==='/'){toggleSearch();e.preventDefault();return;}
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
  return render(<section ref={root} className={'graph-editor'+(full?' ge-full':'')} aria-label="图上编辑关系"
    data-unfinished-relation={draft.pending||undefined} onKeyDown={shortcut}>
    <header className="ge-heading">
      <h3>论证图</h3>
      {!!rels.length && <LectureLaunch lesson={{title,nodes,text,guide}} focusId={focusId} showMap/>}
      <div className="ge-tabs" role="group" aria-label="论证图视图">
        <Tool aria-pressed={!preview} onClick={()=>setPreview(false)}>编辑视图</Tool>
        <Tool aria-pressed={preview} title="规范图示预览（与定稿导出一致，仅含已连线命题）"
          onClick={()=>{reset();setPreview(true);setHelp(false);setSearch(null);}}>规范图示</Tool>
      </div>
      <i className="ge-divider"/>{button}
    </header>
    <div className="ge-edit" hidden={preview}>
      <div className="ge-toolbar" role="group" aria-label="图上关系工具">
        {search!=null?<div role="search" className="ge-search">
          <input type="search" aria-label="查找图中节点" placeholder="编号、原文或标签" autoFocus value={search}
            onChange={e=>setSearch(e.target.value)}
            onKeyDown={e=>{
              if(e.nativeEvent.isComposing)return;
              if(e.key==='Enter'){e.preventDefault();nextHit(e.shiftKey?-1:1);}
              if(e.key==='Escape'){e.preventDefault();hideSearch();}
            }}/>
          <span role="status">{search.trim() && (index+1)+' / '+results.length}</span>
          <Tool icon="prev" label="上一处匹配" disabled={!results.length} onClick={()=>nextHit(-1)}/>
          <Tool icon="next" label="下一处匹配" disabled={!results.length} onClick={()=>nextHit(1)}/>
          <Tool icon="close" label="关闭查找" onClick={hideSearch}/>
        </div>:<>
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
        {!!nodes.length && <Tool title="在命题节点中显示原文摘要" aria-pressed={snippets} onClick={()=>setSnippets(!snippets)}>摘要</Tool>}
        {!moving && !!nodes.length && <Tool icon="search" label="查找节点" title="查找节点 (/)" onClick={toggleSearch}/>}
        <Tool icon="help" label="图上操作说明" aria-expanded={help} onClick={()=>setHelp(!help)}/>
        </>}
      </div>
      {['idle','target','view'].includes(op.step) && excerpt}
      {!readOnly && <RelationControls draft={draft} preview={choice}
        onPreview={code=>setIntent(code?{op,code}:null)} traceControl={
        <Tool icon="fit" label={isolated?'退出聚焦':'只看这条推理'} aria-pressed={!!isolated}
          onClick={()=>setBranch(isolated?null:op.id)}>{isolated?'退出':'聚焦'}</Tool>}>
        {moving?<span>拖动或按方向键移动节点</span>:<>
          {tool==='create' && nodes.length>=2 && <span>点选起点与终点</span>}
          {tool==='edit' && <span>选择关系节点</span>}
          {onOpenForm && !full && nodes.length>1 && <button type="button" className="ge-button ge-form" onClick={onOpenForm}>从列表连线</button>}
        </>}
      </RelationControls>}
      {help && <GraphHelp readOnly={readOnly} moving={moving} onClose={closeHelp}/>}
      {nodes.length ? <GraphCanvas ref={canvas} key={layoutKey} layoutKey={layoutKey} nodes={nodes} text={text} guide={guide} visible={!preview}
        selected={selected} editingId={op.id} focusId={focusId} moving={moving} snap={snap} snippets={snippets} disabled={readOnly} reviewing={reviewing}
        draft={draft} choice={choice} matches={matches} isolated={isolated} onPick={pick} onConnect={draft.connect}/> : <p className="ge-empty">先给原文片段标注命题标签，即可在图中建立关系。</p>}
    </div>
    {preview && <GuidePreview props={props} rels={rels} guide={guide}/>}
  </section>);
}

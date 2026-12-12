import {relationBase} from './annotationRules.js';
import React,{useEffect,useMemo,useState} from 'react';
import {editGraphRelation,removeGraphRelation,graphEditorNodes} from './graphEditing';
import GraphCanvas from './GraphCanvas';
import './graphEditor.css';

const grouped=type=>type==='J'||type==='I';
const makeId=()=>globalThis.crypto?.randomUUID?.() || 'rel-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);

export default function GraphEditor({layoutKey,props,rels,text='',guide,onChange,readOnly=false}) {
  const [mode,setMode]=useState('create'),[editingId,setEditingId]=useState(null);
  const [type,setType]=useState('S'),[sources,setSources]=useState([]),[target,setTarget]=useState(null),[part,setPart]=useState('source');
  const [error,setError]=useState(''),[message,setMessage]=useState('');
  const nodes=useMemo(()=>graphEditorNodes(props,rels,guide),[props,rels,guide]);
  const byId=useMemo(()=>new Map(nodes.map(n=>[n.id,n])),[nodes]);
  const multi=grouped(relationBase(type,guide));
  function reset(which='create'){
    setMode(which);setEditingId(null);setSources([]);setTarget(null);setPart('source');setError('');setMessage('');
  }
  useEffect(()=>{
    if(editingId && !byId.has(editingId))reset();
  },[editingId,byId]);
  function edit(id){
    const r=byId.get(id);
    if(r?.kind!=='relation'){setError('请选择图中的关系节点 r。');return;}
    setMode('edit');setEditingId(r.id);setType(r.type);setSources([...r.sources]);setTarget(r.target);setPart('target');setError('');setMessage('');
  }
  function changeType(next){
    if(grouped(relationBase(next,guide))!==multi){setSources([]);setTarget(null);setPart('source');}
    setType(next);setError('');setMessage('');
  }
  function commit(nextSources=sources,nextTarget=target){
    if(readOnly || mode==='pick')return;
    const id=mode==='edit'?editingId:makeId();
    const result=editGraphRelation(props,rels,{id,type,sources:nextSources,target:multi?null:nextTarget},guide);
    if(result.error){setMessage('');setError(result.error);return;}
    onChange(result.rels);
    const number='r'+(result.rels.findIndex(r=>r.id===id)+1);
    const changed=mode==='edit';
    reset();setMessage(number+(changed?' 已修改。':' 已建立。'));
  }
  function remove(){
    if(readOnly || !editingId)return;
    const result=removeGraphRelation(props,rels,editingId,guide);
    if(result.error){setMessage('');setError(result.error);return;}
    onChange(result.rels);reset();setMessage('已移除关系。');
  }
  function pick(id){
    if(readOnly)return;
    setError('');setMessage('');
    if(mode==='pick'){edit(id);return;}
    if(multi){setSources(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);return;}
    if(part==='source'){setSources([id]);setPart('target');}else setTarget(id);
  }
  function connect(from,to){
    if(readOnly)return;
    setError('');setMessage('');
    if(mode==='pick'){setError('请先点选需要修改的关系节点。');return;}
    if(from===to){setError('拖动时请选择两个不同的节点。');return;}
    if(multi){setSources(prev=>[...new Set([...prev,from,to])]);return;}
    setSources([from]);setTarget(to);setPart('target');
    if(mode==='create')commit([from],to);
  }
  const names=ids=>ids.map(id=>byId.get(id)?.number || '已移除').join('、') || '未选';
  return <section className="graph-editor" aria-label="图上编辑关系">
    <h3>图上编辑关系</h3>
    {readOnly ? <p>已锁定，可查看关系节点。</p> : <div className="graph-editor-actions">
      <button type="button" className="button" aria-pressed={mode==='create'} onClick={()=>reset()}>新建图上关系</button>
      <button type="button" className="button" disabled={!rels.length} aria-pressed={mode!=='create'} onClick={()=>reset('pick')}>选择图中关系修改</button>
    </div>}
    {mode==='pick' ? <p>点选图中的关系节点 r，修改它的类型、成员或端点。</p> :
      !readOnly && <>
        <label>图上关系类型<select aria-label="图上关系类型" value={type} onChange={e=>changeType(e.target.value)}>
          {guide.relations.map(r=><option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></label>
        <p>{multi?'点击图节点逐个增减成员，也可拖动一次选两个成员。至少选两个后确认。':
          mode==='edit'?'选择要替换的起点或终点，再点图节点。也可从新起点拖向新终点，完成后保存。':'从起点拖向终点即可建立关系。也可分别点选起点、终点，再确认建立。键盘可用 Tab 定位图节点，用回车选择。'}</p>
        {!multi && <div className="graph-editor-actions"><button type="button" className="button" aria-pressed={part==='source'} onClick={()=>setPart('source')}>选起点 · {names(sources)}</button>
          <button type="button" className="button" aria-pressed={part==='target'} onClick={()=>setPart('target')}>选终点 · {names(target?[target]:[])}</button></div>}
        {multi && <p>已选成员　{names(sources)}</p>}
      </>}
    {nodes.length>0 && <p className="graph-editor-key">矩形 p 表示命题，圆角 r 表示关系。S、A、M 的箭头按起点到终点排列，J、I 通过无向线连接成员。</p>}
    {nodes.length ? <GraphCanvas key={layoutKey} layoutKey={layoutKey} nodes={nodes} text={text} selected={[...sources,...(target?[target]:[])]} editingId={editingId} disabled={readOnly} directed={!multi} onPick={pick} onConnect={connect}/>
      : <p>先给原文片段标注命题标签，即可在图中建立关系。</p>}
    {error && <p className="graph-editor-error" role="alert">{error}</p>}
    {message && <p className="graph-editor-message" role="status">{message}</p>}
    {!readOnly && mode!=='pick' && <div className="graph-editor-actions">
      <button type="button" className="button primary" disabled={!nodes.length} onClick={()=>commit()}>{mode==='edit'?'保存图上修改':'确认建立图上关系'}</button>
      {mode==='edit' && <><button type="button" className="button" onClick={remove}>移除选中的关系</button><span>正在修改 {names([editingId])}</span></>}
    </div>}
  </section>;
}

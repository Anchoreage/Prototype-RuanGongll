import React,{useState,useRef,useEffect} from 'react';
import {caseForAttempt,SUBTYPES,FLOW_STAGES,numbering,validateRelations,isPropositionLabel} from './data';
import Icon from './Icon';
import ArgumentGraph from './ArgumentGraph';
import GraphEditor from './GraphEditor';
import {editGraphRelation} from './graphEditing';
import {canonicalizeRelations,expressionFormatter,relationBase} from './annotationRules';
import {downloadJSON} from './downloadJSON.js';
import {makeId} from './makeId.js';
import Workflow from './Workflow';

function renderCaseText(caseText,props,active,selection,nums) {
  const draft=active?null:selection;
  const spans=draft?[...props,draft]:props;
  const boundaries=[...new Set([0,caseText.length,...spans.flatMap(p=>[p.start,p.end])])].sort((a,b)=>a-b);
  return boundaries.slice(0,-1).map((start,i)=>{
    const end=boundaries[i+1];
    const prop=props.find(p=>p.start<=start && p.end>=end);
    const pending=draft && draft.start<=start && draft.end>=end;
    const text=caseText.slice(start,end);
    if(!prop && !pending)return text;
    const classes=prop?'mark-'+prop.label.slice(0,2)+(prop.id===active?' selected':''):'';
    return <mark key={start} data-proposition-id={prop?.id} data-selection-preview={pending?'true':undefined}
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
  const options=[
    ...sorted.filter(p=>isPropositionLabel(p.label,guide)),
    ...rels.filter(r=>relationBase(r.type,guide)!=='I')
  ];
  const available=new Set(options.map(p=>p.id));
  const sources=draft.type===type?draft.sources.filter(x=>available.has(x)):[];
  const target=draft.type===type && available.has(draft.target)?draft.target:'';
  const describe=p=>nums[p.id]+' · '+(p.type?format(p.id):caseText.slice(p.start,p.end));

  function pickSource(id,checked) {
    let next=[id];
    if(grouped)next=checked?[...sources,id]:sources.filter(x=>x!==id);
    setDraft({type,sources:next,target:next.includes(target)?'':target});
  }

  return <div className="assistant-content">
    <label className="field-title">关系类型
      <select aria-label="关系类型" disabled={submitted} value={type}
        onChange={e=>setDraft({type:e.target.value,sources:[],target:''})}>
        {relations.map(r=><option key={r.code} value={r.code}>{r.name} · {r.code}</option>)}
      </select>
    </label>
    <p className="relation-hint">{relation.description}</p>
    <fieldset disabled={submitted}>
      <legend>{grouped?'选择至少两个成员':'选择一个起点'}</legend>
      <div className="endpoint-list">
        {options.map(p=><label key={p.id}>
          <input type={grouped?'checkbox':'radio'} name="source" checked={sources.includes(p.id)}
            onChange={e=>pickSource(p.id,e.target.checked)}/>
          <span>{describe(p)}</span>
        </label>)}
      </div>
    </fieldset>
    {!grouped && <label className="field-title">终点
      <select aria-label="终点" disabled={submitted} value={target}
        onChange={e=>setDraft({type,sources,target:e.target.value})}>
        <option value="">请选择终点</option>
        {options.filter(p=>!sources.includes(p.id)).map(p=>
          <option key={p.id} value={p.id}>{describe(p)}</option>)}
      </select>
    </label>}
    <button className="button primary full" disabled={submitted}
      onClick={()=>onSave({id:makeId(),type,sources,target:grouped?null:target})}>
      <Icon name="plus"/>建立关系
    </button>
    <div className="learning-tip">
      <strong><Icon name="info"/>结构提示</strong>
      <p>多个前提缺一不可时，先建立组合 J，再将组合节点作为匹配或支持的起点。反对关系也可指向已有支持关系。</p>
    </div>
  </div>;
}

export default function Workbench({workspace,onGuide,onSubmit,onRestart,notify}) {
  const {state,change,undo,redo,canUndo,canRedo}=workspace;
  const {props,rels,guide,submitted:locked,stage}=state;
  const {title,text:caseText}=caseForAttempt(state);
  const [selection,setSelection]=useState(null);
  const [active,setActive]=useState(null);
  const [label,setLabel]=useState('SF');
  const [subtype,setSubtype]=useState('GM-L');
  const [tab,setTab]=useState('proposition');
  const [error,setError]=useState('');
  const [draft,setDraft]=useState({type:'S',sources:[],target:''});
  const content=useRef(null);
  const dragged=useRef(false);
  const nums=numbering(props,rels);
  const sorted=[...props].sort((a,b)=>a.start-b.start);
  const format=expressionFormatter(props,rels,{stored:locked,guide});
  const structureError=locked?null:validateRelations(props,rels,{guide});
  const currentStage=FLOW_STAGES.find(s=>s.code===stage);
  const subtypes=guide.subtypes||SUBTYPES;
  const subtypeName=label==='GM'?'一般规范子类型':'个别规范子类型';

  function resetSelection() {
    setSelection(null);
    setActive(null);
    setError('');
    window.getSelection()?.removeAllRanges();
  }
  useEffect(()=>{
    if(active && !props.some(p=>p.id===active))resetSelection();
  },[props,active]);

  function switchTab(next) {
    setTab(next);
    setError('');
  }
  function selectProp(p) {
    setActive(p.id);
    setSelection({start:p.start,end:p.end});
    setLabel(p.label.startsWith('GM')?'GM':p.label.startsWith('SM')?'SM':p.label);
    setSubtype(p.label);
    switchTab('proposition');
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
  function chooseLabel(code) {
    setLabel(code);
    setSubtype(code==='GM' && subtypes.some(s=>s.code==='GM-L')?'GM-L':code);
  }
  function saveProp() {
    setError('');
    if(!selection){setError('请先在左侧原文中选择文字。');return;}
    if(locked)return;
    const collision=props.find(p=>p.id!==active && p.start<selection.end && p.end>selection.start);
    if(collision){
      setError('选区与 '+nums[collision.id]+' 重叠，请调整边界或编辑已有命题。');
      return;
    }
    const finalLabel=['GM','SM'].includes(label) && subtype.startsWith(label+'-')?subtype:label;
    const item={id:active||makeId(),...selection,label:finalLabel};
    const nextProps=[...props.filter(p=>p.id!==active),item].sort((a,b)=>a.start-b.start);
    const invalid=validateRelations(nextProps,rels,{guide});
    if(invalid){setError('请先调整已有关系。'+invalid);return;}
    change(s=>({...s,props:nextProps}));
    setActive(item.id);
    notify('要素已保存，编号按原文顺序更新。');
  }
  function clearEndpoints(type=draft.type) {
    setDraft({type,sources:[],target:''});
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
  function addRelation(candidate) {
    const result=editGraphRelation(props,rels,candidate,guide);
    if(result.error){setError(result.error);return;}
    change(s=>({...s,rels:result.rels}));
    clearEndpoints(candidate.type);
    notify('关系已创建，论证图已更新。');
  }
  function deleteRelation(id) {
    const nextRels=removeWithDependents(rels,id);
    const invalid=validateRelations(props,nextRels,{guide});
    if(invalid){setError(invalid);return;}
    change(s=>({...s,rels:nextRels}));
    clearEndpoints();
    notify('关系及其依赖已删除。');
  }
  function exportResult() {
    downloadJSON({
      ...state,
      rels:locked||structureError?rels:canonicalizeRelations(props,rels,guide),
      caseTitle:title,caseText,offsetEncoding:'UTF-16',numbering:nums
    },'法律论证标注结果.json');
  }

  return <>
    <div className="page-heading">
      <div><h1>{title}</h1><p>练习 01 · 从事实与规范出发，理解裁判理由</p></div>
      {stage!=='training' && <div className="row">
        <button className="button" onClick={onGuide}><Icon name="book"/>查看指南</button>
      </div>}
    </div>
    {structureError && <p className="error" role="alert">旧稿需复核。{structureError} 请修改关系后再提交。</p>}
    <Workflow workspace={workspace} onGuide={onGuide} onSubmit={onSubmit} resetSelection={resetSelection} notify={notify}/>
    {workspace.restored && stage!=='training' && <div className="resume-note">
      <span>已恢复上次保存的练习，当前为“{currentStage?.name}”阶段。</span>
      <button className="text-button" onClick={onRestart}>从训练开始新练习<Icon name="arrow"/></button>
    </div>}
    {stage!=='training' && <>
      <div className="exercise-toolbar">
        <div>
          <span className="status-dot"/>
          {state.mode==='trial'?'独立试标 · 结果单独保留':'正式标注 · 提交后显示标准答案'}{locked?' · 已锁定':''}
        </div>
        <div className="row">
          <button className="text-button" onClick={onRestart}>开始新的独立练习</button>
          <button className="text-button" onClick={exportResult}><Icon name="download"/>导出标注</button>
        </div>
      </div>
      <div className="workbench">
        <section className="panel case-panel">
          <div className="panel-heading">
            <h2>裁判理由</h2><span>选中文字以创建要素</span>
            <div className="row">
              <button className="icon-button" aria-label="撤销" title="撤销" disabled={!canUndo||locked} onClick={undo}>
                <Icon name="undo"/>
              </button>
              <button className="icon-button" aria-label="重做" title="重做" disabled={!canRedo||locked} onClick={redo}>
                <Icon name="redo"/>
              </button>
            </div>
          </div>
          <div ref={content} className="case-content" onMouseUp={pickText} onKeyUp={pickText} onClick={clickText}>
            {renderCaseText(caseText,sorted,active,selection,nums)}
          </div>
          <div className="case-footnote">课程指南标注示例 · 字符范围使用原文索引</div>
          <div className="selection-info">
            <Icon name="info"/>
            {selection?`已选择 ${selection.end-selection.start} 字 · 范围 [${selection.start}, ${selection.end})`:
              '拖选一句或一段文字，保留完整判断。'}
          </div>
        </section>

        <section className="panel proposition-panel">
          <div className="panel-heading">
            <h2>要素列表 <span className="count">{props.length}</span></h2>
            <button className="text-button" disabled={locked} onClick={newProp}><Icon name="plus"/>新建</button>
          </div>
          <div className="proposition-list">
            {sorted.map(p=><article key={p.id} className={'proposition '+(active===p.id?'active':'')}>
              <button className="prop-main" onClick={()=>selectProp(p)}>
                <span className={'prop-number type-'+p.label.slice(0,2)}>{nums[p.id]}</span>
                <div>
                  <span className={'tag type-'+p.label.slice(0,2)}>{p.label}</span>
                  <span className="tag-name">{guide.tags.find(x=>p.label.startsWith(x.code))?.name}</span>
                  <p>{caseText.slice(p.start,p.end)}</p>
                </div>
              </button>
              <button className="icon-button delete" aria-label={'删除命题 '+nums[p.id]}
                disabled={locked} onClick={()=>deleteProp(p)}><Icon name="trash" size={14}/></button>
            </article>)}
            {!sorted.length && <div className="empty">
              <span>你的第一个命题</span><p>选中原文、判断类型，再保存。</p>
            </div>}
          </div>
        </section>

        <section className="panel assistant-panel">
          <div className="panel-heading"><h2>学习助手</h2><Icon name="book"/></div>
          <div className="tabs" role="group" aria-label="学习助手模式">
            <button className={tab==='proposition'?'active':''} aria-pressed={tab==='proposition'}
              onClick={()=>switchTab('proposition')}>命题标注</button>
            <button className={tab==='relation'?'active':''} aria-pressed={tab==='relation'}
              onClick={()=>switchTab('relation')}>关系构建</button>
          </div>
          {tab==='proposition'?<div className="assistant-content">
            <div className="field-title">{active?'编辑 '+nums[active]:'命题内容'}</div>
            <div className="selected-text">{selection?caseText.slice(selection.start,selection.end):'在左侧裁判理由中选择文字…'}</div>
            <fieldset disabled={locked}>
              <legend>标签选择</legend>
              {guide.tags.map(t=><label className="radio-option" key={t.code}>
                <input type="radio" name="tag" checked={label===t.code} onChange={()=>chooseLabel(t.code)}/>
                <div><strong>{t.name} <small>({t.code})</small></strong><p>{t.description}</p></div>
              </label>)}
            </fieldset>
            {['GM','SM'].includes(label) && <label className="field-title">{subtypeName}
              <select aria-label={subtypeName} disabled={locked} value={subtype} onChange={e=>setSubtype(e.target.value)}>
                {label==='SM'?<option value="SM">个别规范判断（SM）</option>:<option value="GM">一般规范判断（GM）</option>}
                {subtypes.filter(s=>s.code.startsWith(label)).map(s=>
                  <option key={s.code} value={s.code}>{s.name} · {s.code}</option>)}
              </select>
            </label>}
            <button className="button primary full" disabled={locked} onClick={saveProp}>
              <Icon name="check"/>保存要素
            </button>
            <div className="learning-tip">
              <strong><Icon name="info"/>判断提示</strong>
              <p>先问“描述了什么事实”，再问“作出了什么法律评价”。合同关系的认定属于 SM；“应当”常提示规范判断。</p>
            </div>
          </div>:<RelationFields state={state} sorted={sorted} nums={nums} caseText={caseText} format={format}
            draft={draft} setDraft={next=>{setDraft(next);setError('');}} onSave={addRelation}/>}
          {error && <p className="error" role="alert">{error}</p>}
          {locked && <p className="muted assistant-content">已提交的练习保留原始结果。新建练习后可重新标注。</p>}
        </section>

        <section className="panel graph-panel">
          <div className="panel-heading">
            <h2>论证图示</h2>
            <button className="text-button" onClick={()=>switchTab('relation')}><Icon name="plus"/>建立关系</button>
          </div>
          <ArgumentGraph props={props} rels={rels} selected={active} onSelect={selectProp}/>
          <div className="relation-list">
            {rels.map(r=><div key={r.id}>
              <span>{nums[r.id]}</span><code>{format(r.id)}</code>
              <button className="icon-button" aria-label={'删除关系 '+nums[r.id]} disabled={locked}
                onClick={()=>deleteRelation(r.id)}><Icon name="trash" size={14}/></button>
            </div>)}
          </div>
        </section>
      </div>
      <GraphEditor title={title} props={props} rels={rels} text={caseText} guide={guide}
        readOnly={locked} onChange={next=>change(s=>({...s,rels:next}))}/>
    </>}
  </>;
}

import {relationBase} from './annotationRules.js';
import React, {useMemo, useState} from 'react';
import {expression, isPropositionLabel, numbering, validateRelations} from './data';
import {editGraphRelation,removeGraphRelation} from './graphEditing';
import {buildGraphFigures} from './caseGraph';
import {AdjustableWorkspace,MarkedText} from './MarkedText';
import ArgumentRoles from './ArgumentRoles.jsx';
import DiagramView from './DiagramView';
import GraphEditor from './GraphEditor';
import CaseComparison from './CaseComparison';

export function versionFromSpans(spans,saved) {
  return {
    props:spans.map(({start,end})=>saved?.props?.find(p=>p.start===start && p.end===end) || {id:'unit-'+start+'-'+end,start,end,label:''}),
    rels:saved?.rels || []
  };
}

function Figures({props,rels,guide}) {
  const figures=useMemo(()=>buildGraphFigures(props,rels,guide),[props,rels,guide]);
  return figures.length ? <div className="case-figures">{figures.map((f,i)=><DiagramView key={i} index={i} figure={f}/>)}</div> : null;
}

export function VersionView({version,text,guide}) {
  if(!version) return <p>尚无提交。</p>;
  const {props,rels}=version;
  return <div className="case-version"><ol>{props.map(p=><li key={p.id}><strong>{p.label}</strong>　{text.slice(p.start,p.end)}</li>)}</ol>
    {rels.length ? <ul>{rels.map(r=><li key={r.id}><code>{expression(r.id,props,rels,{stored:true,guide:guide||version.guide})}</code></li>)}</ul>:<p className="case-hint">此版本含 0 条论证关系。</p>}
    {!!rels.length && <ArgumentRoles version={version} guide={guide||version.guide}/>}
  </div>;
}

function RelationForm({guide,version,onChange}) {
  const {props,rels}=version;
  const [type,setType]=useState('S');
  const [members,setMembers]=useState([]);
  const [first,setFirst]=useState('');
  const [target,setTarget]=useState('');
  const [error,setError]=useState('');
  const nums=numbering(props,rels);
  const base=relationBase(type,guide);
  const unordered=['J','I'].includes(base);
  const validElements=props.filter(p=>isPropositionLabel(p.label,guide));
  const nodes=base==='I'?validElements:[...validElements,...rels];
  function add() {
    const candidate={id:globalThis.crypto?.randomUUID?.() || 'rel-'+Date.now()+'-'+Math.random().toString(36).slice(2),type,sources:unordered?members:[first],target:unordered?null:target};
    const result=editGraphRelation(props,rels,candidate,guide);
    if(result.error){setError(result.error);return;}
    onChange(result.rels);setError('');setMembers([]);setFirst('');setTarget('');
  }
  function remove(id) {
    const result=removeGraphRelation(props,rels,id,guide);
    if(result.error){setError(result.error);return;}
    setError('');setMembers([]);setFirst('');setTarget('');onChange(result.rels);
  }
  function nodeName(n) {return n.type ? nums[n.id]+' · '+expression(n.id,props,rels,{guide}) : nums[n.id]+' · '+n.label;}
  return <div><h3>论证关系</h3>
    <div className="case-people"><label>关系类型<select aria-label="关系类型" value={type} onChange={e=>{setType(e.target.value);setError('');setMembers([]);setFirst('');setTarget('');}}>
      {guide.relations.map(r=><option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></label>
      {unordered ? <fieldset className="case-checks"><legend>成员（至少两个）</legend>{nodes.map(n=><label key={n.id}><input type="checkbox" checked={members.includes(n.id)} onChange={e=>setMembers(e.target.checked?[...members,n.id]:members.filter(id=>id!==n.id))}/>{nodeName(n)}</label>)}</fieldset>
      : <>{[[first,setFirst,'起点'],[target,setTarget,'终点']].map(([value,set,label])=><label key={label}>{label}<select aria-label={label} value={value} onChange={e=>set(e.target.value)}>
        <option value="">选择端点</option>{nodes.map(n=><option key={n.id} value={n.id}>{nodeName(n)}</option>)}</select></label>)}</>}
    </div>
    <button className="button" type="button" onClick={add}>加入关系</button>
    {error && <p className="case-error" role="alert">{error}</p>}
    <ul className="case-list">{rels.map(r=><li key={r.id}><code>{nums[r.id]} · {expression(r.id,props,rels,{guide})}</code><button type="button" className="case-link" onClick={()=>remove(r.id)}>移除关系</button></li>)}</ul>
  </div>;
}

export function VersionEditor({item,actorId,version,setVersion,elementsOnly=false,labelsLocked=false}) {
  const {guide}=item;
  const [labelError,setLabelError]=useState('');
  function label(id,value) {
    const props=version.props.map(p=>p.id===id?{...p,label:value}:p);
    const problem=validateRelations(props,version.rels,{guide:item.guide});
    if(problem){
      setLabelError(problem+' 请先移除依赖此标签的关系。');
      return;
    }
    setLabelError('');
    setVersion({...version,props});
  }
  return <>
    {labelError && <p className="case-error" role="alert">{labelError}</p>}
    <AdjustableWorkspace
      original={<MarkedText text={item.text} spans={version.props}/>}
      annotations={<><h3>要素与标签</h3>
    <div className="case-unit-list">{version.props.map((p,i)=><div className="case-unit" key={p.id}>
      <span><b>p{i+1}</b>　{item.text.slice(p.start,p.end)}</span>
      <label><span className="case-sr">{'p'+(i+1)+' 标签'}</span><select disabled={labelsLocked} value={p.label} onChange={e=>label(p.id,e.target.value)} aria-label={'p'+(i+1)+' 标签'}>
        <option value="">选择标签</option>{[...guide.tags,...(guide.subtypes||[])].map(t=><option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}
      </select></label></div>)}</div>
      {!elementsOnly && <RelationForm guide={guide} version={version} onChange={rels=>setVersion({...version,rels})}/>}
      </>}
      graph={elementsOnly?null:<GraphEditor {...version} text={item.text} guide={guide}
        layoutKey={actorId && item.id ? item.id+':'+actorId+':'+(item.round||1) : null}
        onChange={rels=>{setLabelError('');setVersion({...version,rels});}}/>}/>
    {!elementsOnly && !!version.rels.length && <>
      <ArgumentRoles version={version} guide={guide}/>
      <Figures props={version.props} rels={version.rels} guide={guide}/>
    </>}
  </>;
}

function Annotation({item,user,act,busy,draftRef}) {
  const previous=item.annotations?.[user.id];
  const [version,setVersion]=useState(()=>versionFromSpans(item.unified,previous||item.elements?.[user.id]));
  React.useImperativeHandle(draftRef,()=>version,[version]);
  const [error,setError]=useState('');
  function submit(final) {
    setError('');
    if(final && version.props.some(p=>!p.label)){setError('请先为每一个统一片段选择标签。');return;}
    const props=version.props.filter(p=>p.label);
    const problem=validateRelations(props,version.rels,{guide:item.guide});
    if(problem){setError(problem);return;}
    act('annotations',{props,rels:version.rels,submit:final});
  }
  if(previous?.submitted) return <section className="panel case-box"><h2>你的标注已提交</h2><VersionView guide={item.guide} version={previous} text={item.text}/></section>;
  return <section className="panel case-box"><h2>独立标注</h2>
    {previous?.feedback && <p className="case-warning">裁定者反馈　{previous.feedback}</p>}
    <p>{item.elementDecision?'要素已复核并锁定，请在本人稿上建立关系。':'旧版案件可同时编辑标签和关系。'}先标支持，再辨别组合、匹配、同一和反对。</p>
    <VersionEditor item={item} actorId={user.id} version={version} setVersion={setVersion} labelsLocked={!!item.elementDecision}/>
    {error && <p role="alert" className="case-error">{error}</p>}
    <div className="case-actions"><button className="button" disabled={busy} onClick={()=>submit(false)}>保存标注草稿</button><button className="button primary" disabled={busy} onClick={()=>submit(true)}>提交独立标注</button></div>
  </section>;
}

function Adjudicate({item,user,act,busy}) {
  const [expertOpinion,setExpertOpinion]=useState('');
  const [targets,setTargets]=useState([]);
  const [source,setSource]=useState('');
  const [version,setVersion]=useState(()=>versionFromSpans(item.unified));
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  function submit() {
    if(!reason.trim()){setError('请填写裁定理由。');return;}
    if(!source){setError('请选择一个标注版本或重新标注。');return;}
    if(source==='custom'){
      if(version.props.some(p=>!p.label)){setError('重标版本须为每个片段赋予标签。');return;}
      const problem=validateRelations(version.props,version.rels,{guide:item.guide});
      if(problem){setError(problem);return;}
    }
    setError('');
    act('finalize',{...(source==='custom'?version:{sourceUserId:source}),reason,expertOpinion});
  }
  return <section className="panel case-box"><h2>第三人裁定</h2><p>对照原文复核独立版本的标签、关系成员、方向及嵌套。提交后该案件的结果将锁定。</p>
    <details><summary>查看完整裁判理由</summary><p className="case-original">{item.text}</p></details>
    <div className="case-columns">{item.annotatorIds.map((id,i)=><div className="case-subpanel" key={id}>
      <h3>标注员 {String.fromCharCode(65+i)}</h3><VersionView guide={item.guide} version={item.annotations[id]} text={item.text}/>
      <label className="teaching-confirm"><input type="checkbox" checked={targets.includes(id)}
        onChange={e=>setTargets(e.target.checked?[...targets,id]:targets.filter(x=>x!==id))}/>退回标注员 {String.fromCharCode(65+i)} 的关系稿</label>
      <details><summary>核对版本 {String.fromCharCode(65+i)} 的论证图</summary><Figures guide={item.guide} props={item.annotations[id].props} rels={item.annotations[id].rels}/></details>
      <div className="case-actions"><button className={'button'+(source===id?' primary':'')} onClick={()=>{setSource(id);setError('');}}>采用版本 {String.fromCharCode(65+i)}</button>
      <button className="case-link" onClick={()=>{setVersion(versionFromSpans(item.unified,item.annotations[id]));setSource('custom');setError('');}}>以此版本重标</button></div>
    </div>)}</div>
    {item.annotatorIds.slice(1).map((id,i)=><details key={id}><summary>对照版本 A 和 {String.fromCharCode(66+i)}</summary>
      <CaseComparison guide={item.guide} text={item.text} reference={item.annotations[item.annotatorIds[0]]} submitted={item.annotations[id]}
        title="独立提交对照" referenceTitle="版本 A" submittedTitle={'版本 '+String.fromCharCode(66+i)}/>
    </details>)}
    <button type="button" className="button" onClick={()=>{setSource('custom');setVersion(versionFromSpans(item.unified));setError('');}}>从空白版本重标</button>
    {source==='custom' && <VersionEditor item={item} actorId={user.id} version={version} setVersion={setVersion}/>}
    <label>裁定理由<textarea aria-label="裁定理由" rows="3" value={reason} onChange={e=>setReason(e.target.value)}/></label>
    {targets.length>0 ? <>
      <p>退回意见将发送给勾选的标注员。其余版本保持锁定。</p>
      <button className="button" disabled={busy||!reason.trim()} onClick={()=>act('return-annotations',{targets,reason})}>退回关系并反馈</button>
    </> : <label>专家复核意见（选填，随定稿导出）<textarea rows="2" maxLength={5000} value={expertOpinion} onChange={e=>setExpertOpinion(e.target.value)}/></label>}
    {error && <p className="case-error" role="alert">{error}</p>}
    <button className="button primary" disabled={busy||targets.length>0||!source||!reason.trim()} onClick={submit}>确认定稿并锁定</button>
  </section>;
}

export default function CaseAnnotation({item,user,act,busy,draftRef}) {
  if(item.stage==='annotate' && item.annotatorIds.includes(user.id)) return <Annotation item={item} user={user} act={act} busy={busy} draftRef={draftRef}/>;
  if(item.stage==='review' && (item.reviewerId===user.id || item.reviewerIds?.includes(user.id))) return <Adjudicate user={user} item={item} act={act} busy={busy}/>;
  return <section className="panel case-box"><h2>{item.stage==='review'?'等待裁定者定稿':'等待标注员独立提交'}</h2><p>完成当前阶段后，刷新案件可查看下一步。</p>
    {item.annotations?.[user.id]?.submitted && <VersionView guide={item.guide} text={item.text} version={item.annotations[user.id]}/>}
  </section>;
}
export {Figures};

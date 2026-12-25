import {EditHistory,useEditHistory} from './EditHistory';
import {ReleaseResult,ReleaseScope,releaseLabel} from './PublicationControls';
import TeachingTrial from './TeachingTrial';
import {PublishedGraph} from './Assignment';
import {expressionFormatter,numbering} from './annotationRules';
import {rehearsalIssue} from './rehearsal';
import {useAnnotationKeys} from './useAnnotationKeys';
import {useUnsavedChanges} from './SharedUI';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {caseRequest} from './CaseApi';
import {resultLabel} from './casePurpose';
import {SpanEditor} from './CaseCut';
import {VersionEditor} from './VersionEditor';

function SourceNotes({c}) {
  const proof=c.provenance || {};
  const url=proof.url || c.sourceUrl;
  const linksToSource=typeof url==='string' && /^https?:\/\//.test(url);
  return <>
    <div><h3>原文来源</h3><p>{c.source}</p>
      {c.sourceResult && <p>来源定稿 · {resultLabel(c.sourceResult)}</p>}
      {proof.kind && <p>{proof.kind} · {proof.locator}</p>}
      {linksToSource && <a href={url} target="_blank" rel="noreferrer">打开来源文献</a>}
      {c.approach && <p>{c.approach}</p>}</div>
    {Object.keys(c.metadata||{}).length>0 && <details><summary>文书信息</summary><dl className="case-meta">{Object.entries(c.metadata).map(([k,v])=><React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl></details>}
  </>;
}

function ReasonFields({candidate,version,edits,onEdit}) {
  const {props,rels}=version;
  const {text,guide}=candidate;
  const numbers=useMemo(()=>numbering(props,rels),[props,rels]);
  const format=useMemo(()=>expressionFormatter(props,rels,{guide}),[props,rels,guide]);
  function field(node,description,original='') {
    const {id}=node;
    return <label key={id}>
      <span><b>{numbers[id]}</b>　{description}</span>
      <textarea rows={2} maxLength={1000} aria-label={numbers[id]+' 教学解析'} placeholder="填写讲评提示（选填）"
        value={edits[id]??original} onChange={e=>onEdit(id,e.target.value,original)}/>
    </label>;
  }
  return <div className="teach-reason-fields">
    {props.length?<h3>要素解析</h3>:<p>切割原文后即可填写要素解析。</p>}
    {props.map(p=>field(p,(p.label||'未分类')+' · '+text.slice(p.start,p.end),candidate.elementReasons?.[p.id]))}
    {!!rels.length && <h3>关系解析</h3>}
    {rels.map(r=>field(r,format(r.id),candidate.relationReasons?.[r.id]))}
  </div>;
}

function History({path,versions,token,report}) {
  const [historical,setHistorical]=useState(null);
  const [busy,setBusy]=useState(false);
  async function show(id) {
    setBusy(true);
    try{const result=await caseRequest(path+'/versions/'+encodeURIComponent(id),token);setHistorical(result.version);}
    catch(e){report(e);}
    finally{setBusy(false);}
  }
  if(!versions?.length)return null;
  return <section className="panel case-box"><h2>已发布版本</h2><ul className="case-list">{versions.map(v=><li key={v.id}>
    <span>版本 {v.version} · {v.title} · {releaseLabel(v)} · {v.teacherName} · {new Date(v.publishedAt).toLocaleString('zh-CN')}</span>
    <button className="button" disabled={busy} onClick={()=>show(v.id)}>查看版本 {v.version}</button></li>)}</ul>
    {historical && <div className="case-subpanel"><div className="case-bar"><h3>版本 {historical.version} 快照</h3><button className="case-link" onClick={()=>setHistorical(null)}>收起快照</button></div>
      <p>{historical.title} · 指南 {historical.guide.version}</p>
      {historical.sourceResult && <p>来源定稿 · {resultLabel(historical.sourceResult)}</p>}
      {historical.instructions && <p>{historical.instructions}</p>}
      <PublishedGraph lesson={historical}/>
    </div>}
  </section>;
}

export default function TeacherCandidate({actorId,id,token,onBack,onExit,onAssign}) {
  const path='/teaching/candidates/'+encodeURIComponent(id);
  const [trial,setTrial]=useState(null);
  const [candidate,setCandidate]=useState(null);
  const [title,setTitle]=useState('');
  const [instructions,setInstructions]=useState('');
  const [edits,setEdits]=useState({});
  const [showReasons,setShowReasons]=useState(false);
  const [phase,setPhase]=useState('cut');
  const [inspect,setInspect]=useState('');
  const [access,setAccess]=useState('assigned');
  const [approved,setApproved]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const history=useEditHistory(()=>({props:[],rels:[]}),busy||!!trial,changed);
  const version=history.value;
  const dirty=!!candidate && (history.dirty || Object.keys(edits).length>0 || title.trim()!==candidate.title || instructions.trim()!==(candidate.instructions || ''));
  const published=candidate?.status==='published' && !dirty;
  const publication=useRef(null),editor=useRef(null),cutView=useRef(null);
  useEffect(()=>{
    if(!published || !message)return;
    publication.current.focus({preventScroll:true});
    publication.current.scrollIntoView({block:'center'});
  },[published,message]);
  const pending=useRef(false);
  const allowBack=useUnsavedChanges(dirty,'教学候选还有未保存的修改，确认放弃并离开吗？',busy?'正在保存教学候选，请稍后再离开。':null);
  function report(e){if(e.status===401)onExit();else setError(e.message);}
  function synchronize(c,snapshot){
    if(snapshot)history.confirm(snapshot);
    else history.reset({props:c.props,rels:c.rels});
    setAccess('assigned');setCandidate(c);setEdits({});
    setTitle(c.title);setInstructions(c.instructions || '');setApproved(false);
  }
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest(path,token,'GET',undefined,ctrl.signal).then(({candidate:c})=>synchronize(c)).catch(e=>{if(!ctrl.signal.aborted)report(e);});
    return ()=>ctrl.abort();
  },[id,token]);
  function changed(){setApproved(false);setError('');setMessage('');}
  function editReason(id,value,original){
    changed();
    const next={...edits,[id]:value};
    if(value===original)delete next[id];
    setEdits(next);
  }
  function reasons(nodes,saved){
    const entries=nodes.map(({id})=>[id,edits[id]??saved?.[id]]);
    return Object.fromEntries(entries.filter(([,value])=>value?.trim()));
  }
  async function update(action) {
    if(pending.current || (action==='publish' && editor.current?.ready()===false))return;
    pending.current=true;setBusy(true);setMessage('');setError('');
    try{
      const data=action==='save'?{title:title.trim(),instructions:instructions.trim(),...version,
        elementReasons:reasons(version.props,candidate.elementReasons),
        relationReasons:reasons(version.rels,candidate.relationReasons)}:{confirmed:approved,access};
      const result=await caseRequest(path+'/'+action,token,'POST',{...data,revision:candidate.revision});
      synchronize(result.candidate,action==='save'?version:null);
      setMessage(action==='save'?'已保存候选校正。':'已确认发布标准版本 '+result.standard.version+'。');
    }catch(e){report(e);}
    finally{pending.current=false;setBusy(false);}
  }
  useAnnotationKeys({onSave:candidate&&!trial?()=>{if(dirty && title.trim() && !busy)update('save');}:null});
  if(trial)return <TeachingTrial material={trial} onBack={()=>setTrial(null)}/>;
  function preview(){
    if(editor.current?.ready()===false)return;
    const snapshot={title,instructions,guide:candidate.guide,text:candidate.text,final:version,
      elementReasons:reasons(version.props,candidate.elementReasons),
      relationReasons:reasons(version.rels,candidate.relationReasons)};
    const issue=rehearsalIssue(snapshot);
    if(issue){setError(issue);return;}
    setError('');setTrial(snapshot);
  }
  return <div className="case-detail">
    <div className="case-bar"><button className="button" onClick={()=>{if(allowBack())onBack();}} disabled={busy}>{dirty?'放弃本次编辑并返回候选列表':'返回候选列表'}</button>
      {candidate && <button className="button" disabled={busy} onClick={preview}>以学生视角试做</button>}
      {!published && <span className="teach-save-status" role="status">{message}</span>}
    </div>
    {error && <p role="alert" className="case-error">{error}</p>}
    {candidate ? <>
      <section className="panel case-box"><h2>核校教学候选</h2><p>{candidate.type} · 指南 {candidate.guide.version} · {candidate.latestVersion?'最新版本 '+candidate.latestVersion:'待首次发布'}</p>
        <SourceNotes c={candidate}/>
        <fieldset disabled={busy} className="teaching-lock"><div className="teaching-editor">
          <label>候选标题<input aria-label="候选标题" value={title} maxLength={500} onChange={e=>{changed();setTitle(e.target.value);}}/></label>
          <label>作业说明<textarea aria-label="作业说明" rows={2} value={instructions} maxLength={5000} onChange={e=>{changed();setInstructions(e.target.value);}}/></label>
          <div className="case-bar candidate-tools">
            <div className="teach-switch" role="group" aria-label="校正内容">
              <button type="button" aria-pressed={phase==='cut'} onClick={()=>{setInspect('');setPhase('cut');}}>校正切割</button>
              <button type="button" aria-pressed={phase==='annotate'} onClick={()=>setPhase('annotate')}>校正标签与关系</button>
            </div>
            <EditHistory history={history}/>
          </div>
          {phase==='cut' ? <SpanEditor text={candidate.text} version={version} guide={candidate.guide} onChange={history.change} allowAutoSplit={true}
            onInspect={id=>{setInspect(id);setPhase('annotate');}} cutView={cutView}
            onAnnotate={()=>{setInspect('');setPhase('annotate');}}/>
            : <VersionEditor ref={editor} actorId={actorId} item={candidate} version={version} initialRelationId={inspect} setVersion={history.change} busy={busy}/>}
          <details className="teach-reasons" open={showReasons} onToggle={e=>setShowReasons(e.currentTarget.open)}>
            <summary>教学解析 / 讲评提示</summary>
            <p className="case-hint">学生提交后可在逐项反馈中查看解析。每条最多 1000 字，随候选校正一起保存。</p>
            {showReasons && <ReasonFields candidate={candidate} version={version} edits={edits} onEdit={editReason}/>}
          </details>
          <div className="case-actions"><button className="button" disabled={!dirty||!title.trim()} onClick={()=>update('save')} aria-keyshortcuts="Control+s Meta+s" title="保存草稿 (Ctrl / ⌘ + S)">保存候选校正</button></div>
        </div></fieldset>
      </section>
      {published ? <section className="panel case-box" ref={publication} tabIndex={-1} aria-label="发布结果">
        <h2>发布结果</h2>
        <ReleaseResult standard={candidate.versions.at(-1)} onAssign={onAssign}>
          <button className="button" onClick={onBack}>返回候选列表</button>
        </ReleaseResult>
      </section> : <section className="panel case-box"><h2>逐案确认发布</h2>
        <ReleaseScope value={access} disabled={busy||dirty} onChange={v=>{setAccess(v);setApproved(false);}}/>
        <label className="teaching-confirm"><input type="checkbox" disabled={busy||dirty} checked={approved} onChange={e=>setApproved(e.target.checked)}/>我已核校此案并确认发布此版本。</label>
        <div className="case-actions"><button className="button primary" disabled={busy||dirty||!approved} onClick={()=>update('publish')}>发布当前标准版本</button></div>
        {dirty && <p className="case-hint">请先保存本次校正。</p>}
      </section>}
      <History path={path} versions={candidate.versions} token={token} report={report}/>
    </> : !error && <p role="status">正在读取候选…</p>}
  </div>;
}

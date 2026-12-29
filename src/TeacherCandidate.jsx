import {useEditHistory} from './EditHistory';
import {ReleaseResult,ReleaseScope,releaseLabel} from './PublicationControls';
import TeachingTrial from './TeachingTrial';
import {PublishedGraph} from './Assignment';
import {expressionFormatter,numbering} from './annotationRules';
import {rehearsalIssue} from './rehearsal';
import {Drawer,useUnsavedChanges} from './SharedUI';
import Dialog from './Dialog';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {caseRequest} from './CaseApi';
import {resultLabel} from './casePurpose';
import AnnotationEditor from './AnnotationEditor';
import ArgumentRoles from './ArgumentRoles.jsx';
import LectureLaunch from './LectureLaunch';
import {CutOptions,StudioMenu} from './StudioToolbar';
import {ToolIcon} from './StudioTools';
import './candidate.css';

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
  return <section className="case-detail"><ul className="case-list">{versions.map(v=><li key={v.id}>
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
  const [lecture,setLecture]=useState(null);
  const [candidate,setCandidate]=useState(null);
  const [title,setTitle]=useState('');
  const [instructions,setInstructions]=useState('');
  const [edits,setEdits]=useState({});
  const [showReasons,setShowReasons]=useState(false);
  const [panel,setPanel]=useState(null);
  const [access,setAccess]=useState('assigned');
  const [approved,setApproved]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const history=useEditHistory(()=>({props:[],rels:[]}),busy||!!trial,changed,{shortcuts:false});
  const version=history.value;
  const dirty=!!candidate && (history.dirty || Object.keys(edits).length>0 || title.trim()!==candidate.title || instructions.trim()!==(candidate.instructions || ''));
  const published=candidate?.status==='published' && !dirty;
  const editor=useRef(null);
  const canSave=dirty && !!title.trim() && !busy;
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
  useEffect(()=>{
    if(!message)return;
    const timer=setTimeout(()=>setMessage(''),2400);
    return ()=>clearTimeout(timer);
  },[message]);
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
    if(pending.current || busy)return;
    if(action==='save' && !canSave)return;
    if(action==='publish' && (dirty || published || !approved || !editor.current.ready()))return;
    pending.current=true;setBusy(true);setMessage('');setError('');
    try{
      const data=action==='save'?{title:title.trim(),instructions:instructions.trim(),...version,
        elementReasons:reasons(version.props,candidate.elementReasons),
        relationReasons:reasons(version.rels,candidate.relationReasons)}:{confirmed:approved,access};
      const result=await caseRequest(path+'/'+action,token,'POST',{...data,revision:candidate.revision});
      synchronize(result.candidate,action==='save'?version:null);
      if(action==='save'){setPanel(null);setMessage('已保存候选校正。');}
    }catch(e){report(e);}
    finally{pending.current=false;setBusy(false);}
  }
  function save(){update('save');}
  function close(){
    if(busy)return;
    setPanel(null);
    setApproved(false);
  }
  function back(){if(allowBack())onBack();}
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
  if(!candidate)return <div className="case-detail">
    <div className="case-bar"><button className="button" onClick={back}>返回候选列表</button></div>
    {error?<p role="alert" className="case-error">{error}</p>:<p role="status">正在读取候选…</p>}
  </div>;

  const {guide,text,versions}=candidate;
  const saveProps={disabled:!canSave,onClick:save,'aria-keyshortcuts':'Control+s Meta+s'};
  function options(blocked,focusId){
    return <StudioMenu label="核校选项">
      <div className="aw-record"><strong>{title||candidate.title}</strong>
        <span>{candidate.type} · 指南 {guide.version} · {candidate.latestVersion?'最新版本 '+candidate.latestVersion:'待首次发布'}</span>
      </div>
      <button {...saveProps}><ToolIcon name="save"/>保存候选校正</button>
      <button onClick={()=>setPanel('details')} aria-haspopup="dialog"><ToolIcon name="pen"/>题面与教学解析</button>
      <CutOptions editor={editor} text={text} props={version.props} pending={blocked}/>
      <button disabled={!!blocked} title={blocked||undefined} onClick={preview}><ToolIcon name="teach"/>以学生视角试做</button>
      {!!version.rels.length && <button disabled={!!blocked} title={blocked||undefined} onClick={()=>setLecture({focusId})} aria-haspopup="dialog"><ToolIcon name="projector"/>演示此图</button>}
      {!!versions?.length && <button onClick={()=>setPanel('history')} aria-haspopup="dialog"><ToolIcon name="folder"/>已发布版本</button>}
      <button onClick={back}><ToolIcon name="back"/>{dirty?'放弃本次编辑并返回候选列表':'返回候选列表'}</button>
    </StudioMenu>;
  }
  function renderPrimary(blocked){
    if(dirty)return <button className="aw-primary" aria-label="保存校正" {...saveProps}>保存<span>校正</span></button>;
    return <button className="aw-primary" aria-label={published?'发布结果':'确认发布'} aria-haspopup="dialog"
      disabled={!!blocked} title={blocked||undefined} onClick={()=>setPanel('release')}>
      {published?<>发布<span>结果</span></>:<><span>确认</span>发布</>}
    </button>;
  }
  // The editor owns shortcuts on the canvas. The modal uses native text
  // editing (including undo) and forwards only the existing save shortcut.
  function detailKey(event){
    if(!(event.ctrlKey||event.metaKey) || event.altKey || event.shiftKey || event.isComposing || event.key.toLowerCase()!=='s')return;
    event.preventDefault();
    if(!event.repeat)save();
  }
  const issue=error && <p role="alert" className="case-error">{error}</p>;
  return <div className="case-detail candidate-workspace">
    <fieldset className="teaching-lock" disabled={busy} inert={busy}>
      <AnnotationEditor ref={editor} {...{text,guide,version,actorId,options,renderPrimary}} title={title.trim()||candidate.title}
        recordId={'candidate:'+id} layoutKey={id+':'+actorId+':1'} disabled={busy}
        undo={history.undo} redo={history.redo} onChange={history.change} onSave={save}
        notice={message} notify={setMessage} problem={panel?'':error}
        status={busy?'正在保存…':dirty?'未保存':null}/>
    </fieldset>
    {panel==='details' && <Drawer title="核校教学候选" onClose={close}>
      <fieldset disabled={busy} className="teaching-editor" onKeyDown={detailKey}>
        <label>候选标题<input aria-label="候选标题" value={title} maxLength={500} onChange={e=>{changed();setTitle(e.target.value);}}/></label>
        <label>作业说明<textarea aria-label="作业说明" rows={2} value={instructions} maxLength={5000} onChange={e=>{changed();setInstructions(e.target.value);}}/></label>
        <details className="teach-reasons" open={showReasons} onToggle={e=>setShowReasons(e.currentTarget.open)}>
          <summary>教学解析 / 讲评提示</summary>
          <p className="case-hint">学生提交后可在逐项反馈中查看解析。每条最多 1000 字，随候选校正一起保存。</p>
          {showReasons && <ReasonFields candidate={candidate} version={version} edits={edits} onEdit={editReason}/>}
        </details>
        {!!version.rels.length && <ArgumentRoles version={version} guide={guide}/>}
        <SourceNotes c={candidate}/>
      </fieldset>
      {issue}
      <div className="case-actions teach-drawer-actions">
        <button className="button primary" {...saveProps}>保存候选校正</button>
      </div>
    </Drawer>}
    {lecture && <LectureLaunch lesson={{...version,title,text,guide}} focusId={lecture.focusId} showMap startOpen showTrigger={false} onLeave={()=>setLecture(null)}/>}
    {panel==='history' && <Drawer title="已发布版本" onClose={close}>
      {issue}
      <History path={path} versions={versions} token={token} report={report}/>
    </Drawer>}
    {panel==='release' && (published?
      <Dialog key="result" title="发布结果" onClose={close} className="candidate-release">
        <ReleaseResult standard={versions.at(-1)} onAssign={onAssign}>
          <button className="button" onClick={back}>返回候选列表</button>
        </ReleaseResult>
      </Dialog>:
      <Dialog title="逐案确认发布" busy={busy} onClose={close} className="candidate-release">
        <strong>{candidate.title}</strong>
        <ReleaseScope value={access} disabled={busy||dirty} onChange={v=>{setAccess(v);setApproved(false);}}/>
        <label className="teaching-confirm"><input type="checkbox" disabled={busy||dirty} checked={approved} onChange={e=>setApproved(e.target.checked)}/>我已核校此案并确认发布此版本。</label>
        {issue}
        <div className="dialog-actions">
          <button className="button primary" disabled={busy||dirty||!approved} onClick={()=>update('publish')}>发布当前标准版本</button>
        </div>
      </Dialog>)}
  </div>;
}

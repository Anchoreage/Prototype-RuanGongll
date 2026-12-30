import React, {useEffect, useMemo, useRef, useState} from 'react';
import {caseRequest, STAGES} from './CaseApi';
import LectureLaunch from './LectureLaunch';
import CaseCut from './CaseCut';
import Icon from './Icon';
import {Drawer,useUnsavedChanges} from './SharedUI';
import {CaseControls} from './CaseControls';
import CaseMembers from './CaseMembers';
import SourceRevisions,{SourceArchive} from './SourceRevisions';
import PilotCalibration from './PilotCalibration';
import {purposeNames,resultLabel} from './casePurpose';
import {authorName} from './CaseTeam';
import {caseRole,casePhases,caseProgress} from './caseQueue';
import {GuideRules} from './GuideLibrary';
import CaseElements,{ElementHistory} from './CaseElements';
import CaseComparison from './CaseComparison';
import DraftConflict from './DraftConflict';
import {reviewDraftPreview,sameReviewBase} from './reviewDraft';
import {validateCaseReference} from './caseReference';
import CaseAnnotation from './CaseAnnotation';
import {Figures,VersionView} from './VersionView';

function SubmissionArchive({item,authors}) {
  const [open,setOpen]=useState(false);
  const [left,setLeft]=useState(authors[0]),[right,setRight]=useState(authors[1]);
  const label=id=>authorName(item.annotatorIds.indexOf(id))+' · v'+item.annotations[id].version;
  return <details className="case-subpanel" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>历次独立提交对照（只读存档）</summary>
    {authors.length>2 && <div className="case-columns">
      {[[left,setLeft,right],[right,setRight,left]].map(([id,setId,other],i)=>
        <label key={i}>{i?'右侧稿件':'左侧稿件'}<select value={id} onChange={e=>setId(e.target.value)}>
          {authors.map(a=><option key={a} value={a} disabled={a===other}>{label(a)}</option>)}
        </select></label>)}
    </div>}
    {open && <CaseComparison key={left+'-'+right} title="独立提交对照" guide={item.guide} text={item.text}
      reference={item.annotations[left]} submitted={item.annotations[right]} referenceTitle={label(left)} submittedTitle={label(right)}/>}
  </details>;
}

function FinalCase({item, user, busy, onDownload}) {
  const [name,setName]=useState(item.title);
  const [exporting,setExporting]=useState(null);
  async function exportBundle() {
    setExporting({done:0,total:1,label:'正在准备导出'});
    try {await onDownload(name,setExporting);} finally {setExporting(null);}
  }
  const result=item.final;
  const referenceError=useMemo(()=>item.reference ? validateCaseReference(item.reference) : null,[item.reference]);
  const choice=result.choice==='accept' ? '采用'+authorName(item.annotatorIds.indexOf(result.sourceUserId))+' 的版本'
    : item.itemDecision || item.itemized ? '逐项裁定' : '裁定者重新标注';
  const authors=item.annotatorIds.filter(id=>item.annotations?.[id]?.submitted);
  return <section className="panel case-box">
    <div className="case-bar"><h2>定稿与导出</h2>
      {!!result.rels.length && <LectureLaunch lesson={{stored:true,title:item.title,props:result.props,rels:result.rels,text:item.text,guide:item.guide}}/>}</div>
    <p>{resultLabel(item)}{item.outcome!=='formal' && ' · 不计入正式研究统计'}</p>
    <dl className="case-meta"><dt>裁定者</dt><dd>{result.reviewerName}</dd><dt>裁定时间</dt><dd>{new Date(result.at).toLocaleString('zh-CN')}</dd>
      <dt>定稿方式</dt><dd>{choice}</dd><dt>裁定理由</dt><dd>{result.reason}</dd></dl>
    {result.expertOpinion && <p>专家复核意见　{result.expertOpinion}</p>}
    {item.annotations?.[user.id] ? <CaseComparison guide={item.guide} title="我的提交与定稿对照" text={item.text}
      reference={result} submitted={item.annotations[user.id]}/> : <VersionView guide={item.guide} version={result} text={item.text}/>}
    {authors.length>=2 && <SubmissionArchive item={item} authors={authors}/>}
    <Figures guide={item.guide} props={result.props} rels={result.rels}/>
    <label>导出文件名<input aria-label="导出文件名" value={name} onChange={e=>setName(e.target.value)} placeholder={item.title}/></label>
    <div className="case-actions">
      <button className="button primary" disabled={busy} onClick={exportBundle}>下载定稿成果包</button>
      <span className="case-hint">ZIP 含论证图与全部文件</span>
      <button className="button" disabled={busy} onClick={()=>onDownload(name,null,'JSON')}>下载定稿 JSON</button>
      <button className="button" disabled={busy} onClick={()=>onDownload(name,null,'XLSX')}>下载标注 Excel</button>
      <button className="button" disabled={busy} onClick={()=>onDownload(name,null,'TXT')}>下载指南 TXT</button>
    </div>
    {exporting && <div className="case-actions" role="status">
      <progress aria-label="成果包生成进度" value={exporting.done} max={exporting.total}/>
      {Math.round(100*exporting.done/exporting.total)}%　{exporting.label}</div>}
    {!!item.downloads?.length && <details><summary>下载记录（{item.downloads.length}）</summary><ul className="case-list">{item.downloads.map((d,i)=>
      <li key={i}><span>{d.filename}</span><small>{d.displayName} · {new Date(d.at).toLocaleString('zh-CN')}</small></li>)}</ul></details>}
    {item.reviewerIds.includes(user.id) && item.reference && <details><summary>导入时的历史定稿</summary>
      {referenceError ? <p className="case-warning">历史快照无法展示。{referenceError}</p> : <>
        <p>{item.reference.title} · {item.reference.guide?.version} · {resultLabel(item.reference)}</p><p>该快照供裁定后核对。</p>
        <VersionView guide={item.reference.guide} version={item.reference.final} text={item.reference.text}/>
      </>}
    </details>}
  </section>;
}

const draftFor=(item,userId,stage)=>stage==='cut' ? item.cuts[userId] :
  stage==='elements' ? item.elements?.[userId] : item.annotations[userId];

const draftStages=['cut','elements','annotate'];
function sameDraftBase(item,latest,userId,action) {
  if(item.stage==='review')return (!action || action==='save-review-draft') && sameReviewBase(item,latest,userId);
  if (latest.supersededBy || !draftStages.includes(item.stage) || item.stage!==latest.stage ||
      !item.annotatorIds.includes(userId) || !latest.annotatorIds.includes(userId))return false;
  const own=draftFor(item,userId,item.stage), remote=draftFor(latest,userId,item.stage);
  return !own?.submitted && !remote?.submitted && own?.version===remote?.version &&
    item.round===latest.round && item.elementRound===latest.elementRound && item.annotationRound===latest.annotationRound;
}

function serverDraft(item,stage,userId) {
  if(draftStages.includes(stage))return draftFor(item,userId,stage);
  // Previous rounds are history, never the current server decision.
  if(item.stage===stage){
    if(stage==='review' && item.reviewerIds.includes(userId) && item.reviewDraft)
      return reviewDraftPreview(item,item.reviewDraft);
    const pending={unify:'本轮尚未统一边界',elementReview:'本轮要素尚未复核完成',review:'本轮尚未定稿'};
    if(pending[stage])return {sourceLabel:pending[stage]};
  }
  if(stage==='unify')return item.boundaryDecision ? {...item.boundaryDecision,spans:item.unified} : item.history?.at(-1);
  if(stage==='elementReview')return item.elementDecision||item.elementHistory?.at(-1);
  return item.final||item.annotationHistory?.at(-1);
}

function CaseNavigation({busy,onRefresh,onNext}) {
  const [open,setOpen]=useState(false);
  const root=useRef(null),toggle=useRef(null);
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!root.current?.contains(e.target))setOpen(false);};
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[open]);
  function close(){
    setOpen(false);
    if(open)toggle.current?.focus();
  }
  return <div className="focus-navigation" ref={root}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}
    onKeyDown={e=>{if(open && e.key==='Escape'){e.stopPropagation();close();}}}>
    <button className="plain-action focus-more" ref={toggle} aria-expanded={open} aria-controls="case-navigation"
      onClick={()=>setOpen(!open)}>更多<Icon name="chevron" size={14}/></button>
    <div className="case-actions focus-controls" id="case-navigation">
      <button className="plain-action" title="刷新案件" aria-label="刷新案件" disabled={busy}
        onClick={()=>{close();onRefresh();}}><Icon name="refresh"/><span>刷新案件</span></button>
      <button className="plain-action focus-next" aria-label="下一条" title={onNext?'下一条':'暂无待办案件'} disabled={!onNext||busy}
        onClick={()=>{close();onNext();}}><span>下一条</span><Icon name="arrow" size={16}/></button>
    </div>
  </div>;
}

export default function CaseDetail({id,token,user,onBack,onNext,onOpen,onExpired}) {
  const [item,setItem]=useState(null);
  const [conflict,setConflict]=useState(null);
  const draftRef=useRef(null);
  const [sourceTarget,setSourceTarget]=useState(null);
  const memberRef=useRef(null);
  // Hidden activities detach refs. Conflict backups still need the last
  // member draft while the drawer is closed and the stage editor is active.
  const rememberMembers=React.useCallback(value=>{if(value)memberRef.current=value;},[]);
  const [memberDirty,setMemberDirty]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const working=useRef(false);
  const [editing,setEditing]=useState(false);
  const [info,setInfo]=useState(false);
  const [editorKey,setEditorKey]=useState(0);
  const dirty=editing||memberDirty;
  const allowBack=useUnsavedChanges(dirty || conflict,'案件仍有未保存的修改，确认放弃这些修改并离开吗？');
  const path='/cases/'+encodeURIComponent(id);
  function protectDraft(latest,action) {
    const team=memberDirty || action==='members';
    const metadata=c=>({stage:c.stage,revision:c.revision,round:c.round});
    const local={...metadata(item),...draftRef.current,action,
      ...(team?{members:memberRef.current}:{})};
    const remote=latest && {...metadata(latest),...serverDraft(latest,item.stage,user.id),
      ...(team?{members:{annotatorIds:latest.annotatorIds,reviewerIds:latest.reviewerIds}}:{})};
    setConflict({local,remote,latest});
  }
  function report(e) {
    if(e.status===401)onExpired();
    else {
      if(e.status===404){
        if(dirty)protectDraft(null);
        else setItem(null);
      }
      setError(e.message);
    }
  }
  async function refresh(signal,action) {
    const result=await caseRequest(path,token,'GET',undefined,signal);
    if(signal?.aborted)return;
    const latest=result.case;
    if(!item && !latest.supersededBy && !latest.reviewerIds.length && latest.creatorId===user.id && user.canCreate)setInfo(true);
    if(item && item.revision!==latest.revision){
      const unchanged=sameDraftBase(item,latest,user.id,action);
      if((dirty || action) && (memberDirty || action==='members' || !unchanged)){
        protectDraft(latest,action);
        return;
      }
      // A different copy of this author's draft invalidates the undo stack.
      // A successful save from this editor and unrelated peer writes do not.
      if(!unchanged)setEditorKey(n=>n+1);
    }
    setItem(latest);
    return latest;
  }
  useEffect(()=>{
    const ctrl=new AbortController();
    refresh(ctrl.signal).catch(e=>{if(!ctrl.signal.aborted)report(e);});
    return ()=>ctrl.abort();
  },[id,token]);
  async function run(work) {
    if(working.current || conflict)return;
    working.current=true;setBusy(true);setError('');setMessage('');
    try {await work();}
    catch(e){
      report(e);
    }finally{working.current=false;setBusy(false);}
  }
  const act=(action,payload,history)=>run(async()=>{
    if(action==='members' ? editing : memberDirty){
      const other=action==='members'?'当前阶段的修改':'人员调整';
      if(!window.confirm('提交成功后将放弃尚未保存的'+other+'，确认继续吗？'))return;
    }
    const send=revision=>caseRequest(path+'/'+action,token,'POST',{...payload,revision});
    let result;
    try { result=await send(item.revision); }
    catch(e) {
      if(e.status!==409)throw e;
      const latest=await refresh(null,action);
      if(!latest)return;
      // Only retry a peer's unrelated write. Our own base version, stage and
      // round were checked by refresh. Never retry a decision automatically.
      const ownAnnotation=['cuts','elements','annotations'].includes(action) && latest.annotatorIds.includes(user.id);
      if((!ownAnnotation && action!=='save-review-draft') || latest.revision===item.revision ||
         latest.stage!==item.stage)throw e;
      try {result=await send(latest.revision);}
      catch(retryError){
        if(retryError.status===409 && !await refresh(null,action))return;
        throw retryError;
      }
    }
    // Only a successful write can advance this editor's saved position.
    history?.confirm(history.value);
    if(action==='members' && editing)setEditorKey(n=>n+1);
    setEditing(false);
    setMemberDirty(false);
    setItem(result.case);
    setMessage(({members:'参与人已更新。',cuts:payload.submit?'独立切割已提交。':'切割草稿已保存。',unify:'统一边界已确认。','return-cuts':'切割已退回。',
      elements:payload.submit?'要素标注已提交。':'要素草稿已保存。','approve-elements':'要素复核已通过。',
      'return-elements':'已向所选标注员退回要素。','return-annotations':'已向所选标注员退回关系。',
      'save-review-draft':'裁定草稿已保存。',
      annotations:payload.submit?'独立标注已提交。':'标注草稿已保存。',finalize:'案件已定稿。'})[action]);
  });
  const download=(name,onProgress,format='ZIP')=>run(async()=>{
    const {downloadCaseBundle,downloadCaseFile}=await import('./caseExport');
    const filename=format==='ZIP'?await downloadCaseBundle(item,name,onProgress):downloadCaseFile(item,name,format);
    setMessage('已生成 '+filename+'。');
    try {
      const result=await caseRequest(path+'/downloads',token,'POST',{filename,format,revision:item.revision});
      setItem(result.case);
    }catch(e){
      if(e.status===401)throw e;
      throw Error('文件已生成，下载记录保存失败。'+e.message);
    }
  });
  const role=item && (item.annotatorIds.includes(user.id)?authorName(item.annotatorIds.indexOf(user.id)):caseRole(item,user.id));
  const progress=item && caseProgress(item,user);
  const saved=item && draftStages.includes(item.stage) && draftFor(item,user.id,item.stage);
  function loadServerVersion() {
    setEditing(false);setMemberDirty(false);
    setEditorKey(n=>n+1);
    setItem(conflict.latest);setConflict(null);setError('');
  }
  const writing=item && !item.supersededBy && draftStages.includes(item.stage) && item.annotatorIds.includes(user.id) && !saved?.submitted;
  const sourceActions=item && <SourceRevisions slot={writing?sourceTarget:undefined} onNotice={setMessage} item={item} user={user} token={token} busy={busy||!!conflict} dirty={dirty} onExpired={onExpired}
    onChange={next=>{
      if(next.supersededBy){setEditing(false);setMemberDirty(false);}
      setItem(next);
    }}/>;
  const navigation={
    back:onBack,info:()=>setInfo(true),refresh:()=>run(()=>refresh()),
    next:onNext && (()=>{if(allowBack())run(onNext);})
  };
  const infoLabel=item && !item.supersededBy && !item.reviewerIds.length && item.creatorId===user.id && user.canCreate?'补派裁定者':'案件信息';
  const feedback=<>
    {error && <p className="case-error" role="alert">{error}</p>}
    {message && <p className={message.endsWith('草稿已保存。')?'case-sr':'case-success'} role="status">{message}</p>}
    {item && conflict && <DraftConflict guide={item.guide} title={item.title} text={item.text} local={conflict.local} remote={conflict.remote}
      onReload={conflict.latest?loadServerVersion:null}/>}
  </>;
  const calibration=item?.purpose==='team-pilot' && <PilotCalibration item={item} user={user} token={token} busy={busy||!!conflict}
    memberDirty={memberDirty} onOpen={onOpen} onExpired={onExpired}
    onChange={patch=>setItem(current=>current?.id===item.id && current.revision===item.revision?
      {...current,...patch}:current)}/>;
  return <div className="case-detail case-focus" data-writing={writing && !conflict || undefined}>
    {(!writing || conflict) && <header className="case-focus-bar">
      <button className="plain-action" aria-label="返回案件列表" disabled={busy} onClick={onBack}><Icon name="back"/><span>返回</span></button>
      {item && <>
        <h1 title={item.title}>{item.title}</h1>
        <strong>{purposeNames[item.purpose]} · {STAGES[item.stage]}</strong>
        <div className="focus-state" role="status">
          {conflict ? <span className="save-state dirty">版本冲突</span> : dirty ? <span className="save-state dirty">未保存</span>
            : saved && !saved.submitted ? <span className="save-state"><Icon name="check" size={15}/>已保存</span> : null}
        </div>
        <button className="plain-action focus-info" aria-label="案件信息" aria-haspopup="dialog" aria-expanded={info} title="指南、参与人及历次审查记录"
          onClick={()=>setInfo(!info)}>{infoLabel}<span className="focus-guide"> · 指南 {item.guide.version}</span><Icon name="chevron" size={15}/></button>
        <div className="focus-commands">
          <CaseNavigation busy={busy||!!conflict} onRefresh={navigation.refresh} onNext={navigation.next}/>
        </div>
      </>}
    </header>}
    {item && !writing && <ol className="workflow-steps" aria-label="案件阶段">{casePhases.map(({title},i)=>
      <li key={title} className={i<progress.index?'complete':''} aria-current={i===progress.index?'step':undefined}>
        <b>{i<progress.index?<Icon name="check"/>:i+1}</b><span>{i===progress.index?<>
          {!progress.status.includes(title) && <small>{title} · </small>}{progress.status}{progress.round && <small> · {progress.round}</small>}
        </>:title}</span>
      </li>)}</ol>}
    {(!info || !item) && (!writing || conflict) && feedback}
    {item ? <>
      {(info||memberDirty) && <React.Activity mode={info?'visible':'hidden'}>
      <Drawer title="案件信息" onClose={()=>setInfo(false)}>
        {info && feedback}
        <h3>{item.title}</h3>
        <p>{item.type} · {role} · {resultLabel(item)} · 指南 {item.guide.version} · 第 {item.round} 轮切割</p>
        <GuideRules guide={item.guide}/>
        <CaseMembers key={item.revision} item={item} user={user} act={act} token={token} busy={busy||!!conflict}
          autoEdit={!item.supersededBy && !item.reviewerIds.length && item.creatorId===user.id && user.canCreate}
          onExpired={onExpired} draftRef={rememberMembers} dirty={memberDirty} onDirty={setMemberDirty}/>
        {!!Object.keys(item.metadata||{}).length && <details><summary>文书信息与来源</summary><dl className="case-meta">{Object.entries(item.metadata).filter(([,v])=>v).map(([k,v])=><React.Fragment key={k}><dt>{k==='source'?'来源':k}</dt><dd>{v}</dd></React.Fragment>)}</dl></details>}
        {item.history?.map(h=><details key={h.round}><summary>第 {h.round} 轮切割退回记录</summary>
          <p>{h.reviewerName||h.reviewerId} · {new Date(h.at).toLocaleString('zh-CN')}　{h.reason}</p></details>)}
        {item.boundaryDecision && <details><summary>边界裁定记录</summary><dl className="case-meta">
          <dt>裁定者</dt><dd>{item.boundaryDecision.reviewerName}</dd>
          {item.boundaryDecision.at && <><dt>裁定时间</dt><dd>{new Date(item.boundaryDecision.at).toLocaleString('zh-CN')}</dd></>}
          <dt>一致性</dt><dd>{item.agreement==null?'无同伴样本':(item.agreement*100).toFixed(1)+'%'} · {item.boundaryDecision.method}</dd>
          <dt>审查意见</dt><dd>{item.boundaryDecision.reason||'未备注'}</dd></dl></details>}
        {item.elementDecision && <details><summary>要素复核记录</summary>
          <p>第 {item.elementDecision.round} 轮 · {item.elementDecision.reviewerName} · {new Date(item.elementDecision.at).toLocaleString('zh-CN')}</p>
          <p>{item.elementDecision.reason||'已通过'}</p></details>}
        {item.annotationHistory?.map(h=><details key={h.round}><summary>第 {h.round} 轮关系退回记录</summary>
          <p>{h.reviewerName} · {new Date(h.at).toLocaleString('zh-CN')}　{h.reason}</p>
          {Object.entries(h.annotations).map(([id,v])=><div key={id}>版本 {v.version}<VersionView guide={item.guide} version={v} text={item.text}/></div>)}</details>)}
        {(item.elementDecision || writing && item.stage==='elements') && <ElementHistory item={item} user={user}/>}
        {writing && calibration}
        <button className="button" type="button" onClick={()=>setInfo(false)}>收起信息</button>
      </Drawer>
      </React.Activity>}
      {sourceActions}
      {!writing && calibration}
      <CaseControls value={{setEditing,setMessage,setSourceTarget:writing?setSourceTarget:null,
        navigation,infoLabel,role,progress,dirty,saved,error,message}}>
      <fieldset key={editorKey} className="case-editor-field" hidden={writing && !!conflict} inert={item.stage!=='final' && (busy||!!conflict)} disabled={item.stage!=='final' && (busy||!!conflict)}>
      {item.supersededBy && item.stage!=='final' ? <SourceArchive item={item} user={user}/>
       : ['cut','unify'].includes(item.stage) ? <CaseCut key={item.stage+'-'+item.round} item={item} user={user} busy={busy||!!conflict} act={act} draftRef={draftRef}/>
       : ['elements','elementReview'].includes(item.stage) ? <CaseElements item={item} user={user} busy={busy||!!conflict} act={act} draftRef={draftRef}/>
       : ['annotate','review'].includes(item.stage) ? <CaseAnnotation key={[item.stage,item.round,item.elementRound,item.annotationRound].join('-')} item={item} user={user} busy={busy||!!conflict} act={act} draftRef={draftRef}/>
       : <><FinalCase item={item} user={user} busy={busy} onDownload={download}/>
         {user.isTeacher && (user.id===item.creatorId || item.reviewerIds.includes(user.id)) &&
           <a className="button" href={'#publications/'+item.id}>以教师身份核对教学标准</a>}</>}
      </fieldset>
      </CaseControls>
    </> : !error && <p role="status">正在读取案件…</p>}
  </div>;
}

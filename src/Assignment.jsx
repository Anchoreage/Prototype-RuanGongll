import React,{useEffect,useRef,useState} from 'react';
import {useAnnotationKeys} from './useAnnotationKeys';
import {GuideRules} from './GuideLibrary';
import {useCanLeave,useUnsavedChanges} from './SharedUI';
import {Status} from './TeachingUI';
import {taskAudience,taskStatus} from './teachingProgress';
import {caseRequest} from './CaseApi';
import {SpanEditor} from './CaseCut';
import {VersionEditor} from './VersionEditor';
import {validateRelations} from './data';
import {isPropositionLabel} from './annotationRules';
import TeachingFeedback from './TeachingFeedback';
import DraftConflict from './DraftConflict';
import {CopyNotice,TextEditor} from './TemporaryText';
import {cutGaps} from './textEdits';
import {useEditHistory,EditHistory} from './EditHistory';
import Dialog from './Dialog';
import './assignment.css';

export default function Assignment({id,token,onExit,onBack,user,identity,onAssign}) {
  const [reload,setReload]=useState(0);
  const [record,setRecord]=useState(null);
  const [conflict,setConflict]=useState(null);
  const [busy,setBusy]=useState(false);
  const submittedDraft=useRef(null);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const lock=useRef(false);
  const allowBack=useCanLeave();
  const path='/standards/'+encodeURIComponent(id);
  function report(e){if(e.status===401)onExit();else setError(e.message);}
  async function load(signal){
    const data=await caseRequest(path,token,'GET',undefined,signal);
    if(!taskAudience(data.standard,identity,user))throw Error('当前身份无法打开这份作业。请先切换身份。');
    if(!signal?.aborted)setRecord(data);
  }
  useEffect(()=>{
    const ctrl=new AbortController();
    load(ctrl.signal).catch(e=>{if(!ctrl.signal.aborted)report(e);});
    return ()=>ctrl.abort();
  },[id,token]);
  async function update(action,data,successMessage,auto=false) {
    if(lock.current || conflict)return false;
    lock.current=true;if(!auto)setBusy(true);setError('');setMessage('');
    try {
      const result=await caseRequest(path+'/'+action,token,'POST',data);
      // A published version pins its guide. Saving an answer must not reset an in-flight connection.
      setRecord(previous=>action==='attempt' && previous.standard.id===result.standard.id &&
        previous.standard.version===result.standard.version
        ? {...result,standard:{...result.standard,guide:previous.standard.guide}}
        : result);
      setMessage(successMessage);return result;
    }catch(e){
      if(e.status===409 && action==='attempt'){
        try{
          const latest=await caseRequest(path,token);
          if(latest.attempt?.revision!==record.attempt.revision){
            setConflict({latest,local:auto?submittedDraft.current||data:data});
            return false;
          }
        }catch(reloadError){report(reloadError);return false;}
      }
      report(e);return false;
    }finally{lock.current=false;setBusy(false);}
  }
  const {standard,attempt}=record || {};
  const back=<button className="button" disabled={busy} onClick={()=>{if(allowBack())onBack();}}>{identity==='teacher'?'返回教学管理':'返回我的作业'}</button>;
  return <div className="case-detail assignment" data-draft={attempt?.status==='draft'||undefined}>
    {attempt?.status!=='draft' && <div className="case-bar">{back}
      <span className="teach-save-status" role="status">{message}</span>
    </div>}
    {error && <p className="case-error" role="alert">{error}</p>}
    {standard ? <>
      {conflict && <DraftConflict guide={standard.guide} title={standard.title} text={standard.text} local={conflict.local}
        remote={conflict.latest.attempt} onReload={()=>{setRecord(conflict.latest);setReload(n=>n+1);setConflict(null);}}/>}
      <section className="panel case-box teach-detail-title">{attempt?.status==='draft' && back}<div className="case-bar"><h1>{standard.title}</h1>{standard.managedByMe?<span>我发布的任务</span>:<Status value={taskStatus(standard)}/>}</div>
        <Instructions standard={standard} initialOpen={!attempt || attempt.revision===1}/>
        {standard.managedByMe && <>
          <details><summary>查看题面原文</summary><p className="case-original">{standard.text}</p></details>
          <div className="case-actions"><button className="button primary" onClick={()=>onAssign(id)}>分派此版本</button></div>
        </>}
        {!attempt && (standard.canClaim ? <div className="case-actions"><button className="button primary" disabled={busy} onClick={()=>update('claim',{},'已领取作业。')}>领取作业</button></div> : !standard.managedByMe && <p>{standard.claimRestriction}</p>)}
      </section>
      {attempt && <CopyNotice standard={standard} attempt={attempt}/>}
      {attempt?.status==='submitted' ? <><AnswerSteps step="feedback"/><TeachingFeedback guide={standard.guide} feedback={attempt.feedback} text={standard.text} answerText={attempt.text || standard.text}/></> :
       attempt && <AttemptEditor key={reload} actorId={user.id} record={record} draftRef={submittedDraft}
         busy={busy||!!conflict} save={(data,auto)=>update('attempt',data,data.submit?'作业已提交并锁定。':'',auto)}/>}
    </> : !error && <p role="status">正在读取教学任务…</p>}
  </div>;
}

// Saving increments revision. Only the initial load should decide whether
// to expand this disclosure, otherwise autosave shifts the editor mid-drag.
function Instructions({standard,initialOpen}){
  const [open,setOpen]=useState(initialOpen);
  return <details className="assignment-instructions" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>任务要求与指南</summary>
    <p>{standard.type} · {standard.teacherName} · 标准版本 {standard.version} · 指南 {standard.guide.version}</p>
    <GuideRules guide={standard.guide}/>
    {standard.instructions && <p className="case-original">{standard.instructions}</p>}
  </details>;
}

const steps=[['cut','切割'],['labels','要素标注'],['relations','关系构建'],['feedback','反馈']];
const phaseOf=step=>step==='cut'?'cut':'annotate';
export function AnswerSteps({step,onChange,disabled}){
  return <ol className="teach-steps" aria-label="作答步骤">
    {steps.map(([key,name],i)=><li key={key} aria-current={step===key?'step':undefined}>
      {onChange && key!=='feedback'?<button type="button" disabled={disabled || step===key} onClick={()=>onChange(key)}>
        <b>{i+1}</b> {name}
      </button>:<span>{i+1} {name}</span>}
    </li>)}
  </ol>;
}

function restoreStep(attempt,key){
  if(!attempt.props.length || attempt.phase==='cut')return 'cut';
  try{
    const last=JSON.parse(sessionStorage.getItem(key));
    if(last?.revision===attempt.revision && ['labels','relations'].includes(last.step))return last.step;
  }catch{ /* This browser may have disabled session storage. */ }
  return attempt.props.some(p=>!p.label)?'labels':'relations';
}

function AnswerReview({version,guide,open,submit,text,busy,rehearsal}){
  const {props,rels}=version;
  const used=new Set(rels.flatMap(r=>[...r.sources,r.target]));
  const missing=props.findIndex(p=>!p.label);
  const isolated=props.flatMap((p,i)=>isPropositionLabel(p.label,guide) && !used.has(p.id)?['p'+(i+1)]:[]);
  const invalid=validateRelations(props,rels,{guide});
  const gaps=cutGaps(text,props);
  return <Dialog title="提交复核" className="answer-review" busy={busy} onClose={()=>open()}>
    <p>{props.length} 个要素 · {rels.length} 条关系。{rehearsal?'本次试做仅生成预览，不计入进度。':'提交后答卷将锁定。'}</p>
    {missing!==-1 && <button className="case-link" onClick={()=>open('labels',props[missing].id)}>p{missing+1} 尚未标注，前往补标</button>}
    {invalid && <p className="case-error" role="alert">{invalid}</p>}
    {!!gaps.length && <button className="case-link" onClick={()=>open('cut')}>查看 {gaps.length} 处未切原文</button>}
    {!!isolated.length && <p>未连线的命题可保留。{isolated.slice(0,8).join('、')}{isolated.length>8?' 等 '+isolated.length+' 项':''}</p>}
    <div className="case-actions">
      <button className="button" disabled={busy} onClick={()=>open()}>继续修改</button>
      <button className="button primary" disabled={busy || missing!==-1 || !!invalid || !props.length} onClick={submit}>{rehearsal?'模拟提交并查看反馈':'提交作业并查看反馈'}</button>
    </div>
  </Dialog>;
}

// Only completed edits are queued. One writer owns the revision and an
// explicit action always waits for the preceding automatic save to settle.
export function AttemptEditor({record,busy,save,actorId,draftRef,rehearsal=false}){
  const {standard,attempt}=record;
  const key=rehearsal?null:['answer-view',actorId,standard.id,standard.version].join(':');
  const [step,setStep]=useState(()=>restoreStep(attempt,key));
  const [editing,setEditing]=useState('');
  const [review,setReview]=useState(false);
  const [inspect,setInspect]=useState(null);
  const [error,setError]=useState('');
  const [waiting,setWaiting]=useState(false);
  const [status,setStatus]=useState('');
  const [paused,setPaused]=useState(false);
  const text=attempt.text ?? standard.text;
  const section=useRef(null),revision=useRef(attempt.revision),writer=useRef(null);
  const disabled=busy || waiting;
  const history=useEditHistory(()=>({props:attempt.props,rels:attempt.rels}),disabled||!!editing,()=>{
    setError('');setStatus('');setPaused(false);
  });
  const version=history.value;
  const [saved,setSaved]=useState(version);
  const dirty=version!==saved;
  useUnsavedChanges(!rehearsal && (dirty || !!editing),'作业还有未保存的修改，确认放弃并离开吗？');
  const phase=phaseOf(step);
  const data={...version,...(attempt.text ? {text} : {}),phase,submit:false};
  React.useImperativeHandle(draftRef,()=>({...data,revision:revision.current}));
  useEffect(()=>{
    if(!key)return;
    try{sessionStorage.setItem(key,JSON.stringify({revision:attempt.revision,step}));}catch{ /* Optional view preference. */ }
  },[key,attempt.revision,step]);
  async function write(payload,auto=false){
    if(disabled)return false;
    if(!auto)setWaiting(true);
    try{
      if(writer.current && !await writer.current)return false;
      setStatus('保存中…');
      const pending=save({...payload,revision:revision.current},auto);
      writer.current=pending;
      const result=await pending;
      writer.current=null;
      if(!result){setPaused(true);setStatus('保存失败');return false;}
      revision.current=result.attempt.revision;
      setSaved(version);
      setStatus(rehearsal?'本次试做已暂存':auto?'已保存':'作业草稿已保存。');setPaused(false);
      return result;
    }finally{
      if(!auto)setWaiting(false);
    }
  }
  useEffect(()=>{
    if(disabled || !dirty || editing || review || paused || writer.current)return;
    const timer=setTimeout(()=>write(data,true),1000);
    return ()=>clearTimeout(timer);
  },[disabled,dirty,editing,review,paused,version,saved,phase]);

  async function go(next,selection=null,submit=false){
    if(disabled)return;
    setError('');
    if(next!=='cut' && !version.props.length){setError('请先框选至少一个片段。');return;}
    const problem=validateRelations(version.props,version.rels,{guide:standard.guide});
    if(problem){setError(problem);return;}
    if(next===step || phase!==phaseOf(next) || submit){
      const result=await write({...data,phase:phaseOf(next),submit});
      if(!result || submit)return;
    }
    setInspect(selection);
    setStep(next);
  }
  async function saveText(payload){
    const result=await write(payload);
    if(!result)return;
    const next={props:result.attempt.props,rels:result.attempt.rels};
    history.reset(next);setSaved(next);
    setEditing('');setInspect(null);
  }
  function check(){
    const unfinished=section.current.querySelector('[data-unfinished-relation=true]');
    if(unfinished){
      section.current.querySelector('[role=tab]:last-child')?.click();
      setError('请先完成或取消正在编辑的关系。');return;
    }
    setError('');setReview(true);
  }
  useAnnotationKeys({onSave:editing?null:()=>go(step,inspect)});
  const cut=step==='cut';
  const elements=step==='labels';
  return <section className="panel case-box attempt" ref={section}>
    <div className="case-bar attempt-bar">
      <h2 className="case-sr">{cut?'独立切割':elements?'要素标注':'关系构建'}</h2>
      <AnswerSteps step={step} onChange={next=>go(next,next==='cut'?inspect:null)} disabled={disabled||!!editing}/>
      {!editing && <div className="case-actions">
        <span role="status" className="attempt-status">{dirty && !paused && status!=='保存中…'?(rehearsal?'试做中':'未保存'):status}</span>
        <EditHistory history={history}/>
        <button className="button" disabled={disabled} onClick={()=>go(step,inspect)} aria-keyshortcuts="Control+s Meta+s" title="保存草稿 (Ctrl / ⌘ + S)">{rehearsal?'暂存试做':'保存作业草稿'}</button>
      </div>}
    </div>
    <fieldset disabled={disabled} className="teaching-lock"><div className="teaching-editor">
      {editing ? <TextEditor standard={standard} attempt={attempt} version={version} restore={editing==='restore'}
        cancel={()=>setEditing('')} save={saveText}/> : cut ? <>
        <div className="case-actions">
          <button className="case-link" onClick={()=>{setError('');setEditing('edit');}}>编辑临时文本</button>
          {attempt.text && <button className="case-link" onClick={()=>{setError('');setEditing('restore');}}>恢复题面原文</button>}
        </div>
        <SpanEditor text={text} guide={standard.guide} version={version} onChange={history.change} gaps={version.props.length?cutGaps(text,version.props):[]}
          onInspect={(relationId,spanId)=>go('relations',{relationId,spanId})} returnTo={inspect?.spanId} saveOnInspect/>
      </> : <VersionEditor key={step} initialRelationId={inspect?.relationId} initialPropId={inspect?.propId}
        actorId={actorId} item={{...standard,text}} version={version} setVersion={history.change} busy={disabled}
        onInspectRelation={relationId=>go('relations',{relationId})}
        elementsOnly={elements} labelsLocked={!elements} student/>}
      {error && <p className="case-error" role="alert">{error}</p>}
      {!editing && <div className="case-actions attempt-actions">
        {!cut && <button className="button" onClick={()=>go('cut',inspect)}>返回修改切割</button>}
        {cut?<button className="button primary" disabled={!version.props.length} onClick={()=>go('labels')}>完成切割，开始标注</button>
          :elements?<button className="button primary" onClick={()=>go('relations')}>进入关系构建</button>
          :<button className="button primary" onClick={check}>复核并提交</button>}
      </div>}
    </div></fieldset>
    {review && !busy && <AnswerReview rehearsal={rehearsal} version={version} guide={standard.guide} text={text} busy={disabled}
      open={(next,propId)=>{setReview(false);if(next)go(next,{propId});}}
      submit={()=>{setReview(false);go(step,null,true);}}/>}
  </section>;
}

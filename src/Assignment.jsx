import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createDraftWriter} from './draftWriter';
import {useAnnotationKeys} from './useAnnotationKeys';
import {GuideRules} from './GuideLibrary';
import {Drawer,useUnsavedChanges} from './SharedUI';
import {Status} from './TeachingUI';
import {taskAudience,taskStatus} from './teachingProgress';
import {caseRequest} from './CaseApi';
import {identityIndex,isPropositionLabel,numbering,relationBase,validateRelations} from './annotationRules';
import {orderedSpans} from './MarkedText';
import {labelChildren} from './labelGuidance';
import ArgumentRoles from './ArgumentRoles.jsx';
import TeachingFeedback from './TeachingFeedback';
import LectureLaunch from './LectureLaunch';
import {Figures,VersionView} from './VersionEditor';
import DraftConflict from './DraftConflict';
import {CopyNotice,TextEditor} from './TemporaryText';
import {cutGaps} from './textEdits';
import {useEditHistory,EditHistory} from './EditHistory';
import Dialog from './Dialog';
import FreeEditor from './FreeEditor';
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
      setRecord(result);
      setMessage(successMessage);return result;
    }catch(e){
      if(e.status===409 && action==='attempt'){
        try{
          const latest=await caseRequest(path,token);
          if(latest.attempt?.revision!==data.revision){
            setConflict({latest,local:auto?submittedDraft.current||data:data});
            return false;
          }
        }catch(reloadError){report(reloadError);return false;}
      }
      report(e);return false;
    }finally{lock.current=false;setBusy(false);}
  }
  const {standard,attempt}=record || {};
  const back=<button className="button" disabled={busy} onClick={onBack}>{identity==='teacher'?'返回教学管理':'返回我的作业'}</button>;
  return <div className="case-detail assignment" data-draft={attempt?.status==='draft'||undefined}>
    {attempt?.status!=='draft' && <div className="case-bar">{back}
      <span className="teach-save-status" role="status">{message}</span>
    </div>}
    {error && <p className="case-error" role="alert">{error}</p>}
    {standard ? <>
      {conflict && <DraftConflict guide={standard.guide} title={standard.title} text={standard.text} local={conflict.local}
        remote={conflict.latest.attempt} onReload={()=>{setRecord(conflict.latest);setReload(n=>n+1);setConflict(null);}}/>}
      <section className="panel case-box teach-detail-title">{attempt?.status==='draft' && back}<div className="case-bar"><h1>{standard.title}</h1>{standard.managedByMe?<span>我发布的任务</span>:<Status value={taskStatus(standard)}/>}</div>
        <Instructions standard={standard}/>
        {standard.managedByMe && <PublishedTask key={standard.id} standard={standard} token={token} onAssign={onAssign} onExit={onExit}/>}
        {!attempt && (standard.canClaim ? <div className="case-actions"><button className="button primary" disabled={busy} onClick={()=>update('claim',{},'已领取作业。')}>领取作业</button></div> : !standard.managedByMe && <p>{standard.claimRestriction}</p>)}
      </section>
      {attempt && <CopyNotice standard={standard} attempt={attempt}/>}
      {attempt?.status==='submitted' ? <><AnswerSteps/><TeachingFeedback guide={standard.guide} feedback={attempt.feedback}
        text={standard.text} answerText={attempt.text || standard.text} expectedGraph={record.standardAnswer} actualGraph={attempt}
        reasons={{...record.standardAnswer?.elementReasons,...record.standardAnswer?.relationReasons}}/></> :
       attempt && <AttemptEditor key={reload} actorId={user.id} record={record} draftRef={submittedDraft}
         busy={busy||!!conflict} save={(data,auto)=>update('attempt',data,data.submit?'作业已提交并锁定。':'',auto)}/>}
    </> : !error && <p role="status">正在读取教学任务…</p>}
  </div>;
}

export function PublishedGraph({lesson}) {
  const {props,rels,guide,text,elementReasons={},relationReasons={}}=lesson;
  const numbers=numbering(props,rels);
  const notes=[...props,...rels].filter(n=>elementReasons[n.id]||relationReasons[n.id]);
  return <>
    <Figures guide={guide} props={props} rels={rels}/>
    <VersionView version={lesson} text={text}/>
    {!!notes.length && <section><h3>教学解析 / 讲评提示</h3>
      <dl className="case-meta">{notes.map(({id})=><React.Fragment key={id}>
        <dt>{numbers[id]}</dt><dd>{elementReasons[id]||relationReasons[id]}</dd>
      </React.Fragment>)}</dl>
    </section>}
  </>;
}

function PublishedTask({standard,token,onAssign,onExit}) {
  const [lesson,setLesson]=useState(null),[error,setError]=useState('');
  const [preview,setPreview]=useState(false);
  const {id}=standard;
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest('/teaching/standards/'+encodeURIComponent(id)+'/lesson',token,'GET',undefined,ctrl.signal)
      .then(data=>{if(!ctrl.signal.aborted)setLesson(data.lesson);})
      .catch(e=>{
        if(ctrl.signal.aborted)return;
        if(e.status===401)onExit();else setError(e.message);
      });
    return ()=>ctrl.abort();
  },[id,token]);
  return <>
    <details><summary>查看题面原文</summary><p className="case-original">{standard.text}</p></details>
    <div className="case-actions">
      <button className="button primary" onClick={()=>onAssign(id)}>分派此版本</button>
      {lesson && <LectureLaunch lesson={lesson} token={token} label="演示此图（课堂讲解）"/>}
      <a className="teach-link" href={'#teaching/progress-'+encodeURIComponent(id)}>查看分派进度</a>
      {error?<span className="case-error" role="alert">{error}</span>:!lesson && <span role="status">正在读取标准论证图…</span>}
    </div>
    {lesson && <details onToggle={e=>setPreview(e.currentTarget.open)}>
      <summary>查看标准论证图与要点</summary>
      {preview && <PublishedGraph lesson={lesson}/>}
    </details>}
  </>;
}

function Instructions({standard}){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className="button assignment-instructions" aria-haspopup="dialog" aria-expanded={open}
      onClick={()=>setOpen(true)}>任务要求与指南</button>
    {open && <Drawer title="任务要求与指南" onClose={()=>setOpen(false)}>
      <p>{standard.type} · {standard.teacherName} · 标准版本 {standard.version} · 指南 {standard.guide.version}</p>
      {standard.instructions && <p className="case-original">{standard.instructions}</p>}
      <GuideRules guide={standard.guide}/>
    </Drawer>}
  </>;
}

// Kept for submitted answers and the teacher's local rehearsal.
export function AnswerSteps(){
  return <ol className="teach-steps" aria-label="作答进度">
    <li>作答完成</li><li aria-current="step">反馈</li>
  </ol>;
}

function completion({props,rels},text,guide){
  const used=new Set(rels.flatMap(r=>[...r.sources,r.target]));
  return {
    gaps:cutGaps(text,props),
    missing:props.filter(p=>!p.label),
    isolated:props.filter(p=>isPropositionLabel(p.label,guide) && !used.has(p.id)),
    nums:numbering(props,rels)
  };
}

function AnswerChecklist({version,progress,onGap,onMissing}){
  const {props,rels}=version;
  const {gaps,missing,isolated}=progress;
  const labeled=props.length-missing.length;
  return <div className="answer-checklist" role="group" aria-label="作答进度">
    <span>已切 {props.length} 段
      {!!gaps.length && <button type="button" title="定位下一处未切原文" onClick={()=>onGap()}>{gaps.length} 处未切</button>}
    </span>
    <button type="button" title={missing.length?'定位下一处未标注要素':'没有待标注要素'}
      disabled={!missing.length} onClick={onMissing}>已标 {labeled}/{props.length}</button>
    <span>关系 {rels.length} 条{!!props.length && <small>{isolated.length} 项未连线</small>}</span>
  </div>;
}

function AnswerReview({version,progress,guide,onGap,onProp,onClose,submit,busy,rehearsal}){
  const {props,rels}=version;
  const {gaps,missing,isolated,nums}=progress;
  const invalid=validateRelations(props,rels,{guide});
  // A match to the representative also covers GM-L members of the same identity group.
  const canMatch=guide.relations.some(r=>relationBase(r.code,guide)==='M');
  const {root}=identityIndex(props,rels,guide);
  const matched=new Set(rels.filter(r=>relationBase(r.type,guide)==='M').map(r=>root(r.target)));
  const unmatched=canMatch?props.filter(p=>p.label==='GM-L' && !matched.has(root(p.id))):[];
  function links(items,expand=false){
    return <div className="review-links">{items.map(p=>
      <button key={p.id} className="case-link" onClick={()=>onProp(p,expand)}>{nums[p.id]}</button>)}</div>;
  }
  return <Dialog title="提交复核" className="answer-review" busy={busy} onClose={onClose}>
    <p><strong>{props.length} 个要素 · {rels.length} 条关系</strong>　{rehearsal?'本次试做仅生成预览，不计入进度。':'提交后答卷将锁定。'}</p>
    {!props.length?<p className="case-error" role="alert">请至少切出并标注一个要素。</p>
      :missing.length?<div className="case-error">{missing.length} 个要素尚未标注，点击编号补标
        {links(missing)}
      </div>
      :<p className="case-success">已完成全部标签</p>}
    {invalid && <p className="case-error" role="alert">{invalid}</p>}
    <div className="review-notes">
      <strong>可选检查 · 不影响提交</strong>
      {gaps.length?<div>{gaps.length} 处未切原文，点击定位
        <div className="review-links review-gaps">{gaps.map((gap,i)=>
          <button className="case-link" key={gap.start} onClick={()=>onGap(gap)}>
            {i+1}. {gap.value.slice(0,32)}{gap.value.length>32?'…':''}
          </button>)}</div>
      </div>:<p>原文已切完</p>}
      <div>{isolated.length} 项未连线{isolated.length?'，独立命题可保留':''}
        {!!isolated.length && links(isolated)}
      </div>
      {!!unmatched.length && <div>以下 GM-L 未建立 M（匹配）关系，可核对是否有对应的个别判断。{links(unmatched)}</div>}
      {['GM','SM'].map(code=>{
        const items=props.filter(p=>p.label===code);
        const children=labelChildren(code,guide);
        return items.length && children.length?<div key={code}>
          {code} 可按指南细分为 {children.map(t=>t.code).join('、')}，也可保留父类。{links(items,true)}
        </div>:null;
      })}
    </div>
    <div className="case-actions">
      <button className="button" disabled={busy} onClick={onClose}>继续修改</button>
      <button className="button primary" disabled={busy || !!missing.length || !!invalid || !props.length} onClick={submit}>{rehearsal?'模拟提交并查看反馈':'提交作业并查看反馈'}</button>
    </div>
  </Dialog>;
}

// The server phase describes the saved cuts, independent of the visible pane.
// TextEditor can also remove the final cut or retain several when remapping.
function answerPayload(version){
  return {...version,phase:version.props.length?'annotate':'cut',submit:false};
}

// Only completed edits are queued. One writer owns the revision and an
// explicit action always waits for the preceding automatic save to settle.
export function AttemptEditor({record,busy,save,actorId,draftRef,rehearsal=false}){
  const {standard,attempt}=record;
  const [editing,setEditing]=useState('');
  const [review,setReview]=useState(false);
  const [writer]=useState(()=>createDraftWriter(attempt.revision));
  const [writing,setWriting]=useState('');
  const [status,setStatus]=useState('');
  const [paused,setPaused]=useState(false);
  const text=attempt.text ?? standard.text;
  const latest=useRef(null);
  const disabled=busy || writing==='manual';
  const history=useEditHistory(()=>({props:orderedSpans(attempt.props),rels:attempt.rels}),disabled||!!editing,()=>{
    setStatus('');setPaused(false);
  });
  const {value:version,dirty}=history;
  useUnsavedChanges(!rehearsal && (dirty || !!editing || paused),'作业还有未保存的修改，确认放弃并离开吗？',
    !rehearsal && writing && '正在保存当前作业，保存完成后可离开。');
  const data=useMemo(()=>answerPayload({...version,...(attempt.text?{text}:{})}),[version,attempt.text,text]);
  useLayoutEffect(()=>{
    latest.current={snapshot:version,payload:data};
    return ()=>{latest.current=null;};
  },[version,data]);
  React.useImperativeHandle(draftRef,()=>({...data,revision:writer.revision}));
  async function write(payload,auto=false){
    if(disabled)return false;
    setWriting(auto?'auto':'manual');
    try{
      const result=await writer.write({snapshot:version,payload},auto,{
        send:save,latest:()=>latest.current,confirm:history.confirm
      });
      setPaused(!result);
      setStatus(!result?'保存失败':rehearsal?'本次试做已暂存':auto?'已保存':'作业草稿已保存。');
      return result;
    }finally{setWriting('');}
  }
  useEffect(()=>{
    if(disabled || !dirty || editing || review || paused || writing)return;
    const timer=setTimeout(()=>write(data,true),1000);
    return ()=>clearTimeout(timer);
  },[disabled,dirty,editing,review,paused,data,writing]);

  async function saveText(payload){
    const result=await write(answerPayload(payload));
    if(!result)return;
    history.reset({props:result.attempt.props,rels:result.attempt.rels});
    setEditing('');
  }
  useAnnotationKeys({onSave:editing?null:()=>write(data)});
  const actions=<div className="attempt-tools">
    <span role="status" className="attempt-status">{writing?'保存中…':dirty && !paused?(rehearsal?'试做中':'未保存'):status}</span>
    <button type="button" className="case-link" onClick={()=>setEditing('edit')}>编辑临时文本</button>
    {attempt.text && <button type="button" className="case-link" onClick={()=>setEditing('restore')}>恢复题面原文</button>}
    <EditHistory history={history}/>
  </div>;
  return <section className="panel case-box attempt">
    <h2 className="case-sr">作业答卷</h2>
    <fieldset disabled={disabled} inert={disabled} className="teaching-lock">
      {editing?<TextEditor standard={standard} attempt={attempt} version={version} restore={editing==='restore'}
        cancel={()=>setEditing('')} save={saveText}/>
        :<AnswerWorkspace standard={standard} text={text} version={version} change={history.change} actorId={actorId}
          actions={actions} saveDraft={()=>write(data)} disabled={disabled} rehearsal={rehearsal} review={review} setReview={setReview}
          submit={()=>{setReview(false);write({...data,submit:true});}}/>}
    </fieldset>
  </section>;
}

function AnswerWorkspace({standard,text,version,change,actorId,actions,saveDraft,disabled,rehearsal,review,setReview,submit}){
  const {guide}=standard;
  const {props,rels}=version;
  const editor=useRef(null);
  const [notice,setNotice]=useState(null);
  const progress=useMemo(()=>completion(version,text,guide),[version,text,guide]);
  const record=rehearsal?null:'assignment:'+standard.id+':'+standard.version;

  function jumpProp(p,expand=false){
    setReview(false);
    editor.current?.jumpProp(p,expand);
  }
  function jumpMissing(){
    setReview(false);
    editor.current?.jumpMissing(progress.missing[0]);
  }
  function jumpGap(gap){
    setReview(false);
    editor.current?.jumpGap(gap);
  }
  function check(){
    if(editor.current?.ready()===false)return;
    setReview(true);
  }

  const header=<div className="case-bar attempt-bar">
    <AnswerChecklist version={version} progress={progress} onGap={jumpGap} onMissing={jumpMissing}/>
    <div className="case-actions">{actions}
      <button type="button" className="button" onClick={saveDraft} aria-keyshortcuts="Control+s Meta+s"
        title="保存草稿 (Ctrl / ⌘ + S)">{rehearsal?'暂存试做':'保存作业草稿'}</button>
      <button type="button" className="button primary" aria-haspopup="dialog" onClick={check}>复核并提交</button>
    </div>
  </div>;

  return <>
    <FreeEditor ref={editor} className="teaching-editor" title={standard.title} text={text} guide={guide}
      props={props} rels={rels} actorId={actorId} recordKey={record}
      layoutKey={actorId && standard.id?standard.id+':'+actorId+':1':null}
      disabled={disabled} header={header} notice={notice?.version===version?notice.message:''}
      onChange={(after,msg)=>{change(after);if(msg)setNotice({version:after,message:msg});}}
      footer={!!rels.length && <ArgumentRoles version={version} guide={guide}/>}/>
    {!disabled && review && <AnswerReview version={version} progress={progress} guide={guide} busy={disabled} rehearsal={rehearsal}
      onGap={jumpGap} onProp={jumpProp} onClose={()=>setReview(false)} submit={submit}/>}
  </>;
}

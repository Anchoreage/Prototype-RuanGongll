import {useAnnotationKeys} from './useAnnotationKeys';
import {GuideRules} from './GuideLibrary';
import {makeId} from './makeId.js';
import React, {useEffect, useRef, useState} from 'react';
import {useCanLeave,useUnsavedChanges} from './SharedUI';
import {TaskList,Status} from './TeachingUI';
import {containsTerm,progressNames,taskAudience,taskStatus} from './teachingProgress';
import {identitiesFor} from './identities';
import Icon from './Icon';
import {caseRequest} from './CaseApi';
import {SpanEditor} from './CaseCut';
import {VersionEditor,versionFromSpans} from './VersionEditor';
import {validateRelations} from './data';
import TeachingFeedback from './TeachingFeedback';
import TeacherWorkspace from './TeacherWorkspace';
import DraftConflict from './DraftConflict';
import {CopyNotice,TextEditor} from './TemporaryText';
import './caseStyles.css';

function AttemptEditor({record,busy,save,actorId}) {
  const {standard,attempt}=record;
  const [phase,setPhase]=useState(attempt.phase || 'cut');
  const [editing,setEditing]=useState('');
  const text=attempt.text ?? standard.text;
  const [version,setVersion]=useState(()=>({props:attempt.props,rels:attempt.rels}));
  const [error,setError]=useState('');
  const dirty=version.props!==attempt.props || version.rels!==attempt.rels || !!editing;
  useUnsavedChanges(dirty,'作业还有未保存的修改，确认放弃并离开吗？');
  function changeSpans(spans) {
    const next=versionFromSpans(spans,version);
    // After inserting text, the original occupant of this range may have
    // moved but still owns its stable ID and all relation references.
    const ids=new Set(version.props.map(p=>p.id));
    for (const prop of next.props) if (ids.has(prop.id) && !version.props.includes(prop)) {
      prop.id='unit-'+makeId();
    }
    const problem=validateRelations(next.props,next.rels,{guide:standard.guide});
    if(problem){
      setError('该片段仍被引用。请先在标注步骤移除依赖它的关系。');
      return;
    }
    setVersion(next);setError('');
  }
  async function saveDraft(data) {
    const saved=await save(data);
    if(!saved || data.submit)return;
    // Adopt normalized server data without recreating the tabs, forms or canvas.
    const {props,rels,phase}=saved.attempt;
    setVersion(current=>current===version ? {props,rels} : current);
    setPhase(phase);
    setEditing('');
  }
  async function persist(nextPhase,submit=false) {
    setError('');
    if(nextPhase==='annotate' && !version.props.length){setError('请先框选至少一个片段。');return;}
    if(submit && version.props.some(p=>!p.label)){setError('请先为每个片段选择标签。');return;}
    const problem=validateRelations(version.props,version.rels,{guide:standard.guide});
    if(problem){setError(problem);return;}
    await saveDraft({...version,...(attempt.text ? {text} : {}),phase:nextPhase,submit});
  }
  useAnnotationKeys({onSave:editing?null:()=>{if(!busy)persist(phase);}});
  return <section className="panel case-box">
    <div className="case-bar"><h2>{phase==='cut'?'独立切割':'学生标注'}</h2>
      <ol className="teach-steps" aria-label="作答步骤">
        <li aria-current={phase==='cut'?'step':undefined}>1　切割</li>
        <li aria-current={phase==='annotate'?'step':undefined}>2　标注</li>
        <li>3　反馈</li>
      </ol></div>
    <fieldset disabled={busy} className="teaching-lock"><div className="teaching-editor">
      {editing ? <TextEditor standard={standard} attempt={attempt} version={version} restore={editing==='restore'}
        cancel={()=>setEditing('')} save={saveDraft}/> : phase==='cut' ? <>
        <div className="case-bar">
          <p>框选要素，再按自己划定的边界标注。</p>
          <div className="case-actions">
            <button className="button" onClick={()=>{setError('');setEditing('edit');}}>编辑临时文本</button>
            {attempt.text && <button className="case-link" onClick={()=>{setError('');setEditing('restore');}}>恢复题面原文</button>}
          </div>
        </div>
        <SpanEditor text={text} spans={version.props} rels={version.rels} onChange={changeSpans}/>
      </> : <>
        <p>为自己切分的片段逐一选择标签，并建立论证关系。提交后可查看与教师标准的逐项对照。</p>
        <VersionEditor actorId={actorId} item={{...standard,text}} version={version} setVersion={setVersion} busy={busy}/>
      </>}
      {error && <p className="case-error" role="alert">{error}</p>}
      {!editing && <div className="case-actions teach-sticky-actions"><button className="button" onClick={()=>persist(phase)} aria-keyshortcuts="Control+s Meta+s" title="保存草稿 (Ctrl / ⌘ + S)">保存作业草稿</button>
        {phase==='cut' ? <button className="button primary" disabled={!version.props.length} onClick={()=>persist('annotate')}>完成切割，开始标注</button> :
        <><button className="button" onClick={()=>persist('cut')}>返回修改切割</button>
          <button className="button primary" onClick={()=>persist('annotate',true)}>提交作业并查看反馈</button></>}
      </div>}
    </div></fieldset>
  </section>;
}

function Assignment({id,token,onExit,onBack,user,identity,onAssign}) {
  const [reload,setReload]=useState(0);
  const [record,setRecord]=useState(null);
  const [conflict,setConflict]=useState(null);
  const [busy,setBusy]=useState(false);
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
  async function update(action,data,successMessage) {
    if(lock.current || conflict)return false;
    lock.current=true;setBusy(true);setError('');setMessage('');
    try {
      const result=await caseRequest(path+'/'+action,token,'POST',data);
      setRecord(result);setMessage(successMessage);return result;
    }catch(e){
      if(e.status===409 && action==='attempt'){
        try{
          const latest=await caseRequest(path,token);
          if(latest.attempt?.revision!==record.attempt.revision){
            setConflict({latest,local:data});
            return false;
          }
        }catch(reloadError){report(reloadError);return false;}
      }
      report(e);return false;
    }finally{lock.current=false;setBusy(false);}
  }
  const {standard,attempt}=record || {};
  return <div className="case-detail">
    <div className="case-bar"><button className="button" disabled={busy} onClick={()=>{if(allowBack())onBack();}}>{identity==='teacher'?'返回作业管理':'返回我的作业'}</button>
      <span className="teach-save-status" role="status">{message}</span>
    </div>
    {error && <p className="case-error" role="alert">{error}</p>}
    {standard ? <>
      {conflict && <DraftConflict guide={standard.guide} title={standard.title} text={standard.text} local={conflict.local}
        remote={conflict.latest.attempt} onReload={()=>{setRecord(conflict.latest);setReload(n=>n+1);setConflict(null);}}/>}
      <section className="panel case-box teach-detail-title"><div className="case-bar"><h1>{standard.title}</h1>{standard.managedByMe?<span>我发布的任务</span>:<Status value={taskStatus(standard)}/>}</div><p>{standard.type} · {standard.teacherName} · 标准版本 {standard.version} · 指南 {standard.guide.version}</p>
        <GuideRules guide={standard.guide}/>
        {standard.instructions && <p className="case-original">{standard.instructions}</p>}
        {standard.managedByMe && <>
          <details><summary>查看题面原文</summary><p className="case-original">{standard.text}</p></details>
          <div className="case-actions"><button className="button primary" onClick={()=>onAssign(id)}>分派此版本</button></div>
        </>}
        {!attempt && (standard.canClaim ? <div className="case-actions"><button className="button primary" disabled={busy} onClick={()=>update('claim',{},'已领取作业。')}>领取作业</button></div> : !standard.managedByMe && <p>{standard.claimRestriction}</p>)}
      </section>
      {attempt && <CopyNotice standard={standard} attempt={attempt}/>}
      {attempt?.status==='submitted' ? <TeachingFeedback feedback={attempt.feedback} text={standard.text} answerText={attempt.text || standard.text}/> :
       attempt && <AttemptEditor key={reload} actorId={user.id} record={record} busy={busy||!!conflict} save={data=>update('attempt',{...data,revision:attempt.revision},data.submit?'作业已提交并锁定。':'作业草稿已保存。')}/>}
    </> : !error && <p role="status">正在读取教学任务…</p>}
  </div>;
}

function StudentTasks({tasks,onOpen,term,setTerm,filter,setFilter}) {
  const filtered=tasks.filter(s=>(!filter || taskStatus(s)===filter) && containsTerm(term,s.title,s.teacherName,s.type));
  const assigned=filtered.filter(s=>s.assigned);
  const open=filtered.filter(s=>!s.assigned && taskStatus(s)!=='blocked');
  const blocked=filtered.filter(s=>!s.assigned && taskStatus(s)==='blocked');
  const key=JSON.stringify([filter,term]);
  const tabs=['','assigned','draft','submitted'];
  if(tasks.some(s=>taskStatus(s)==='blocked'))tabs.push('blocked');
  if(!tasks.length)return <section className="panel case-box teach-start">
    <h2>{filter==='submitted'?'暂无已提交的作业':'暂无可领取的作业'}</h2>
    <p>教师分派的作业和公开任务都会出现在这里。等待分派时，可以先用示例熟悉切割与标注。</p>
    <div className="case-actions"><a href="#work" className="button primary">去自主练习<Icon name="arrow" size={16}/></a></div>
  </section>;
  return <>
    <div className="teach-controls">
      <div className="teach-switch" role="group" aria-label="按作业进度筛选">
        {tabs.map(k=><button key={k} type="button" aria-pressed={filter===k} onClick={()=>setFilter(k)}>
          {progressNames[k] || '全部'} <span>{k?tasks.filter(s=>taskStatus(s)===k).length:tasks.length}</span>
        </button>)}
      </div>
      <input type="search" value={term} aria-label="搜索教学任务" placeholder="搜索任务、类型或教师" onChange={e=>setTerm(e.target.value)}/>
    </div>
    {!filtered.length && <div className="panel case-box">
      <div className="case-bar"><p>{filter==='submitted'&&!term?'暂无已提交的作业。':'没有符合筛选条件的任务。'}</p>
        <button className="button" onClick={()=>{setTerm('');setFilter('');}}>清空筛选</button></div>
    </div>}
    {!!assigned.length && <TaskList key={'mine'+key} title="分派给我的作业" items={assigned} onOpen={onOpen}/>}
    {!!open.length && <TaskList key={'open'+key} title="公开教学任务" items={open} onOpen={onOpen}/>}
    {!!blocked.length && <TaskList key={'blocked'+key} title="仅供查看" items={blocked} onOpen={onOpen}/>}
  </>;
}

function TeacherTasks({tasks,history,onOpen,onManage,onAssign,term,setTerm}) {
  const matched=tasks.filter(s=>containsTerm(term,s.title,s.type));
  return <>
    {!tasks.length?<section className="panel case-box teach-start">
      <h2>准备第一份教学任务</h2>
      <p>在“教学案例”中导入文书或内置样例，核校并发布标准答案，然后分派给学生。也可以从已定稿案件直接发布。</p>
    </section>:<>
      <div className="teach-controls">
        <input type="search" value={term} aria-label="搜索教学任务" placeholder="搜索任务或类型" onChange={e=>setTerm(e.target.value)}/>
        <button className="button primary" onClick={()=>onManage('progress')}>任务分派与进度<Icon name="arrow"/></button>
      </div>
      {matched.length?<TaskList key={term} managed title="我发布的任务" items={matched} onOpen={onOpen} onAssign={onAssign}/>
        :<div className="case-bar"><p>没有符合筛选条件的任务。</p>
          <button className="button" onClick={()=>setTerm('')}>清空筛选</button></div>}
    </>}
    {!!history.length && <details className="teacher-history" open={history.some(s=>s.attemptStatus!=='submitted')}>
      <summary>历史学生作业（{history.length}）</summary>
      <p>这些作业来自你担任学生的时期。可继续作答或查看已提交的反馈。</p>
      <TaskList title="历史答卷" items={history} onOpen={onOpen}/>
    </details>}
  </>;
}

function TeachingHome({token,onExit,initialMode,initialId,onHome,onManage,user:initialUser,identity}) {
  const [user,setUser]=useState(initialUser);
  const [standards,setStandards]=useState(null);
  const [id,setId]=useState(initialId);
  const [filter,setFilter]=useState(['draft','submitted'].includes(initialMode)?initialMode:'');
  const [term,setTerm]=useState('');
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const latest=useRef(0);
  async function refresh(){
    const generation=++latest.current;
    setBusy(true);setError('');
    try {
      const [me,list]=await Promise.all([caseRequest('/me',token),caseRequest('/standards',token)]);
      if(generation===latest.current){setUser(me.user);setStandards(list.standards);}
    }catch(e){if(generation===latest.current){if(e.status===401)onExit();else setError(e.message);}}
    finally{if(generation===latest.current)setBusy(false);}
  }
  useEffect(()=>{if(!initialId)refresh();return ()=>{latest.current++;};},[token]);
  const managed=identity==='teacher';
  const onAssign=standardId=>onManage('assign-'+standardId);
  if(!identitiesFor(user).includes(identity))return <p role="alert">教学身份已变化，请刷新页面。</p>;
  if(id)return <Assignment key={id} user={user} identity={identity} id={id} token={token} onExit={onExit} onAssign={onAssign}
    onBack={initialId && onHome ? onHome : ()=>{setId(null);refresh();}}/>;
  const tasksFor=scope=>standards.filter(s=>taskAudience(s,identity,user)===scope);
  return <div className="case-detail">
    <div className="page-heading"><h1>{managed?'作业管理':'我的作业'}</h1>
      <div className="case-actions">
        <button className="button" disabled={busy} onClick={refresh}>刷新教学任务</button>
        {managed && <button className="button" onClick={()=>onManage('manage')}><Icon name="book"/>管理教学案例</button>}
      </div>
    </div>
    {error && <p className="case-error" role="alert">{error}</p>}
    {busy && <p role="status">正在读取教学任务…</p>}
    {standards && (managed
      ? <TeacherTasks tasks={tasksFor('managed')} history={tasksFor('history')} onOpen={setId} onManage={onManage} onAssign={onAssign}
          term={term} setTerm={setTerm}/>
      : <StudentTasks tasks={tasksFor('personal')} onOpen={setId} term={term} setTerm={setTerm} filter={filter} setFilter={setFilter}/>)}
  </div>;
}

export default function TeachingWorkspace({user,identity,token,onExit,initialId,initialMode,onHome,onManage}) {
  const standardId=initialId?.startsWith('assign-') ? initialId.slice('assign-'.length) : undefined;
  const teacherPage=['manage','progress'].includes(initialMode) || !!standardId;
  const key=JSON.stringify([token,identity,initialMode,initialId]);
  if(teacherPage && (identity!=='teacher' || !user.isTeacher))return <p role="alert">需要教师身份。</p>;
  return <div className="case-ui teaching-space">
    {teacherPage
      ?<TeacherWorkspace key={key} actorId={user.id} token={token} onExit={onExit} onBack={onHome} onManage={onManage}
        candidates={initialMode==='manage'} standardId={standardId}/>
      :<TeachingHome user={user} identity={identity} key={key} token={token} onExit={onExit}
        initialMode={initialMode} initialId={initialId} onHome={onHome} onManage={onManage}/>}
  </div>;
}

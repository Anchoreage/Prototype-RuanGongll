import {GuideRules} from './GuideLibrary';
import React, {useEffect, useRef, useState} from 'react';
import {AccountForm,useCaseSession} from './CaseAccount';
import {caseRequest} from './CaseApi';
import {SpanEditor} from './CaseCut';
import {VersionEditor,versionFromSpans} from './CaseAnnotation';
import {validateRelations} from './data';
import TeachingFeedback from './TeachingFeedback';
import TeacherWorkspace from './TeacherWorkspace';
import DraftConflict from './DraftConflict';
import {CopyNotice,TextEditor} from './TemporaryText';
import './caseStyles.css';

const progressName={draft:'进行中',submitted:'已提交'};

function AttemptEditor({record,busy,save}) {
  const {standard,attempt}=record;
  const [phase,setPhase]=useState(attempt.phase || 'cut');
  const [editing,setEditing]=useState('');
  const text=attempt.text ?? standard.text;
  const [version,setVersion]=useState(()=>({props:attempt.props,rels:attempt.rels}));
  const [error,setError]=useState('');
  function changeSpans(spans) {
    const next=versionFromSpans(spans,version);
    // After inserting text, the original occupant of this range may have
    // moved but still owns its stable ID and all relation references.
    const ids=new Set(version.props.map(p=>p.id));
    for (const prop of next.props) if (ids.has(prop.id) && !version.props.includes(prop)) {
      prop.id='unit-'+crypto.randomUUID();
    }
    const problem=validateRelations(next.props,next.rels,{guide:standard.guide});
    if(problem){
      setError('该片段仍被引用。请先在标注步骤移除依赖它的关系。');
      return;
    }
    setVersion(next);setError('');
  }
  async function persist(nextPhase,submit=false) {
    setError('');
    if(nextPhase==='annotate' && !version.props.length){setError('请先框选至少一个片段。');return;}
    if(submit && version.props.some(p=>!p.label)){setError('请先为每个片段选择标签。');return;}
    const problem=validateRelations(version.props,version.rels,{guide:standard.guide});
    if(problem){setError(problem);return;}
    if(await save({...version,...(attempt.text ? {text} : {}),phase:nextPhase,submit}))setPhase(nextPhase);
  }
  return <section className="panel case-box">
    <h2>{phase==='cut'?'独立切割':'学生标注'}</h2>
    <fieldset disabled={busy} className="teaching-lock"><div className="teaching-editor">
      {editing ? <TextEditor standard={standard} attempt={attempt} version={version} restore={editing==='restore'}
        cancel={()=>setEditing('')} save={save}/> : phase==='cut' ? <>
        <div className="case-bar">
          <p>框选要素，再按自己划定的边界标注。</p>
          <div className="case-actions">
            <button className="button" onClick={()=>{setError('');setEditing('edit');}}>编辑临时文本</button>
            {attempt.text && <button className="case-link" onClick={()=>{setError('');setEditing('restore');}}>恢复题面原文</button>}
          </div>
        </div>
        <SpanEditor text={text} spans={version.props} onChange={changeSpans}/>
      </> : <>
        <p>为自己切分的片段逐一选择标签，并建立论证关系。提交后可查看与教师标准的逐项对照。</p>
        <VersionEditor item={{...standard,text}} version={version} setVersion={setVersion}/>
      </>}
      {error && <p className="case-error" role="alert">{error}</p>}
      {!editing && <div className="case-actions"><button className="button" onClick={()=>persist(phase)}>保存作业草稿</button>
        {phase==='cut' ? <button className="button primary" disabled={!version.props.length} onClick={()=>persist('annotate')}>完成切割，开始标注</button> :
        <><button className="button" onClick={()=>persist('cut')}>返回修改切割</button>
          <button className="button primary" onClick={()=>persist('annotate',true)}>提交作业并查看反馈</button></>}
      </div>}
    </div></fieldset>
  </section>;
}

function Assignment({id,token,onExit,onBack}) {
  const [record,setRecord]=useState(null);
  const [conflict,setConflict]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const lock=useRef(false);
  const path='/standards/'+encodeURIComponent(id);
  function report(e){if(e.status===401)onExit();else setError(e.message);}
  async function load(signal){
    const data=await caseRequest(path,token,'GET',undefined,signal);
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
      setRecord(result);setMessage(successMessage);return true;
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
    <div className="case-bar"><button className="button" disabled={busy} onClick={onBack}>返回教学任务列表</button></div>
    {error && <p className="case-error" role="alert">{error}</p>}
    {message && <p className="case-success" role="status">{message}</p>}
    {standard ? <>
      {conflict && <DraftConflict guide={standard.guide} title={standard.title} text={standard.text} local={conflict.local}
        remote={conflict.latest.attempt} onReload={()=>{setRecord(conflict.latest);setConflict(null);}}/>}
      <section className="panel case-box"><h2>{standard.title}</h2><p>{standard.type} · {standard.teacherName} · 标准版本 {standard.version} · 指南 {standard.guide.version}</p>
        <GuideRules guide={standard.guide}/>
        {standard.instructions && <p className="case-original">{standard.instructions}</p>}
        {!attempt && (standard.canClaim ? <div className="case-actions"><button className="button primary" disabled={busy} onClick={()=>update('claim',{},'已领取作业。')}>领取作业</button></div> : <p>{standard.claimRestriction}</p>)}
      </section>
      {attempt && <CopyNotice standard={standard} attempt={attempt}/>}
      {attempt?.status==='submitted' ? <TeachingFeedback feedback={attempt.feedback}/> :
       attempt && <AttemptEditor key={standard.id+':'+attempt.revision} record={record} busy={busy||!!conflict} save={data=>update('attempt',{...data,revision:attempt.revision},data.submit?'作业已提交并锁定。':'作业草稿已保存。')}/>}
    </> : !error && <p role="status">正在读取教学任务…</p>}
  </div>;
}

function TaskList({items,onOpen}) {
  return <ul className="case-list">{items.map(s=><li key={s.id}><div><strong>{s.title}</strong>
    <small>{s.teacherName} · 标准版本 {s.version} · 指南 {s.guideVersion} · {progressName[s.attemptStatus] || (s.canClaim?'可领取':'仅查看')}</small>
    {s.claimRestriction && !s.attemptStatus && <small>{s.claimRestriction}</small>}</div>
    <button className="button" onClick={()=>onOpen(s.id)}>{s.attemptStatus==='submitted'?'查看作业反馈':s.attemptStatus==='draft'?'继续作业':'查看任务'}</button></li>)}</ul>;
}

function TeachingHome({token,onExit}) {
  const [user,setUser]=useState(null);
  const [standards,setStandards]=useState([]);
  const [manage,setManage]=useState(false);
  const [id,setId]=useState(null);
  const [busy,setBusy]=useState(false);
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
  useEffect(()=>{refresh();return ()=>{latest.current++;};},[token]);
  async function logout(){
    setBusy(true);
    try{await caseRequest('/logout',token,'POST',{});onExit();}
    catch(e){if(e.status===401)onExit();else setError(e.message);}
    finally{setBusy(false);}
  }
  return <>
    <div className="case-account"><span>{user?'当前账号　'+(user.displayName||user.username)+'（'+user.username+'）':'正在读取账号'}</span><button className="button" disabled={busy} onClick={logout}>退出账号</button></div>
    {error && <p className="case-error" role="alert">{error}</p>}
    {manage && user?.canCreate ? <TeacherWorkspace token={token} onExit={onExit} onBack={()=>{setManage(false);refresh();}}/> :
     id ? <Assignment key={id} id={id} token={token} onExit={onExit} onBack={()=>{setId(null);refresh();}}/> :
      <div className="case-detail">
        <div className="case-bar"><button className="button" disabled={busy} onClick={refresh}>刷新教学任务</button>
          {user?.canCreate && <button className="button primary" onClick={()=>setManage(true)}>管理教学样例</button>}</div>
        <section className="panel case-box"><h2>分派给我的作业</h2>
          {!busy && !error && !standards.some(s=>s.assigned) && <p>暂无指派给你的作业。</p>}
          <TaskList items={standards.filter(s=>s.assigned)} onOpen={setId}/>
        </section>
        <section className="panel case-box"><h2>公开教学任务</h2>
          {user?.canCreate && <p>在“案件协作”打开已定稿的案件，核对后可发布公开练习。</p>}
          {!busy && !error && !standards.some(s=>!s.assigned) && <p>暂无公开任务。</p>}
          <TaskList items={standards.filter(s=>!s.assigned)} onOpen={setId}/>
        </section>
      </div>}
  </>;
}

export default function TeachingWorkspace() {
  const [token,session]=useCaseSession();
  return <div className="case-ui"><div className="page-heading"><div><h1>教学任务</h1><p>领取案件作业，提交后查看切割、标签与关系的逐项反馈。</p></div></div>
    {token?<TeachingHome key={token} token={token} onExit={()=>session('')}/>:<AccountForm teaching onSession={session}/>}
  </div>;
}

import Assignment from './Assignment';
import React, {useEffect, useRef, useState} from 'react';
import {TaskList} from './TeachingUI';
import {containsTerm,progressNames,taskAudience,taskStatus} from './teachingProgress';
import {identitiesFor} from './identities';
import Icon from './Icon';
import {caseRequest} from './CaseApi';
import TeacherWorkspace from './TeacherWorkspace';
import './caseStyles.css';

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

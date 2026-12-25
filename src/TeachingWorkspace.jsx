import Assignment from './Assignment';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {RefreshButton,RefreshError} from './SharedUI';
import {TaskList} from './TeachingUI';
import {containsTerm,filterStudentTasks,studentGroup,progressNames,taskAudience} from './teachingProgress';
import {studentTasks} from './workspaceLists';
import {identitiesFor,teachingFilters,teachingLocation} from './identities';
import Icon from './Icon';
import {caseRequest} from './CaseApi';
import TeacherWorkspace,{TeachingHeader} from './TeacherWorkspace';
import './caseStyles.css';

function StudentTasks({tasks,term,setTerm,filter,setFilter,list}) {
  const filtered=filterStudentTasks(tasks,filter).filter(s=>containsTerm(term,s.title,s.teacherName,s.type));
  const assigned=filtered.filter(s=>!['open','blocked'].includes(studentGroup(s)));
  const open=filtered.filter(s=>studentGroup(s)==='open');
  const blocked=filtered.filter(s=>studentGroup(s)==='blocked');
  const names={...progressNames,'':'全部',open:'公开练习'};

  if(!tasks.length)return <section className="panel case-box teach-start">
    <h2>{filter==='submitted'?'暂无已提交的作业':'暂无可领取的作业'}</h2>
    <p>教师分派的作业和公开任务都会出现在这里。等待分派时，可以先用示例熟悉切割与标注。</p>
    <div className="case-actions"><a href="#work" className="button primary">去自主练习<Icon name="arrow" size={16}/></a></div>
  </section>;
  return <>
    <div className="teach-controls">
      <div className="teach-switch">
        <button type="button" aria-pressed={filter==='pending'} onClick={()=>setFilter('pending')}
          aria-describedby="pending-description">待办 <span>{filterStudentTasks(tasks,'pending').length}</span></button>
        <small id="pending-description">{progressNames.assigned} + {progressNames.draft}</small>
      </div>
      <div className="teach-switch student-filters" role="group" aria-label="按作业进度筛选">
        {teachingFilters.filter(k=>k!=='pending').map(k=><button key={k} type="button" aria-pressed={filter===k} onClick={()=>setFilter(k)}>
          {names[k]} <span>{filterStudentTasks(tasks,k).length}</span>
        </button>)}
      </div>
      <input type="search" value={term} aria-label="搜索教学任务" placeholder="搜索任务、类型或教师" onChange={e=>setTerm(e.target.value)}/>
    </div>
    {!filtered.length && <div className="panel case-box">
      <div className="case-bar"><p>{!term && filter==='submitted'?'暂无已提交的作业。':!term && filter==='pending'?'暂无待办教学作业。':'没有符合筛选条件的任务。'}</p>
        <button className="button" onClick={()=>{setTerm('');setFilter('');}}>清空筛选</button></div>
    </div>}
    {!!assigned.length && <TaskList title="个人作业" items={assigned} {...list('mine')}/>}
    {!!open.length && <TaskList title="公开练习" items={open} {...list('open')}/>}
    {!!blocked.length && <TaskList title="仅供查看" items={blocked} {...list('blocked')}/>}
  </>;
}

function TeacherTasks({tasks,history,onAssign,term,setTerm,list,expanded,onExpand}) {
  const matched=tasks.filter(s=>containsTerm(term,s.title,s.type));
  return <>
    {!tasks.length?<section className="panel case-box teach-start">
      <h2>准备第一份教学任务</h2>
      <p>从研究定稿新建，或导入内置样例与本地文书，核校后发布。</p>
    </section>:<>
      <div className="teach-controls">
        <input type="search" value={term} aria-label="搜索教学任务" placeholder="搜索任务或类型" onChange={e=>setTerm(e.target.value)}/>
      </div>
      {matched.length?<TaskList managed title="我发布的任务" items={matched} onAssign={onAssign} {...list('managed')}/>
        :<div className="case-bar"><p>没有符合筛选条件的任务。</p>
          <button className="button" onClick={()=>setTerm('')}>清空筛选</button></div>}
    </>}
    {!!history.length && <details className="teacher-history" open={expanded??history.some(s=>s.attemptStatus!=='submitted')}
      onToggle={event=>onExpand(event.currentTarget.open)}>
      <summary>历史学生作业（{history.length}）</summary>
      <p>这些作业来自你担任学生的时期。可继续作答或查看已提交的反馈。</p>
      <TaskList title="历史答卷" items={history} {...list('history')}/>
    </details>}
  </>;
}

function TaskDirectory({token,onExit,initialFilter,view,scrollRef,go,route,onManage,user:initialUser,identity}) {
  const [user,setUser]=useState(initialUser);
  const [standards,setStandards]=useState(null);
  const [filters,setFilters]=useState(()=>view || {filter:initialFilter,term:'',pages:{}});
  const {term,filter,pages,expanded,anchor}=filters;
  const restore=useRef(view);
  function update(patch){
    setFilters(current=>({...current,...patch}));
  }
  function setTerm(value){update({term:value,pages:{},anchor:null});}
  function setFilter(value){update({filter:value,pages:{},anchor:null});}
  function open(id,assign=false){
    const returnView={term,filter,pages,expanded,anchor:id,scrollTop:scrollRef.current.scrollTop};
    go('teaching/'+(assign?'assign-':'')+id,{from:route,returnView});
  }
  function list(key){
    return {onOpen:open,page:pages[key]||1,anchor,
      onPage:page=>update({pages:{...pages,[key]:page},anchor:null})};
  }
  useLayoutEffect(()=>{
    if(!standards || !restore.current)return;
    const {anchor,scrollTop}=restore.current;
    restore.current=null;
    const pane=scrollRef.current;
    pane.scrollTop=scrollTop;
    const task=pane.querySelector('[data-open-task="'+CSS.escape(anchor)+'"]');
    if(!task)return;
    task.focus({preventScroll:true});
    task.scrollIntoView({block:'nearest'});
  },[standards,scrollRef]);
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
  useEffect(()=>{refresh();return ()=>{latest.current++;};},[token]);
  const managed=identity==='teacher';
  if(!identitiesFor(user).includes(identity))return <p role="alert">教学身份已变化，请刷新页面。</p>;
  const tasksFor=scope=>standards.filter(s=>taskAudience(s,identity,user)===scope);
  return <div className="case-detail">
    {managed ? <TeachingHeader view="" onManage={onManage}/> :
      <div className="page-heading"><h1>我的作业</h1>
        <RefreshButton busy={busy} onClick={refresh} label="刷新教学任务" icon/>
      </div>}
    <RefreshError message={error} hasData={!!standards} onDismiss={()=>setError('')}/>
    {busy && !standards && <p role="status">正在读取教学任务…</p>}
    {standards && (managed
      ? <TeacherTasks tasks={tasksFor('managed')} history={tasksFor('history')} list={list} onAssign={id=>open(id,true)}
          term={term} setTerm={setTerm} expanded={expanded} onExpand={value=>update({expanded:value})}/>
      : <StudentTasks tasks={studentTasks(tasksFor('personal'))} list={list} term={term} setTerm={setTerm} filter={filter} setFilter={setFilter}/>)}
  </div>;
}

export default function TeachingWorkspace({user,identity,token,onExit,route,origin,view,go,scrollRef}) {
  const destination=teachingLocation(route);
  const onManage=next=>go(next?'teaching/'+next:'teaching');
  const fromList=origin && teachingLocation(origin)?.kind==='list';
  const back=()=>fromList?history.back():go('teaching',{replace:true});
  if(destination.kind==='teacher' && (identity!=='teacher' || !user.isTeacher))return <p role="alert">需要教师身份。</p>;
  if(!identitiesFor(user).includes(identity))return <p role="alert">教学身份已变化，请刷新页面。</p>;
  return <div className="case-ui teaching-space">
    {destination.kind==='teacher'
      ? <TeacherWorkspace actorId={user.id} token={token} onExit={onExit} onManage={onManage}
          view={destination.view} standardId={destination.standardId}/>
      : destination.kind==='task'
        ? <Assignment user={user} identity={identity} id={destination.standardId} token={token} onExit={onExit}
            onBack={back} onAssign={id=>onManage('assign-'+id)}/>
        : <TaskDirectory user={user} identity={identity} token={token} onExit={onExit} initialFilter={destination.filter}
            view={view} route={route} go={go} scrollRef={scrollRef} onManage={onManage}/>}
  </div>;
}

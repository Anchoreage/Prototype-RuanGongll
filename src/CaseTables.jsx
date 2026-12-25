import React from 'react';
import Icon from './Icon';
import {STAGES,caseRole,caseDuty} from './caseQueue';
import {resultLabel,outcomeNames} from './casePurpose';
import {progressNames,taskStatus} from './teachingProgress';
import './overview.css';
import {caseForAttempt} from './data';
import {PracticeTime} from './PracticeRecords';

export const reviewTodo=c=>Boolean(c.todo && ['unify','elementReview','review'].includes(c.stage) && !['补派裁定者','核对原文'].includes(c.todo));
const actions={cut:'继续切割',unify:'裁定边界',elements:'标注要素',elementReview:'复核要素',annotate:'继续标注',review:'裁定标注',final:'查看定稿'};
function action(c) {
  if(c.supersededBy)return '查看原案';
  if(c.todo==='补派裁定者'||c.todo==='核对原文')return c.todo;
  return c.todo || c.stage==='final' ? actions[c.stage] : '查看进度';
}
function Stage({item}) {
  const tone=item.stage==='final'?'done':reviewTodo(item)||item.todo==='补派裁定者'?'review':item.todo?'active':'';
  return <><span className={'stage-tag '+tone}>{item.supersededBy?'已修订':STAGES[item.stage]}</span>
    {item.sourceVersion>1 && <small> 原文 v{item.sourceVersion}</small>}
    {item.pendingSourceReports>0 && <small> {item.pendingSourceReports} 条原文反馈</small>}</>;
}

export function OutcomeTabs({items,value,onChange}){
  return <div className="teach-switch" role="group" aria-label="按成果类型筛选">
    {Object.entries(outcomeNames).map(([key,label])=>{
      const count=items.filter(c=>c.outcome===key).length;
      return key==='unverified' && !count?null:<button type="button" key={key} aria-pressed={value===key}
        onClick={()=>onChange(key)}>{label} · {count}</button>;
    })}
  </div>;
}

function OpenTitle({title,onOpen,disabled}) {
  const suffix=title?.match(/[（(][^（）()]{1,10}[）)]$/u)?.[0];
  return <button type="button" className="table-title" title={title} onClick={onOpen} disabled={disabled}>
    <Icon name="file" size={19}/><span>{suffix?<>{title.slice(0,-suffix.length)}<span className="title-suffix">{suffix}</span></>:title}</span>
  </button>;
}

const badge={display:'inline-block',padding:'2px 6px',borderRadius:4,background:'var(--subtle)'};
function Participants({progress}) {
  if(!progress)return '—';
  return <div style={{whiteSpace:'normal',overflowWrap:'anywhere',maxWidth:'24em'}}>
    <div className="case-actions" style={{gap:4}}>
      {progress.annotators.map(a=><small key={a.userId} style={a.submitted?{...badge,background:'var(--green-soft)',color:'var(--green)'}:badge}>
        {a.displayName} {a.submitted?'✓':'待交'}
      </small>)}
    </div>
    <small className="case-hint">裁定者　{progress.reviewers.map(r=>r.displayName).join('、')||'待分配'}</small>
  </div>;
}

export function CaseRows({items,user,onOpen,busy,compact=false,lead=user.canCreate,sort,onSort}) {
  const showProgress=lead && !compact && items.some(c=>c.participantProgress);
  function heading(key,title) {
    if(compact)return <th scope="col">{title}</th>;
    const active=sort.key===key;
    return <th scope="col" aria-sort={active?sort.desc?'descending':'ascending':'none'}>
      <button onClick={()=>onSort({key,desc:active&&!sort.desc})}>{title}<span aria-hidden="true">{active?sort.desc?' ↓':' ↑':' ↕'}</span></button>
    </th>;
  }
  return <div className="studio-table"><table aria-label={compact?'待办案件':'案件列表'}>
    <thead><tr>{heading('title','案件名称')}{!compact && heading('type','案例类型')}{heading('stage','当前阶段')}
      {showProgress && <th scope="col">参与人与进度</th>}
      <th scope="col">我的职责</th>{!compact && heading('createdAt','创建日期')}<th scope="col">操作</th>
    </tr></thead>
    <tbody>{items.map(c=><tr key={c.id}>
      <td><OpenTitle title={c.title} disabled={busy} onOpen={()=>onOpen(c.id)}/><small className="case-hint">{resultLabel(c)}</small>
        {!compact && c.guideVersion && <> <small style={badge}>指南 {c.guideVersion}</small></>}</td>
      {!compact && <td>{c.type}</td>}
      <td><Stage item={c}/></td>
      {showProgress && <td><Participants progress={c.participantProgress}/></td>}
      <td>{caseRole(c,user.id)}</td>
      {!compact && <td>{String(c.createdAt??'').slice(0,10)}</td>}
      <td><button className="link-action" data-open-case={c.id} disabled={busy} onClick={()=>onOpen(c.id)}>{action(c)}<Icon name="arrow" size={17}/></button></td>
    </tr>)}</tbody>
  </table></div>;
}

function Overview({metrics,metricsTitle,actions,children}) {
  const stats=<div className="panel overview-numbers">
    {metrics.map(([icon,label,n,open])=><button key={label} onClick={open}>
      <span><Icon name={icon} size={32}/></span>
      <div>{label}<strong>{n}</strong></div>
    </button>)}
  </div>;
  return <div className="dashboard account-overview">
    <div className="case-bar overview-masthead"><h1>工作概览</h1>{actions}</div>
    {metricsTitle?<section className="overview-metrics"><h2>{metricsTitle}</h2>{stats}</section>:stats}
    {children}
  </div>;
}

function RecentTasks({tasks,go,teacher=false}){
  const title=teacher?'最近发布':'待我完成';
  const open=task=>go('teaching/'+task.id);
  return <section className="panel overview-block">
    <div className="case-bar"><h2>{title}</h2>
      <button className="link-action" onClick={()=>go(teacher?'teaching':'teaching/pending')}>{teacher?'查看全部发布':'查看全部'}<Icon name="arrow"/></button>
    </div>
    {tasks.length ? <div className="studio-table"><table aria-label={title}><thead><tr>
      <th scope="col">任务名称</th><th scope="col">任务版本</th><th scope="col">{teacher?'已交 / 定向分派':'状态'}</th><th scope="col">操作</th>
    </tr></thead><tbody>{tasks.slice(0,5).map(s=><tr key={s.id}>
      <td><OpenTitle title={s.title} onOpen={()=>open(s)}/></td>
      <td>版本 {s.version}</td>
      <td>{teacher?(s.progress.total?s.progress.submitted+' / '+s.progress.total:'未分派')
        :<span className={'stage-tag '+taskStatus(s)}>{progressNames[taskStatus(s)]}</span>}</td>
      <td><button className="link-action" onClick={()=>open(s)}>{teacher?'查看任务':s.attemptStatus==='submitted'?'查看反馈':'进入任务'}<Icon name="arrow" size={17}/></button></td>
    </tr>)}</tbody></table></div>
    :<div className="table-empty practice-start">{teacher?'尚未发布作业。核校教学案例后即可发布标准答案。':'暂无待办作业。'}
      <button className="link-action" onClick={()=>go(teacher?'teaching/manage':'teaching/open')}>
        {teacher?'准备教学案例':'查看公开练习'}<Icon name="arrow"/>
      </button>
    </div>}
  </section>;
}

export function StudentOverview({tasks,assignments,go,practice,onNewPractice,onPracticeRecords}) {
  const metrics=[
    ['todo','我的待办',assignments.length,()=>go('todo')],
    ['pen','作答中',tasks.filter(s=>s.attemptStatus==='draft').length,()=>go('teaching/draft')],
    ['final','已提交',tasks.filter(s=>s.attemptStatus==='submitted').length,()=>go('teaching/submitted')],
    ['teach','公开练习',tasks.filter(s=>!s.assigned&&!s.attemptStatus&&s.canClaim).length,()=>go('teaching/open')]
  ];
  const {recordId,recordName,savedAt,state,unsaved}=practice;
  const title=caseForAttempt(state).title;
  return <Overview metrics={metrics} metricsTitle="教师发布的作业">
    <RecentTasks tasks={assignments} go={go}/>
    <section className="panel overview-block overview-practice" aria-label="自主练习">
      <div className="case-bar">
        <h2>自主练习</h2>
        <button className="link-action" aria-haspopup="dialog" onClick={onPracticeRecords}><Icon name="folder"/>练习记录</button>
      </div>
      <div className="local-practice">
        {recordId?<div>
          <h3><span>最近练习</span>{recordName||title}</h3>
          {recordName && <p>{title}</p>}
          <p>{state.submitted?'已提交':state.stage==='revision'?'复核修订':'标注中'} · {state.props.length} 个要素 · {state.rels.length} 条关系</p>
          <p>{unsaved?'有未保存的修改':<>当前浏览器保存于 <PracticeTime value={savedAt}/></>}</p>
        </div>:<p>练习进度仅保存在当前浏览器，不计入作业统计。</p>}
        <div className="case-actions">
          {state.submitted && <button className="link-action" onClick={()=>go('feedback')}>查看练习反馈</button>}
          <button className="button" onClick={state.submitted?onNewPractice:()=>go('work')}>
            <Icon name="pen"/>{recordId&&!state.submitted?'继续标注':'开始练习'}
          </button>
        </div>
      </div>
    </section>
  </Overview>;
}

export function TeacherOverview({standards,candidates,go}) {
  const tasks=standards.filter(s=>s.managedByMe).reverse();
  const count=field=>tasks.reduce((sum,s)=>sum+s.progress[field],0);
  const progress=()=>go('teaching/progress');
  const metrics=[
    ['book','待核校',candidates.filter(c=>c.status==='draft').length,()=>go('teaching/manage')],
    ['file','发布版本',tasks.length,()=>go('teaching')],
    ['users','定向分派',count('total'),progress],
    ['final','已交作业',count('submitted'),progress]
  ];
  return <Overview metrics={metrics} actions={<div className="case-actions">
    <button className="button" onClick={()=>go('teaching/new')}><Icon name="plus"/>新建教学任务</button>
    <button className="button" onClick={()=>go('lecture')}><Icon name="projector"/>开始课堂讲解</button>
    <button className="button primary" onClick={progress}><Icon name="users"/>任务分派与进度</button>
  </div>}>
    <RecentTasks tasks={tasks} go={go} teacher/>
  </Overview>;
}

function ManagedProgress({cases,go}){
  const counts=new Map();
  for(const item of cases)counts.set(item.stage,(counts.get(item.stage)||0)+1);
  return <section className="panel overview-block">
    <div className="case-bar"><h2>我创建的案件 · {cases.length} 件</h2>
      <button className="link-action" onClick={()=>go('manage')}>管理案件<Icon name="arrow"/></button>
    </div>
    {cases.length?<dl className="managed-progress" aria-label="所管案件阶段分布">
      {Object.entries(STAGES).map(([key,label])=><div key={key} data-empty={!counts.has(key)}>
        <dt>{label}</dt><dd>{counts.get(key)||0}</dd>
      </div>)}
    </dl>:<p className="table-empty">尚未创建案件。可导入一篇文书，也可批量导入并分派给研究员。</p>}
  </section>;
}

export function ResearchOverview({cases,lead,user,go,createButtons,onOpen,busy,queue}) {
  const personal=cases.filter(c=>caseDuty(c,user.id));
  const managed=lead && cases.filter(c=>c.creatorId===user.id);
  const metrics=[
    ['todo','我的待办',queue.length,()=>go('todo')],
    ['judge','其中待裁定',queue.filter(reviewTodo).length,()=>go('cases/review')],
    ['folder','我的案件',personal.length,()=>go('cases')],
    ['final','正式已定稿',cases.filter(c=>c.outcome==='formal').length,()=>go('cases/final')]
  ];
  return <Overview metrics={metrics} actions={createButtons}>
    <section className="panel overview-block">
      <div className="case-bar"><h2>我的待办</h2><button className="link-action" onClick={()=>go('todo')}>查看全部<Icon name="arrow"/></button></div>
      {queue.length?<CaseRows items={queue.slice(0,5)} user={user} onOpen={onOpen} busy={busy} compact/>
        :<div className="table-empty practice-start">{personal.length?'已处理完当前案件待办。':'暂无分派给你的标注或裁定任务。'}
          <button className="link-action" onClick={()=>go('guide')}>查看标注指南<Icon name="arrow"/></button>
        </div>}
    </section>
    {lead && <ManagedProgress cases={managed} go={go}/>}
  </Overview>;
}

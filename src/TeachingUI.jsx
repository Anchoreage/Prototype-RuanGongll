import React from 'react';
import {releaseLabel} from './PublicationControls';
import Icon from './Icon';
import {resultLabel} from './casePurpose';
import {Pages} from './SharedUI';
import {pageOf,progressNames,studentGroup} from './teachingProgress';
export {Pages,Drawer} from './SharedUI';

export function Status({value}) {
  return <span className={'teach-status '+value}>{value==='open'?'可自领':progressNames[value]}</span>;
}

export function Completion({totals}) {
  const {completion,submitted,total}=totals;
  return <div className="teach-completion">
    {completion!==null && <progress aria-label="作业完成率" max={total} value={submitted}/>}
    <strong>{completion===null?'—':Number((completion*100).toFixed(1))+'%'}</strong>
  </div>;
}

export function TaskList({title,items,onOpen,managed=false,onAssign,page,onPage,anchor}) {
  // Claiming or submitting a task can move its row, even to another group.
  const size=10;
  const index=anchor?items.findIndex(item=>item.id===anchor):-1;
  const info=pageOf(items,index<0?page:Math.floor(index/size)+1,size);
  return <section className="panel case-box">
    <div className="case-bar"><h2>{title}</h2><small>共 {info.total} 项</small></div>
    <div className="teaching-table"><table aria-label={title}>
      <thead><tr>{['任务名称',managed?'发布时间':'教师','题面标准',managed?'已提交 / 分派':'状态','操作'].map(t=><th scope="col" key={t}>{t}</th>)}</tr></thead>
      <tbody>{info.items.map(s=><tr key={s.id}>
        <td><div className="teach-title"><Icon name="file" size={17}/><div><b>{s.title}</b>
          <small>{s.type} · <span style={{background:'var(--subtle)',padding:'2px 5px',borderRadius:4}}>指南 {s.guideVersion}</span></small>
          {managed && <small>{releaseLabel(s)}</small>}
          {managed && s.sourceResult && <small>{resultLabel(s.sourceResult)}</small>}
          {!managed && s.claimRestriction && !s.attemptStatus && <small>{s.claimRestriction}</small>}</div></div></td>
        {managed?<td data-label="发布时间">{new Date(s.publishedAt).toLocaleString('zh-CN')}</td>:<td data-label="教师">{s.teacherName}</td>}
        <td><strong style={{color:'var(--accent)',background:'var(--green-soft)',padding:'3px 7px',borderRadius:4,whiteSpace:'nowrap'}}>题面标准 v{s.version}</strong></td>
        {managed?<td data-label="已提交 / 分派">{s.progress.total?s.progress.submitted+' / '+s.progress.total:'未分派'}{s.access==='open' && <div className="case-hint">自行领取 {s.selfClaims} 人</div>}</td>
          :<td data-label="状态"><Status value={studentGroup(s)}/></td>}
        <td>{managed && onAssign && <button className="teach-link" onClick={()=>onAssign(s.id)}>分派此版本</button>}
          <button className="teach-link" data-open-task={s.id} onClick={()=>onOpen(s.id)}>
          {s.attemptStatus==='submitted'?'查看作业反馈':s.attemptStatus==='draft'?'继续作业':'查看任务'}<Icon name="arrow" size={16}/>
        </button></td>
      </tr>)}</tbody>
    </table></div>
    <Pages name={title} info={info} onPage={onPage}/>
  </section>;
}

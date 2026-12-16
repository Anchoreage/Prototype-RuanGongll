import React,{useState} from 'react';
import Icon from './Icon';
import {STAGES,caseRole} from './caseQueue';
import {Pages} from './SharedUI';
import {pageOf,progressNames,taskStatus} from './teachingProgress';
import './overview.css';

export const reviewTodo=c=>Boolean(c.todo && ['unify','elementReview','review'].includes(c.stage) && c.todo!=='补派裁定者');
const actions={cut:'继续切割',unify:'裁定边界',elements:'标注要素',elementReview:'复核要素',annotate:'继续标注',review:'裁定标注',final:'查看定稿'};
function action(c) {
  if(c.todo==='补派裁定者')return c.todo;
  return c.todo || c.stage==='final' ? actions[c.stage] : '查看进度';
}
function Stage({item}) {
  const tone=item.stage==='final'?'done':reviewTodo(item)||item.todo==='补派裁定者'?'review':item.todo?'active':'';
  return <span className={'stage-tag '+tone}>{STAGES[item.stage]}</span>;
}

function OpenTitle({title,onOpen,disabled}) {
  const suffix=title?.match(/[（(][^（）()]{1,10}[）)]$/u)?.[0];
  return <button type="button" className="table-title" title={title} onClick={onOpen} disabled={disabled}>
    <Icon name="file" size={19}/><span>{suffix?<>{title.slice(0,-suffix.length)}<span className="title-suffix">{suffix}</span></>:title}</span>
  </button>;
}

export function CaseRows({items,user,onOpen,busy,compact=false,sort,onSort}) {
  function heading(key,title) {
    if(compact)return <th scope="col">{title}</th>;
    const active=sort.key===key;
    return <th scope="col" aria-sort={active?sort.desc?'descending':'ascending':'none'}>
      <button onClick={()=>onSort({key,desc:active&&!sort.desc})}>{title}<span aria-hidden="true">{active?sort.desc?' ↓':' ↑':' ↕'}</span></button>
    </th>;
  }
  return <div className="studio-table"><table aria-label={compact?'待办案件':'案件列表'}>
    <thead><tr>{heading('title','案件名称')}{!compact && heading('type','案例类型')}{heading('stage','当前阶段')}
      <th scope="col">我的角色</th>{!compact && heading('createdAt','创建日期')}<th scope="col">操作</th>
    </tr></thead>
    <tbody>{items.map(c=><tr key={c.id}>
      <td><OpenTitle title={c.title} disabled={busy} onOpen={()=>onOpen(c.id)}/></td>
      {!compact && <td>{c.type}</td>}
      <td><Stage item={c}/></td>
      <td>{caseRole(c,user.id)}</td>
      {!compact && <td>{String(c.createdAt??'').slice(0,10)}</td>}
      <td><button className="link-action" data-open-case={c.id} disabled={busy} onClick={()=>onOpen(c.id)}>{action(c)}<Icon name="arrow" size={17}/></button></td>
    </tr>)}</tbody>
  </table></div>;
}

export function Overview({cases,standards,user,go,createButtons,onOpen,busy,queue}) {
  const tasks=standards.filter(s=>s.assigned||s.attemptStatus||s.canClaim);
  const rank=s=>s.attemptStatus==='draft'?0:s.attemptStatus==='submitted'?3:s.assigned?1:2;
  tasks.sort((a,b)=>rank(a)-rank(b));
  const metrics=[
    ['todo','我的待办',queue.length,()=>go('todo')],
    ['judge','其中待裁定',cases.filter(reviewTodo).length,()=>go('adjudication')],
    ['pen','作答中',tasks.filter(s=>s.attemptStatus==='draft').length,()=>go('teaching/draft')],
    ['final','已定稿',cases.filter(c=>c.stage==='final').length,()=>go('cases/final')]
  ];
  return <div className="dashboard account-overview">
    <div className="case-bar overview-masthead"><h1>工作概览</h1>{createButtons}</div>
    <div className="panel overview-numbers">
      {metrics.map(([icon,label,n,open])=><button key={label} onClick={open}>
        <span><Icon name={icon} size={32}/></span>
        <div>{label}<strong>{n}</strong></div>
      </button>)}
    </div>
    <section className="panel overview-block">
      <div className="case-bar"><h2>教学任务</h2>
        <div className="case-actions">{user.canCreate && <button className="link-action" onClick={()=>go('teaching/manage')}>管理教学样例</button>}
          <button className="link-action" onClick={()=>go('teaching')}>全部任务<Icon name="arrow"/></button>
        </div>
      </div>
      {tasks.length ? <div className="studio-table"><table aria-label="近期教学任务"><thead><tr>
        <th scope="col">任务名称</th><th scope="col">任务版本</th><th scope="col">状态</th><th scope="col">操作</th>
      </tr></thead><tbody>{tasks.slice(0,3).map(s=><tr key={s.id}>
        <td><OpenTitle title={s.title} onOpen={()=>go('teaching/'+s.id)}/></td>
        <td>版本 {s.version}</td><td><span className={'stage-tag '+taskStatus(s)}>{progressNames[taskStatus(s)]}</span></td>
        <td><button className="link-action" onClick={()=>go('teaching/'+s.id)}>{s.attemptStatus==='submitted'?'查看反馈':'进入任务'}<Icon name="arrow" size={17}/></button></td>
      </tr>)}</tbody></table></div> : <div className="table-empty practice-start">暂无可领取的教学任务。
        <button className="link-action" onClick={()=>go('work')}>用课程示例练习<Icon name="arrow"/></button>
      </div>}
    </section>
    <section className="panel overview-block">
      <div className="case-bar"><h2>我的待办</h2><button className="link-action" onClick={()=>go('todo')}>查看全部<Icon name="arrow"/></button></div>
      {queue.length ? <CaseRows items={queue.slice(0,5)} user={user} onOpen={onOpen} busy={busy} compact/>
       : <p className="table-empty">暂无待办。分派给你的切割、标注和裁定任务会出现在这里。</p>}
    </section>
  </div>;
}

export function People({users,busy,onGrant}) {
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(1);
  const info=pageOf(users.filter(u=>(u.username+' '+u.displayName).toLowerCase().includes(query.trim().toLowerCase())),page);
  return <section className="panel case-box">
    <div className="case-bar"><h1>人员与权限</h1>
      <input type="search" aria-label="搜索人员" placeholder="搜索姓名或用户名" value={query} onChange={e=>{setPage(1);setQuery(e.target.value);}}/>
    </div>
    <p>创建者可以新建案件、分派人员和管理教学任务。案件中的具体角色由每次分派决定。</p>
    <div className="studio-table"><table aria-label="人员与权限"><thead><tr><th>姓名</th><th>用户名</th><th>权限</th><th>操作</th></tr></thead>
      <tbody>{info.items.map(u=><tr key={u.id}><td>{u.displayName || u.username}</td><td>{u.username}</td>
        <td>{u.isAdmin?'管理员':u.canCreate?'创建者':'普通账号'}</td>
        <td>{!u.isAdmin && <button className="link-action" disabled={busy} onClick={()=>onGrant(u)}>{u.canCreate?'撤回创建权限':'授予创建权限'}</button>}</td></tr>)}</tbody>
    </table></div>
    {!info.total && <p className="table-empty">没有符合条件的账号。</p>}
    <Pages name="人员" info={info} onPage={setPage}/>
  </section>;
}

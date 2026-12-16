import React,{useRef,useState} from 'react';
import Dialog from './Dialog';
import Icon from './Icon';
import {Pages} from './SharedUI';
import {pageOf} from './teachingProgress';
import './people.css';

const states={active:'正常',pending:'待改密',disabled:'已停用'};
const stateOf=person=>person.disabled?'disabled':person.mustChangePassword?'pending':'active';
const actions={
  reset:{title:'重置密码',confirm:'确认重置',change:'reset-password',
    detail:'原密码将失效，所有已登录设备都会退出。系统将生成一份临时密码，请交给本人在 24 小时内登录并设置新密码。'},
  disable:{title:'停用账号',confirm:'确认停用',change:{disabled:true},
    detail:'所有已登录设备都会退出。停用期间无法登录或接受新分派，原有案件、作业和记录将保留。'},
  restore:{title:'恢复账号',confirm:'确认恢复',change:{disabled:false},
    detail:'恢复后可以重新登录，原有案件和作业仍会保留。之前的登录会话已失效。'}
};

function AccountName({person}){
  return <div className="people-identity">
    <strong>{person.displayName||person.username}</strong>
    {person.displayName && person.displayName!==person.username && <small>{person.username}</small>}
  </div>;
}

function AccountAction({person,action,onUpdate,busy,onClose}){
  const {title,confirm,detail,change}=actions[action];
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const [copyNotice,setCopyNotice]=useState('');
  const field=useRef(null);
  async function apply(){
    setError('');
    try{
      const result=await onUpdate(person.id,change);
      if(!result)return;
      if(action==='reset')setPassword(result.temporaryPassword);
      else onClose(action==='disable'?'已停用账号':'已恢复账号');
    }catch(e){setError(e.message);}
  }
  async function copy(){
    try{
      await navigator.clipboard.writeText(password);
      setCopyNotice('已复制临时密码。');
    }catch{
      field.current?.select();
      setCopyNotice('请手动复制选中的临时密码。');
    }
  }
  return <Dialog title={password?'临时密码已生成':title} className="people-dialog" busy={busy} onClose={()=>onClose()}>
    <div className="people-target">
      <Icon name="user" size={22}/><AccountName person={person}/>
    </div>
    {password ? <>
      <p>临时密码仅在此处显示一次，关闭前请妥善保存并单独交给本人。请在 24 小时内登录并设置新密码。</p>
      <input ref={field} aria-label="临时密码" autoComplete="off" readOnly value={password}
        onFocus={e=>e.target.select()} autoFocus/>
      {copyNotice && <p role="status">{copyNotice}</p>}
      <div className="dialog-actions">
        <button type="button" className="button" onClick={copy}>复制密码</button>
        <button type="button" className="button primary" onClick={()=>onClose()}>完成</button>
      </div>
    </> : <>
      <p>{detail}</p>
      {error && <p className="case-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>onClose()}>取消</button>
        <button type="button" className={'button primary'+(action==='disable'?' people-danger':'')}
          disabled={busy} onClick={apply}>{busy?'处理中…':confirm}</button>
      </div>
    </>}
  </Dialog>;
}

export default function People({users,busy,onUpdate,onRefresh}){
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('');
  const [page,setPage]=useState(1);
  const [operation,setOperation]=useState(null);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const search=query.trim().toLowerCase();
  const info=pageOf(users.filter(u=>(!filter||filter===stateOf(u)) &&
    (u.username+' '+u.displayName).toLowerCase().includes(search)),page);
  function clearMessage(){setError('');setNotice('');}
  async function grant(person){
    clearMessage();
    try{
      const result=await onUpdate(person.id,{canCreate:!person.canCreate});
      if(result)setNotice(result.user.canCreate?'已授予创建权限':'已撤回创建权限');
    }catch(e){setError(e.message);}
  }
  function applyTo(person,action){
    clearMessage();
    setOperation({person,action});
  }
  return <div className="dashboard people-directory">
    <div className="case-bar">
      <h1>人员与权限</h1>
      <button type="button" className="button" disabled={busy} onClick={()=>{clearMessage();onRefresh();}}>
        <Icon name="refresh"/>刷新列表
      </button>
    </div>
    <section className="panel case-box directory">
      <div className="people-tools">
        <input type="search" aria-label="搜索人员" placeholder="搜索姓名或用户名" value={query}
          onChange={e=>{setPage(1);setQuery(e.target.value);clearMessage();}}/>
        <select aria-label="按账号状态筛选" value={filter} onChange={e=>{setPage(1);setFilter(e.target.value);clearMessage();}}>
          <option value="">全部状态</option>
          {Object.entries(states).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
        <span role="status">{notice && <strong>{notice} · </strong>}共 {info.total} 个账号</span>
      </div>
      {error && <p className="case-error" role="alert">{error}</p>}
      {info.total ? <div className="studio-table"><table aria-label="人员与权限">
        <thead><tr><th scope="col">账号</th><th scope="col">权限</th><th scope="col">状态</th><th scope="col">操作</th></tr></thead>
        <tbody>{info.items.map(person=><tr key={person.id}>
          <td><AccountName person={person}/></td>
          <td>{person.isAdmin?'管理员':person.canCreate?'创建者':'普通账号'}</td>
          <td><span className={'people-status stage-tag '+stateOf(person)}>{states[stateOf(person)]}</span></td>
          <td>{person.isAdmin ? <span className="people-protected"><Icon name="lock" size={15}/>受保护</span>
            : <div className="people-actions">
              {!person.disabled && <>
                <button className="button" disabled={busy} onClick={()=>grant(person)}>
                  {person.canCreate?'撤回创建权限':'授予创建权限'}
                </button>
                <button className="button" disabled={busy} onClick={()=>applyTo(person,'reset')}>重置密码</button>
              </>}
              <button className={person.disabled?'button':'button people-danger'} disabled={busy}
                onClick={()=>applyTo(person,person.disabled?'restore':'disable')}>{person.disabled?'恢复账号':'停用账号'}</button>
            </div>}
          </td>
        </tr>)}</tbody>
      </table></div> : <p className="table-empty">没有符合条件的账号。</p>}
      <Pages name="人员" info={info} onPage={setPage}/>
      <p className="people-explainer">创建者可以新建案件、分派人员和管理教学任务。案件中的具体角色由每次分派决定。</p>
    </section>
    {operation && <AccountAction {...operation} busy={busy} onUpdate={onUpdate}
      onClose={message=>{setOperation(null);if(message)setNotice(message);}}/>}
  </div>;
}

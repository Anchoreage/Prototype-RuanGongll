import React, {useEffect, useRef, useState} from 'react';
import QualityReport from './QualityReport';
import CaseDetail from './CaseDetail';
import BatchCases from './BatchCases';
import {caseRequest, STAGES} from './CaseApi';
import {AccountForm,useCaseSession} from './CaseAccount';
import {COURSE_CASE} from './courseCase';
import {readCaseDocument,reviewedDocument} from './caseDocument';
import {DocumentFields} from './DocumentReview';
import './caseStyles.css';

function CreateCase({users,onCreate,onCancel}) {
  const [pair,setPair] = useState(true);
  const roles = pair ? [['a','标注员 A'],['b','标注员 B'],['r','裁定者']] : [['a','标注员 A'],['r','裁定者']];
  const [doc,setDoc] = useState({title:'',text:'',source:'',metadata:{},type:'普通裁判文书'});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const inputRef = useRef(null);
  async function read(file) {
    if (!file) return;
    setBusy(true);setError('');
    try {setDoc(await readCaseDocument(file,doc.type));}
    catch(e){setError(e.message);}
    finally {setBusy(false);if(inputRef.current)inputRef.current.value='';}
  }
  async function submit(e) {
    e.preventDefault();setError('');
    const form = new FormData(e.currentTarget);
    const people = roles.map(([k])=>form.get(k));
    if (new Set(people).size!==people.length) {setError('每个角色须选择不同的参与者。');return;}
    setBusy(true);
    try {
      await onCreate({...reviewedDocument(doc),annotatorIds:people.slice(0,-1),reviewerId:people.at(-1)});
    } catch(err) {setError(err.message);}
    finally {setBusy(false);}
  }
  return <section className="panel case-box"><h2>创建案件</h2>
    <form onSubmit={submit}>
      <div className="case-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>{setDoc({...COURSE_CASE,type:'普通裁判文书'});setError('');}}>使用课程真实案例</button>
        <label className="button case-file">从文书导入<input type="file" aria-label="从文书导入" ref={inputRef} accept=".txt,.pdf,.docx,.zip,.json" disabled={busy} onChange={e=>read(e.target.files[0])}/></label>
      </div>
      <fieldset className="teaching-editor" disabled={busy}><DocumentFields doc={doc} onChange={setDoc} single/></fieldset>
      <p className="case-hint">建案前核对文字和范围，所有标注员的字符位置以此稿为准。</p>
      <label>标注模式<select aria-label="标注模式" value={pair?'two':'one'} onChange={e=>setPair(e.target.value==='two')}><option value="two">双人独立标注</option><option value="one">单人试标</option></select></label>
      <div className="case-people">{roles.map(([id,title])=><label key={id}>{title}<select aria-label={title} name={id} defaultValue="" required><option value="">选择账号</option>{users.map(u=><option key={u.id} value={u.id}>{u.displayName || u.username}（{u.username}）</option>)}</select></label>)}</div>
      {users.length<roles.length && <p className="case-hint">参与人数不足。请各参与者分别注册，再回到案件列表刷新。</p>}
      {error && <p className="case-error" role="alert">{error}</p>}
      <div className="case-actions"><button className="button primary" disabled={busy || users.length<roles.length}>创建并分配</button><button type="button" className="button" disabled={busy} onClick={onCancel}>返回列表</button></div>
    </form></section>;
}

function SignedIn({token,onExit}) {
  const [user,setUser] = useState(null);
  const [cases,setCases] = useState([]);
  const [users,setUsers] = useState([]);
  const [openId,setOpenId] = useState(null);
  const [create,setCreate] = useState(false);
  const [batchNotice,setBatchNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const latest = useRef(0);
  async function load() {
    const generation=++latest.current;
    setBusy(true);setError('');
    try {
      const [me,list] = await Promise.all([caseRequest('/me',token),caseRequest('/cases',token)]);
      const people = me.user.canCreate||me.user.isAdmin ? await caseRequest('/users',token) : {users:[]};
      if(generation===latest.current){setUser(me.user);setCases(list.cases);setUsers(people.users);}
    } catch(e) {if(generation===latest.current){if(e.status===401)onExit();else setError(e.message);}}
    finally {if(generation===latest.current)setBusy(false);}
  }
  useEffect(()=>{load();return ()=>{latest.current++;};},[token]);
  async function logout() {
    setBusy(true);
    try {await caseRequest('/logout',token,'POST',{});onExit();}
    catch(e){if(e.status===401)onExit();else setError(e.message);}
    finally{setBusy(false);}
  }
  async function grant(person) {
    setBusy(true);setError('');
    try {await caseRequest('/users/'+encodeURIComponent(person.id),token,'PATCH',{canCreate:!person.canCreate});await load();}
    catch(e){setError(e.message);} finally{setBusy(false);}
  }
  return <>
    <div className="case-account"><span>{user ? '当前账号　'+(user.displayName||user.username)+'（'+user.username+'）' : '正在读取账号'}</span><button className="button" onClick={logout} disabled={busy}>退出案件账号</button></div>
    {error && <p className="case-error" role="alert">{error}</p>}
    {openId && user ? <CaseDetail key={openId} id={openId} token={token} user={user} onBack={()=>{setOpenId(null);load();}} onExpired={onExit}/>
    : create==='quality' && user ? <QualityReport token={token} onExit={onExit} onBack={()=>setCreate(false)}/>
    : create==='batch' && user ? <BatchCases users={users} token={token} onCancel={()=>setCreate(false)} onDone={n=>{setCreate(false);setBatchNotice('已分派 '+n+' 份文书。');load();}}/>
    : create && user ? <CreateCase users={users} onCancel={()=>setCreate(false)} onCreate={async data=>{
      const result=await caseRequest('/cases',token,'POST',data);setCreate(false);setOpenId(result.case.id);
    }}/> : <section className="panel case-box">
      {batchNotice && <p role="status" className="case-success">{batchNotice}</p>}
      <div className="case-bar"><h2>我的案件</h2><div className="case-actions"><button className="button" onClick={load} disabled={busy}>刷新列表</button><button className="button" onClick={()=>setCreate('quality')} disabled={busy}>一致性与分歧</button>{user?.canCreate && <button className="button" onClick={()=>{setBatchNotice('');setCreate('batch');}} disabled={busy}>批量导入与分派</button>}{(user?.canCreate||user?.isAdmin) && <button className="button primary" onClick={()=>setCreate(true)} disabled={busy}>创建案件</button>}</div></div>
      {!busy && !cases.length && <p>暂无可访问的案件。创建者完成分配后，相应案件会出现在这里。</p>}
      <ul className="case-list">{cases.map(c=><li key={c.id}><div><strong>{c.title}</strong><small>{c.type} · {STAGES[c.stage]} · {c.reviewerId===user?.id?'裁定者':c.annotatorIds?.includes(user?.id)?'标注员':'创建者'}</small></div><button className="button" onClick={()=>setOpenId(c.id)}>打开案件</button></li>)}</ul>
      {user?.isAdmin && <details className="case-permissions"><summary>管理创建权限</summary><ul className="case-list">{users.filter(u=>!u.isAdmin).map(u=><li key={u.id}><span>{u.displayName || u.username}（{u.username}）</span><button className="button" disabled={busy} onClick={()=>grant(u)}>{u.canCreate?'撤回创建权限':'授予创建权限'}</button></li>)}</ul></details>}
    </section>}
  </>;
}

export default function CaseWorkspace() {
  const [token,session]=useCaseSession();
  return <div className="case-ui"><div className="page-heading"><div><h1>案件协作</h1><p>独立切割、统一边界、双人标注与第三人裁定</p></div></div>
    {token?<SignedIn key={token} token={token} onExit={()=>session('')}/>:<AccountForm onSession={session}/>}
  </div>;
}

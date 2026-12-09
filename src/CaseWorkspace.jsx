import React, {useEffect, useRef, useState} from 'react';
import CaseDetail from './CaseDetail';
import {caseRequest, STAGES} from './CaseApi';
import {COURSE_CASE} from './courseCase';
import {readCaseDocument} from './caseDocument';
import './caseStyles.css';

const SESSION = 'case-account-session';
function AccountForm({onSession}) {
  const [signup,setSignup] = useState(false);
  const [initialized,setInitialized] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  useEffect(() => {
    const ctrl = new AbortController();
    caseRequest('/status',null,'GET',undefined,ctrl.signal).then(value => {
      setInitialized(value.initialized);
      if (!value.initialized) setSignup(true);
    }).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
    return () => ctrl.abort();
  },[]);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      const result = await caseRequest(signup?'/register':'/login',null,'POST',Object.fromEntries(form));
      onSession(result.token);
    } catch (e) {setError(e.message);}
    finally {setBusy(false);}
  }
  return <section className="panel case-box case-auth">
    <h2>{signup?'注册案件账号':'登录案件工作台'}</h2>
    <p>{initialized===false?'首次注册的账号可以创建案件和分配任务。':'两名标注员和一名裁定者分别使用自己的账号。'}</p>
    <form onSubmit={submit}>
      <label>用户名<input name="username" aria-label="用户名" maxLength={80} autoComplete="username" required /></label>
      {signup && <label>显示名称<input name="displayName" aria-label="显示名称" maxLength={100} autoComplete="name" /></label>}
      <label>密码<input type="password" name="password" aria-label="密码" minLength={8} maxLength={256} placeholder={signup?'至少 8 个字符':undefined} autoComplete={signup?'new-password':'current-password'} required /></label>
      {error && <p className="case-error" role="alert">{error}</p>}
      <div className="case-actions"><button className="button primary" disabled={busy}>{signup?'注册并登录':'登录'}</button>
        <button className="button" type="button" disabled={busy} onClick={()=>{setSignup(!signup);setError('');}}>{signup?'使用已有账号':'注册新账号'}</button></div>
    </form>
  </section>;
}

const metadataFields = {
  '普通裁判文书':['案号','裁判法院','法院层级','审级','裁判日期','案件性质','案由','裁判结果类型'],
  '指导性案例':['发布时间','案件类型','相关法条','裁判要点'],
  '参考案例':['入库编号','案件类型','相关法条','裁判要旨']
};

function CreateCase({users,onCreate,onCancel}) {
  const [pair,setPair] = useState(true);
  const roles = pair ? [['a','标注员 A'],['b','标注员 B'],['r','裁定者']] : [['a','标注员 A'],['r','裁定者']];
  const [doc,setDoc] = useState({title:'',text:'',source:'',metadata:{}});
  const [type,setType] = useState('普通裁判文书');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const inputRef = useRef(null);
  async function read(file) {
    if (!file) return;
    setBusy(true);setError('');
    try {const value = await readCaseDocument(file);setDoc({...value,metadata:value.metadata||{}});setType(value.type || '普通裁判文书');}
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
      await onCreate({title:doc.title.trim(),text:doc.text,type,metadata:{...doc.metadata,source:doc.source},annotatorIds:people.slice(0,-1),reviewerId:people.at(-1),reference:doc.reference?.text===doc.text ? doc.reference : undefined});
    } catch(err) {setError(err.message);}
    finally {setBusy(false);}
  }
  return <section className="panel case-box"><h2>创建案件</h2>
    <form onSubmit={submit}>
      <div className="case-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>{setDoc({...COURSE_CASE});setType('普通裁判文书');setError('');}}>使用课程真实案例</button>
        <label className="button case-file">从文书导入<input type="file" aria-label="从文书导入" ref={inputRef} accept=".txt,.pdf,.docx,.zip,.json" disabled={busy} onChange={e=>read(e.target.files[0])}/></label>
      </div>
      <div className="case-columns"><label>案件名称<input aria-label="案件名称" required value={doc.title} onChange={e=>setDoc({...doc,title:e.target.value})}/></label>
      <label>案例类型<select aria-label="案例类型" value={type} onChange={e=>setType(e.target.value)}>{Array.from(new Set([...Object.keys(metadataFields),type])).map(x=><option key={x}>{x}</option>)}</select></label></div>
      <label>裁判理由<textarea aria-label="裁判理由" className="case-source" rows="9" required value={doc.text} onChange={e=>setDoc({...doc,text:e.target.value.replace(/\r\n?/g,'\n')})}/></label>
      <p className="case-hint">建案前核对文字和范围，所有标注员的字符位置以此稿为准。</p>
      {doc.reference && doc.reference.text!==doc.text && <p className="case-warning">原文已修改，新任务将不附带历史定稿。原字符索引仅适用于旧原文。</p>}
      <label>文书来源<input aria-label="文书来源" value={doc.source || ''} onChange={e=>setDoc({...doc,source:e.target.value})}/></label>
      <details className="case-permissions"><summary>案件基本信息</summary><div className="case-columns">{(metadataFields[type] || []).map(k=><label key={k}>{k}<input aria-label={k} value={doc.metadata?.[k] || ''} onChange={e=>setDoc({...doc,metadata:{...doc.metadata,[k]:e.target.value}})}/></label>)}</div></details>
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
    : create && user ? <CreateCase users={users} onCancel={()=>setCreate(false)} onCreate={async data=>{
      const result=await caseRequest('/cases',token,'POST',data);setCreate(false);setOpenId(result.case.id);
    }}/> : <section className="panel case-box">
      <div className="case-bar"><h2>我的案件</h2><div className="case-actions"><button className="button" onClick={load} disabled={busy}>刷新列表</button>{(user?.canCreate||user?.isAdmin) && <button className="button primary" onClick={()=>setCreate(true)} disabled={busy}>创建案件</button>}</div></div>
      {!busy && !cases.length && <p>暂无可访问的案件。创建者完成分配后，相应案件会出现在这里。</p>}
      <ul className="case-list">{cases.map(c=><li key={c.id}><div><strong>{c.title}</strong><small>{c.type} · {STAGES[c.stage]} · {c.reviewerId===user?.id?'裁定者':c.annotatorIds?.includes(user?.id)?'标注员':'创建者'}</small></div><button className="button" onClick={()=>setOpenId(c.id)}>打开案件</button></li>)}</ul>
      {user?.isAdmin && <details className="case-permissions"><summary>管理创建权限</summary><ul className="case-list">{users.filter(u=>!u.isAdmin).map(u=><li key={u.id}><span>{u.displayName || u.username}（{u.username}）</span><button className="button" disabled={busy} onClick={()=>grant(u)}>{u.canCreate?'撤回创建权限':'授予创建权限'}</button></li>)}</ul></details>}
    </section>}
  </>;
}

export default function CaseWorkspace() {
  const [token,setToken]=useState(()=>{try{return sessionStorage.getItem(SESSION)||'';}catch{return '';}});
  function session(value) {
    try {if(value)sessionStorage.setItem(SESSION,value);else sessionStorage.removeItem(SESSION);}catch{/* A session can continue in memory. */}
    setToken(value);
  }
  return <div className="case-ui"><div className="page-heading"><div><h1>案件协作</h1><p>独立切割、统一边界、双人标注与第三人裁定</p></div></div>
    {token?<SignedIn key={token} token={token} onExit={()=>session('')}/>:<AccountForm onSession={session}/>}
  </div>;
}

import React, {useEffect,useState} from 'react';
import {caseRequest} from './CaseApi';
import {useAppearance} from './Appearance';
import Icon from './Icon';

const SESSION = 'case-account-session';
export function AccountForm({onSession,teaching=false,onPractice}) {
  const classic=useAppearance().theme==='classic';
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
    <h2>{signup?'注册案件账号':teaching?'登录教学任务':classic?'登录案件工作台':'登录工作台'}</h2>
    <p>{initialized===false?'首次注册的账号可以创建案件和分配任务。':teaching?'使用个人账号领取作业和查看反馈。':classic?'两名标注员和一名裁定者分别使用自己的账号。':signup?'每位参与者使用自己的账号。':'登录后继续案件协作与教学任务。'}</p>
    <form onSubmit={submit}>
      <label>用户名<span className="login-field"><Icon name="user"/><input name="username" aria-label="用户名" maxLength={80} autoComplete="username" required /></span></label>
      {signup && <label>显示名称<span className="login-field"><Icon name="pen"/><input name="displayName" aria-label="显示名称" maxLength={100} autoComplete="name" /></span></label>}
      <label>密码<span className="login-field">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="4" y="10" width="16" height="12" rx="1.5"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 4v4"/>
        </svg>
        <input type="password" name="password" aria-label="密码" minLength={8} maxLength={256} placeholder={signup?'至少 8 个字符':undefined} autoComplete={signup?'new-password':'current-password'} required />
      </span></label>
      {error && <p className="case-error" role="alert">{error}</p>}
      <div className="case-actions"><button className="button primary" disabled={busy}>{signup?'注册并登录':'登录'}{!classic && <Icon name="arrow"/>}</button>
        <button className="button" type="button" disabled={busy} onClick={()=>{setSignup(!signup);setError('');}}>{signup?'使用已有账号':'注册新账号'}</button></div>
    </form>
    {!classic && <div className="entry-practice">
      <button className="plain-action" type="button" onClick={onPractice}><Icon name="pen"/>先做独立练习<Icon name="arrow"/></button>
      <p>无需账号，进度保存在当前浏览器。</p>
    </div>}
  </section>;
}

export function useCaseSession() {
  const [token,setToken]=useState(()=>{try{return sessionStorage.getItem(SESSION)||'';}catch{return '';}});
  function session(value) {
    try {if(value)sessionStorage.setItem(SESSION,value);else sessionStorage.removeItem(SESSION);}catch{/* A session can continue in memory. */}
    setToken(value);
  }
  return [token,session];
}

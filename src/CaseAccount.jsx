import React, {useEffect,useState} from 'react';
import {caseRequest} from './CaseApi';

const SESSION = 'case-account-session';
export function AccountForm({onSession,teaching=false}) {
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
    <h2>{signup?'注册案件账号':teaching?'登录教学任务':'登录案件工作台'}</h2>
    <p>{initialized===false?'首次注册的账号可以创建案件和分配任务。':teaching?'使用个人账号领取作业和查看反馈。':'两名标注员和一名裁定者分别使用自己的账号。'}</p>
    <form onSubmit={submit}>
      <label>用户名<input name="username" aria-label="用户名" maxLength={80} autoComplete="username" required /></label>
      {signup && <label>显示名称<input name="displayName" aria-label="显示名称" maxLength={100} autoComplete="name" /></label>}
      <label>密码<input type="password" name="password" aria-label="密码" minLength={8} maxLength={256} placeholder={signup?'至少 8 个字符':undefined} autoComplete={signup?'new-password':'current-password'} required />
      </label>
      {error && <p className="case-error" role="alert">{error}</p>}
      <div className="case-actions"><button className="button primary" disabled={busy}>{signup?'注册并登录':'登录'}</button>
        <button className="button" type="button" disabled={busy} onClick={()=>{setSignup(!signup);setError('');}}>{signup?'使用已有账号':'注册新账号'}</button></div>
    </form>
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

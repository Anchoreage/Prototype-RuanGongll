import React,{useEffect,useRef,useState} from 'react';
import {AccountPasswordField} from './CaseAccount';
import {caseRequest} from './CaseApi';
import Icon from './Icon';

export default function EntryRegistration({formRef,onRegistered,onLogin,busy,setBusy}){
  const [error,setError]=useState('');
  const [first,setFirst]=useState(false);
  const [created,setCreated]=useState(null);
  const request=useRef(null);
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest('/status',null,'GET',undefined,ctrl.signal).then(status=>{
      if(!ctrl.signal.aborted)setFirst(status.initialized===false);
    }).catch(()=>{ /* Registration still reports any service error on submit. */ });
    return ()=>{ctrl.abort();request.current?.abort();};
  },[]);
  async function register(e){
    e.preventDefault();
    if(request.current)return;
    const form=e.currentTarget;
    const data=Object.fromEntries(new FormData(form));
    data.username=data.username.trim();
    function invalid(name,message){
      setError(message);
      form.elements.namedItem(name).focus();
    }
    if(!data.username)return invalid('username','请输入用户名。');
    if(/\s/.test(data.username))return invalid('username','用户名不能包含空格。');
    if(data.password.length<8)return invalid('password','密码至少需要 8 个字符。');
    const ctrl=new AbortController();
    request.current=ctrl;
    setError('');
    setBusy(true);
    try{
      const {user}=await caseRequest('/register',null,'POST',data,ctrl.signal);
      if(ctrl.signal.aborted)return;
      form.reset();
      setCreated(user.id);
      onRegistered(user,data.password);
    }catch(e){
      if(!ctrl.signal.aborted)setError(e.message);
    }finally{
      request.current=null;
      if(!ctrl.signal.aborted)setBusy(false);
    }
  }
  return <form className="entry-registration" ref={formRef} aria-label="注册账号" aria-busy={busy}
    onSubmit={register} onInput={()=>{if(error)setError('');}} noValidate>
    <header>
      <h2>注册账号</h2>
      <p>默认开通学生和研究员身份。{first && !created && '首个账号同时拥有管理员权限。'}</p>
    </header>
    <label>用户名<input name="username" autoComplete="username" maxLength={80} required placeholder="请输入用户名"/></label>
    <label>显示名称<input name="displayName" autoComplete="nickname" maxLength={100} placeholder="选填，用于课堂和协作"/></label>
    <AccountPasswordField key={created} label="密码" name="password" placeholder="至少 8 个字符" autoComplete="new-password"/>
    {error && <p className="case-error" role="alert">{error}</p>}
    <p id="trial-retention">切换示例时保留试标。刷新页面或登录后清空，试标不会带入账号。</p>
    <button className="button primary register-submit" type="submit" disabled={busy} aria-haspopup="dialog" aria-describedby="trial-retention">
      {busy?'正在注册…':'注册账号'}<Icon name="arrow" size={18}/>
    </button>
    <p className="registration-login">已有账号？<button type="button" disabled={busy} aria-haspopup="dialog" onClick={()=>onLogin()}>立即登录</button></p>
  </form>;
}

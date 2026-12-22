import React, {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {identitiesFor,identityNames} from './identities';
import {caseRequest} from './CaseApi';
import Icon from './Icon';
import Dialog from './Dialog';
import {ThemeToggle} from './ThemeSwitch';
import {loginExampleDescription} from './loginGraph';
import './splitLogin.css';

const SESSION = 'case-account-session';
const DEMO = {username:'admin',password:'123456'};

export function accountIdentity(user){
  return user.demo?'演示账号':identitiesFor(user).map(id=>identityNames[id]).join(' · ');
}

// Use the same perspective for the width and spacing of each bar.
const portalLines=Array.from({length:8},(_,step)=>({
  '--step':step,'--depth':2*step/(7+step)
}));

function LoginLines({ceiling=false}){
  return <div className={'login-lines '+(ceiling?'login-ceiling':'login-steps')} aria-hidden="true">
    {portalLines.map((style,i)=><i key={i} style={style}/>)}
  </div>;
}

export function LoginDialog({onSession,onClose,teaching=false,split,closing,departing,trigger,onClosing}) {
  const [signup,setSignup] = useState(false);
  const [status,setStatus] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const authRequest=useRef(null);
  const username=useRef(null);
  const password=useRef(null);
  const submitButton=useRef(null);
  const surface=useRef(null);
  const pane=useRef(null);
  const [reveal,setReveal]=useState(false);
  useLayoutEffect(()=>{username.current.focus({preventScroll:true});},[]);
  useLayoutEffect(()=>{
    if(!split || !trigger.current || matchMedia('(prefers-reduced-motion: reduce)').matches){
      if(closing)onClose();
      return;
    }
    // Keep the fields stationary and clip the bars to the moving panel.
    const fill=surface.current;
    const {clientWidth,clientHeight}=fill.parentElement;
    const bounds=pane.current.getBoundingClientRect();
    const {top,right,bottom,left}=trigger.current.getBoundingClientRect();
    const {borderRadius}=getComputedStyle(trigger.current);
    const button={
      top:top+'px',right:clientWidth-right+'px',bottom:clientHeight-bottom+'px',left:left+'px',
      borderRadius
    };
    const edges=[top-bounds.top,bounds.right-right,bounds.bottom-bottom,left-bounds.left];
    const crop={clipPath:`inset(${edges.join('px ')}px round ${borderRadius})`};
    const morph=(element,start)=>element.animate(closing?[{},start]:[start,{}],{
      duration:closing?465:700,delay:closing?85:65,fill:closing?'both':'backwards',
      easing:closing?'cubic-bezier(.52,0,.22,1)':'cubic-bezier(.22,1,.32,1)'
    });
    const animation=morph(fill,button);
    const reveal=morph(pane.current,crop);
    if(closing)animation.onfinish=onClose;
    return ()=>{animation.cancel();reveal.cancel();};
  },[split,closing,trigger,onClose]);
  useEffect(() => {
    const ctrl = new AbortController();
    caseRequest('/status',null,'GET',undefined,ctrl.signal).then(value => {
      setStatus(value);
      if (!value.initialized) setSignup(true);
    }).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
    return () => {
      ctrl.abort();
      authRequest.current?.abort();
    };
  },[]);
  function fillDemo(){
    username.current.value=DEMO.username;
    password.current.value=DEMO.password;
    setReveal(false);
    setError('');
    submitButton.current.focus();
  }
  async function submit(credentials) {
    if(busy || closing || departing)return;
    const name=String(credentials.username||'').trim();
    const pass=String(credentials.password||'');
    if(!name){setError('请输入用户名。');username.current?.focus();return;}
    if(!pass){setError('请输入密码。');return;}
    if(signup && pass.length<8){setError('密码至少需要 8 个字符。');return;}
    const ctrl=new AbortController();
    authRequest.current=ctrl;
    setBusy(true); setError('');
    try {
      const result = await caseRequest(signup?'/register':'/login',null,'POST',credentials,ctrl.signal);
      if(!ctrl.signal.aborted)onSession(result);
    } catch (e) {
      if(ctrl.signal.aborted)return;
      if(demo && e.status===401 && name===DEMO.username && pass===DEMO.password)setStatus({...status,demo:false});
      setError(e.message);
    } finally {setBusy(false);}
  }
  const title=signup?'注册案件账号':teaching?'登录教学任务':'登录案件工作台';
  function dismiss(){
    if(closing || departing)return;
    authRequest.current?.abort();
    if(!split){onClose();return;}
    // Esc may interrupt the opening transition. Collapse from the visible shape.
    for(const el of [surface.current,pane.current]){
      for(const animation of el.getAnimations())animation.commitStyles();
    }
    onClosing();
  }
  const demo=!signup && status?.demo;
  return <Dialog className={'account-dialog login-dialog case-ui'+(split?' login-split':'')} title={title} showHeading={!split} tools={<ThemeToggle/>}
    onClose={dismiss} busy={departing} dismissOnBackdrop={!busy}>
    {split && <div className="login-surface" ref={surface} aria-hidden="true"/>}
    {split && <figure className="login-example">
      <strong>课程示例 · 劳务合同纠纷</strong>
      <figcaption>P6 与 P8 共同构成前提，匹配 P3 的规则后支持结论 P9。</figcaption>
      <span className="sr-only">{loginExampleDescription}</span>
    </figure>}
    <div className="login-pane" ref={pane} inert={departing}>
      {split && <LoginLines ceiling/>}
      <section className="case-auth" aria-busy={busy}>
        {split && <div className="login-mobile-brand" aria-hidden="true"><Icon name="scale" size={22}/><span>法律论证标注系统</span></div>}
        {split && <div className="login-heading">
          <h2>{signup?'创建账号':teaching?'登录教学任务':'欢迎回来'}</h2>
          {demo && <button type="button" className="button login-demo" onClick={fillDemo} disabled={busy}>
            <Icon name="projector" size={16}/>登录演示账号
          </button>}
        </div>}
        {status?.initialized===false && <p>首次注册的账号可以管理身份，并可为自己开通研究负责人权限。</p>}
        <form noValidate onInput={()=>{if(error)setError('');}} onSubmit={e=>{e.preventDefault();submit(Object.fromEntries(new FormData(e.currentTarget)));}}>
          <label>用户名<input ref={username} name="username" aria-label="用户名" maxLength={80} placeholder="请输入用户名" autoComplete="username" required /></label>
          {signup && <label>显示名称<input name="displayName" aria-label="显示名称" maxLength={100} placeholder="选填，用于界面展示" autoComplete="name" /></label>}
          <div className="login-password">
            <label>密码<input ref={password} type={split && reveal?'text':'password'} name="password" aria-label="密码" minLength={signup?8:undefined} maxLength={256} placeholder={signup?'至少 8 个字符':'请输入密码'} autoComplete={signup?'new-password':'current-password'} required /></label>
            {split && <button className="password-eye" type="button" aria-label={reveal?'隐藏密码':'显示密码'} onClick={()=>setReveal(!reveal)}>
              <Icon name={reveal?'eyeOff':'eye'} size={19}/>
            </button>}
          </div>
          {error && <p className="case-error" role="alert">{error}</p>}
          <div className="case-actions">
            <button ref={submitButton} className="button primary" disabled={busy}>{signup?'注册并登录':'登录'}</button>
            <button className="button" type="button" disabled={busy} onClick={()=>{setSignup(!signup);setReveal(false);setError('');}}>{signup?'使用已有账号':'注册新账号'}</button>
            {split && <button type="button" className="button" onClick={dismiss}>退出登录</button>}
          </div>
        </form>
        {demo && !split && <aside className="account-demo" aria-label="课堂演示">
          <div><strong>{DEMO.username} / {DEMO.password}</strong></div>
          <button type="button" className="button" onClick={()=>submit(DEMO)} disabled={busy}>登录演示账号</button>
        </aside>}
      </section>
      {split && <LoginLines/>}
    </div>
  </Dialog>;
}

function AccountPasswordField({label,name,autoComplete,placeholder}){
  const [show,setShow]=useState(false);
  return <div className="account-password">
    <label>{label}
      <input type={show?'text':'password'} name={name} autoComplete={autoComplete} required maxLength={256} placeholder={placeholder}/>
    </label>
    <button className="account-eye" type="button" aria-label={show?'隐藏'+label:'显示'+label} onClick={()=>setShow(v=>!v)}>
      <Icon name={show?'eyeOff':'eye'} size={18}/>
    </button>
  </div>;
}

function PasswordFields({user}){
  const forced=user.mustChangePassword;
  return <>
    <input type="hidden" name="username" autoComplete="username" value={user.username}/>
    <AccountPasswordField label={forced?'临时密码':'当前密码'} name="currentPassword" autoComplete="current-password"/>
    <AccountPasswordField label="新密码" name="newPassword" autoComplete="new-password" placeholder="8–256 个字符"/>
    <AccountPasswordField label="确认新密码" name="confirmPassword" autoComplete="new-password" placeholder="再次输入新密码"/>
    <p className="account-tip">仅保留本次登录，其他会话将退出。
      {user.demo && <strong>演示账号的快捷登录将关闭。</strong>}
    </p>
  </>;
}

export function AccountEditor({user,busy,onSave,onLogout}){
  const forced=user.mustChangePassword;
  const [password,setPassword]=useState(forced);
  const [profile,setProfile]=useState(()=>({
    displayName:user.displayName,organization:user.organization||'',bio:user.bio||''
  }));
  const [error,setError]=useState('');
  const changed=Object.entries(profile).some(([name,value])=>value.trim()!==(user[name]||''));
  function edit(e){
    setProfile({...profile,[e.target.name]:e.target.value});
  }
  function select(next){
    setPassword(next);
    setError('');
  }
  async function submit(event){
    event.preventDefault();
    if(busy)return;
    setError('');
    try {
      if(password){
        const {currentPassword,newPassword,confirmPassword}=Object.fromEntries(new FormData(event.currentTarget));
        if(newPassword.length<8)return setError('新密码至少需要 8 个字符。');
        if(newPassword===currentPassword)return setError('新密码不能与原密码相同。');
        if(newPassword!==confirmPassword)return setError('两次输入的新密码不一致。');
        await onSave('password',{currentPassword,newPassword});
      }else{
        if(!profile.displayName.trim())return setError('请输入显示名称。');
        await onSave('profile',profile);
      }
    } catch(e){setError(e.message);}
  }
  return <div className="account-editor">
    <div className="account-identity">
      <span aria-hidden="true">{Array.from(user.displayName||user.username)[0]}</span>
      <div><strong>{user.displayName}</strong><span>用户名 · {user.username}</span></div>
      <b>{accountIdentity(user)}</b>
    </div>
    {forced ? <p className="account-tip">管理员已重置你的密码。请在临时密码签发后 24 小时内设置新密码，再进入工作台。</p>
      : <div className="account-modes" role="tablist" aria-label="账号设置">
          <button type="button" role="tab" disabled={busy} aria-selected={!password} onClick={()=>select(false)}><Icon name="user" size={17}/>个人资料</button>
          <button type="button" role="tab" disabled={busy} aria-selected={password} onClick={()=>select(true)}><Icon name="lock" size={16}/>修改密码</button>
        </div>}
    <form onSubmit={submit} aria-busy={busy} onInput={()=>{if(error)setError('');}}>
      <fieldset disabled={busy}>
        {password ? <PasswordFields user={user}/> : <>
          <label>显示名称
            <input name="displayName" autoComplete="name" maxLength={100} required value={profile.displayName} onChange={edit}/>
          </label>
          <label>班级或单位
            <input name="organization" autoComplete="organization" maxLength={80} placeholder="选填" value={profile.organization} onChange={edit}/>
          </label>
          <label><span>个人简介<small aria-hidden="true">{profile.bio.length} / 200</small></span>
            <textarea name="bio" aria-label="个人简介" rows={3} maxLength={200} placeholder="选填" value={profile.bio} onChange={edit}/>
          </label>
        </>}
      </fieldset>
      {error && <p role="alert" className="account-alert">{error}</p>}
      <div className="account-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>onLogout().catch(e=>setError(e.message))}>退出登录</button>
        <button type="submit" className="button primary" disabled={busy||(!password && !changed)}>
          {busy?'请稍候…':password?'确认修改':'保存资料'}
        </button>
      </div>
    </form>
  </div>;
}

export function useCaseSession() {
  const [token,setToken]=useState(()=>{try{return sessionStorage.getItem(SESSION)||'';}catch{return '';}});
  const active=useRef(token);
  function session(value) {
    try {if(value)sessionStorage.setItem(SESSION,value);else sessionStorage.removeItem(SESSION);}catch{/* A session can continue in memory. */}
    active.current=value;
    setToken(value);
  }
  return [token,session,()=>active.current===token];
}

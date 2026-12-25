import React,{useCallback,useState,useEffect,useLayoutEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {useWorkspace} from './useWorkspace';
import {practiceReview} from './data';
import PracticeRecords from './PracticeRecords';
import Icon from './Icon';
import Dialog from './Dialog';
import {NavigationGuard,canLeave,useNavigationGuard} from './SharedUI';
import CaseWorkspace from './CaseWorkspace';
import {AccountEditor,LoginDialog,useCaseSession} from './CaseAccount';
import {caseRequest} from './CaseApi';
import ErrorBoundary from './ErrorBoundary';
import useIdentityRoute from './useIdentityRoute';
import {activePage,homeFor,loginTarget,titleFor} from './identities';
import Navigation,{IdentitySwitch} from './WorkspaceNavigation';
import './styles.css';
import './caseFocus.css';
import './theme.css';
import './skinEditor.css';
import LectureLaunch from './LectureLaunch';
import './lectureLaunch.css';
import {ThemeProvider} from './ThemeSwitch';
import './legalTechTheme.css';
import './account.css';

import LegalTechShowcase from './LegalTechShowcase';
const TeachingWorkspace=React.lazy(()=>import('./TeachingWorkspace'));
const Workbench=React.lazy(()=>import('./Workbench'));
const Tutorial=React.lazy(()=>import('./Tutorial'));
const Guide=React.lazy(()=>import('./Guide'));
const Review=React.lazy(()=>import('./Review'));
const Feedback=React.lazy(()=>import('./Feedback'));

const CasePublications=React.lazy(()=>import('./CasePublications'));
const localPages=['tutorial','work','guide','review','feedback'];

function App(){
  const [token,session,isCurrentSession]=useCaseSession();
  const [arrival,setArrival]=useState(null);
  const [user,setUser]=useState(null);
  const practiceOwner=user && !user.mustChangePassword?user.id:null;
  const workspace=useWorkspace(practiceOwner);
  const {state,change,storageError}=workspace;
  const [accountBusy,setAccountBusy]=useState(false);
  const [accountError,setAccountError]=useState('');
  const [retry,setRetry]=useState(0);
  const [compactNav,setCompactNav]=useState(false);
  const [expandedRoute,setExpandedRoute]=useState(null);
  const [mobile,setMobile]=useState(()=>matchMedia('(max-width:900px)').matches);
  const mainRef=useRef(null);
  const [toast,setToast]=useState(null);
  const [dialog,setDialog]=useState(null);
  const timer=useRef(null);
  const guard=useNavigationGuard(notify);
  const {route,go,from,view,allowed,identity,switchTo,position}=useIdentityRoute(user,guard,setDialog);
  const [page,subpage]=route.split('/');
  const openId=page==='cases' && !['final','review'].includes(subpage)?subpage:undefined;
  const working=page==='work' || page==='review' || Boolean(openId) ||
    (page==='teaching' && Boolean(subpage) && !['manage','new','progress'].includes(subpage));
  // A manual expansion lasts for this visit only. Leave the list preference alone.
  if(expandedRoute && expandedRoute!==route)setExpandedRoute(null);
  const collapsed=working?expandedRoute!==route:compactNav;
  function toggleNav(){
    if(mobile)setDialog('menu');
    else if(working)setExpandedRoute(collapsed?route:null);
    else setCompactNav(!compactNav);
  }
  const listRoute=openId ? from||'cases' : page==='lecture'?'overview':route;
  const backToList=()=>from?history.back():go('cases',{replace:true});
  // The lecture overlays the overview. Keep the caller's place underneath it.
  const scrollPage=page==='overview'?page:route;
  useLayoutEffect(()=>{
    if(mainRef.current)mainRef.current.scrollTop=0;
  },[scrollPage,token]);
  useEffect(()=>{
    const screen=matchMedia('(max-width:900px)');
    function resize(){
      setMobile(screen.matches);
      if(!screen.matches)setDialog(value=>value==='menu'?null:value);
    }
    screen.addEventListener('change',resize);
    return ()=>screen.removeEventListener('change',resize);
  },[]);
  const active=activePage(route,from);
  function notify(msg){
    setToast({message:msg,hash:location.hash});clearTimeout(timer.current);
    timer.current=setTimeout(()=>setToast(null),3800);
  }
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  useEffect(()=>{
    if(!token || user)return;
    const ctrl=new AbortController();
    setAccountError('');
    caseRequest('/me',token,'GET',undefined,ctrl.signal).then(({user})=>{
      if(!ctrl.signal.aborted && isCurrentSession())setUser(user);
    }).catch(e=>{
      if(ctrl.signal.aborted || !isCurrentSession())return;
      if(e.status===401)exit();
      else setAccountError(e.message);
    });
    return ()=>ctrl.abort();
  },[token,retry,user]);
  const lastSpace=useRef(null);
  // A grant can change in another tab. Revalidate without replacing an editor
  // or its drafts while the user still has the same identity.
  useEffect(()=>{
    if(!token||!user||user.mustChangePassword)return;
    const ctrl=new AbortController();
    const refresh=()=>caseRequest('/me',token,'GET',undefined,ctrl.signal).then(result=>{
      if(!ctrl.signal.aborted && isCurrentSession())setUser(result.user);
    }).catch(e=>{if(!ctrl.signal.aborted && isCurrentSession() && e.status===401)exit();});
    if(lastSpace.current?.userId===user.id && lastSpace.current.identity!==identity)refresh();
    lastSpace.current={userId:user.id,identity};
    window.addEventListener('focus',refresh);
    return ()=>{ctrl.abort();window.removeEventListener('focus',refresh);};
  },[token,user?.id,user?.mustChangePassword,identity]);
  function exit(){
    session('');setUser(null);setDialog(null);setAccountError('');setArrival(null);setToast(null);
  }
  async function logout(){
    if(!canLeave(guard))return;
    if(workspace.unsaved && !workspace.save() &&
      !window.confirm('自主练习尚未保存。退出会丢失本次修改，建议取消后先导出标注。仍要退出登录吗？'))return;
    setAccountBusy(true);
    try {await caseRequest('/logout',token,'POST',{});}
    catch(e){if(e.status!==401)throw e;}
    finally {setAccountBusy(false);}
    if(!isCurrentSession())return;
    exit();go('overview',{replace:true,confirmed:true});
  }
  async function saveAccount(kind,data){
    const password=kind==='password';
    if(password && !canLeave(guard))return;
    setAccountBusy(true);
    try{
      const result=password
        ? await caseRequest('/me/password',token,'POST',data)
        : await caseRequest('/me',token,'PATCH',data);
      if(!isCurrentSession())return;
      if(password)session(result.token);
      setUser(result.user);
      setDialog(null);
      notify(password?'密码已修改，其他会话已退出。':'个人资料已保存。');
    }catch(e){
      if(!isCurrentSession())return;
      if(e.status!==401)throw e;
      exit();
      notify('登录已失效，请重新登录。');
    }finally{setAccountBusy(false);}
  }
  function restart(){setDialog('restart');}
  function records(){setDialog('records');}
  function openPractice(id,copy=false){
    const next=!copy && id===workspace.recordId?state:workspace.switchPractice({id,copy});
    if(next)go(next.submitted?'feedback':'work');
  }
  function doRestart(event){
    event.preventDefault();
    if(!workspace.switchPractice({guide:state.guide,name:new FormData(event.currentTarget).get('name')}))return;
    go('work');
    notify('新练习已开始。依次点首字和末字切割，点命题选择标签。');
  }
  function save(){
    if(workspace.save())notify('草稿已保存在当前浏览器，请用此账号续做。');
  }
  function activateGuide(guide){
    if(!workspace.switchPractice({guide}))return false;
    go('work');return true;
  }
  function requestSubmission(){
    const review=practiceReview(state);
    if(review.canSubmit)setDialog('submit');
    else notify(review.reason);
  }
  const review=dialog==='submit'?practiceReview(state):null;
  function submitPractice(){
    if(!review?.canSubmit)return;
    const now=new Date();
    change(s=>({...s,reviewConfirmedAt:now.toISOString(),submitted:true,submittedAt:now.toISOString(),
      elapsedSeconds:Math.floor((now.getTime()-s.startedAt)/1000)}));
    go('feedback');notify('练习已提交，反馈已生成。');
  }
  const notice=toast?.hash===location.hash?toast.message:'';
  const pageNotice=page==='feedback'||page==='review';
  const inlineNotice=page==='work' && !state.submitted;
  // Restoring an identity may redirect #overview to #users while /me loads.
  // The greeting belongs to the sign-in, independent of the destination.
  const departing=arrival?.phase==='departing';
  const welcoming=arrival?.phase==='welcome';
  const local=Boolean(user && allowed && !departing && localPages.includes(page));
  const showRail=Boolean(token);
  const entry=!showRail || departing;
  const target=loginTarget(route);
  const loginHint=entry && target && <>
    <span>登录后进入<strong>「{target.name}」</strong>{target.role?'，':'。'}</span>
    {target.role && <span>需{target.role}身份。</span>}
  </>;
  // Reserve the case layout while /me resolves a direct link. Rendering
  // authorization and the account error recovery path remain independent.
  const caseLayout=openId && !entry && (user?allowed:!accountError);
  useEffect(()=>{
    if(!arrival)return;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const finish=()=>setArrival(null);
    const next=departing?()=>setArrival({...arrival,phase:'welcome'}):finish;
    // On phones the full-screen card has no visible graph to dismiss.
    const delay=departing?(matchMedia('(max-width:800px)').matches?360:830):1230;
    const id=setTimeout(next,delay);
    motion.addEventListener('change',finish);
    return ()=>{clearTimeout(id);motion.removeEventListener('change',finish);};
  },[arrival,departing]);
  const loginButton=useRef(null);
  const loginPrefill=useRef(null);
  const newAccountId=useRef(null);
  const [loginSource,setLoginSource]=useState('right');
  const dismissLogin=useCallback(register=>setDialog(register?'register':null),[]);
  const loginOpen=departing || (!token && (dialog==='login' || dialog==='closingLogin'));
  const split=entry && loginOpen;
  const closing=dialog==='closingLogin';
  const loginClass=(split?(closing?' login-leaving':' login-active'):'')+(departing||welcoming?' login-arriving':'');
  const lectureRoute=page==='lecture'||(page==='overview' && (subpage==='lecture'||subpage==='course'));
  function changeLecture(key){
    // Only the two public examples have shareable addresses. Never put
    // a teacher's private case ID in a public lesson link.
    const next=key==='course'?'overview/course':key==='printing'?'overview/lecture':'lecture';
    go(next,{replace:true});
  }
  // Replacing the case keeps the same presentation and fullscreen session.
  // Navigating to a different history entry starts from its own URL.
  const lecture=lectureRoute && (user?allowed && identity==='teacher':!token && page==='overview') &&
    <LectureLaunch key={position} startOpen showTrigger={false} course={subpage==='course'} token={user?token:null} onLessonChange={changeLecture}
      onLeave={()=>go('overview',{replace:true})}/>;
  function switchAccount(){
    exit();
    go('overview',{replace:true,confirmed:true});
    openLogin();
  }
  function openLogin(source='right',credentials=null){
    if(!canLeave(guard))return;
    loginPrefill.current=credentials;
    setLoginSource(source);
    setDialog('login');
  }
  function registered(account,password){
    newAccountId.current=account.id;
    openLogin('registered',{username:account.username,password});
  }
  function loggedIn({token:value,user:account}){
    if(!account.mustChangePassword){
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const phase=reduced?'notice':split?'departing':'welcome';
      const greeting=newAccountId.current===account.id?'你好，':'欢迎回来，';
      setArrival({phase,greeting,username:account.username});
    }
    newAccountId.current=null;
    // /login returns the same verified identity as /me. Do not wait for a
    // second round trip while the welcome animation is running.
    setUser(account);
    session(value);
    setDialog(null);
    // Keep deep links until the authenticated identity can resolve them.
    if(page==='overview')go('overview',{replace:true,confirmed:true});
  }
  const profile=()=>user?setDialog('profile'):accountError?switchAccount():openLogin();
  const navToggle=<button className="plain-action" aria-label="切换导航" title="切换导航"
    aria-expanded={mobile?dialog==='menu':!collapsed} onClick={toggleNav}><Icon name="menu" size={21}/></button>;
  const navigation=user && <Navigation active={active} go={go} identity={identity}/>;
  const editor=user && <AccountEditor key={token} user={user} busy={accountBusy} onSave={saveAccount} onLogout={logout}/>;
  // Resolve restored sessions before choosing a shell. A stale session must
  // never display a blank rail or an "access denied" workspace first.
  if(token && !user && !accountError)return <main className="account-gate">
    <p role="status">正在读取账号…</p>
  </main>;
  if(user?.mustChangePassword)return <main className="account-gate">
    <section className="panel">
      <header><h1><Icon name="lock" size={21}/>设置新密码</h1></header>
      {editor}
    </section>
  </main>;
  return <div className={'studio'+(collapsed?' rail-compact':'')+(entry?' is-entry is-showcase':'')+loginClass+(caseLayout?' has-case':'')}>
    {showRail && <aside className="studio-rail" inert={departing || welcoming}>{caseLayout && navToggle}{navigation}</aside>}
    {/* The full-width showcase stays in place through its exit animation.
        Mount the workspace at its final width, keeping the animated rail alive. */}
    <div key={entry?'showcase':'workspace'} className="studio-body">
      {arrival?.phase==='notice' && <div className="toast login-notice" role="status">{arrival.greeting}{arrival.username}</div>}
      {welcoming && <div className="login-welcome" role="status">
        <p>{arrival.greeting}<strong>{arrival.username}</strong></p>
      </div>}
      <header className="studio-bar" inert={welcoming}>
        {entry ? <strong className="lt-brand"><Icon name="scale" size={24}/>法律论证标注系统</strong> : <>
          {!caseLayout && navToggle}
          {user && <IdentitySwitch identity={identity} user={user} onChange={switchTo}/>}
          <div className="studio-crumb">{user?null:<span>研习空间 / </span>}{allowed?titleFor(identity,route):'访问受限'}</div>
        </>}
        {!entry && <button className="plain-action studio-person" aria-haspopup="dialog" aria-label={user?.displayName||user?.username||'登录工作台'} onClick={profile}>
          <Icon name="user" size={21}/><span>{user?.displayName||user?.username||'登录工作台'}</span>
        </button>}
      </header>
      <main ref={mainRef} inert={welcoming}><NavigationGuard value={guard}>
        <ErrorBoundary resetKey={identity+route} onBack={openId?backToList:undefined}>
        <React.Suspense fallback={<p role="status">正在加载页面…</p>}>
        {!local && (entry ? <LegalTechShowcase loginHint={loginHint} registerRequested={dialog==='register'} onRegistered={registered} onLogin={openLogin}
            loginButton={loginButton} paused={loginOpen} gathering={split && !closing} departing={departing}/>
          : !user ? accountError ? <div role="alert">{accountError} <button className="button" onClick={()=>setRetry(n=>n+1)}>重试</button> <button className="button" onClick={switchAccount}>切换账号</button></div>
          : <p role="status">正在读取账号…</p>
          : !allowed ? <div className="case-ui"><section className="panel case-box"><h1>当前账号没有此入口</h1>
            <p>{target?.role?`进入「${target.name}」需要${target.role}身份。`:'请核对账号身份。'}如需授权，请联系管理员。</p>
            <div className="case-actions"><button className="button" onClick={()=>go(homeFor(identity),{replace:true})}>返回工作空间</button></div>
          </section></div>
          : page==='publications' ? <CasePublications key={route} id={subpage} user={user} token={token} onExit={exit} go={go}/>
          : page==='teaching' ? <TeachingWorkspace key={token+identity+route} user={user} identity={identity} token={token} onExit={exit}
              route={route} go={go} origin={from} view={view} scrollRef={mainRef}/>
          : <CaseWorkspace key={token+identity} identity={identity} token={token} scrollRef={mainRef} practice={workspace} onNewPractice={restart} onPracticeRecords={records} user={user} onUser={setUser} onExit={exit}
              listRoute={listRoute} openId={openId} origin={from} go={go} onBack={backToList}/>)}
        {local && (page==='guide'||page==='review') && <div className="practice-bar">
          <span>浏览器内练习　·　指南 {state.guide.version}</span>
          {page==='guide' && identity==='lead' && <button className="button" onClick={()=>go('guides',{from:'guide'})}>管理案件指南</button>}
        </div>}
        {local && storageError && <p className="error" role="alert">{storageError}</p>}
        {local && page==='work' && <Workbench actorId={user.id} key={state.startedAt} workspace={workspace} notice={inlineNotice?notice:''} onSave={save} onGuide={()=>go('guide')}
          onSubmit={requestSubmission} onFeedback={()=>go('feedback')}
          onRestart={restart} onRecords={records} notify={notify}/>}
        {local && page==='tutorial' && <Tutorial key={user.id} actorId={user.id} exit={()=>go('guide')}/>}
        {local && page==='guide' && <Guide onTutorial={()=>go('tutorial')} guide={state.guide} canImport={identity==='student'} notify={notify} onActivate={activateGuide}/>}
        {local && page==='review' && <Review displayName={user?.displayName} guide={state.guide} notify={notify}/>}
        {local && page==='feedback' && <Feedback key={workspace.recordId} onTeaching={()=>go('teaching/submitted')} state={state} onWork={()=>go('work')} onRestart={restart} onRecords={records}/>}
        </React.Suspense>
        </ErrorBoundary>
      </NavigationGuard></main>
    </div>
    {notice && !inlineNotice && <div role="status" className={pageNotice?'page-notice':'toast'}><Icon name="check"/>{notice}</div>}
    {dialog==='menu' && <Dialog title="研习空间" drawer onClose={()=>setDialog(null)}>{navigation}</Dialog>}
    {lecture}
    {loginOpen && <LoginDialog loginHint={loginHint} onSession={loggedIn} onClose={dismissLogin} source={loginSource} prefill={loginPrefill}
      split={split} closing={closing} departing={departing} trigger={loginButton} onClosing={()=>setDialog('closingLogin')}/>}
    {dialog==='profile' && user && <Dialog className="account-dialog" title="账号信息" busy={accountBusy}
      onClose={()=>setDialog(null)}>{editor}</Dialog>}
    {dialog==='records' && practiceOwner && <PracticeRecords key={practiceOwner} ownerId={practiceOwner} currentId={workspace.recordId} onClose={()=>setDialog(null)}
      onOpen={openPractice} onNew={restart} error={storageError}/>}
    {dialog==='restart' && <Dialog title="开始独立练习" onClose={()=>setDialog(null)}>
      <p>将使用当前指南新建练习。练习仅保存在当前浏览器，按账号分别显示。可从“练习记录”继续或回看。</p>
      {storageError && <p className="error" role="alert">{storageError}</p>}
      <form className="practice-new" onSubmit={doRestart}>
        <label>练习名称（选填）<input name="name" maxLength={60} placeholder="例如，第二次关系练习"/></label>
        <div className="dialog-actions">
          <button type="button" className="button" onClick={()=>setDialog(null)}>保留当前练习</button>
          <button type="submit" className="button primary">确认开始</button>
        </div>
      </form>
    </Dialog>}
    {dialog==='submit' && <Dialog title="提交并查看学习反馈" onClose={()=>setDialog(null)}>
      <p>可以只练习部分原文。提交后，本次要素和关系将锁定，未标注的部分也会计入反馈。</p>
      <p className="muted">{review.propositions} 个命题 · {review.nonPropositions} 个非命题 · {state.rels.length} 条关系 · 指南 {state.guide.version}</p>
      {review.reason && <p role="alert">{review.reason}</p>}
      <div className="dialog-actions">
        <button className="button" onClick={()=>setDialog(null)}>继续标注</button>
        <button className="button primary" disabled={!review.canSubmit} onClick={submitPractice}>确认提交</button>
      </div>
    </Dialog>}
  </div>;
}
createRoot(document.getElementById('root')).render(
  <React.StrictMode><ErrorBoundary><ThemeProvider><App/></ThemeProvider></ErrorBoundary></React.StrictMode>
);

import React,{useCallback,useState,useEffect,useLayoutEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {useWorkspace} from './useWorkspace';
import {reviewComplete} from './data';
import PracticeRecords from './PracticeRecords';
import Icon from './Icon';
import Dialog from './Dialog';
import {NavigationGuard,canLeave} from './SharedUI';
import CaseWorkspace from './CaseWorkspace';
import {AccountEditor,accountIdentity,LoginDialog,useCaseSession} from './CaseAccount';
import {caseRequest} from './CaseApi';
import ErrorBoundary from './ErrorBoundary';
import {useHashRoute} from './useHashRoute';
import './styles.css';
import './caseFocus.css';
import './theme.css';
import './skinEditor.css';
import LectureLaunch from './LectureLaunch';
import './lectureLaunch.css';
import {ThemeProvider,ThemeToggle,useTheme} from './ThemeSwitch';
import './themeSwitch.css';
import './legalTechTheme.css';
import './avantGardeTheme.css';
import './blueprintTheme.css';
import './classicDossier.css';
import './account.css';

import LegalTechShowcase from './LegalTechShowcase';
const TeachingWorkspace=React.lazy(()=>import('./TeachingWorkspace'));
const Workbench=React.lazy(()=>import('./Workbench'));
const Guide=React.lazy(()=>import('./Guide'));
const Review=React.lazy(()=>import('./Review'));
const Feedback=React.lazy(()=>import('./Feedback'));

const groups=[
  ['工作空间',[['overview','home','工作概览'],['todo','todo','我的待办'],['cases','folder','案件管理']]],
  ['教学与学习',[['teaching','teach','教学任务'],['work','pen','独立练习'],['review','scale','裁定练习'],['feedback','chart','学习反馈']]],
  ['研究与质控',[['adjudication','judge','裁定中心'],['quality','analysis','一致性分析']]],
  ['资源与管理',[['guide','book','标注指南'],['users','users','人员与权限']]]
];
const titles=Object.fromEntries(groups.flatMap(([,items])=>items.map(([page,,name])=>[page,name])));
Object.assign(titles,{guides:'案件指南'});
const localPages=['work','guide','review','feedback'];

function Navigation({active,go,user,onLogin}) {
  const manager=user?.canCreate||user?.isAdmin;
  function canShow(key){
    if(key==='users')return user?.isAdmin;
    if(key==='adjudication')return manager||user?.canReview;
    if(['cases','quality'].includes(key))return manager||user?.hasCases;
    return true;
  }
  const sections=user?groups:[
    ['本地沙盒练习',groups.flatMap(([,items])=>items).filter(([key])=>localPages.includes(key))]
  ];
  return <div className="rail-inner">
    <div className="rail-brand"><Icon name="scale" size={36}/><strong>论证研习</strong></div>
    <nav aria-label="主导航">
      {sections.map(([group,items])=>{
        const visible=items.filter(([key])=>canShow(key));
        if(!visible.length)return null;
        return <section key={group}><h2>{group}</h2>
          {visible.map(([key,icon,name])=><button key={key} type="button" title={name} aria-label={name}
            aria-current={active===key?'page':undefined} onClick={()=>go(key)}>
            <Icon name={icon} size={22}/><span>{name}</span>
          </button>)}
        </section>;
      })}
    </nav>
    {!user && <button type="button" className="rail-login" title="登录协作工作台" aria-label="登录协作工作台" onClick={onLogin}>
      <Icon name="user" size={19}/><span>登录协作工作台</span>
    </button>}
  </div>;
}

function App(){
  const workspace=useWorkspace();
  const {state,change,storageError}=workspace;
  const [token,session,isCurrentSession]=useCaseSession();
  const [arrival,setArrival]=useState(null);
  const [user,setUser]=useState(null);
  const [accountBusy,setAccountBusy]=useState(false);
  const [accountError,setAccountError]=useState('');
  const [retry,setRetry]=useState(0);
  const [collapsed,setCollapsed]=useState(false);
  const [mobile,setMobile]=useState(()=>matchMedia('(max-width:900px)').matches);
  const mainRef=useRef(null);
  const [role,setRole]=useState('student');
  const [toast,setToast]=useState(null);
  const [dialog,setDialog]=useState(null);
  const timer=useRef(null);
  const guard=useRef(null);
  const {route,go,from}=useHashRoute(titles,guard,setDialog);
  const [page,subpage]=route.split('/');
  const openId=page==='cases' && subpage!=='final'?subpage:undefined;
  const listRoute=openId ? from||'cases' : route;
  const backToList=()=>from?history.back():go('cases',{replace:true});
  const local=localPages.includes(page);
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
  useEffect(()=>{
    setRole(user?.canCreate||user?.isAdmin||user?.canReview?'teacher':'student');
  },[user?.id,user?.canCreate,user?.isAdmin,user?.canReview]);
  const active=({guides:'guide'})[page]||page;
  function notify(msg){
    setToast({message:msg,hash:location.hash});clearTimeout(timer.current);
    timer.current=setTimeout(()=>setToast(null),3800);
  }
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  useEffect(()=>{
    if(!token)return;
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
  },[token,retry]);
  function exit(){
    session('');setUser(null);setDialog(null);setAccountError('');setArrival(null);
  }
  async function logout(){
    if(!canLeave(guard))return;
    setAccountBusy(true);
    try {await caseRequest('/logout',token,'POST',{});}
    catch(e){if(e.status!==401)throw e;}
    finally {setAccountBusy(false);}
    if(!isCurrentSession())return;
    guard.current='';exit();go('overview',{replace:true});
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
  function openPractice(id){
    const next=id===workspace.recordId?state:workspace.switchPractice({id});
    if(next)go(next.submitted?'feedback':'work');
  }
  function doRestart(event){
    event.preventDefault();
    if(!workspace.switchPractice({guide:state.guide,name:new FormData(event.currentTarget).get('name')}))return;
    go('work');
    notify('新练习已开始，请按训练、试标、正式标注、复核修订依次完成。');
  }
  function save(){
    if(workspace.save())notify('草稿已保存到当前浏览器。');
  }
  function activateGuide(guide){
    if(!workspace.switchPractice({guide}))return false;
    go('work');return true;
  }
  function submitPractice(){
    const now=new Date();
    change(s=>({...s,reviewConfirmedAt:now.toISOString(),submitted:true,submittedAt:now.toISOString(),
      elapsedSeconds:Math.floor((now.getTime()-s.startedAt)/1000)}));
    go('feedback');notify('练习已提交，反馈已生成。');
  }
  const notice=toast?.hash===location.hash?toast.message:'';
  const pageNotice=page==='feedback'||page==='review';
  const inlineNotice=page==='work' && state.stage!=='training' && !state.submitted;
  const {theme}=useTheme();
  // Start reading /me immediately, but keep the live graph until it has unwound.
  const arriving=arrival?.route===route && theme==='legaltech';
  const departing=arriving && !arrival.welcome;
  const welcoming=arriving && arrival.welcome;
  const showRail=local || Boolean(token);
  const entry=!showRail || departing;
  useEffect(()=>{
    if(!arrival)return;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const finish=()=>setArrival(null);
    const next=departing?()=>setArrival({...arrival,welcome:true}):finish;
    // On phones the full-screen card has no visible graph to dismiss.
    const delay=departing?(matchMedia('(max-width:800px)').matches?360:830):1230;
    const id=setTimeout(next,arriving?delay:0);
    motion.addEventListener('change',finish);
    return ()=>{clearTimeout(id);motion.removeEventListener('change',finish);};
  },[arrival,arriving,departing]);
  const loginButton=useRef(null);
  const dismissLogin=useCallback(()=>setDialog(null),[]);
  const loginOpen=departing || (!token && (dialog==='login' || dialog==='closingLogin'));
  const split=entry && theme==='legaltech' && loginOpen;
  const closing=dialog==='closingLogin';
  const loginClass=(split?(closing?' login-leaving':' login-active'):'')+(arriving?' login-arriving':'');
  const lectureRoute=page==='overview' && (subpage==='lecture'||subpage==='course');
  const lecture=<LectureLaunch key={lectureRoute?route:page} startOpen={lectureRoute} showTrigger={!entry} course={subpage==='course'} token={user?token:null}
    onOpen={page==='overview'?()=>go('overview/lecture'):undefined}
    onLeave={lectureRoute?()=>go('overview',{replace:true}):undefined}/>;
  function switchAccount(){
    exit();
    go('overview',{replace:true,confirmed:true});
    setDialog('login');
  }
  function openLogin(){
    if(canLeave(guard))setDialog('login');
  }
  function loggedIn({token:value,user:identity}){
    if(split && !identity.mustChangePassword && !matchMedia('(prefers-reduced-motion: reduce)').matches){
      setArrival({user:identity,route:page==='overview'?'overview':route,welcome:false});
    }
    session(value);
    setDialog(null);
    // Keep direct links to a case or assignment. Guests entering from practice
    // go to their overview and can still use Back to return to the practice.
    if(local || page==='overview')go('overview',{replace:!local,confirmed:true});
  }
  const profile=()=>user?setDialog('profile'):accountError?switchAccount():openLogin();
  const navigation=<Navigation active={active} go={go} user={user||arrival?.user} onLogin={openLogin}/>;
  const mode=['draft','submitted','manage','progress'].includes(subpage)?subpage:undefined;
  const editor=user && <AccountEditor key={token} user={user} busy={accountBusy} onSave={saveAccount} onLogout={logout}/>;
  if(user?.mustChangePassword)return <main className="account-gate">
    <section className="panel">
      <header><h1><Icon name="lock" size={21}/>设置新密码</h1><ThemeToggle/></header>
      {editor}
    </section>
  </main>;
  return <div className={'studio'+(collapsed?' rail-compact':'')+(entry?' is-entry is-showcase':'')+loginClass+(openId && user && !entry?' has-case':'')}>
    {showRail && <aside className="studio-rail">{navigation}</aside>}
    <div className="studio-body">
      {welcoming && <div className="login-welcome" role="status">
        <p>欢迎，{accountIdentity(arrival.user)} <strong>{arrival.user.username}</strong></p>
      </div>}
      <header className="studio-bar" inert={welcoming}>
        {entry ? <strong className="lt-brand"><Icon name="scale" size={24}/>法律论证标注系统</strong> : <>
          <button className="plain-action" aria-label="切换导航" title="切换导航"
            aria-expanded={mobile?dialog==='menu':!collapsed}
            onClick={()=>mobile?setDialog('menu'):setCollapsed(!collapsed)}><Icon name="menu" size={21}/></button>
          <div className="studio-crumb"><span>研习空间 / </span>{titles[page]}{page==='teaching'&&subpage==='manage'&&<span> / 教学管理</span>}</div>
          {lecture}
        </>}
        <ThemeToggle/>
        {!entry && <button className="plain-action studio-person" aria-haspopup="dialog" aria-label={user?.displayName||user?.username||'登录工作台'} onClick={profile}>
          <Icon name="user" size={21}/><span>{user?.displayName||user?.username||'登录工作台'}</span>
        </button>}
      </header>
      <main ref={mainRef} inert={welcoming}><NavigationGuard value={guard}>
        {pageNotice && notice && <div className="page-notice" role="status"><Icon name="check"/>{notice}</div>}
        <ErrorBoundary resetKey={route} onBack={openId?backToList:undefined}>
        <React.Suspense fallback={<p role="status">正在加载页面…</p>}>
        {!local && (entry ? <LegalTechShowcase onPractice={()=>go('work')} onLogin={openLogin}
            loginButton={loginButton} paused={loginOpen} gathering={split && !closing} departing={departing}/>
          : !user ? accountError ? <div role="alert">{accountError} <button className="button" onClick={()=>setRetry(n=>n+1)}>重试</button> <button className="button" onClick={switchAccount}>切换账号</button></div>
          : <p role="status">正在读取账号…</p>
          : page==='teaching' ? <TeachingWorkspace user={user} key={route} token={token} onExit={exit} initialId={mode?undefined:subpage} initialMode={mode} onHome={subpage?()=>go('teaching',{confirmed:true}):null} onManage={section=>go('teaching/'+section)}/>
          : <CaseWorkspace key={token} token={token} user={user} onUser={setUser} onExit={exit}
              listRoute={listRoute} openId={openId} origin={from} go={go} onBack={backToList}/>)}
        {(page==='guide'||page==='review') && <div className="practice-bar">
          <span>浏览器内练习　·　指南 {state.guide.version}</span>
          <select aria-label="演示角色" value={role} onChange={e=>{if(canLeave(guard))setRole(e.target.value);}}>
            <option value="student">学生</option><option value="teacher">教师 / 裁定者</option>
          </select>
          {page==='guide' && user?.canCreate && role==='teacher' && <button className="button" onClick={()=>go('guides',{from:'guide'})}>管理案件指南</button>}
        </div>}
        {local && storageError && <p className="error" role="alert">{storageError}</p>}
        {page==='work' && <Workbench actorId={user?.id||'guest'} key={state.startedAt} workspace={workspace} notice={inlineNotice?notice:''} onSave={save} onGuide={()=>go('guide')}
          onSubmit={()=>reviewComplete(state)?setDialog('submit'):notify('请完成复核修订中的三项检查。')}
          onRestart={restart} onRecords={records} notify={notify}/>}
        {page==='guide' && <Guide guide={state.guide} teacher={role==='teacher'} notify={notify} onActivate={activateGuide}/>}
        {page==='review' && <Review onSwitchRole={()=>setRole('teacher')} teacher={role==='teacher'} guide={state.guide} notify={notify}/>}
        {page==='feedback' && <Feedback onTeaching={user?()=>go('teaching/submitted'):undefined} state={state} onWork={()=>go('work')} onRestart={restart} onRecords={records}/>}
        </React.Suspense>
        </ErrorBoundary>
      </NavigationGuard></main>
    </div>
    {notice && !pageNotice && !inlineNotice && <div role="status" className="toast"><Icon name="check"/>{notice}</div>}
    {dialog==='menu' && <Dialog title="研习空间" drawer onClose={()=>setDialog(null)}>{navigation}</Dialog>}
    {entry && lectureRoute && lecture}
    {loginOpen && <LoginDialog teaching={page==='teaching'} onSession={loggedIn} onClose={dismissLogin}
      split={split} closing={closing} departing={departing} trigger={loginButton} onClosing={()=>setDialog('closingLogin')}/>}
    {dialog==='profile' && user && <Dialog className="account-dialog" title="账号信息" busy={accountBusy}
      onClose={()=>setDialog(null)}>{editor}</Dialog>}
    {dialog==='records' && <PracticeRecords currentId={workspace.recordId} onClose={()=>setDialog(null)}
      onOpen={openPractice} onNew={restart} error={storageError}/>}
    {dialog==='restart' && <Dialog title="开始独立练习" onClose={()=>setDialog(null)}>
      <p>将使用当前指南新建练习。已有草稿和提交结果可在“练习记录”中打开。</p>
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
      <p>提交后，本次命题和关系将锁定，系统会展示与课程示例的差异和解释。缺少的命题与关系也会计入反馈。</p>
      <p className="muted">已标注 {state.props.length} 个要素 · {state.rels.length} 个关系 · 指南 {state.guide.version}</p>
      <div className="dialog-actions">
        <button className="button" onClick={()=>setDialog(null)}>继续标注</button>
        <button className="button primary" disabled={!reviewComplete(state)||state.submitted} onClick={submitPractice}>确认提交</button>
      </div>
    </Dialog>}
  </div>;
}
createRoot(document.getElementById('root')).render(
  <React.StrictMode><ErrorBoundary><ThemeProvider><App/></ThemeProvider></ErrorBoundary></React.StrictMode>
);

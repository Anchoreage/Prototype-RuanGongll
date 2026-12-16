import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {useWorkspace} from './useWorkspace';
import {freshAttempt,reviewComplete} from './data';
import Icon from './Icon';
import Dialog from './Dialog';
import {NavigationGuard,canLeave} from './SharedUI';
import CaseWorkspace from './CaseWorkspace';
import {AccountEditor,AccountForm,useCaseSession} from './CaseAccount';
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
import './account.css';

import LegalTechShowcase,{ShowcaseIntro} from './LegalTechShowcase';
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

function ReasoningSample(){
  const [fact,setFact]=useState(true);
  return <figure className="reasoning-sample">
    <figcaption><Icon name="book" size={17}/>劳务合同纠纷 · 推演示例</figcaption>
    <blockquote>
      <mark data-label-base="SF" data-lit={fact}>原告已依约提供劳务</mark>，
      <mark data-label-base="SM" data-lit={!fact}>被告应支付约定报酬</mark>。
    </blockquote>
    <div role="group" aria-label="选择命题查看标注">
      <button type="button" data-label-base="SF" aria-pressed={fact} onClick={()=>setFact(true)}>
        <b>SF</b>个别事实
      </button>
      <span>支持</span>
      <button type="button" data-label-base="SM" aria-pressed={!fact} onClick={()=>setFact(false)}>
        <b>SM</b>个别规范
      </button>
    </div>
    <small aria-live="polite">{fact?'“已提供劳务”说明原告实际做了什么。':'“应支付报酬”指出被告在本案中负有的义务。'}</small>
  </figure>;
}

function Navigation({active,go,user}) {
  const sections=user?groups:[
    ['免登录练习',groups.flatMap(([,items])=>items).filter(([key])=>localPages.includes(key))],
    ['登录后使用',groups.flatMap(([,items])=>items).filter(([key])=>!localPages.includes(key)&&key!=='users')]
  ];
  return <div className="rail-inner">
    <div className="rail-brand"><Icon name="scale" size={36}/><strong>论证研习</strong></div>
    <nav aria-label="主导航">
      {sections.map(([group,items])=>{
        const visible=items.filter(([key])=>key!=='users'||user?.isAdmin);
        return <section key={group}><h2>{group}</h2>
          {visible.map(([key,icon,name])=><button key={key} type="button" title={!user && !localPages.includes(key)?name+'（需登录）':name} aria-label={name}
            aria-current={active===key?'page':undefined} onClick={()=>go(key)}>
            <Icon name={icon} size={22}/><span>{name}</span>
            {!user && !localPages.includes(key) && <Icon name="lock" size={14}/>}
          </button>)}
        </section>;
      })}
    </nav>
  </div>;
}

function App(){
  const {theme}=useTheme();
  const workspace=useWorkspace();
  const {state,change,replace,storageError}=workspace;
  const [token,session,isCurrentSession]=useCaseSession();
  const [user,setUser]=useState(null);
  const [accountBusy,setAccountBusy]=useState(false);
  const [accountError,setAccountError]=useState('');
  const [retry,setRetry]=useState(0);
  const [collapsed,setCollapsed]=useState(false);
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
  useEffect(()=>{
    if(dialog!=='menu')return;
    const desktop=matchMedia('(min-width:901px)');
    function closeDrawer(){if(desktop.matches)setDialog(null);}
    closeDrawer();
    desktop.addEventListener('change',closeDrawer);
    return ()=>desktop.removeEventListener('change',closeDrawer);
  },[dialog]);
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
    session('');setUser(null);setDialog(null);setAccountError('');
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
  function doRestart(){
    replace(freshAttempt(false,state.guide));go('work');
    notify('新练习已开始，请按训练、试标、正式标注、复核修订依次完成。');
  }
  function save(){
    try{localStorage.setItem('argument-learning-v1',JSON.stringify(state));notify('草稿已保存到当前浏览器。');}
    catch{notify('草稿保存失败，请使用导出标注。');}
  }
  function activateGuide(guide){
    const next=freshAttempt(false,guide);
    try{localStorage.setItem('argument-learning-v1',JSON.stringify(next));}
    catch{notify('指南保存失败，当前版本未替换。');return false;}
    replace(next);go('work');return true;
  }
  function submitPractice(){
    const now=new Date();
    change(s=>({...s,reviewConfirmedAt:now.toISOString(),submitted:true,submittedAt:now.toISOString(),
      elapsedSeconds:Math.floor((now.getTime()-s.startedAt)/1000)}));
    go('feedback');notify('练习已提交，反馈已生成。');
  }
  const notice=toast?.hash===location.hash?toast.message:'';
  const inlineNotice=page==='work' && state.stage!=='training' && !state.submitted;
  const entry=!local&&!token;
  const lectureRoute=page==='overview' && (subpage==='lecture'||subpage==='course');
  const illustrated=page==='overview' && theme!=='classic';
  const showcase=entry && illustrated;
  const profile=()=>user?setDialog('profile'):navigate('overview');
  const loginRef=useRef(null);
  const trialRef=useRef(null);
  function startTrial(){
    const trial=trialRef.current;
    trial?.querySelector('.lt-statute-prose')?.focus({preventScroll:true});
    trial?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function navigate(next){
    go(next);
    if(!token && !localPages.includes(next))requestAnimationFrame(()=>{
      loginRef.current?.querySelector('input')?.focus();
    });
  }
  const navigation=<Navigation active={active} go={navigate} user={user}/>;
  const mode=['draft','manage'].includes(subpage)?subpage:undefined;
  const editor=user && <AccountEditor key={token} user={user} busy={accountBusy} onSave={saveAccount} onLogout={logout}/>;
  if(user?.mustChangePassword)return <main className="account-gate">
    <section className="panel">
      <header><h1><Icon name="lock" size={21}/>设置新密码</h1><ThemeToggle/></header>
      {editor}
    </section>
  </main>;
  return <div className={'studio'+(collapsed?' rail-compact':'')+(entry?' is-entry':'')+(showcase?' is-showcase':'')+(openId && user?' has-case':'')}>
    {!showcase && <aside className="studio-rail">{navigation}</aside>}
    <div className="studio-body">
      <header className="studio-bar">
        {entry && <strong className="entry-name">论证研习</strong>}
        {showcase ? <button className="plain-action guest-practice" onClick={()=>go('work')}>
          <Icon name="pen" size={17}/>免登录练习
        </button> : <>
        <button className="plain-action" aria-label="切换导航" title="切换导航"
          onClick={()=>matchMedia('(max-width: 900px)').matches?setDialog('menu'):setCollapsed(!collapsed)}><Icon name="menu" size={21}/></button>
        <div className="studio-crumb"><span>研习空间　/　</span>{titles[page]}</div></>}
        <LectureLaunch key={lectureRoute?route:page} startOpen={lectureRoute} course={subpage==='course'} token={user?token:null}
            onLeave={lectureRoute?()=>go('overview',{replace:true}):undefined}/>
        <ThemeToggle/>
        {!entry && <button className="plain-action studio-person" aria-label={user?.displayName||user?.username||'账号登录'} onClick={profile}>
          <Icon name="user" size={21}/><span>{user?.displayName||user?.username||'账号登录'}</span><Icon name="chevron" size={15}/>
        </button>}
      </header>
      <main><NavigationGuard value={guard}>
        <ErrorBoundary resetKey={route} onBack={openId?backToList:undefined}>
        <React.Suspense fallback={<p role="status">正在加载页面…</p>}>
        {!local && (!token ? <div className={illustrated?'case-ui lt-showcase':'case-ui welcome'}>
          <div className={illustrated?'lt-hero':'welcome-grid'}>
            {illustrated ? <ShowcaseIntro onLecture={()=>go('overview/course')} onTrial={startTrial}/> :
              <div className="welcome-copy">
                <h1>法律论证标注</h1>
                <p>从裁判理由中划出命题，标记它们之间的推理关系。</p>
                <ReasoningSample/>
                <button className="button" onClick={()=>go('work')}><Icon name="pen"/>先做独立练习<Icon name="arrow"/></button>
                <small>使用课程示例，无需账号。练习进度保留在当前浏览器。</small>
              </div>}
            <section ref={loginRef} aria-label="账号登录" className={illustrated?'lt-login-anchor':'login-anchor'}>
              <AccountForm onSession={session} teaching={page==='teaching'}/>
            </section>
          </div>
          {illustrated && <LegalTechShowcase onPractice={()=>go('work')} trialRef={trialRef}/>}
        </div> : !user ? accountError ? <div role="alert">{accountError} <button className="button" onClick={()=>setRetry(n=>n+1)}>重试</button></div>
          : <p role="status">正在读取账号…</p>
          : page==='teaching' ? <TeachingWorkspace key={route} token={token} onExit={exit} initialId={mode?undefined:subpage} initialMode={mode} onHome={subpage?()=>go('teaching',{confirmed:true}):null}/>
          : <CaseWorkspace key={token} token={token} user={user} onUser={setUser} onExit={exit}
              listRoute={listRoute} openId={openId} origin={from} go={go} onBack={backToList}/>)}
        {(page==='guide'||page==='review') && <div className="practice-bar">
          <span>浏览器内练习　·　指南 {state.guide.version}</span>
          <select aria-label="演示角色" value={role} onChange={e=>setRole(e.target.value)}>
            <option value="student">学生</option><option value="teacher">教师 / 裁定者</option>
          </select>
          {page==='guide' && user?.canCreate && <button className="button" onClick={()=>go('guides')}>管理案件指南</button>}
        </div>}
        {local && storageError && <p className="error" role="alert">当前浏览器无法保存草稿，请导出标注备份。</p>}
        {page==='work' && <Workbench key={state.startedAt} workspace={workspace} notice={inlineNotice?notice:''} onSave={save} onGuide={()=>go('guide')}
          onSubmit={()=>reviewComplete(state)?setDialog('submit'):notify('请完成复核修订中的三项检查。')}
          onRestart={restart} notify={notify}/>}
        {page==='guide' && <Guide guide={state.guide} teacher={role==='teacher'} notify={notify} onActivate={activateGuide}/>}
        {page==='review' && <Review onSwitchRole={()=>setRole('teacher')} teacher={role==='teacher'} guide={state.guide} notify={notify}/>}
        {page==='feedback' && <Feedback state={state} onWork={()=>go('work')} onRestart={restart}/>}
        </React.Suspense>
        </ErrorBoundary>
      </NavigationGuard></main>
    </div>
    {notice && !inlineNotice && <div role="status" className="toast"><Icon name="check"/>{notice}</div>}
    {dialog==='menu' && <Dialog title="研习空间" drawer onClose={()=>setDialog(null)}>{navigation}</Dialog>}
    {dialog==='profile' && user && <Dialog className="account-dialog" title="账号信息" busy={accountBusy} tools={<ThemeToggle/>}
      onClose={()=>setDialog(null)}>{editor}</Dialog>}
    {dialog==='restart' && <Dialog title="开始独立练习" onClose={()=>setDialog(null)}>
      <p>将清空本次标注，使用当前指南开启新的独立练习。需要保留结果时，请先导出标注。</p>
      <div className="dialog-actions">
        <button className="button" onClick={()=>setDialog(null)}>保留当前练习</button>
        <button className="button primary" onClick={doRestart}>确认开始</button>
      </div>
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

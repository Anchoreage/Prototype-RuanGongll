import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {useWorkspace} from './useWorkspace';
import {freshAttempt,reviewComplete} from './data';
import Icon from './Icon';
import {NavigationGuard,canLeave} from './SharedUI';
import CaseWorkspace from './CaseWorkspace';
import {AccountForm,useCaseSession} from './CaseAccount';
import {caseRequest} from './CaseApi';
import {AppearanceProvider,EditionBrand,StyleTrigger,useAppearance} from './Appearance';
import './styles.css';
import './caseFocus.css';
import './theme.css';
import './editions.css';
import './editionHome.css';
import './skinLearning.css';
import './skinEditor.css';

const TeachingWorkspace=React.lazy(()=>import('./TeachingWorkspace'));
const Workbench=React.lazy(()=>import('./Workbench'));
const Guide=React.lazy(()=>import('./Guide'));
const Review=React.lazy(()=>import('./Review'));
const Feedback=React.lazy(()=>import('./Feedback'));

const groups=[
  ['工作空间',[['overview','home','工作概览'],['todo','todo','我的待办'],['cases','folder','案件管理']]],
  ['教学与学习',[['teaching','teach','教学任务'],['work','pen','独立练习'],['feedback','chart','学习反馈']]],
  ['研究与质控',[['adjudication','judge','裁定中心'],['quality','analysis','一致性分析']]],
  ['资源与管理',[['guide','book','标注指南'],['users','users','人员与权限']]]
];
const titles=Object.fromEntries(groups.flatMap(([,items])=>items.map(([page,,name])=>[page,name])));
Object.assign(titles,{review:'裁定练习',guides:'案件指南'});
const localPages=['work','guide','review','feedback'];

function Dialog({title,children,onClose,drawer=false}) {
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} className={drawer?'navigation-sheet':'dialog'} aria-label={title} onCancel={onClose}
    onClick={e=>{if(e.target===ref.current && drawer)onClose();}}>
    <div className="dialog-heading"><h2>{title}</h2>
      <button className="icon-button" aria-label="关闭" onClick={onClose}><Icon name="close"/></button>
    </div>{children}
  </dialog>;
}

function Navigation({active,go,user,onProfile}) {
  return <div className="rail-inner">
    <div className="rail-brand"><Icon name="scale" size={36}/><strong>论证研习</strong></div>
    <EditionBrand/>
    <nav aria-label="主导航">
      {groups.map(([group,items])=>{
        const visible=items.filter(([key])=>key!=='users'||user?.isAdmin);
        return <section key={group}><h2>{group}</h2>
          {visible.map(([key,icon,name])=><button key={key} type="button" title={name} aria-label={name}
            aria-current={active===key?'page':undefined} onClick={()=>go(key)}>
            <Icon name={icon} size={22}/><span>{name}</span>
          </button>)}
        </section>;
      })}
    </nav>
    <button className="rail-person" onClick={onProfile} aria-label={user?'账号信息':'前往登录'}>
      <Icon name="user" size={30}/><span>{user?.displayName||user?.username||'登录账号'}</span><Icon name="chevron" size={16}/>
    </button>
  </div>;
}

function App(){
  const {theme}=useAppearance();
  const workspace=useWorkspace();
  const {state,change,replace,storageError}=workspace;
  const [token,session]=useCaseSession();
  const [user,setUser]=useState(null);
  const [accountError,setAccountError]=useState('');
  const [retry,setRetry]=useState(0);
  const [route,setRoute]=useState(()=>{
    const hash=location.hash.slice(1);
    return Object.hasOwn(titles,hash.split('/')[0])?hash:'overview';
  });
  const [page,subpage]=route.split('/');
  const [collapsed,setCollapsed]=useState(false);
  const [role,setRole]=useState('student');
  const [toast,setToast]=useState('');
  const [dialog,setDialog]=useState(null);
  const timer=useRef(null);
  const guard=useRef(null);
  const local=localPages.includes(page);
  const active=({guides:'guide',review:'work'})[page]||page;
  function notify(msg){
    setToast(msg);clearTimeout(timer.current);
    timer.current=setTimeout(()=>setToast(''),3800);
  }
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  useEffect(()=>{
    if(!token)return;
    const ctrl=new AbortController();
    setAccountError('');
    caseRequest('/me',token,'GET',undefined,ctrl.signal).then(({user})=>setUser(user)).catch(e=>{
      if(ctrl.signal.aborted)return;
      if(e.status===401)exit();
      else setAccountError(e.message);
    });
    return ()=>ctrl.abort();
  },[token,retry]);
  function go(next){
    if(route!==next && !canLeave(guard))return;
    setDialog(null);
    setRoute(next);
    history.replaceState(null,'','#'+next);
    window.scrollTo(0,0);
  }
  function exit(){
    session('');setUser(null);setDialog(null);setAccountError('');
  }
  async function logout(){
    if(!canLeave(guard))return;
    try{await caseRequest('/logout',token,'POST',{});}
    catch(e){if(e.status!==401){notify(e.message);return;}}
    guard.current='';exit();go('overview');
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
  const profile=()=>user?setDialog('profile'):go('overview');
  const navigation=<Navigation active={active} go={go} user={user} onProfile={profile}/>;
  const mode=['draft','manage'].includes(subpage)?subpage:undefined;
  const entry=!local&&!token;
  return <div className={'studio'+(collapsed?' rail-compact':'')+(entry?' is-entry':'')}>
    <aside className="studio-rail">{navigation}</aside>
    <div className="studio-body">
      <header className="studio-bar">
        {entry && <EditionBrand/>}
        <button className="plain-action" aria-label="切换导航" title="切换导航"
          onClick={()=>matchMedia('(max-width: 900px)').matches?setDialog('menu'):setCollapsed(!collapsed)}><Icon name="menu" size={21}/></button>
        <div className="studio-crumb"><span>研习空间　/　</span>{titles[page]}</div>
        {entry && theme!=='classic' && <button className="plain-action entry-guide" onClick={()=>go('guide')}><Icon name="book" size={25}/>标注指南</button>}
        <StyleTrigger/>
        <button className="plain-action studio-person" onClick={profile}>
          <Icon name="user" size={21}/><span>{user?.displayName||user?.username||'账号登录'}</span><Icon name="chevron" size={15}/>
        </button>
      </header>
      <main><NavigationGuard value={guard}>
        <React.Suspense fallback={<p role="status">正在加载页面…</p>}>
        {!local && (!token ? <div className="case-ui welcome">
          {theme==='classic'?<div className="welcome-copy">
            <h1>法律论证标注</h1>
            <p>登录后查看分派给你的案件与教学任务，继续上次保存的进度。</p>
            <button className="button" onClick={()=>go('work')}><Icon name="pen"/>先做独立练习<Icon name="arrow"/></button>
            <small>使用课程示例，无需账号。练习进度保留在当前浏览器。</small>
          </div>:<div className="edition-poster">
            <h1>法律论证<br/>标注系统</h1>
            <span lang="en">LEGAL ARGUMENT ANNOTATION</span>
          </div>}
          <AccountForm onSession={session} teaching={page==='teaching'} onPractice={()=>go('work')}/>
        </div> : !user ? accountError ? <div role="alert">{accountError} <button className="button" onClick={()=>setRetry(n=>n+1)}>重试</button></div>
          : <p role="status">正在读取账号…</p>
          : page==='teaching' ? <TeachingWorkspace key={route} token={token} onExit={exit} initialId={mode?undefined:subpage} initialMode={mode} onHome={subpage?()=>go('teaching'):null}/>
          : <CaseWorkspace key={route} token={token} user={user} onUser={setUser} onExit={exit} page={page} finalOnly={subpage==="final"} go={go}/>)}
        {local && <div className="practice-bar">
          <span>浏览器内练习　·　指南 {state.guide.version}</span>
          <select aria-label="演示角色" value={role} onChange={e=>setRole(e.target.value)}>
            <option value="student">学生</option><option value="teacher">教师 / 裁定者</option>
          </select>
          {page!=='review' && <button className="plain-action" onClick={()=>go('review')}>裁定练习</button>}
          {page==='guide' && user?.canCreate && <button className="button" onClick={()=>go('guides')}>管理案件指南</button>}
          {page==='work' && <button className="button primary" onClick={save}><Icon name="save"/>保存标注草稿</button>}
        </div>}
        {local && storageError && <p className="error" role="alert">当前浏览器无法保存草稿，请导出标注备份。</p>}
        {page==='work' && <Workbench key={state.startedAt} workspace={workspace} onGuide={()=>go('guide')}
          onSubmit={()=>reviewComplete(state)?setDialog('submit'):notify('请完成复核修订中的三项检查。')}
          onRestart={restart} notify={notify}/>}
        {page==='guide' && <Guide guide={state.guide} teacher={role==='teacher'} notify={notify} onActivate={activateGuide}/>}
        {page==='review' && <Review teacher={role==='teacher'} guide={state.guide} notify={notify}/>}
        {page==='feedback' && <Feedback state={state} onWork={()=>go('work')} onRestart={restart}/>}
        </React.Suspense>
      </NavigationGuard></main>
    </div>
    {toast && <div role="status" className="toast"><Icon name="check"/>{toast}</div>}
    {dialog==='menu' && <Dialog title="研习空间" drawer onClose={()=>setDialog(null)}>{navigation}</Dialog>}
    {dialog==='profile' && user && <Dialog title="账号信息" onClose={()=>setDialog(null)}>
      <p>{user.displayName}（{user.username}）</p>
      <p>{user.isAdmin?'管理员':user.canCreate?'案件创建者':'标注与学习账号'}</p>
      <div className="dialog-actions"><button className="button" onClick={logout}>退出案件账号</button></div>
    </Dialog>}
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
createRoot(document.getElementById('root')).render(<AppearanceProvider><App/></AppearanceProvider>);

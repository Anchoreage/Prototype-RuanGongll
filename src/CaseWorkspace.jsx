import React,{useEffect,useMemo,useRef,useState} from 'react';
import {GuideLibrary} from './GuideLibrary';
import {caseQueue,compareCases,STAGES} from './caseQueue';
import {caseRequest} from './CaseApi';
import {ResearchOverview,StudentOverview,TeacherOverview,CaseRows,OutcomeTabs} from './CaseTables';
import {outcomeNames} from './casePurpose';
import {baseView,initialFilters,matchingCases,scopeCases,studentTasks,pendingQueue} from './workspaceLists';
import People from './People';
import {Pages} from './SharedUI';
import {pageOf,teachingTodos} from './teachingProgress';
import Icon from './Icon';
import './caseStyles.css';
import './caseQueue.css';

const QualityReport=React.lazy(()=>import('./QualityReport'));
const CaseDetail=React.lazy(()=>import('./CaseDetail'));
const CreateCase=React.lazy(()=>import('./CreateCase'));

const caseViews=[['todo','待我处理'],['cases','我参与的'],['manage','我创建的']];
const cacheLifetimeMs=30_000;
const duties=[['','全部'],['annotate','我标注的'],['review','我裁定的']];

function emptyCases(route,{search,stage,type,duty,onlyTodo,outcome},total){
  if(search||stage||type)return '当前筛选范围没有匹配的案件。';
  if(route==='cases/final')return '暂无'+outcomeNames[outcome]+'。定稿后可以在这里查看、对照和导出。';
  if(route==='manage'&&!total)return '尚未创建案件。请创建案件或批量导入并分派文书。';
  if(duty==='review'&&onlyTodo)return '暂无待你裁定的案件。';
  if(route==='todo'||onlyTodo)return '暂无待办案件。';
  if(duty==='review')return '还没有分派给你的裁定任务。';
  if(duty==='annotate')return '还没有分派给你的标注任务。';
  return '暂无分派给你的案件。研究负责人分派后，标注和裁定任务会出现在这里。';
}

export default function CaseWorkspace({token,user,identity,onUser,onExit,practice,onNewPractice,onPracticeRecords,scrollRef,listRoute,openId,origin,go,onBack}) {
  const page=listRoute.split('/')[0];
  const lead=identity==='lead' && user.canCreate;
  const research=lead || identity==='researcher';
  const student=identity==='student';
  const teacher=identity==='teacher' && user.isTeacher;
  const admin=identity==='admin' && user.isAdmin;
  const overview=page==='overview';
  const todo=page==='todo';
  const final=listRoute==='cases/final';
  const manage=page==='manage';
  const [cases,setCases]=useState([]);
  const [standards,setStandards]=useState([]);
  const [candidates,setCandidates]=useState([]);
  const [directory,setDirectory]=useState([]);
  // Profile edits can arrive while the directory is still cached.
  const users=useMemo(()=>directory.map(person=>person.id===user.id
    ? {...person,displayName:user.displayName}:person),[directory,user.id,user.displayName]);
  const [create,setCreate]=useState('');
  const [notice,setNotice]=useState('');
  const [views,setViews]=useState({});
  const view=views[listRoute] || baseView(listRoute);
  const {filters,sort,current}=view;
  function updateView(patch,route=listRoute){
    setViews(previous=>({...previous,[route]:{...(previous[route]||baseView(route)),...patch}}));
  }
  function setSort(sort){updateView({sort,current:1});}
  function setCurrent(current){updateView({current});}
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const latest=useRef(0);
  const cache=useRef(new Map());
  const previousCase=useRef(openId);
  const positions=useRef(new Map());
  useEffect(()=>{
    if(openId || busy || create || !scrollRef.current)return;
    const scroll=scrollRef.current;
    const position=positions.current.get(listRoute);
    if(position!==undefined){
      scroll.scrollTop=position;
      positions.current.delete(listRoute);
    }
  },[openId,busy,listRoute,create,scrollRef]);
  const tasks=student?studentTasks(standards):[];
  const assignments=teachingTodos(tasks);
  const {type,stage,search,onlyTodo,duty}=filters;
  const scope=scopeCases(cases,listRoute,user.id,lead);
  const matched=matchingCases(scope,user.id,filters);
  const queue=caseQueue(matched);
  const visible=todo||onlyTodo ? queue : matched;
  const sorted=sort.key ? [...visible].sort((a,b)=>compareCases(a,b,sort)) : visible;
  const info=pageOf(sorted,current);
  function filter(patch) {
    const leavePreset=listRoute==='cases/review' && ('duty' in patch || patch.onlyTodo===false);
    updateView({current:1,filters:{...filters,...patch}},leavePreset?'cases':listRoute);
    if(leavePreset)go('cases',{replace:true});
    setNotice('');
  }
  // Share in-flight reads and short-lived results between lists. Returning
  // from an editor, writing data or explicitly refreshing bypasses this cache.
  function read(path){
    const requests=cache.current;
    const cached=requests.get(path);
    if(cached && Date.now()<cached.expires)return cached.request;
    const entry={expires:Infinity};
    entry.request=caseRequest(path,token).then(result=>{
      entry.expires=Date.now()+cacheLifetimeMs;
      return result;
    }).catch(error=>{
      if(requests.get(path)===entry)requests.delete(path);
      throw error;
    });
    requests.set(path,entry);
    return entry.request;
  }
  function open(id,confirmed=false){
    if(!openId && scrollRef.current)positions.current.set(listRoute,scrollRef.current.scrollTop);
    setNotice('');
    go('cases/'+encodeURIComponent(id),{from:openId?origin:listRoute,replace:Boolean(openId),confirmed});
  }
  async function load(action) {
    if(action)cache.current.clear();
    const generation=++latest.current;
    setBusy(true);setError('');
    try {
      const {user:me}=action==='refresh'?await caseRequest('/me',token):{user};
      if(generation!==latest.current)return;
      if(action==='refresh')onUser(me);
      const [list,people,teaching,samples]=await Promise.all([
        research?read('/cases'):{cases:[]},
        (lead && me.canCreate && (overview||manage)) || (admin && me.isAdmin && page==='users')?read('/users'):{users:[]},
        student||teacher?read('/standards'):{standards:[]},
        teacher && me.isTeacher?read('/teaching/candidates'):{candidates:[]}
      ]);
      if(generation!==latest.current)return;
      setCases(list.cases);setDirectory(people.users);setStandards(teaching.standards);setCandidates(samples.candidates);
      if(action==='next') {
        const items=scopeCases(list.cases,listRoute,user.id,lead);
        const [next]=pendingQueue(matchingCases(items,user.id,filters),sort,openId);
        if(next)open(next.id,true);
        else {
          if(openId)go(listRoute,{replace:true,confirmed:true});
          setNotice('当前筛选范围暂无其他待办。');
        }
      }
    } catch(e) {
      if(generation===latest.current){if(e.status===401)onExit();else setError(e.message);}
    } finally {if(generation===latest.current)setBusy(false);}
  }
  useEffect(()=>{
    setCreate('');
    setError('');
    const returning=Boolean(previousCase.current && !openId);
    previousCase.current=openId;
    if(returning)cache.current.clear();
    if(!openId && page!=='guides' && page!=='quality')load(returning?'refresh':undefined);
    return ()=>{latest.current++;};
  },[token,identity,listRoute,openId]);
  useEffect(()=>{setNotice('');},[listRoute]);
  const updating=useRef(false);
  async function updateAccount(id,change) {
    if(updating.current)return;
    updating.current=true;
    const generation=latest.current;
    setBusy(true);setError('');
    try {
      const path='/users/'+encodeURIComponent(id);
      const result=change==='reset-password'
        ? await caseRequest(path+'/reset-password',token,'POST',{})
        : await caseRequest(path,token,'PATCH',change);
      cache.current.delete('/users');
      if(generation!==latest.current)return;
      // Only the user record belongs in the list. A temporary password stays in the open dialog.
      setDirectory(current=>current.map(person=>person.id===id?result.user:person));
      if(id===user.id)onUser({...user,...result.user});
      return result;
    } catch(e){
      if(generation!==latest.current)return;
      if(e.status===401)onExit();
      else throw e;
    } finally{updating.current=false;if(generation===latest.current)setBusy(false);}
  }
  function cancelCreate(){setCreate('');load('refresh');}
  const createButtons=lead && <div className="case-actions">
    <button className="button" disabled={busy} onClick={()=>{setNotice('');setCreate('batch');}}><Icon name="upload"/>批量导入与分派</button>
    <button className="button primary" disabled={busy} onClick={()=>{setNotice('');setCreate('single');}}><Icon name="plus"/>创建案件</button>
  </div>;
  function list(){
    if(page==='quality'&&research)return <QualityReport token={token} onExit={onExit} lead={lead}
      backLabel={origin==='cases/final'?'返回研究成果':'返回案件列表'}
      onBack={['cases/final','manage'].includes(origin)?()=>go(origin):undefined}/>;
    if(page==='guides')return lead?<GuideLibrary token={token} onExpired={onExit}
      backLabel={origin==='guide'?'返回标注指南':'返回案件列表'}
      onBack={()=>go(origin==='guide'?'guide':'manage')}/>:<p>研究负责人可管理案件指南。</p>;
    if(openId&&research)return <CaseDetail key={openId} id={openId} token={token} user={lead?user:{...user,canCreate:false}} onBack={onBack}
      onOpen={id=>open(id,true)} onExpired={onExit} onNext={final?undefined:()=>load('next')}/>;
    if(create&&lead&&(manage||overview))return <React.Suspense fallback={<p role="status">正在打开建案表单…</p>}>
      <CreateCase onExpired={onExit} batch={create==='batch'} users={users.filter(person=>!person.disabled)} token={token} onCancel={cancelCreate} onCreate={async data=>{
        const generation=latest.current;
        const batch=create==='batch';
        const result=await caseRequest(batch?'/case-batches':'/cases',token,'POST',data);
        cache.current.delete('/cases');
        if(generation!==latest.current)return;
        if(batch){
          updateView({filters:initialFilters,current:1});
          setNotice('已分派 '+result.ids.length+' 份文书。');
          cancelCreate();
        }else{
          updateView({filters:baseView(listRoute).filters,current:1});
          setCreate('');
          open(result.case.id,true);
        }
      }}/>
    </React.Suspense>;
    if(busy && !cases.length && !users.length && !standards.length)return <p role="status">正在读取工作空间…</p>;
    if(page==='users')return admin ? <People users={users} user={user} busy={busy} onUpdate={updateAccount} onRefresh={()=>load('refresh')}/> : <p>仅管理员可以查看账号权限。</p>;
    if(overview){
      if(student)return <StudentOverview {...{tasks,assignments,go,practice,onNewPractice,onPracticeRecords}}/>;
      if(teacher)return <TeacherOverview {...{standards,candidates,go}}/>;
      if(research)return <ResearchOverview cases={scope} {...{lead,user,go,createButtons,busy,queue}} onOpen={open}/>;
    }
    if(!research || (manage&&!lead))return <p>请切换到对应身份。</p>;
    return <div className="dashboard">
      <div className="case-bar directory-title"><h1>{final?'研究成果':'案件工作台'}</h1>
        <div className="case-actions">
          <button className="button queue-refresh" title="刷新列表" aria-label="刷新列表" disabled={busy} onClick={()=>{setNotice('');load('refresh');}}><Icon name="refresh"/><span>刷新列表</span></button>
          {manage && createButtons}
          {final && <button className="button" onClick={()=>go('quality',{from:listRoute})}><Icon name="analysis"/>一致性与分歧</button>}
        </div>
      </div>
      {!final && <div className="workspace-views" role="group" aria-label="案件视角">
        {caseViews.filter(([key])=>key!=='manage'||lead).map(([key,label])=>
          <button key={key} aria-pressed={page===key} onClick={()=>go(key)}>{label}</button>)}
      </div>}
      <section className="panel case-box directory">
        {final && <div className="case-bar">
          <OutcomeTabs items={scope} value={filters.outcome} onChange={outcome=>filter({outcome})}/>
          <small className="case-hint">正式成果须有至少两人独立提交。试标与单稿单独统计。</small>
        </div>}
        {!final && <div className="case-bar">
          <div className="teach-switch" role="group" aria-label="按案件职责筛选">
            {duties.map(([key,label])=><button key={key} aria-pressed={duty===key} onClick={()=>filter({duty:key})}>{label}</button>)}
          </div>
          <button className="link-action" onClick={()=>go('review')}>裁定练习（本机示例）<Icon name="arrow"/></button>
        </div>}
        <div className="case-queue">
          <input type="search" placeholder="搜索案件名称" aria-label="搜索案件名称" value={search} onChange={e=>filter({search:e.target.value})}/>
          <select aria-label="按案例类型筛选" value={type} disabled={busy} onChange={e=>filter({type:e.target.value})}>
            <option value="">全部类型</option>
            {[...new Set([...scope.map(c=>c.type),type])].filter(Boolean).map(t=><option key={t}>{t}</option>)}
          </select>
          {!final && <select aria-label="按阶段筛选" value={stage} onChange={e=>filter({stage:e.target.value})}>
            <option value="">全部阶段</option>
            {Object.entries(STAGES).filter(([k])=>!todo||k!=='final').map(([k,v])=><option value={k} key={k}>{v}</option>)}
          </select>}
          {!todo&&!final && <label className="teaching-confirm"><input type="checkbox" checked={onlyTodo} disabled={busy} onChange={e=>filter({onlyTodo:e.target.checked})}/>仅看我的待办</label>}
          <select className="mobile-order" aria-label="案件排序" value={sort.key?sort.key+Number(sort.desc):''}
            onChange={e=>{
              const value=e.target.value;
              setSort(value?{key:value.slice(0,-1),desc:value.endsWith('1')}:{});
            }}>
            <option value="">默认顺序</option>
            {Object.entries({title:'案件名称',type:'类型',stage:'阶段',createdAt:'创建日期'}).map(([key,label])=>
              <optgroup key={key} label={label}><option value={key+'0'}>{label}升序</option><option value={key+'1'}>{label}降序</option></optgroup>)}
          </select>
          {!final && <div className="case-actions"><strong>待办 {queue.length} 件</strong>
            <button className="button" disabled={busy || !queue.length} onClick={()=>load('next')}>下一条<Icon name="arrow"/></button>
          </div>}
        </div>
        {info.total ? <CaseRows items={info.items} user={user} lead={lead} busy={busy} onOpen={open} sort={sort} onSort={setSort}/>
          : <p className="table-empty">{emptyCases(listRoute,filters,scope.length)}</p>}
        <Pages name="案件" info={info} onPage={setCurrent}/>
        <div className="case-bar">
          <span className="case-hint">共 {info.total} 件{todo?' · 按分派顺序处理待办':''}</span>
          {manage && <div className="case-actions">
            <button className="button" onClick={()=>go('quality',{from:listRoute})}>一致性与分歧</button>
            <button className="button" onClick={()=>go('guides',{from:'manage'})}>管理案件指南</button>
          </div>}
        </div>
      </section>
    </div>;
  }
  return <div className="case-ui">
    {error && <p className="case-error" role="alert">{error} <button className="case-link" onClick={()=>load('refresh')}>重试</button></p>}
    {notice && <p role="status" className="case-success">{notice}</p>}
    {list()}
  </div>;
}

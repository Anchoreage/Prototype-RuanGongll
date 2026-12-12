import React,{useEffect,useRef,useState} from 'react';
import {GuideLibrary} from './GuideLibrary';
import {caseQueue,STAGES} from './caseQueue';
import {caseRequest} from './CaseApi';
import {Overview,CaseRows,People,reviewTodo} from './CaseTables';
import {Pages} from './SharedUI';
import {pageOf} from './teachingProgress';
import Icon from './Icon';
import './caseStyles.css';
import './caseQueue.css';

const QualityReport=React.lazy(()=>import('./QualityReport'));
const CaseDetail=React.lazy(()=>import('./CaseDetail'));
const CreateCase=React.lazy(()=>import('./CreateCase'));

const names={cases:'我的案件',adjudication:'裁定中心',todo:'我的待办'};
const initialFilters={type:'',stage:'',search:'',onlyTodo:false};

export default function CaseWorkspace({token,user,onUser,onExit,page,finalOnly,go}) {
  const [cases,setCases]=useState([]);
  const [standards,setStandards]=useState([]);
  const [users,setUsers]=useState([]);
  const [openId,setOpenId]=useState(null);
  const [create,setCreate]=useState('');
  const [notice,setNotice]=useState('');
  const [filters,setFilters]=useState({...initialFilters,stage:finalOnly?'final':''});
  const [sort,setSort]=useState({});
  const [current,setCurrent]=useState(1);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const latest=useRef(0);
  const overview=page==='overview';
  const review=page==='adjudication';
  const pending=page==='todo'||review;
  const {type,stage,search,onlyTodo}=filters;
  function match(c) {
    return (!review||reviewTodo(c)) && (!stage||stage===c.stage) &&
      (!type||type===c.type) && c.title.toLowerCase().includes(search.trim().toLowerCase());
  }
  const queue=caseQueue(cases.filter(match));
  const visible=pending||onlyTodo ? queue : cases.filter(match);
  const sorted=sort.key ? [...visible].sort((a,b)=>(sort.desc?-1:1)*a[sort.key].localeCompare(b[sort.key],'zh-CN',{numeric:true})) : visible;
  const info=pageOf(sorted,current);
  function filter(patch) {
    setCurrent(1);setFilters({...filters,...patch});setNotice('');
  }
  async function load(action) {
    const generation=++latest.current;
    setBusy(true);setError('');
    try {
      const {user:me}=action==='refresh'?await caseRequest('/me',token):{user};
      const [list,people,tasks]=await Promise.all([
        page==='users'?{cases:[]}:caseRequest('/cases',token),
        (me.canCreate||me.isAdmin) && (overview||page==='cases'||page==='users')?caseRequest('/users',token):{users:[]},
        overview?caseRequest('/standards',token):{standards:[]}
      ]);
      if(generation!==latest.current)return;
      if(action==='refresh')onUser(me);
      setCases(list.cases);setUsers(people.users);setStandards(tasks.standards);
      if(action==='next') {
        const [next]=caseQueue(list.cases.filter(match),'',openId);
        setOpenId(next?.id||null);setNotice(next?'':'当前筛选范围暂无其他待办。');
      }
    } catch(e) {
      if(generation===latest.current){if(e.status===401)onExit();else setError(e.message);}
    } finally {if(generation===latest.current)setBusy(false);}
  }
  useEffect(()=>{
    if(page!=='guides'&&page!=='quality')load();
    return ()=>{latest.current++;};
  },[token,page]);
  async function grant(person) {
    setBusy(true);setError('');
    try {
      await caseRequest('/users/'+encodeURIComponent(person.id),token,'PATCH',{canCreate:!person.canCreate});
      await load();
    } catch(e){if(e.status===401)onExit();else setError(e.message);}
    finally{setBusy(false);}
  }
  function open(id){setNotice('');setOpenId(id);window.scrollTo(0,0);}
  function back(){setCreate('');setOpenId(null);load('refresh');}
  const createButtons=user.canCreate && <div className="case-actions">
    <button className="button" disabled={busy} onClick={()=>{setNotice('');setCreate('batch');}}><Icon name="upload"/>批量导入与分派</button>
    <button className="button primary" disabled={busy} onClick={()=>{setNotice('');setCreate('single');}}><Icon name="plus"/>创建案件</button>
  </div>;
  function list(){
    if(page==='quality')return <QualityReport token={token} onExit={onExit} onBack={()=>go('cases')}/>;
    if(page==='guides')return user.canCreate?<GuideLibrary token={token} onBack={()=>go('cases')}/>:<p>需要创建权限才能管理案件指南。</p>;
    if(openId)return <CaseDetail key={openId} id={openId} token={token} user={user} onBack={back} onExpired={onExit} onNext={()=>load('next')}/>;
    if(create)return <CreateCase batch={create==='batch'} users={users} token={token} onCancel={back} onCreate={async data=>{
      if(create==='batch'){
        const {ids}=await caseRequest('/case-batches',token,'POST',data);
        setFilters(initialFilters);setCurrent(1);setNotice('已分派 '+ids.length+' 份文书。');back();
        return;
      }
      const result=await caseRequest('/cases',token,'POST',data);
      setCreate('');setFilters(initialFilters);setCurrent(1);open(result.case.id);
    }}/>;
    if(busy && !cases.length && !users.length)return <p role="status">正在读取工作空间…</p>;
    if(page==='users')return user.isAdmin ? <People users={users} busy={busy} onGrant={grant}/> : <p>仅管理员可以查看账号权限。</p>;
    if(overview)return <Overview {...{cases,standards,user,go,createButtons,busy,queue}} onOpen={open}/>;
    return <div className="dashboard">
      <div className="case-bar"><h1>{names[page]}</h1>
        {pending ? <button className="button" disabled={busy} onClick={()=>load('refresh')}><Icon name="refresh"/>刷新列表</button> : createButtons}
      </div>
      <section className="panel case-box directory">
        <div className="case-queue">
          <input type="search" placeholder="搜索案件名称" aria-label="搜索案件名称" value={search} onChange={e=>filter({search:e.target.value})}/>
          <select aria-label="按案例类型筛选" value={type} disabled={busy} onChange={e=>filter({type:e.target.value})}>
            <option value="">全部类型</option>
            {[...new Set([...cases.map(c=>c.type),type])].filter(Boolean).map(t=><option key={t}>{t}</option>)}
          </select>
          <select aria-label="按阶段筛选" value={stage} onChange={e=>filter({stage:e.target.value})}>
            <option value="">全部阶段</option>
            {Object.entries(STAGES).filter(([k])=>review?['unify','elementReview','review'].includes(k):!pending||k!=='final').map(([k,v])=><option value={k} key={k}>{v}</option>)}
          </select>
          {!pending && <label className="teaching-confirm"><input type="checkbox" checked={onlyTodo} disabled={busy} onChange={e=>filter({onlyTodo:e.target.checked})}/>仅看我的待办</label>}
          <select className="mobile-order" aria-label="案件排序" value={sort.key?sort.key+Number(sort.desc):''}
            onChange={e=>{
              const value=e.target.value;
              setSort(value?{key:value.slice(0,-1),desc:value.endsWith('1')}:{});
              setCurrent(1);
            }}>
            <option value="">默认顺序</option>
            {Object.entries({title:'案件名称',type:'类型',stage:'阶段',createdAt:'创建日期'}).map(([key,label])=>
              <optgroup key={key} label={label}><option value={key+'0'}>{label}升序</option><option value={key+'1'}>{label}降序</option></optgroup>)}
          </select>
          <div className="case-actions"><strong>待办 {queue.length} 件</strong>
            <button className="button" disabled={busy || !queue.length} onClick={()=>load('next')}>下一条<Icon name="arrow"/></button>
          </div>
        </div>
        {info.total ? <CaseRows items={info.items} user={user} busy={busy} onOpen={open} sort={sort} onSort={s=>{setSort(s);setCurrent(1);}}/>
          : <p className="table-empty">{cases.length?'当前筛选范围没有匹配的案件。':'暂无可访问的案件。创建者完成分配后，相应案件会出现在这里。'}</p>}
        <Pages name="案件" info={info} onPage={setCurrent}/>
        <div className="case-bar">
          <span className="case-hint">共 {info.total} 件{pending?' · 按分派顺序处理待办':''}</span>
          <div className="case-actions">
            {!pending && <button className="plain-action" onClick={()=>{setNotice('');load('refresh');}} disabled={busy}><Icon name="refresh"/>刷新列表</button>}
            {review && <button className="plain-action" onClick={()=>go('review')}>裁定练习（本机示例）</button>}
            <button className="plain-action" onClick={()=>go('quality')}>一致性与分歧</button>
            {user.canCreate && !pending && <button className="plain-action" onClick={()=>go('guides')}>管理案件指南</button>}
          </div>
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

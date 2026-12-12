import React, {useEffect, useRef, useState} from 'react';
import QualityReport from './QualityReport';
import CaseDetail from './CaseDetail';
import BatchCases from './BatchCases';
import CaseTeam,{assignment,emptyTeam} from './CaseTeam';
import {caseQueue,caseRole} from './caseQueue';
import {GuideSelector,GuideLibrary} from './GuideLibrary';
import {caseRequest, STAGES} from './CaseApi';
import {AccountForm,useCaseSession} from './CaseAccount';
import {COURSE_CASE} from './courseCase';
import {readCaseDocument,reviewedDocument} from './caseDocument';
import {DocumentFields} from './DocumentReview';
import './caseStyles.css';
import './caseQueue.css';

function CreateCase({users,token,onCreate,onCancel}) {
  const [team,setTeam] = useState(emptyTeam);
  const [guideVersion,setGuideVersion] = useState('v1.2');
  const [doc,setDoc] = useState({title:'',text:'',source:'',metadata:{},type:'普通裁判文书'});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const inputRef = useRef(null);
  async function read(file) {
    if (!file) return;
    setBusy(true);setError('');
    try {setDoc(await readCaseDocument(file,doc.type));}
    catch(e){setError(e.message);}
    finally {setBusy(false);if(inputRef.current)inputRef.current.value='';}
  }
  async function submit(e) {
    e.preventDefault();setError('');
    setBusy(true);
    try {
      await onCreate({...reviewedDocument(doc),...assignment(team),guideVersion});
    } catch(err) {setError(err.message);}
    finally {setBusy(false);}
  }
  return <section className="panel case-box"><h2>创建案件</h2>
    <form onSubmit={submit}>
      <div className="case-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>{setDoc({...COURSE_CASE,type:'普通裁判文书'});setError('');}}>使用课程真实案例</button>
        <label className="button case-file">从文书导入<input type="file" aria-label="从文书导入" ref={inputRef} accept=".txt,.pdf,.docx,.zip,.json" disabled={busy} onChange={e=>read(e.target.files[0])}/></label>
      </div>
      <fieldset className="teaching-editor" disabled={busy}><DocumentFields doc={doc} onChange={setDoc} single/></fieldset>
      <p className="case-hint">建案前核对文字和范围，所有标注员的字符位置以此稿为准。</p>
      <fieldset className="teaching-editor" disabled={busy}>
        <GuideSelector token={token} value={guideVersion} onChange={setGuideVersion}/>
        <CaseTeam users={users} team={team} onChange={setTeam}/>
      </fieldset>
      {error && <p className="case-error" role="alert">{error}</p>}
      <div className="case-actions"><button className="button primary" disabled={busy}>创建并分配</button><button type="button" className="button" disabled={busy} onClick={onCancel}>返回列表</button></div>
    </form></section>;
}

function SignedIn({token,onExit}) {
  const [user,setUser] = useState(null);
  const [cases,setCases] = useState([]);
  const [users,setUsers] = useState([]);
  const [openId,setOpenId] = useState(null);
  const [create,setCreate] = useState(false);
  const [batchNotice,setBatchNotice] = useState('');
  const [type,setType] = useState('');
  const [onlyTodo,setOnlyTodo] = useState(false);
  const queue=caseQueue(cases,type);
  const visible=onlyTodo ? queue : cases.filter(c=>!type || c.type===type);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const latest = useRef(0);
  async function load(action) {
    const generation=++latest.current;
    setBusy(true);setError('');
    try {
      const [me,list] = await Promise.all([caseRequest('/me',token),caseRequest('/cases',token)]);
      const people = me.user.canCreate||me.user.isAdmin ? await caseRequest('/users',token) : {users:[]};
      if(generation===latest.current){
        setUser(me.user);setCases(list.cases);setUsers(people.users);
        if (action==='next') {
          const [next]=caseQueue(list.cases,type,openId);
          setOpenId(next?.id || null);
          setBatchNotice(next?'':'当前筛选范围暂无其他待办。');
        }
      }
    } catch(e) {if(generation===latest.current){if(e.status===401)onExit();else setError(e.message);}}
    finally {if(generation===latest.current)setBusy(false);}
  }
  useEffect(()=>{load();return ()=>{latest.current++;};},[token]);
  async function logout() {
    setBusy(true);
    try {await caseRequest('/logout',token,'POST',{});onExit();}
    catch(e){if(e.status===401)onExit();else setError(e.message);}
    finally{setBusy(false);}
  }
  async function grant(person) {
    setBusy(true);setError('');
    try {await caseRequest('/users/'+encodeURIComponent(person.id),token,'PATCH',{canCreate:!person.canCreate});await load();}
    catch(e){setError(e.message);} finally{setBusy(false);}
  }
  return <>
    <div className="case-account"><span>{user ? '当前账号　'+(user.displayName||user.username)+'（'+user.username+'）' : '正在读取账号'}</span><button className="button" onClick={logout} disabled={busy}>退出案件账号</button></div>
    {error && <p className="case-error" role="alert">{error}</p>}
    {openId && user ? <CaseDetail key={openId} id={openId} token={token} user={user} onBack={()=>{setOpenId(null);load();}} onExpired={onExit} onNext={()=>load('next')}/>
    : create==='guides' && user ? <GuideLibrary token={token} onBack={()=>setCreate(false)}/>
    : create==='quality' && user ? <QualityReport token={token} onExit={onExit} onBack={()=>setCreate(false)}/>
    : create==='batch' && user ? <BatchCases users={users} token={token} onCancel={()=>setCreate(false)} onDone={n=>{setCreate(false);setType('');setOnlyTodo(false);setBatchNotice('已分派 '+n+' 份文书。');load();}}/>
    : create && user ? <CreateCase users={users} token={token} onCancel={()=>setCreate(false)} onCreate={async data=>{
      const result=await caseRequest('/cases',token,'POST',data);setCreate(false);setType('');setOnlyTodo(false);setBatchNotice('');setOpenId(result.case.id);
    }}/> : <section className="panel case-box">
      {batchNotice && <p role="status" className="case-success">{batchNotice}</p>}
      <div className="case-bar"><h2>我的案件</h2><div className="case-actions">
        <button className="button" onClick={()=>{setBatchNotice('');load();}} disabled={busy}>刷新列表</button>
        <button className="button" onClick={()=>setCreate('quality')} disabled={busy}>一致性与分歧</button>
        {user?.canCreate && <>
          <button className="button" onClick={()=>setCreate('guides')} disabled={busy}>管理案件指南</button>
          <button className="button" onClick={()=>{setBatchNotice('');setCreate('batch');}} disabled={busy}>批量导入与分派</button>
          <button className="button primary" onClick={()=>setCreate(true)} disabled={busy}>创建案件</button>
        </>}
      </div></div>
      {cases.length>0 && <div className="case-queue">
        <label>案例类型<select aria-label="按案例类型筛选" value={type} disabled={busy} onChange={e=>{setType(e.target.value);setBatchNotice('');}}>
          <option value="">全部类型</option>
          {[...new Set([...cases.map(c=>c.type),type])].filter(Boolean).map(t=><option key={t}>{t}</option>)}
        </select></label>
        <label className="teaching-confirm"><input type="checkbox" checked={onlyTodo} disabled={busy}
          onChange={e=>{setOnlyTodo(e.target.checked);setBatchNotice('');}}/>仅看我的待办</label>
        <div className="case-actions"><strong>待办 {queue.length} 件</strong>
          <button className="button primary" disabled={busy || !queue.length} onClick={()=>load('next')}>下一条</button>
        </div>
      </div>}
      {!busy && !cases.length && <p>暂无可访问的案件。创建者完成分配后，相应案件会出现在这里。</p>}
      {!busy && cases.length>0 && !visible.length && <p>当前筛选范围没有匹配的案件。</p>}
      <ul className="case-list">{visible.map(c=><li key={c.id}><div>
        <strong>{c.title}</strong>{c.todo && <span className="case-todo">待办 · {c.todo}</span>}
        <small>{c.type} · {STAGES[c.stage]} · {caseRole(c,user.id)}{c.guideVersion && ' · 指南 '+c.guideVersion}</small>
      </div><button className="button" disabled={busy} onClick={()=>{setBatchNotice('');setOpenId(c.id);}}>打开案件</button></li>)}</ul>
      {user?.isAdmin && <details className="case-permissions"><summary>管理创建权限</summary><ul className="case-list">{users.filter(u=>!u.isAdmin).map(u=><li key={u.id}><span>{u.displayName || u.username}（{u.username}）</span><button className="button" disabled={busy} onClick={()=>grant(u)}>{u.canCreate?'撤回创建权限':'授予创建权限'}</button></li>)}</ul></details>}
    </section>}
  </>;
}

export default function CaseWorkspace() {
  const [token,session]=useCaseSession();
  return <div className="case-ui"><div className="page-heading"><div><h1>案件协作</h1><p>独立切割、统一边界、双人标注与第三人裁定</p></div></div>
    {token?<SignedIn key={token} token={token} onExit={()=>session('')}/>:<AccountForm onSession={session}/>}
  </div>;
}

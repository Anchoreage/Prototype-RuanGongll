import React,{useEffect,useRef,useState} from 'react';
import {caseRequest} from './CaseApi';
import {readDocumentBatch,reviewedBatch} from './caseDocument';
import {DocumentPreviewList} from './DocumentReview';
import TeacherCandidate from './TeacherCandidate';
import TeacherAssignments,{SelectMany} from './TeacherAssignments';

function Candidates({token,onExit}) {
  const [catalog,setCatalog]=useState([]),[chosen,setChosen]=useState([]),[docs,setDocs]=useState([]);
  const [candidates,setCandidates]=useState([]),[id,setId]=useState(null);
  const [busy,setBusy]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const input=useRef(null),lock=useRef(false);
  function report(e){if(e.status===401)onExit();else setError(e.message);}
  async function load(signal) {
    const [library,list]=await Promise.all(['catalog','candidates'].map(p=>caseRequest('/teaching/'+p,token,'GET',undefined,signal)));
    if(!signal?.aborted){setCatalog(library.items);setCandidates(list.candidates);setReady(true);}
  }
  useEffect(()=>{
    const ctrl=new AbortController();
    load(ctrl.signal).catch(e=>{if(!ctrl.signal.aborted)report(e);});
    return ()=>ctrl.abort();
  },[token]);
  async function read(files) {
    setBusy(true);setError('');setMessage('');
    try {setDocs([...docs,...await readDocumentBatch(files)]);}
    catch(e){report(e);}
    finally{setBusy(false);if(input.current)input.current.value='';}
  }
  async function doImport() {
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');setMessage('');
    try{
      const records=reviewedBatch(docs,{teaching:true});
      const r=await caseRequest('/teaching/import',token,'POST',{catalogIds:chosen,records});
      setChosen([]);setDocs([]);if(input.current)input.current.value='';
      setMessage('新增 '+r.created+' 份候选，已有 '+r.existing+' 份。');
      await load();
    }catch(e){report(e);}
    finally{lock.current=false;setBusy(false);}
  }
  if(id)return <TeacherCandidate key={id} id={id} token={token} onExit={onExit} onBack={()=>{setId(null);load().catch(report);}}/>;
  return <div className="case-detail">
    {error && <p className="case-error" role="alert">{error}</p>}
    {message && <p className="case-success" role="status">{message}</p>}
    <section className="panel case-box"><h2>导入教学候选</h2>
      <fieldset className="teaching-editor" disabled={busy}>
        <SelectMany title="内置样例" items={catalog} selected={chosen} setSelected={setChosen} label={s=>s.title}/>
        <label>批量选择文书或定稿文件<input aria-label="批量选择文书或定稿文件" ref={input} type="file" multiple accept=".txt,.pdf,.docx,.json,.zip" onChange={e=>read(Array.from(e.target.files))}/></label>
        <DocumentPreviewList docs={docs} onChange={setDocs} teaching/>
        <div className="case-actions"><button className="button primary" disabled={!docs.length&&!chosen.length} onClick={doImport}>导入所选候选</button></div>
      </fieldset>
    </section>
    <section className="panel case-box"><div className="case-bar"><h2>我的教学候选</h2><button className="button" disabled={busy} onClick={()=>load().catch(report)}>刷新候选列表</button></div>
      {ready&&!candidates.length && <p>暂无候选。请从内置样例或本地文件导入。</p>}
      <ul className="case-list">{candidates.map(c=><li key={c.id}><div><strong>{c.title}</strong><small>{c.source} · {c.status==='published'?'已发布':'待核校'}{c.latestVersion?' · 最新版本 '+c.latestVersion:''}</small></div>
        <button className="button" disabled={busy} onClick={()=>setId(c.id)}>核校候选</button></li>)}</ul>
    </section>
  </div>;
}

export default function TeacherWorkspace({token,onExit,onBack}) {
  const [page,setPage]=useState('candidates');
  return <div className="case-detail"><div className="case-bar">
    <div className="case-actions"><button className={'button'+(page==='candidates'?' primary':'')} aria-pressed={page==='candidates'} onClick={()=>setPage('candidates')}>候选与版本</button>
      <button className={'button'+(page==='assign'?' primary':'')} aria-pressed={page==='assign'} onClick={()=>setPage('assign')}>任务分派与进度</button></div>
    <button className="button" onClick={onBack}>返回教学任务</button></div>
    {page==='candidates'?<Candidates token={token} onExit={onExit}/>:<TeacherAssignments token={token} onExit={onExit}/>}
  </div>;
}

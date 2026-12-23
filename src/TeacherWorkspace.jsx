import {useUnsavedChanges} from './SharedUI';
import React,{useEffect,useRef,useState} from 'react';
import {caseRequest} from './CaseApi';
import {resultLabel} from './casePurpose';
import {readDocumentBatch,reviewedBatch} from './caseDocument';
import {GuideSelector} from './GuideLibrary';
import {DocumentPreviewList} from './DocumentReview';
import TeacherCandidate from './TeacherCandidate';
import TeacherAssignments,{SelectMany} from './TeacherAssignments';
import {Pages} from './TeachingUI';
import {containsTerm,pageOf} from './teachingProgress';
import Icon from './Icon';

function Candidates({actorId,token,onExit,onAssign,creating}) {
  const [catalog,setCatalog]=useState([]),[chosen,setChosen]=useState([]),[docs,setDocs]=useState([]);
  const [candidates,setCandidates]=useState([]),[id,setId]=useState(null);
  const [term,setTerm]=useState(''),[status,setStatus]=useState('draft'),[page,setPage]=useState(1);
  const [guideVersion,setGuideVersion]=useState('');
  const [importing,setImporting]=useState(creating);
  const [busy,setBusy]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const input=useRef(null),lock=useRef(false);
  useUnsavedChanges(Boolean(docs.length||chosen.length),'尚有未导入的教学材料，确认放弃并离开吗？');
  function report(e){if(e.status===401)onExit();else setError(e.message);}
  async function load(signal) {
    setError('');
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
      const r=await caseRequest('/teaching/import',token,'POST',{catalogIds:chosen,records,
        guideVersion:guideVersion||undefined});
      setGuideVersion('');
      setChosen([]);setDocs([]);setTerm('');setStatus('');setPage(1);setImporting(false);
      if(input.current)input.current.value='';
      setMessage('新增 '+r.created+' 份候选，已有 '+r.existing+' 份。');
      await load();
    }catch(e){report(e);}
    finally{lock.current=false;setBusy(false);}
  }
  if(id)return <TeacherCandidate actorId={actorId} key={id} id={id} token={token} onExit={onExit} onAssign={onAssign}
    onBack={()=>{setId(null);setMessage('');setError('');load().catch(report);}}/>;
  const showPicker=importing;
  const placeholder=!ready && (error
    ? <p className="case-error" role="alert">{error} 请刷新候选列表重试。</p>
    : <p className="case-hint" role="status">正在读取候选…</p>);
  const info=pageOf(candidates.filter(c=>(!status || c.status===status) && containsTerm(term,c.title,c.type,c.source)),page);
  return <div className="case-detail">
    {ready && error && <p className="case-error" role="alert">{error}</p>}
    {message && <p className="case-success" role="status">{message}</p>}
    {showPicker && <section className="panel case-box teach-materials">
      <div className="case-bar"><h2>选择教学材料</h2>
        <a className="button" href="#publications">从案件定稿发布<Icon name="arrow"/></a>
      </div>
      <fieldset className="teaching-editor" disabled={busy||!ready}>
        <SelectMany placeholder={placeholder} title="内置样例" items={catalog} selected={chosen} setSelected={setChosen} label={s=>s.title}/>
        <div className="case-actions">
          <label className="button case-file"><Icon name="upload"/>批量选择文书或定稿文件
            <input aria-label="批量选择文书或定稿文件" ref={input} type="file" multiple accept=".txt,.pdf,.docx,.json,.zip" onChange={e=>read(Array.from(e.target.files))}/>
          </label>
          <span className="case-hint">支持 TXT、DOCX、文字版 PDF、定稿 JSON 或 ZIP。</span>
        </div>
        {!!docs.length && <GuideSelector teaching token={token} onExpired={onExit} value={guideVersion} onChange={setGuideVersion}/>}
        <DocumentPreviewList docs={docs} onChange={setDocs} teaching/>
        <div className="case-actions"><button className="button primary" disabled={!docs.length&&!chosen.length} onClick={doImport}>导入所选候选</button></div>
      </fieldset>
    </section>}
    <section className="panel case-box"><div className="case-bar"><h2>我的教学候选</h2>{creating&&!showPicker && <button className="button" onClick={()=>setImporting(true)}>继续导入</button>}<button className="button" disabled={busy} onClick={()=>load().catch(report)}>刷新候选列表</button></div>
      {!showPicker && placeholder}
      {ready&&!candidates.length && <p className="teach-empty">暂无候选。请从内置样例或本地文件导入。</p>}
      {!!candidates.length && <div className="teach-controls">
        <div className="teach-switch">{[['','全部'],['draft','待核校'],['published','已发布可修订']].map(([key,label])=>
          <button key={key} aria-pressed={status===key} onClick={()=>{setStatus(key);setPage(1);}}>{label} <span>{candidates.filter(c=>!key||c.status===key).length}</span></button>)}</div>
        <input type="search" aria-label="搜索教学候选" placeholder="搜索标题、类型或来源" value={term} onChange={e=>{setTerm(e.target.value);setPage(1);}}/>
      </div>}
      {!!candidates.length && !info.total && <p className="teach-empty">当前筛选下没有教学候选。</p>}
      <ul className="case-list teach-candidates">{info.items.map(c=><li key={c.id}>
        <div className="teach-title"><Icon name="file" size={17}/><div><strong>{c.title}</strong><small>{c.type} · {c.source}</small>
          {c.sourceResult && <small>{resultLabel(c.sourceResult)}</small>}</div></div>
        <span className={'teach-status '+(c.status==='published'?'submitted':'assigned')}>{c.status==='published'?'已发布':'待核校'}{c.latestVersion?' · 版本 '+c.latestVersion:''}</span>
        <button className="teach-link" disabled={busy} onClick={()=>setId(c.id)}>核校候选<Icon name="arrow" size={16}/></button></li>)}</ul>
      <Pages name="教学候选" info={info} onPage={setPage}/>
    </section>
  </div>;
}

const views=[['manage','备课中'],['','已发布'],['progress','分派与进度']];

export function TeachingHeader({view,onManage}){
  return <>
    <div className="page-heading">
      <h1>教学管理</h1>
      {view!=='new' && <button className="button primary" onClick={()=>onManage('new')}><Icon name="plus"/>新建教学任务</button>}
    </div>
    <div className="workspace-views" role="group" aria-label="教学视角">
      {views.map(([key,label])=><button key={key} aria-pressed={(view==='new'?'manage':view)===key}
        onClick={()=>onManage(key)}>{label}</button>)}
    </div>
  </>;
}

export default function TeacherWorkspace({actorId,token,onExit,onManage,view,standardId}) {
  return <div className="case-detail">
    <TeachingHeader view={standardId?'progress':view} onManage={onManage}/>
    {view==='manage'||view==='new'
      ? <Candidates creating={view==='new'} actorId={actorId} token={token} onExit={onExit} onAssign={id=>onManage('assign-'+id)}/>
      : <TeacherAssignments actorId={actorId} token={token} onExit={onExit} initialStandardId={view==='progress'?undefined:standardId} progressId={view==='progress'?standardId:undefined}/>}
  </div>;
}

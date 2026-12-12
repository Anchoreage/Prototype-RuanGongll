import React,{useState} from 'react';
import {metadataFields,readDocumentBatch,reviewedBatch} from './caseDocument';
import {DocumentPreviewList} from './DocumentReview';
import {caseRequest} from './CaseApi';
import CaseTeam,{assignment,emptyTeam} from './CaseTeam';
import {GuideSelector} from './GuideLibrary';

export default function BatchCases({users,token,onDone,onCancel}) {
  const [docs,setDocs]=useState([]),[requestId,setRequestId]=useState(()=>crypto.randomUUID());
  const [type,setType]=useState('普通裁判文书'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [team,setTeam]=useState(emptyTeam),[groups,setGroups]=useState(new Map());
  const [byType,setByType]=useState(false);
  const [guideVersion,setGuideVersion]=useState('v1.2');
  const counts=new Map();
  for (const doc of docs) counts.set(doc.type,(counts.get(doc.type)||0)+1);
  // Keep the same request ID for retries unless the actual assignment changes.
  const change=set=>next=>{set(next);setRequestId(crypto.randomUUID());setError('');};
  const update=change(setDocs);
  async function read(files) {
    setBusy(true);setError('');
    try {
      update([...docs,...await readDocumentBatch(files,type)]);
    } catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function submit(event) {
    event.preventDefault();setBusy(true);setError('');
    try {
      const documents=reviewedBatch(docs);
      const roles=byType ? {assignments:[...counts.keys()].map(key=>({
        type:key,...assignment(groups.get(key)||team,key+' · ')
      }))} : assignment(team);
      const {ids}=await caseRequest('/case-batches',token,'POST',{requestId,documents,...roles,guideVersion});
      onDone(ids.length);
    } catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="panel case-box"><h2>批量导入与分派</h2>
    <form onSubmit={submit} noValidate><fieldset className="teaching-editor" disabled={busy}>
      <label>新导入文书的默认类型<select aria-label="默认案例类型" value={type} onChange={e=>setType(e.target.value)}>
        {Object.keys(metadataFields).map(v=><option key={v}>{v}</option>)}</select></label>
      <label>选择多份文书<input aria-label="选择多份文书" type="file" multiple accept=".txt,.docx,.pdf,.zip,.json" onChange={e=>{const files=Array.from(e.target.files);e.target.value='';if(files.length)read(files);}}/></label>
      <DocumentPreviewList docs={docs} onChange={update}/>
      <GuideSelector token={token} value={guideVersion} onChange={change(setGuideVersion)}/>
      <label className="teaching-confirm"><input type="checkbox" checked={byType}
        onChange={e=>change(setByType)(e.target.checked)}/>按案例类型分派</label>
      {byType ? <>
        <p className="case-hint">在上方文书中核对案例类型。每类文书使用本组人员，整批一次提交。</p>
        {[...counts].map(([key,n])=><fieldset className="case-subpanel" key={key}>
          <legend>{key} · {n} 份</legend>
          <CaseTeam prefix={key} users={users} team={groups.get(key)||team}
            onChange={next=>change(setGroups)(new Map(groups).set(key,next))}/>
        </fieldset>)}
      </> : <CaseTeam users={users} prefix="批量" team={team} onChange={change(setTeam)}/>}
      {error && <p role="alert" className="case-error">{error}</p>}
      <div className="case-actions"><button className="button primary" disabled={!docs.length}>分派全部 {docs.length} 份文书</button>
      <button type="button" className="button" onClick={onCancel}>返回案件列表</button></div>
    </fieldset></form></section>;
}

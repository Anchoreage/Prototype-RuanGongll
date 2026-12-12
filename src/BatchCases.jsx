import React,{useState} from 'react';
import {readDocumentBatch,reviewedBatch} from './caseDocument';
import {DocumentPreviewList} from './DocumentReview';
import {caseRequest} from './CaseApi';

export default function BatchCases({users,token,onDone,onCancel}) {
  const [docs,setDocs]=useState([]),[requestId,setRequestId]=useState(()=>crypto.randomUUID());
  const [type,setType]=useState('普通裁判文书'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [roles,setRoles]=useState({first:'',second:'',reviewer:''});
  function update(next){setDocs(next);setRequestId(crypto.randomUUID());}
  async function read(files) {
    setBusy(true);setError('');
    try {
      update([...docs,...await readDocumentBatch(files,type)]);
    } catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function submit(event) {
    event.preventDefault();setBusy(true);setError('');
    try {
      if (Object.values(roles).some(id=>!id) || new Set(Object.values(roles)).size!==3) throw Error('请选择两位独立标注员和一位独立裁定者。');
      const documents=reviewedBatch(docs);
      const {ids}=await caseRequest('/case-batches',token,'POST',{requestId,documents,annotatorIds:[roles.first,roles.second],reviewerId:roles.reviewer});
      onDone(ids.length);
    } catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="panel case-box"><h2>批量导入与分派</h2>
    <form onSubmit={submit} noValidate><fieldset className="teaching-editor" disabled={busy}>
      <label>新导入文书的默认类型<select aria-label="默认案例类型" value={type} onChange={e=>setType(e.target.value)}>
        {['普通裁判文书','指导性案例','参考案例'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>选择多份文书<input aria-label="选择多份文书" type="file" multiple accept=".txt,.docx,.pdf,.zip,.json" onChange={e=>{const files=Array.from(e.target.files);e.target.value='';if(files.length)read(files);}}/></label>
      <DocumentPreviewList docs={docs} onChange={update}/>
      <div className="case-people">{[['first','批量标注员 A'],['second','批量标注员 B'],['reviewer','批量裁定者']].map(([key,name])=>
        <label key={key}>{name}<select aria-label={name} required value={roles[key]} onChange={e=>{setRoles({...roles,[key]:e.target.value});setRequestId(crypto.randomUUID());}}>
          <option value="">选择账号</option>{users.map(u=><option key={u.id} value={u.id}>{u.displayName}（{u.username}）</option>)}</select></label>)}</div>
      {error && <p role="alert" className="case-error">{error}</p>}
      <div className="case-actions"><button className="button primary" disabled={!docs.length}>分派全部 {docs.length} 份文书</button>
      <button type="button" className="button" onClick={onCancel}>返回案件列表</button></div>
    </fieldset></form></section>;
}

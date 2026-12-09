import React,{useState} from 'react';
import {readCaseDocument} from './caseDocument';
import {caseRequest} from './CaseApi';

export default function BatchCases({users,token,onDone,onCancel}) {
  const [docs,setDocs]=useState([]),[requestId,setRequestId]=useState(()=>crypto.randomUUID());
  const [type,setType]=useState('普通裁判文书'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [roles,setRoles]=useState({first:'',second:'',reviewer:''});
  function update(next){setDocs(next);setRequestId(crypto.randomUUID());}
  function edit(i,patch){update(docs.map((doc,n)=>n===i?{...doc,...patch}:doc));}
  async function read(files) {
    setBusy(true);setError('');
    const result=[];
    try {
      for (const file of files) {
        try {const value=await readCaseDocument(file);result.push({...value,type:value.type||type,key:crypto.randomUUID()});}
        catch(e){throw Error(file.name+'：'+e.message);}
      }
      update([...docs,...result]);
    } catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function submit(event) {
    event.preventDefault();setBusy(true);setError('');
    try {
      if (new Set(Object.values(roles)).size!==3) throw Error('请选择两位独立标注员和一位独立裁定者。');
      const documents=docs.map(d=>({type:d.type,title:d.title,text:d.text,metadata:{...d.metadata,source:d.source},
        reference:d.reference?.text===d.text?d.reference:undefined}));
      const {ids}=await caseRequest('/case-batches',token,'POST',{requestId,documents,annotatorIds:[roles.first,roles.second],reviewerId:roles.reviewer});
      onDone(ids.length);
    } catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="panel case-box"><h2>批量导入与分派</h2>
    <form onSubmit={submit}><fieldset className="teaching-editor" disabled={busy}>
      <label>新导入文书的默认类型<select aria-label="默认案例类型" value={type} onChange={e=>setType(e.target.value)}>
        {['普通裁判文书','指导性案例','参考案例'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>选择多份文书<input aria-label="选择多份文书" type="file" multiple accept=".txt,.docx,.pdf,.zip,.json" onChange={e=>{const files=Array.from(e.target.files);e.target.value='';if(files.length)read(files);}}/></label>
      {docs.map((d,i)=><details key={d.key}><summary>{i+1}. {d.title}</summary>
        <label>文书名称<input required value={d.title} onChange={e=>edit(i,{title:e.target.value})}/></label>
        <label>案例类型<input required value={d.type} onChange={e=>edit(i,{type:e.target.value})}/></label>
        <label>裁判理由<textarea required rows={5} value={d.text} onChange={e=>edit(i,{text:e.target.value})}/></label>
        <button type="button" className="case-link" onClick={()=>update(docs.filter(row=>row.key!==d.key))}>移除此文书</button>
      </details>)}
      <div className="case-people">{[['first','批量标注员 A'],['second','批量标注员 B'],['reviewer','批量裁定者']].map(([key,name])=>
        <label key={key}>{name}<select aria-label={name} required value={roles[key]} onChange={e=>{setRoles({...roles,[key]:e.target.value});setRequestId(crypto.randomUUID());}}>
          <option value="">选择账号</option>{users.map(u=><option key={u.id} value={u.id}>{u.displayName}（{u.username}）</option>)}</select></label>)}</div>
      {error && <p role="alert" className="case-error">{error}</p>}
      <div className="case-actions"><button className="button primary" disabled={!docs.length}>分派全部 {docs.length} 份文书</button>
      <button type="button" className="button" onClick={onCancel}>返回案件列表</button></div>
    </fieldset></form></section>;
}

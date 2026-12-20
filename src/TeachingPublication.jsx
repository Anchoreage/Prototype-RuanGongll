import React, {useState} from 'react';
import {caseRequest} from './CaseApi';

export default function TeachingPublication({item,token,onExpired}) {
  const [title,setTitle]=useState(item.title);
  const [instructions,setInstructions]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const [published,setPublished]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const standard=published || item.teachingStandard;
  async function publish(event) {
    event.preventDefault();
    if(!confirmed || busy)return;
    setBusy(true);setError('');
    try {
      const result=await caseRequest('/cases/'+encodeURIComponent(item.id)+'/publish-standard',token,'POST',{
        revision:item.revision,title:title.trim(),instructions:instructions.trim(),confirmed:true
      });
      setPublished(result.standard);
    }catch(e){if(e.status===401)onExpired();else setError(e.message);}
    finally{setBusy(false);}
  }
  return <section className="panel case-box">
    <h2>发布教学标准</h2>
    {standard ? <p role="status">已发布《{standard.title}》 · 版本 {standard.version} · {standard.teacherName}。学生可在“教学任务”领取。</p> :
      <form className="teaching-publish-form" onSubmit={publish}>
        <label>教学任务名称<input aria-label="教学任务名称" value={title} maxLength={500} required onChange={e=>setTitle(e.target.value)}/></label>
        <label>作业说明<textarea aria-label="作业说明" value={instructions} rows={2} maxLength={5000} onChange={e=>setInstructions(e.target.value)}/></label>
        <label className="teaching-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required/>我已核对定稿的切割、标签和关系，确认作为教学标准。</label>
        {error && <p role="alert" className="case-error">{error}</p>}
        <div className="case-actions"><button className="button primary" disabled={busy||!confirmed||!title.trim()}>确认发布教学标准</button></div>
      </form>}
  </section>;
}

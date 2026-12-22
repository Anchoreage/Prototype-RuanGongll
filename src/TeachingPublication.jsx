import React, {useState} from 'react';
import {caseRequest} from './CaseApi';
import {caseDuty} from './caseQueue';
import {useUnsavedChanges} from './SharedUI';

export function canPublishCase(item,user){
  return user?.isTeacher && item.stage==='final' && (user.id===item.creatorId || caseDuty(item,user.id)==='review');
}

export default function TeachingPublication({item,token,onExpired,user}) {
  if(!canPublishCase(item,user))return null;
  return <PublishForm key={item.id} item={item} token={token} onExpired={onExpired}/>;
}

function PublishForm({item,token,onExpired}) {
  const [title,setTitle]=useState(item.title);
  const [instructions,setInstructions]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const [published,setPublished]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const standard=published || item.teachingStandard;
  useUnsavedChanges(!standard && (title!==item.title || instructions || confirmed),
    '教学标准尚未发布，确认放弃本次编辑并离开吗？');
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
    {standard ? <>
      <p role="status">已发布《{standard.title}》 · 版本 {standard.version} · {standard.teacherName}。符合条件的学生可在“我的作业”领取。</p>
      {standard.managedByMe && <div className="case-actions">
        <a className="button primary" href={'#teaching/assign-'+standard.id}>分派此版本</a>
      </div>}
    </> :
      <form className="teaching-publish-form" onSubmit={publish}>
        <p>发布后，未参与原案的学生可公开领取，也可由你指定学生完成。</p>
        <label>教学任务名称<input aria-label="教学任务名称" value={title} maxLength={500} required onChange={e=>setTitle(e.target.value)}/></label>
        <label>作业说明<textarea aria-label="作业说明" value={instructions} rows={2} maxLength={5000} onChange={e=>setInstructions(e.target.value)}/></label>
        <label className="teaching-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required/>我已核对定稿的切割、标签和关系，确认作为教学标准。</label>
        {error && <p role="alert" className="case-error">{error}</p>}
        <div className="case-actions"><button className="button primary" disabled={busy||!confirmed||!title.trim()}>确认发布教学标准</button></div>
      </form>}
  </section>;
}

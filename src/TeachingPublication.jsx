import TeachingTrial from './TeachingTrial';
import {ReleaseResult,ReleaseScope} from './PublicationControls';
import React, {useState} from 'react';
import {caseRequest} from './CaseApi';
import {caseDuty} from './caseQueue';
import {useUnsavedChanges} from './SharedUI';

export function canPublishCase(item,user){
  return user?.isTeacher && item.stage==='final' && (user.id===item.creatorId || caseDuty(item,user.id)==='review');
}

export default function TeachingPublication({item,token,onExpired,user,children}) {
  if(!canPublishCase(item,user))return null;
  return <PublishForm key={item.id} item={item} token={token} onExpired={onExpired}>{children}</PublishForm>;
}

function PublishForm({item,token,onExpired,children}) {
  const [trial,setTrial]=useState(false);
  const [title,setTitle]=useState(item.title);
  const [instructions,setInstructions]=useState('');
  const [access,setAccess]=useState('assigned');
  const [confirmed,setConfirmed]=useState(false);
  const [published,setPublished]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const standard=published || item.teachingStandard;
  useUnsavedChanges(!standard && (title!==item.title || instructions || confirmed || access==='open'),
    '教学标准尚未发布，确认放弃本次编辑并离开吗？');
  async function publish(event) {
    event.preventDefault();
    if(!confirmed || busy)return;
    setBusy(true);setError('');
    try {
      const result=await caseRequest('/cases/'+encodeURIComponent(item.id)+'/publish-standard',token,'POST',{
        revision:item.revision,access,title:title.trim(),instructions:instructions.trim(),confirmed:true
      });
      setPublished(result.standard);
    }catch(e){if(e.status===401)onExpired();else setError(e.message);}
    finally{setBusy(false);}
  }
  if(trial)return <TeachingTrial material={{...item,title,instructions}} onBack={()=>setTrial(false)}/>;
  return <>{children}<section className="panel case-box">
    <div className="case-bar"><h2>发布教学标准</h2>
      {!standard && <button className="button" disabled={busy} onClick={()=>setTrial(true)}>以学生视角试做</button>}
    </div>
    {standard ? <ReleaseResult standard={standard}/> :
      <form className="teaching-publish-form" onSubmit={publish}>
        <label>教学任务名称<input aria-label="教学任务名称" value={title} maxLength={500} required onChange={e=>setTitle(e.target.value)}/></label>
        <label>作业说明<textarea aria-label="作业说明" value={instructions} rows={2} maxLength={5000} onChange={e=>setInstructions(e.target.value)}/></label>
        <ReleaseScope value={access} disabled={busy} onChange={v=>{setAccess(v);setConfirmed(false);}}/>
        <label className="teaching-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required/>我已核对定稿的切割、标签和关系，确认作为教学标准。</label>
        {error && <p role="alert" className="case-error">{error}</p>}
        <div className="case-actions"><button className="button primary" disabled={busy||!confirmed||!title.trim()}>确认发布教学标准</button></div>
      </form>}
  </section></>;
}

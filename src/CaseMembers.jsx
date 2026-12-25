import React,{useEffect,useState} from 'react';
import {caseRequest,STAGES} from './CaseApi';
import {VersionView} from './CaseAnnotation';
import {MarkedText} from './MarkedText';
import {authorName} from './CaseTeam';
import {membershipError} from './casePurpose';

function TeamEditor({item,token,act,busy,draftRef,onDirty,onExpired}) {
  const [users,setUsers]=useState(null),[error,setError]=useState('');
  const [authors,setAuthors]=useState(item.annotatorIds);
  const [reviewers,setReviewers]=useState(item.reviewerIds);
  const [reason,setReason]=useState(''),[confirm,setConfirm]=useState(false);
  const [search,setSearch]=useState('');
  const added=authors.filter(id=>!item.annotatorIds.includes(id));
  const removed=item.annotatorIds.filter(id=>!authors.includes(id));
  const changed=added.length || removed.length || reviewers.length!==item.reviewerIds.length ||
    reviewers.some(id=>!item.reviewerIds.includes(id));
  const dirty=!!(changed||reason||confirm);
  React.useImperativeHandle(draftRef,()=>({annotatorIds:authors,reviewerIds:reviewers,reason,confirmReopen:confirm}));
  React.useLayoutEffect(()=>{onDirty(dirty);},[dirty,onDirty]);
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest('/users',token,'GET',undefined,ctrl.signal)
      .then(r=>{if (!ctrl.signal.aborted)setUsers(r.users);})
      .catch(e=>{
        if(ctrl.signal.aborted)return;
        if(e.status===401)onExpired();
        else setError(e.message);
      });
    return ()=>ctrl.abort();
  },[token]);
  if (error)return <p role="alert" className="case-error">{error}</p>;
  if (!users)return <p role="status">正在读取可分配账号…</p>;
  const known=[...(item.memberHistory||[]).map(h=>h.before),item];
  const pastAuthors=new Set(known.flatMap(h=>h.annotatorIds));
  const pastReviewers=new Set(known.flatMap(h=>h.reviewerIds));
  // The public picker omits disabled accounts; keep existing slots removable.
  const directory=new Map(users.map(u=>[u.id,u]));
  const slots=new Map(item.annotatorIds.map((id,i)=>[id,authorName(i)]));
  item.reviewerIds.forEach((id,i)=>slots.set(id,'裁定者 '+(i+1)));
  const inactive=[...slots.keys()].filter(id=>!directory.has(id)||directory.get(id).disabled);
  const roster=[...users.filter(u=>!u.disabled),...inactive.map(id=>directory.get(id)||{id,disabled:true})];
  const names=new Map(roster.map(u=>[u.id,(u.username?(u.displayName||u.username)+'（'+u.username+'）':slots.get(u.id))+(u.disabled?' · 已停用':'')]));
  const selections=roster.filter(u=>names.get(u.id).toLowerCase().includes(search.trim().toLowerCase()));
  const reopen=!!(item.boundaryDecision && added.length);
  const problem=membershipError(item,authors.length);
  function options(title,ids,setIds,others,pastOthers) {
    return <fieldset className="teaching-picks">
      <legend>{title}（{ids.length}）</legend>
      <div>{selections.filter(u=>!u.disabled||!pastOthers.has(u.id)).map(u=><label className="teaching-confirm" key={u.id}>
        <input type="checkbox" aria-label={u.disabled?names.get(u.id):title+' '+u.username} checked={ids.includes(u.id)}
          disabled={others.includes(u.id)||pastOthers.has(u.id)} onChange={e=>{
            setIds(e.target.checked?[...ids,u.id]:ids.filter(id=>id!==u.id));
            setConfirm(false);
          }}/>{names.get(u.id)}
      </label>)}</div>
    </fieldset>;
  }
  return <fieldset className="teaching-editor" disabled={busy}>
    <p>曾承担另一角色的账号不能换组。可暂缓分配裁定者，补派后即可继续审查。</p>
    {problem && <p className="case-warning">{problem}</p>}
    {item.inferredPurpose && item.purpose==='solo-pilot' && authors.length>1 &&
      <p className="case-warning">旧案未指定用途。增加到两名或更多标注员后，将按正式多人流程处理。</p>}
    {item.purpose==='formal' && authors.length===1 && <p className="case-warning">仅剩一人时仍可人工审查，定稿归入单稿审查，不计入正式成果。</p>}
    {inactive.length>0 && <p className="case-warning">已停用的成员无法继续作业。可取消勾选并安排替补，或保留原分派等待账号恢复。</p>}
    <label>筛选参与人<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="姓名或用户名"/></label>
    <div className="case-columns">
      {options('标注员',authors,setAuthors,reviewers,pastReviewers)}
      {options('裁定者',reviewers,setReviewers,authors,pastAuthors)}
    </div>
    <p>标注员　{authors.map(id=>names.get(id)).join('、')||'请至少选择一位'}</p>
    <p>裁定者　{reviewers.map(id=>names.get(id)).join('、')||'待分配'}</p>
    {removed.length>0 && <p className="case-warning">将移除{removed.map(id=>names.get(id)).join('、')}。这些账号的本案标注权限将收回，已有稿件归档，不再参与当前裁定。</p>}
    {reopen && <>
      <p className="case-warning">新增标注员需要独立切割。已有统一边界、要素及关系稿将归档，保留在组成员的切割稿。重新确认统一边界后，所有标注员须重新标注要素及关系。</p>
      <label className="teaching-confirm"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>确认归档并重开切割轮次</label>
    </>}
    <label>人员变更原因<textarea aria-label="人员变更原因" rows={2} value={reason} maxLength={5000} onChange={e=>setReason(e.target.value)}/></label>
    <div className="case-actions">
      <button className="button primary" type="button" disabled={!changed||!!problem||!authors.length||!reason.trim()||(reopen&&!confirm)}
        onClick={()=>act('members',{annotatorIds:authors,reviewerIds:reviewers,reason:reason.trim(),confirmReopen:confirm})}>保存人员变更</button>
    </div>
  </fieldset>;
}

function Archive({item,entry}) {
  const archive=item.memberArchives?.find(h=>h.revision===entry.revision);
  if (!archive)return null;
  return <details>
    <summary>查看归档提交</summary>
    {archive.boundaryDecision && <p>原边界裁定人　{archive.boundaryDecision.reviewerName}</p>}
    {archive.elementDecision && <p>原要素复核人　{archive.elementDecision.reviewerName}</p>}
    {entry.before.annotatorIds.map((id,index)=>{
      const cut=archive.cuts[id],version=archive.annotations[id]||archive.elements[id];
      if (!cut && !version)return null;
      return <details key={id}>
        <summary>原{authorName(index)} · {id}</summary>
        {cut && <MarkedText text={item.text} spans={cut.spans}/>}
        {version && <VersionView text={item.text} version={version} guide={item.guide}/>}
      </details>;
    })}
  </details>;
}

export default function CaseMembers({item,user,act,busy,token,draftRef,dirty,onDirty,onExpired,autoEdit=false}) {
  const canEdit=!item.supersededBy && item.stage!=='final' && user.canCreate && item.creatorId===user.id;
  const [editing,setEditing]=useState(()=>autoEdit && canEdit);
  const history=item.memberHistory||[];
  return <>
    <div className="case-bar">
      <p>标注员 {item.annotatorIds.length} 人 · {item.reviewerIds.length?'裁定者 '+item.reviewerIds.length+' 人':'裁定者待分配'}</p>
      {canEdit && <button className="button" type="button" disabled={busy}
        onClick={()=>{
          if(dirty && !window.confirm('确认放弃未保存的人员调整吗？'))return;
          onDirty(false);
          setEditing(!editing);
        }}>{editing?'取消调整':'调整参与人'}</button>}
    </div>
    {item.reviewerIds.length>1 && <p className="case-hint">任一指定裁定者均可复核或定稿。每次仅采纳最先成功提交的决定，并记录实际裁定人。</p>}
    {editing && canEdit && <TeamEditor item={item} token={token} busy={busy} act={act}
      draftRef={draftRef} onDirty={onDirty} onExpired={onExpired}/>}
    {history.length>0 && <details>
      <summary>人员变更记录（{history.length}）</summary>
      {history.map(h=><details key={h.revision}>
        <summary>{new Date(h.at).toLocaleString('zh-CN')} · {h.actorName} · {STAGES[h.stage]}{h.reopened?' · 已重开切割':''}</summary>
        <p>{h.reason}</p>
        <dl className="case-meta">
          {['annotatorIds','reviewerIds'].map(k=><React.Fragment key={k}>
            <dt>{k==='annotatorIds'?'标注员':'裁定者'}</dt>
            <dd>{h.before[k].join('、')||'待分配'} → {h.after[k].join('、')||'待分配'}</dd>
          </React.Fragment>)}
        </dl>
        <Archive entry={h} item={item}/>
      </details>)}
    </details>}
  </>;
}

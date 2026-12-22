import React,{useState} from 'react';
import {purposeError} from './casePurpose';

export const emptyTeam=()=>({purpose:'formal',annotatorIds:['',''],reviewerIds:['']});

export function authorName(index) {
  if (index<0)return '原标注员';
  return '标注员 '+(index<26?String.fromCharCode(65+index):index+1);
}

export function assignment({annotatorIds,reviewerIds,purpose},prefix='') {
  const problem=purposeError(purpose,annotatorIds.length);
  if(problem)throw Error(prefix+problem);
  const selected=[...annotatorIds,...reviewerIds];
  if (selected.some(id=>!id)) throw Error(prefix+'请补全参与者，或选择暂不指定裁定者。');
  if (new Set(selected).size!==selected.length) throw Error(prefix+'每个角色须选择不同的参与者。');
  return {purpose,annotatorIds,...(reviewerIds.length===1?{reviewerId:reviewerIds[0]}:{reviewerIds})};
}

export default function CaseTeam({users,team,onChange,prefix=''}) {
  const {annotatorIds,reviewerIds}=team;
  const [query,setQuery]=useState('');
  const matches=users.filter(u=>[u.username,u.displayName].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const visible=new Set(matches);
  const occupied=new Set([...annotatorIds,...reviewerIds].filter(Boolean));
  const count=annotatorIds.length;
  const later=!reviewerIds.length;
  const update=patch=>onChange({...team,...patch});
  const changeCount=(n,purpose=team.purpose)=>{
    update({purpose,annotatorIds:Array.from({length:n},(_,i)=>annotatorIds[i]||'')});
  };
  function person(key,i,label) {
    const ids=team[key];
    const reviewer=key==='reviewerIds';
    return <label key={key+i}>{label}
      <select aria-label={prefix+label} value={reviewer && later?'later':ids[i]} required onChange={e=>{
        const next=ids.slice();
        next[i]=e.target.value;
        update({[key]:e.target.value==='later'?[]:next});
      }}>
        <option value="">选择账号</option>
        {reviewer && i===0 && <option value="later">暂不指定，稍后分配</option>}
        {users.filter(u=>u.id===ids[i]||visible.has(u)).map(u=>{
          const used=u.id!==ids[i] && occupied.has(u.id);
          return <option key={u.id} value={u.id} disabled={used}>{u.displayName || u.username}（{u.username}）{used?' · 本案已分派':''}</option>;
        })}
      </select>
    </label>;
  }
  return <>
    <div className="case-columns">
      <label>标注模式<select aria-label={prefix+'标注模式'} value={team.purpose==='solo-pilot'?'one':team.purpose} onChange={e=>{
        const value=e.target.value;
        changeCount(value==='one'?1:Math.max(2,count),value==='one'?'solo-pilot':value);
      }}>
        <option value="formal">正式标注</option><option value="team-pilot">团队试标</option><option value="one">单人试标</option>
      </select></label>
      {count>1 && <label>独立标注人数<select aria-label={prefix+'独立标注人数'} value={count} onChange={e=>changeCount(Number(e.target.value))}>
        <option value={2}>2 人</option>
        {users.slice(2).map((u,i)=><option key={u.id} value={i+3}>{i+3} 人</option>)}
      </select></label>}
    </div>
    <p className="case-hint">{team.purpose==='team-pilot'
      ?'至少两人独立标注同一文书。交齐后比对分歧，记录校准意见，用于修订指南。试标单独统计。'
      :team.purpose==='formal'?'至少两人独立标注。切割一致性须超过 80%，定稿时须有两份以上独立提交才能计入正式成果。'
      :'单人提交后由裁定者人工审查。无同伴比较样本，试标单独统计。'}</p>
    <label>筛选可选账号（{matches.length} 人）
      <input type="search" aria-label={prefix+'筛选可选账号'} value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索姓名或用户名，保留已选人员"/>
    </label>
    <div className="case-people">
      {annotatorIds.map((_,i)=>person('annotatorIds',i,authorName(i)))}
      {person('reviewerIds',0,'裁定者')}
      {reviewerIds.slice(1).map((_,i)=>person('reviewerIds',i+1,'裁定候选 '+(i+2)))}
    </div>
    {later?<p className="case-hint">可先独立标注。在案件的“调整参与人”中补派裁定者后，才能完成裁定。</p>
      :<div className="case-actions">
        <button type="button" className="case-link" disabled={count+reviewerIds.length>=users.length}
          onClick={()=>update({reviewerIds:[...reviewerIds,'']})}>添加裁定候选</button>
        {reviewerIds.length>1 && <>
          <button type="button" className="case-link" onClick={()=>update({reviewerIds:reviewerIds.slice(0,-1)})}>移除最后一名候选</button>
          <span className="case-hint">任一候选均可裁定，每次采纳最先成功提交的决定。</span>
        </>}
      </div>}
    {count+reviewerIds.length>users.length && <p className="case-hint">账号不足。可减少标注人数、暂不指定裁定者，或在新账号注册后刷新案件列表。</p>}
  </>;
}

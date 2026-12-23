import React from 'react';

const scopes={assigned:'仅限指定学生',open:'允许站内学生自行领取'};

export function ReleaseScope({value,onChange,disabled}){
  return <fieldset className="release-scope" disabled={disabled}>
    <legend>领取范围</legend>
    {Object.entries(scopes).map(([key,label])=><label key={key} className="teaching-confirm">
      <input type="radio" name="release-access" checked={value===key} onChange={()=>onChange(key)}/>{label}
    </label>)}
  </fieldset>;
}

export function releaseLabel(item){
  const source=item.origin==='case'?'研究定稿':'教师核校';
  return source+' · '+(item.access==='open'?'可自行领取':'仅限分派');
}

export function ReleaseResult({standard,onAssign,children}){
  return <>
    <p role="status">已发布《{standard.title}》 · 版本 {standard.version} · {standard.teacherName}</p>
    <p className="case-hint">{releaseLabel(standard)} · {new Date(standard.publishedAt).toLocaleString('zh-CN')}</p>
    {standard.managedByMe!==false && <div className="case-actions">
      <a className="button" href={'#teaching/'+standard.id}>查看此版本</a>
      <a className="button" href={'#teaching/progress-'+standard.id}>查看分派进度</a>
      {children}
      {onAssign?<button className="button primary" onClick={()=>onAssign(standard.id)}>分派此版本</button>:
        <a className="button primary" href={'#teaching/assign-'+standard.id}>分派此版本</a>}
    </div>}
  </>;
}

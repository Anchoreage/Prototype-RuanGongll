import React,{useMemo,useState} from 'react';
import {compareRelations} from './relationComparison';

export default function CaseComparison({guide,text,reference,submitted,title,referenceTitle='定稿',submittedTitle='我的提交'}) {
  const [only,setOnly]=useState(false);
  const {rows,relations}=useMemo(()=>{
    const original=new Map(submitted.props.map(p=>[p.start,p]));
    const rows=reference.props.map((p,i)=>({number:i+1,...p,actual:original.get(p.start)?.label}));
    return {rows,relations:compareRelations(reference,submitted,guide)};
  },[reference,submitted,guide]);
  const labels=rows.filter(p=>p.label!==p.actual);
  const diffs=relations.filter(r=>r.status!=='correct');
  const changed=labels.length+diffs.length;
  return <div className="case-detail">
    <div className="case-bar">
      <h3>{title}</h3>
      <label className="teaching-confirm"><input type="checkbox" checked={only} onChange={e=>setOnly(e.target.checked)}/>只看差异</label>
    </div>
    <p>标签不同 {labels.length} 处，关系一致 {relations.length-diffs.length} 条，仅{referenceTitle}有 {diffs.filter(r=>!r.actual).length} 条，仅{submittedTitle}有 {diffs.filter(r=>!r.expected).length} 条。</p>
    {only && !changed ? <p className="case-success">两份提交的标签和关系一致。</p> :
      <div className="teaching-table case-comparison"><table aria-label={title}>
        <thead><tr><th>编号与原文</th><th>{referenceTitle}</th><th>{submittedTitle}</th></tr></thead>
        <tbody>
          {(only?labels:rows).map(p=><tr key={p.start}><th scope="row">p{p.number}　{text.slice(p.start,p.end)}</th>
            <td>{p.label}</td><td>{p.actual===p.label?p.actual:<mark>{p.actual||'未标'}</mark>}</td></tr>)}
          {(only?diffs:relations).map((r,i)=><tr key={'r'+i}>
            <th scope="row">{r.status==='correct'?'关系一致':<mark>单方关系</mark>}</th>
            <td>{r.expected?.expression||'—'}</td><td>{r.actual?.expression||'—'}</td>
          </tr>)}
        </tbody>
      </table></div>}
  </div>;
}

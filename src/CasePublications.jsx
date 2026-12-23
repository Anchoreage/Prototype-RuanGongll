import React,{useEffect,useState} from 'react';
import {caseRequest} from './CaseApi';
import {VersionView} from './CaseAnnotation';
import TeachingPublication,{canPublishCase} from './TeachingPublication';
import {resultLabel} from './casePurpose';

export default function CasePublications({id,user,token,onExit,go}){
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest(id?'/cases/'+id:'/cases',token,'GET',undefined,ctrl.signal)
      .then(data=>{if(!ctrl.signal.aborted)setResult(data);})
      .catch(e=>{if(!ctrl.signal.aborted){if(e.status===401)onExit();else setError(e.message);}});
    return ()=>ctrl.abort();
  },[token,id]);
  const item=result?.case;
  const cases=result?.cases?.filter(row=>canPublishCase(row,user));
  return <div className="case-ui teaching-space">
    <div className="page-heading"><h1>定稿转教学</h1>
      <button type="button" className="button" onClick={()=>go(id?'publications':'teaching/manage')}>{id?'返回可用定稿':'返回备课'}</button>
    </div>
    {error?<p className="case-error" role="alert">{error}</p>:!result?<p role="status">正在读取定稿…</p>:
      id ? canPublishCase(item,user)?<div className="case-detail">
        <TeachingPublication item={item} user={user} token={token} onExpired={onExit}>
        <section className="panel case-box">
          <h2>{item.title}</h2><p>{item.type} · 指南 {item.guide.version} · {resultLabel(item)}</p>
          <VersionView guide={item.guide} version={item.final} text={item.text}/>
        </section>
        </TeachingPublication>
      </div>:<p role="alert">仅支持本人创建或负责裁定的已定稿案件。</p> :
      <section className="panel case-box">
        <p>这里列出你创建或负责裁定的已定稿案件。在发布时选择领取范围。</p>
        {cases.length?cases.map(row=><div className="case-bar" key={row.id}>
          <div><strong>{row.title}</strong><p className="case-hint">{resultLabel(row)}</p></div>
          <button type="button" className="button" onClick={()=>go('publications/'+row.id)}>核对定稿</button>
        </div>):<p className="table-empty">暂无可发布的定稿。也可以返回备课页导入文书或定稿包。</p>}
      </section>}
  </div>;
}

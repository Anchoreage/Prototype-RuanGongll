import React,{useEffect,useState} from 'react';
import {caseRequest} from './CaseApi';
import {dimensions,qualitySummary} from './qualityMetrics';
import {downloadJSON} from './downloadJSON.js';
import './quality.css';

const fields=Object.keys(dimensions);
const percentage=score=>score==null?'—':(score*100).toFixed(1)+'%';
const modes={peer:'标注员之间',final:'提交稿与定稿'};
const differs=m=>m?.score!=null && m.matched*2!==m.left+m.right;
const blank={title:'',guide:'',type:'',start:'',end:'',difference:''};

function matches(c,mode,filters) {
  const {title,guide,type,start,end,difference}=filters;
  if (mode==='peer' && c.scope!=='team') return false;
  if (!c.title.includes(title.trim()) || (guide && guide!==c.guideVersion) || (type && type!==c.type)) return false;
  if ((start && c.date<start) || (end && c.date>end)) return false;
  return !difference || c[mode].some(pair=>differs(pair[difference]));
}

function Trend({summary}) {
  return <>
    <div className="quality-metrics">{fields.map(key=>{
      const metric=summary.metrics[key];
      return <div key={key}><h3>{dimensions[key]}</h3><strong>{percentage(metric.score)}</strong>
        <span>{metric.samples} 对有效样本 · 匹配 {metric.matched} 项</span>
        <small>左侧 {metric.left} 项　右侧 {metric.right} 项</small></div>;
    })}</div>
    <div className="quality-table"><table><caption>按定稿月份查看变化</caption>
      <thead><tr><th scope="col">月份</th><th scope="col">案件 / 对照</th>{fields.map(key=><th key={key} scope="col">{dimensions[key]}</th>)}</tr></thead>
      <tbody>{summary.trend.map(row=><tr key={row.month}><th scope="row">{row.month}</th><td>{row.cases} 案 / {row.pairs} 对</td>
        {fields.map(key=>{
          const {score,samples}=row.metrics[key];
          return <td key={key}><span className="quality-score">{percentage(score)}</span> <small>{samples} 对</small>
            {score!=null && <div className="quality-track" aria-hidden="true"><div style={{width:percentage(score)}}/></div>}</td>;
        })}</tr>)}</tbody>
    </table></div>
  </>;
}

function Comparison({pair}) {
  return <div className="quality-table"><table>
    <caption>{pair.left} 与 {pair.right}</caption>
    <thead><tr><th scope="col">指标</th><th scope="col">一致率</th><th scope="col">匹配 / 左 / 右</th>
      <th scope="col">仅见于{pair.left}</th><th scope="col">仅见于{pair.right}</th></tr></thead>
    <tbody>{fields.map(key=>{
      const m=pair[key];
      return <tr key={key}><th scope="row">{dimensions[key]}</th>
        {!m ? <td colSpan={4}>缺少可核对的已提交记录</td> : <>
          <td className={differs(m)?'quality-different':''}>{percentage(m.score)}</td>
          <td>{m.matched} / {m.left} / {m.right}</td>
          {[m.leftOnly,m.rightOnly].map((list,i)=><td key={i}>{list.length?list.map((v,j)=><code key={j}>{v}</code>):'—'}</td>)}
        </>}
      </tr>;
    })}</tbody>
  </table></div>;
}

function CaseRow({item,mode}) {
  const pairs=item[mode];
  const differences=fields.filter(key=>pairs.some(p=>differs(p[key]))).map(key=>dimensions[key]);
  return <details className="quality-case">
    <summary><b>{item.title}</b>　{item.date} · {item.guideVersion} · {item.single?'单人试标':item.scope==='team'?'团队':'本人'}
      <span className={differences.length?'quality-different':''}>{differences.join('、') || (pairs.length?'未发现分歧':'无同伴样本')}</span></summary>
    <p>{item.type} · 定稿 v{item.version} · {item.choice==='accept'?'采用提交稿':'裁定者重标'} · {item.elementReviewed?'已完成要素复核':'旧案沿用标注稿标签'}</p>
    <p className="case-hint">退回记录　切割 {item.returns.cuts} 轮 · 要素 {item.returns.labels} 轮 · 关系 {item.returns.relations} 轮</p>
    {item.submissions.map(s=><p className="case-hint" key={s.name}>{s.name}　切割 {s.cutVersion?'v'+s.cutVersion:'—'} · 要素 {s.elementVersion?'v'+s.elementVersion:'—'} · 标注 v{s.version}</p>)}
    {pairs.length ? pairs.map((pair,i)=><Comparison key={i} pair={pair}/>) : <p>切换到“提交稿与定稿”查看个人对照。</p>}
  </details>;
}

export default function QualityReport({token,onExit,onBack}) {
  const [data,setData]=useState(null),[refresh,setRefresh]=useState(0);
  const [error,setError]=useState(''),[busy,setBusy]=useState(true);
  const [selection,setSelection]=useState(''),[filters,setFilters]=useState(blank);
  useEffect(()=>{
    const ctrl=new AbortController();
    setError('');setBusy(true);
    caseRequest('/quality',token,'GET',undefined,ctrl.signal)
      .then(value=>{if(!ctrl.signal.aborted)setData(value);})
      .catch(e=>{if(!ctrl.signal.aborted){if(e.status===401)onExit();else setError(e.message);}})
      .finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
    return ()=>ctrl.abort();
  },[token,refresh]);
  const cases=data?.cases || [];
  const team=cases.some(c=>c.scope==='team');
  const mode=team?(selection || (data.peer.pairs?'peer':'final')):'final';
  const filtered=cases.filter(c=>matches(c,mode,filters));
  const summary=qualitySummary(filtered,mode);
  const set=key=>e=>setFilters({...filters,[key]:e.target.value});
  const options=key=>[...new Set(cases.map(c=>c[key]))].sort().map(v=><option key={v}>{v}</option>);
  function download() {
    const records=filtered.map(({peer,final,...item})=>({...item,comparisons:mode==='peer'?peer:final}));
    downloadJSON({generatedAt:data.generatedAt,mode:modes[mode],filters,methods:data.methods,summary,cases:records},
      '一致性与分歧-'+modes[mode]+'-'+data.generatedAt.slice(0,10)+'.json');
  }
  return <div className="case-detail quality-report">
    <section className="panel case-box">
      <div className="case-bar"><h2>一致性与分歧</h2><div className="case-actions">
        <button className="button" onClick={onBack}>返回案件列表</button>
        <button className="button" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>刷新统计</button>
      </div></div>
      {error&&<p role="alert" className="case-error">{error}</p>}
      {busy&&<p role="status">正在核对已提交版本…</p>}
      {!busy && !error && !cases.length && <p>暂无可统计的已定稿案件。案件完成裁定后，可在这里查看对照结果。</p>}
      {!!cases.length && <>
        <div className="case-actions">{Object.keys(modes).filter(key=>team||key!=='peer').map(key=>
          <button className={'button'+(mode===key?' primary':'')} key={key} aria-pressed={mode===key}
            onClick={()=>setSelection(key)}>{modes[key]}</button>)}</div>
        <div className="quality-filters">
          <label>案件名称<input type="search" value={filters.title} onChange={set('title')}/></label>
          <label>案例类型<select aria-label="案例类型" value={filters.type} onChange={set('type')}><option value="">全部类型</option>{options('type')}</select></label>
          <label>指南版本<select aria-label="指南版本" value={filters.guide} onChange={set('guide')}><option value="">全部版本</option>{options('guideVersion')}</select></label>
          <label>定稿起日<input type="date" value={filters.start} onChange={set('start')}/></label>
          <label>定稿止日<input type="date" value={filters.end} onChange={set('end')}/></label>
          <label>分歧类型<select aria-label="分歧类型" value={filters.difference} onChange={set('difference')}><option value="">全部案件</option>
            {fields.map(k=><option key={k} value={k}>{dimensions[k]}有分歧</option>)}</select></label>
        </div>
        <div className="case-bar"><p aria-live="polite">{summary.cases} 件已定稿 · 其中单人 {summary.single} 件 · {summary.pairs} 对比较</p>
          <div className="case-actions"><button className="button" onClick={()=>setFilters(blank)}>清空筛选</button>
            <button className="button" onClick={download} disabled={busy || !filtered.length}>导出筛选结果（JSON）</button></div>
        </div>
        <p className="case-hint">一致率 = 2 × 匹配数 ÷ 双方条目数之和。没有有效样本时显示“—”。{mode==='peer'?'单人案件不参与同伴比较。':'仅标注员身份的案件只显示本人与定稿的对照。'}</p>
        <details><summary>统计口径与样本范围</summary>{data.methods.map(line=><p key={line}>{line}</p>)}</details>
        {filtered.length ? <Trend summary={summary}/> : <p>{filters.end && filters.start>filters.end?'定稿起日不能晚于止日。':'没有符合筛选条件的案件。'}</p>}
      </>}
    </section>
    {!!filtered.length && <section className="panel case-box"><h2>逐案核对与典型分歧</h2>
      <p className="case-hint">展开案件可查看版本与退回次数。每侧最多展示三个未匹配项，左右两列分别列出，区间采用 UTF-16 字符位置，含起点、不含终点。</p>
      {filtered.map(item=><CaseRow key={item.id+'-'+mode} item={item} mode={mode}/>)}
    </section>}
  </div>;
}

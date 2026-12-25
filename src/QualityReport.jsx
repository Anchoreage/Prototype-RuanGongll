import React,{useEffect,useState} from 'react';
import {caseRequest} from './CaseApi';
import {dimensions,qualitySummary} from './qualityMetrics';
import {resultLabel,outcomeNames} from './casePurpose';
import {OutcomeTabs} from './CaseTables';
import {downloadJSON} from './downloadJSON.js';
import {Pages,RefreshButton,RefreshError} from './SharedUI';
import {pageOf} from './teachingProgress';
import Icon from './Icon';
import './quality.css';

const fields=Object.keys(dimensions);
const percentage=score=>score==null?'—':(score*100).toFixed(1)+'%';
const modes={peer:'标注员之间',final:'提交稿与定稿'};
const scopes={team:'团队',review:'我裁定的',self:'本人'};
const differs=m=>m?.score!=null && m.matched*2!==m.left+m.right;
const blank={title:'',guide:'',type:'',start:'',end:'',difference:''};

function matches(c,mode,filters) {
  const {title,guide,type,start,end,difference}=filters;
  if(mode==='peer' && c.scope==='self')return false;
  if(!c.title.toLowerCase().includes(title.trim().toLowerCase()) || (guide && guide!==c.guideVersion) || (type && type!==c.type))return false;
  if((start && c.date<start) || (end && c.date>end))return false;
  return !difference || c[mode].some(pair=>differs(pair[difference]));
}

function DateField({label,value,onChange}){
  return <label>{label}
    <span className="quality-date">
      <input type="date" lang="zh-CN" aria-label={label} value={value} onChange={onChange}/>
      {!value && <span aria-hidden="true">年 / 月 / 日</span>}
    </span>
  </label>;
}

function ScoreBar({metric,field}) {
  return metric.score===null ? <small>无有效样本</small> :
    <div className={'quality-track '+field} aria-hidden="true"><span style={{width:percentage(metric.score)}}/></div>;
}

function Trend({summary}) {
  const [page,setPage]=useState(1);
  const info=pageOf([...summary.trend].reverse(),page,6);
  return <>
    <div className="quality-metrics">{fields.map(key=>{
      const metric=summary.metrics[key];
      return <div key={key}>
        <h3>{dimensions[key]}一致率</h3>
        <div className="quality-metric-score"><strong>{percentage(metric.score)}</strong><span>{metric.samples} 对有效样本</span></div>
        <ScoreBar metric={metric} field={key}/>
        <small className="quality-wide">匹配 {metric.matched} 项 · 左侧 {metric.left} 项 · 右侧 {metric.right} 项</small>
      </div>;
    })}</div>
    <div className="quality-table quality-months"><table><caption>按定稿月份查看变化</caption>
      <thead><tr><th scope="col">月份</th><th scope="col">案件 / 对照</th>{fields.map(key=><th key={key} scope="col">{dimensions[key]}</th>)}</tr></thead>
      <tbody>{!info.total && <tr><td colSpan={fields.length+2}>所选范围暂无月度数据。</td></tr>}
      {info.items.map(row=><tr key={row.month}><th scope="row">{row.month}</th>
        <td data-label="案件 / 对照">{row.cases} 案 / {row.pairs} 对</td>
        {fields.map(key=>{
          const metric=row.metrics[key];
          return <td key={key} data-label={dimensions[key]}>
            <div className="quality-month-score">
              <span className="quality-score">{percentage(metric.score)}</span>
              <ScoreBar metric={metric} field={key}/>
              {!!metric.samples && <small>{metric.samples} 对</small>}
            </div>
          </td>;
        })}</tr>)}</tbody>
    </table></div>
    <Pages name="定稿月份" info={info} onPage={setPage}/>
  </>;
}

function TeamProfile({stats,outcome}) {
  const {memberStats,ruleDisputes}=stats;
  return <section className="panel case-box quality-profile">
    <p className="case-hint">我创建的全部{outcomeNames[outcome]} · 按提交稿与定稿对照汇总，不随上方筛选变化。</p>
    {!!memberStats?.length && <>
      <h2>成员质量画像</h2>
      <div className="quality-table"><table aria-label="成员质量画像">
        <thead><tr><th scope="col">标注员</th><th scope="col">案件数</th>
          {fields.map(key=><th key={key} scope="col">{dimensions[key]}一致率</th>)}<th scope="col">退回次数</th></tr></thead>
        <tbody>{memberStats.map(member=><tr key={member.userId}>
          <th scope="row">{member.displayName}</th><td data-label="案件数">{member.cases}</td>
          {fields.map(key=><td key={key} data-label={dimensions[key]+'一致率'}>{percentage(member[key].score)}</td>)}
          <td data-label="退回次数">{member.returns}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
    {!!ruleDisputes?.length && <>
      <h2>高频分歧规则排行</h2>
      <p className="case-hint">两侧未匹配的标签和关系各计一次，最多显示前 10 项。</p>
      <ol className="quality-rules">{ruleDisputes.map(({kind,code,count})=>
        <li key={kind+code}><span>{kind==='label'?'标签':'关系'}</span> {code} <strong>{count} 次</strong></li>)}
      </ol>
    </>}
  </section>;
}

function Comparison({pair}) {
  return <div className="quality-table quality-comparison"><table>
    <caption>{pair.left} 与 {pair.right}</caption>
    <thead><tr><th scope="col">指标</th><th scope="col">一致率</th><th scope="col">匹配 / 左 / 右</th>
      <th scope="col">仅见于{pair.left}</th><th scope="col">仅见于{pair.right}</th></tr></thead>
    <tbody>{fields.map(key=>{
      const m=pair[key];
      return <tr key={key}><th scope="row">{dimensions[key]}</th>
        {!m ? <td colSpan={4}>缺少可核对的已提交记录</td> : <>
          <td data-label="一致率" className={differs(m)?'quality-different':''}>{percentage(m.score)}</td>
          <td data-label="匹配 / 左 / 右">{m.matched} / {m.left} / {m.right}</td>
          {[m.leftOnly,m.rightOnly].map((list,i)=><td data-label={'仅见于'+(i?pair.right:pair.left)} key={i}>
            {list.length?list.map((v,j)=><code key={j}>{v}</code>):'—'}
          </td>)}
        </>}
      </tr>;
    })}</tbody>
  </table></div>;
}

function CaseRow({item,mode}) {
  const pairs=item[mode];
  const differences=fields.filter(key=>pairs.some(p=>differs(p[key]))).map(key=>dimensions[key]);
  return <details className="quality-case">
    <summary>
      <span className="quality-case-name"><b>{item.title}</b>
        <small>{item.date} · {item.guideVersion} · {resultLabel(item)} · {scopes[item.scope]}</small>
      </span>
      <span className={differences.length?'quality-different':''}>{differences.length?differences.join('、')+'有分歧':pairs.length?'未发现分歧':'无同伴样本'}</span>
    </summary>
    <p>{item.type} · 定稿 v{item.version} · {item.choice==='accept'?'采用提交稿':item.itemized?'逐项裁定':'裁定者重标'} · {item.elementReviewed?'已完成要素复核':'旧案沿用标注稿标签'}</p>
    <p className="case-hint">退回记录　切割 {item.returns.cuts} 轮 · 要素 {item.returns.labels} 轮 · 关系 {item.returns.relations} 轮</p>
    {item.submissions.map(s=><p className="case-hint" key={s.name}>{s.name}　切割 {s.cutVersion?'v'+s.cutVersion:'—'} · 要素 {s.elementVersion?'v'+s.elementVersion:'—'} · 标注 v{s.version}</p>)}
    {pairs.length ? pairs.map((pair,i)=><Comparison key={i} pair={pair}/>) : <p>切换到“提交稿与定稿”查看个人对照。</p>}
  </details>;
}

export default function QualityReport({token,onExit,onBack,backLabel,lead}) {
  const [data,setData]=useState(null),[refresh,setRefresh]=useState(0),[page,setPage]=useState(1);
  const [error,setError]=useState(''),[busy,setBusy]=useState(true);
  const [selection,setSelection]=useState(''),[filters,setFilters]=useState(blank);
  const [expanded,setExpanded]=useState(false);
  const activeCount=Object.values(filters).filter(value=>value.trim()).length;
  const [outcome,setOutcome]=useState('formal');
  useEffect(()=>{
    const ctrl=new AbortController();
    setError('');setBusy(true);
    caseRequest(lead?'/quality':'/quality/self',token,'GET',undefined,ctrl.signal)
      .then(value=>{if(!ctrl.signal.aborted)setData(value);})
      .catch(e=>{if(!ctrl.signal.aborted){if(e.status===401)onExit();else setError(e.message);}})
      .finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
    return ()=>ctrl.abort();
  },[token,refresh,lead]);
  const all=data?.cases || [];
  const cases=all.filter(c=>c.outcome===outcome);
  const team=cases.some(c=>c.scope==='team');
  const canCompare=team || cases.some(c=>c.scope==='review' && c.peer.length);
  const mode=canCompare && selection ? selection : team && cases.some(c=>c.peer.length)?'peer':'final';
  const stats=outcome==='formal'?data:data?.[{'team-pilot':'teamPilot','solo-pilot':'soloPilot',single:'single'}[outcome]];
  const showProfile=lead && !!(stats?.memberStats?.length || stats?.ruleDisputes?.length);
  const filtered=cases.filter(c=>matches(c,mode,filters));
  const info=pageOf(filtered,page);
  const summary=qualitySummary(filtered,mode);
  const set=key=>e=>{setFilters({...filters,[key]:e.target.value});setPage(1);};
  const options=key=>[...new Set(cases.map(c=>c[key]))].sort().map(v=><option key={v}>{v}</option>);
  function download() {
    const records=filtered.map(({peer,final,...item})=>({...item,comparisons:mode==='peer'?peer:final}));
    downloadJSON({generatedAt:data.generatedAt,outcome,mode:modes[mode],filters,methods:data.methods,summary,cases:records},
      '一致性与分歧-'+outcomeNames[outcome]+'-'+modes[mode]+'-'+data.generatedAt.slice(0,10)+'.json');
  }
  return <div className="case-ui case-detail quality-report">
    <div className="page-heading">
      <h1>一致性分析</h1>
      <div className="case-actions">
        {onBack && <button className="button" onClick={onBack}>{backLabel}</button>}
        <RefreshButton busy={busy} onClick={()=>setRefresh(n=>n+1)} label="刷新统计"/>
        <button aria-label="导出筛选结果（JSON）" className="button primary" onClick={download} disabled={busy || !filtered.length}>
          <Icon name="download"/>导出<span className="quality-wide">筛选结果（JSON）</span>
        </button>
      </div>
    </div>
    <RefreshError message={error} hasData={!!data} onDismiss={()=>setError('')}/>
    {busy&&!data&&<p role="status">正在核对已提交版本…</p>}
    {data && !all.length && <section className="panel case-box"><h2>一致性与分歧</h2>
      <p>暂无可统计的已定稿案件。你参与标注或裁定的案件定稿后，可在这里查看对照结果。</p></section>}
    {!!all.length && <>
      <section className="panel case-box quality-criteria">
        <div className="case-bar">
          <OutcomeTabs items={all} value={outcome} onChange={value=>{
            setOutcome(value);setPage(1);setSelection('');setFilters(blank);
          }}/>
        </div>
        <div className="case-bar"><h2 className="quality-wide">一致性与分歧</h2>
          <div className="quality-modes">{Object.keys(modes).filter(key=>canCompare||key!=='peer').map(key=>
            <button key={key} aria-pressed={mode===key} onClick={()=>{setSelection(key);setPage(1);}}>{modes[key]}</button>)}
          </div>
        </div>
        <div className="case-bar quality-summary">
          <p aria-live="polite">{outcomeNames[outcome]} {summary.cases} 件 · {summary.pairs} 对比较{summary.single?' · 单稿无同伴样本':''}</p>
          <button type="button" className="button quality-toggle" aria-controls="quality-filters" aria-expanded={expanded}
            onClick={()=>setExpanded(v=>!v)}>筛选（{activeCount}）<Icon name="chevron" size={14}/></button>
        </div>
        <div id="quality-filters" className={'quality-fields'+(expanded?' expanded':'')}>
        <div className="quality-filters">
          <label>案件名称<input type="search" value={filters.title} onChange={set('title')} placeholder="搜索案件"/></label>
          <label>案例类型<select aria-label="案例类型" value={filters.type} onChange={set('type')}><option value="">全部类型</option>{options('type')}</select></label>
          <label>指南版本<select aria-label="指南版本" value={filters.guide} onChange={set('guide')}><option value="">全部版本</option>{options('guideVersion')}</select></label>
          <DateField label="定稿起日" value={filters.start} onChange={set('start')}/>
          <DateField label="定稿止日" value={filters.end} onChange={set('end')}/>
          <label>分歧类型<select aria-label="分歧类型" value={filters.difference} onChange={set('difference')}><option value="">全部案件</option>
            {fields.map(k=><option key={k} value={k}>{dimensions[k]}有分歧</option>)}</select></label>
        </div>
        <button className="button" onClick={()=>{setFilters(blank);setPage(1);}}>清空筛选</button>
        </div>
        {!filtered.length && <p role="status">{filters.end && filters.start>filters.end?'定稿起日不能晚于止日。':'没有符合筛选条件的案件。'}</p>}
      </section>
      {(!!filtered.length || showProfile) && <section className="panel case-box quality-overview">
        <div className="case-bar quality-wide"><h2>一致率概览</h2><small>更新于 {new Date(data.generatedAt).toLocaleString('zh-CN',{hour12:false})}</small></div>
        <Trend key={JSON.stringify([mode,filters])} summary={summary}/>
        <details><summary>统计口径与样本范围</summary>
          <div className="quality-mobile">
            <p>更新于 {new Date(data.generatedAt).toLocaleString('zh-CN',{hour12:false})}</p>
            {fields.map(k=><p key={k}>{dimensions[k]} · 匹配 {summary.metrics[k].matched} 项 · 左侧 {summary.metrics[k].left} 项 · 右侧 {summary.metrics[k].right} 项</p>)}
          </div>
          {data.methods.map(line=><p key={line}>{line}</p>)}</details>
      </section>}
      {showProfile && <TeamProfile stats={stats} outcome={outcome}/>}
    </>}
    {!!filtered.length && <section className="panel case-box quality-list"><h2>逐案核对与典型分歧</h2>
      {info.items.map(item=><CaseRow key={item.id+'-'+mode} item={item} mode={mode}/>)}
      <Pages name="逐案核对" info={info} onPage={setPage}/>
    </section>}
  </div>;
}

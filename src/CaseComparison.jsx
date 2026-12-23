import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {reviewFocus,containsFocus} from './reviewFocus';
import {draftMatches,reviewKind,reviewRows} from './reviewComparison';
import {ReviewOriginal,ReviewFigure} from './ReviewEvidence';
import './adjudicate.css';

export function useReviewNavigation(rows,selection) {
  const table=useRef(null);
  const [filter,setFilter]=useState('all');
  const [local,setLocal]=useState(null);
  const {focus,select:setFocus}=selection||{focus:local,select:setLocal};
  const changes=rows.filter(r=>r.kind!=='same');
  const matching=changes.filter(r=>r.kind===filter);
  const differences=matching.length?matching:changes;
  const shown=filter==='all'||!changes.length?rows:differences;
  const active=focus?rows.find(row=>containsFocus(row,focus)):(rows[0]?.reason?shown[0]:differences[0])||shown[0];
  // Explicit navigation from the all-author queue takes precedence over a
  // previous table filter, including when these two authors happen to agree.
  if(active && !shown.includes(active))setFilter('all');
  useLayoutEffect(()=>{
    if(!focus && active)setFocus(reviewFocus(active));
  },[active,focus,setFocus]);
  const current=differences.indexOf(active);
  function select(key,side){setFocus(reviewFocus(rows.find(row=>row.key===key),side));}
  function move(by) {
    const index=current<0?(by===1?0:differences.length-1):(current+by+differences.length)%differences.length;
    select(differences[index].key);
  }
  function choose(next) {
    setFilter(next);
    if(next!=='all' && (!active || active.kind==='same' || (next!=='diff' && active.kind!==next))){
      const first=changes.find(row=>next==='diff'||row.kind===next);
      if(first)setFocus(reviewFocus(first));
    }
  }
  useLayoutEffect(()=>{
    const box=table.current, head=box?.querySelector('thead');
    if(!head)return;
    const update=()=>box.style.scrollPaddingTop=Math.ceil(head.getBoundingClientRect().height)+'px';
    update();
    const observer=new ResizeObserver(update);
    observer.observe(head);
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    const box=table.current;
    const row=box?.querySelector('tr[aria-current="true"]');
    if(!row)return;
    const top=row.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientTop;
    const header=Math.ceil(box.querySelector('thead')?.getBoundingClientRect().height||0);
    if(top<header) box.scrollTop+=Math.floor(top-header);
    else if(top+row.offsetHeight>box.clientHeight) box.scrollTop+=Math.ceil(top+row.offsetHeight+8-box.clientHeight);
  },[active?.key,filter]);
  return {active,shown,changes,differences,current,move,select,table,filter,choose};
}

export function ReviewNavigation({nav,history=false}) {
  const {changes,differences,current,filter,choose,move}=nav;
  return <div className="rv-nav">
    <label className="teaching-confirm"><input type="checkbox" data-clean-control="true"
      aria-label={history?'历史稿只看差异':'只看差异'} checked={!!changes.length && filter!=='all'}
      disabled={!changes.length} onChange={e=>choose(e.target.checked?'diff':'all')}/>只看差异</label>
    <button type="button" aria-label="上一处差异" disabled={!differences.length} onClick={()=>move(-1)}>‹</button>
    <span aria-live="polite">{current+1} / {differences.length}</span>
    <button type="button" aria-label="下一处差异" disabled={!differences.length} onClick={()=>move(1)}>›</button>
  </div>;
}

function MetricFilters({rows,nav}) {
  const counts={all:rows.length};
  for(const r of rows)counts[r.kind]=(counts[r.kind]||0)+1;
  return <div className="rv-filters" role="group" aria-label="筛选差异类型">
    {['all','label','direction','type','both','one'].filter(k=>counts[k]).map(k=>
      <button key={k} type="button" aria-pressed={nav.filter===k}
        onClick={()=>nav.choose(nav.filter===k?'all':k)}>
        {k==='all'?'全部':reviewKind[k]} <b>{counts[k]}</b>
      </button>)}
    <span>一致 {counts.same||0}</span>
  </div>;
}

function value(node) {
  if(!node)return '—';
  return node.expression?<code>{node.expression}</code>:node.label||'未标';
}

function Evidence({row,side,title,version,guide,onAdopt,match,decisions}) {
  const node=row[side];
  const other=row[side==='left'?'right':'left'];
  const selected=match && (node?match(node):decisions?.[other.key]?.skip);
  return <section className="rv-side">
    <div className="rv-line"><strong>{title}</strong><span>{node?.number}</span></div>
    <div className="rv-formula">{value(node)}</div>
    <ReviewFigure node={node} version={version} title={title} guide={guide}/>
    {onAdopt && <button type="button" className="button" aria-pressed={!!selected}
      aria-label={(node?'采纳':'按')+title+(node?' 的 '+node.number:' 不采纳此关系')}
      onClick={()=>onAdopt(row,side)}>{selected?'已采纳':node?'采纳此项':'不采纳此关系'}</button>}
  </section>;
}

export default function CaseComparison({guide,text,reference,submitted,title,referenceTitle='定稿',submittedTitle='我的提交',onAdopt,draft,decisions,selection,correctionRows}) {
  const rows=useMemo(()=>correctionRows||reviewRows(reference,submitted,guide),[reference,submitted,guide,correctionRows]);
  const [seen,setSeen]=useState(new Set());
  const nav=useReviewNavigation(rows,selection);
  const {active,changes,shown,select}=nav;
  React.useEffect(()=>{
    if(correctionRows && active)setSeen(previous=>previous.has(active.key)?previous:new Set([...previous,active.key]));
  },[correctionRows,active]);
  const match=useMemo(()=>draft && draftMatches(draft,guide),[draft,guide]);
  const rels=rows.filter(r=>r.field==='relation');
  return <div className="rv-review">
    <div className="rv-line">
      <h3>{title}</h3>
      {correctionRows?<span>已浏览 {seen.size}/{rows.length}</span>:<ReviewNavigation nav={nav}/>}
    </div>
    {!correctionRows && <MetricFilters rows={rows} nav={nav}/>}
    {!correctionRows && !changes.length && <p className="case-success">两份提交的标签和关系一致。</p>}
    <div className="rv-grid">
      <div className="rv-table" ref={nav.table}>
        <table aria-label={title}>
          <thead><tr><th scope="col">编号与原文</th><th scope="col">{referenceTitle}</th><th scope="col">{submittedTitle}</th></tr></thead>
          <tbody>
            {shown.map(row=>{
              const element=row.field==='element';
              const focus=row===active;
              const different=row.kind!=='same';
              const number=row.left?.number||row.right?.number;
              return <tr key={row.key} aria-current={focus?'true':undefined} data-kind={row.kind}
                onClick={e=>select(row.key,[undefined,'left','right'][e.target.closest('td')?.cellIndex])}>
                <th scope="row">
                  <button type="button" aria-label={'定位 '+number+' '+reviewKind[row.kind]}>
                    <b>{number}</b> {(row.reason||different) && <span className="rv-kind">{row.reason||reviewKind[row.kind]}</span>}
                    {correctionRows && seen.has(row.key) && <small> · 已阅</small>}
                    {element && <span className="rv-fragment">{text.slice(row.start,row.end)}</span>}
                    {!element && !different && <span>关系一致</span>}
                  </button>
                </th>
                {[row.left,row.right].map((node,i)=><td key={i}>
                  {node && !element && <small>{node.number}</small>}
                  {different && node?<mark>{value(node)}</mark>:value(node)}
                </td>)}
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      {!active && selection?.focus && <p className="rv-note">当前对照未包含「{selection.focus.title}」。可切换对照或选择其他项目。</p>}
      {active && <div className="rv-evidence">
        <div className="rv-line"><strong>原文定位</strong>
          <span>{active.reason||(active.kind==='same'?'两稿一致':reviewKind[active.kind])}</span></div>
        <ReviewOriginal text={text} spans={active.left?reference.props:submitted.props} ranges={active.ranges}/>
        {(!correctionRows || active.field==='relation') && <div className="rv-sides">
          <Evidence side="left" title={referenceTitle} version={reference} row={active} guide={guide} onAdopt={onAdopt} match={match} decisions={decisions}/>
          <Evidence side="right" title={submittedTitle} version={submitted} row={active} guide={guide} onAdopt={onAdopt} match={match} decisions={decisions}/>
        </div>}
      </div>}
    </div>
    {!correctionRows && <p className="rv-note">标签不同 {rows.filter(r=>r.kind==='label').length} 处，关系一致 {rels.filter(r=>r.kind==='same').length} 条，
      {referenceTitle} 独有 {rels.filter(r=>!r.right).length} 条，{submittedTitle} 独有 {rels.filter(r=>!r.left).length} 条。
      {rels.some(r=>['direction','type','both'].includes(r.kind)) && '端点相同、方向或类型不同的关系合并为一行展示。'}</p>}
  </div>;
}

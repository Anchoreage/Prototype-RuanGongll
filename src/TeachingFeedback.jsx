import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Drawer,Pages} from './SharedUI';
import DiagramView,{useDiagramFigures} from './DiagramView';
import {relationBase} from './annotationRules';
import {boundaryDifferences,containsTerm,feedbackLocations,pageOf} from './teachingProgress';
import {labelDifference,labelPath} from './labelGuidance';
import './graphEditor.css';
import './feedbackDetails.css';

const statusName={correct:'正确',label:'标签差异',boundary:'边界差异',missing:'漏标',extra:'多标'};

const DiagramSide=React.memo(function DiagramSide({name,graph,guide}){
  const figures=useDiagramFigures(graph?.props??[],graph?.rels??[],guide);
  const [page,setPage]=useState(0);
  const index=Math.min(page,figures.length-1);
  return <section className="feedback-graph" aria-label={name+'论证图'}>
    <div className="case-bar">
      <strong>{name}</strong>
      {figures.length>1 && <select aria-label={name+'选择论证图'} value={index} onChange={e=>setPage(Number(e.target.value))}>
        {figures.map((_,i)=><option key={i} value={i}>第 {i+1} / {figures.length} 幅</option>)}
      </select>}
    </div>
    {figures.length ? <DiagramView index={index} figure={figures[index]}/> :
      <p className="case-hint">{graph?'暂无关系，无法生成论证图。':'此记录没有可用的论证图。'}</p>}
  </section>;
});

const roleName={source:'起点',target:'终点',member:'成员',both:'起点及终点'};

// Split only at the outer comma. An attack can target an entire nested argument.
function withEndpoints(node,elements,side,guide){
  if(!node)return null;
  const positions=feedbackLocations(node,true,elements,side);
  const {expression=''}=node;
  const base=relationBase(node.type??expression.split('(',1)[0],guide);
  const roles=new Map();
  let depth=0,role=base==='J'||base==='I'?'member':'source';
  for(const [token] of expression.matchAll(/\bp\d+\b|[(),]/g)){
    if(token==='(')depth++;
    else if(token===')')depth--;
    else if(token===','){
      if(depth===1 && role==='source')role='target';
    }else{
      roles.set(token,roles.has(token) && roles.get(token)!==role?'both':role);
    }
  }
  const endpoints=positions.map(p=>({...p,role:roles.get(p.number)}));
  return {...node,endpoints};
}

function inSource(node,text){
  return Number.isInteger(node.start) && Number.isInteger(node.end) && node.start>=0 &&
    node.end>node.start && node.end<=text.length &&
    (node.text==null || node.text===text.slice(node.start,node.end));
}

function Context({positions,text,guide,name,relation}) {
  const [node,setNode]=useState(positions[0]);
  const area=useRef(null),mark=useRef(null);
  function center(){
    const pane=area.current,selected=mark.current;
    if(!pane || !selected)return;
    const offset=selected.getBoundingClientRect().top-pane.getBoundingClientRect().top;
    const line=parseFloat(getComputedStyle(pane).lineHeight);
    const top=pane.scrollTop+offset-Math.max(12,(pane.clientHeight-selected.offsetHeight)/2);
    pane.scrollTop=Math.round(top/line)*line;
  }
  // The parent dialog must already be open before measuring the text.
  useEffect(()=>{
    if(!area.current)return;
    const observer=new ResizeObserver(center);
    observer.observe(area.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(center,[node]);
  const ordered=positions.filter(p=>inSource(p,text)).sort((a,b)=>a.start-b.start);
  return <>
    {relation && <div className="teach-switch feedback-endpoints" role="group" aria-label={name+'关系端点'}>
      {positions.map(item=><button key={item.number} aria-label={item.number} aria-pressed={item===node}
        data-role={item.role} aria-description={roleName[item.role]} onClick={()=>item===node?center():setNode(item)}>
        {roleName[item.role]} <b>{item.number}</b>
      </button>)}
    </div>}
    <div>
      {ordered.includes(node) ?
        <p><b>{node.number} · {labelPath(node.label,guide)}</b>　<small>字符区间 [{node.start}, {node.end})</small></p> :
        <p>此记录缺少可定位的原文区间。{node.text}</p>}
      {!!ordered.length && <p ref={area} className="teach-source" tabIndex={0}>
        {ordered.map((item,i)=>{
          const active=item===node;
          const Highlight=active?'mark':'span';
          return <React.Fragment key={item.number}>
            {text.slice(ordered[i-1]?.end??0,item.start)}
            <Highlight ref={active?mark:null} data-role={item.role} data-number={relation?item.number:undefined}
              aria-current={active||undefined}>{text.slice(item.start,item.end)}</Highlight>
          </React.Fragment>;
        })}
        {text.slice(ordered.at(-1).end)}
      </p>}
    </div>
  </>;
}

function Location({row,relation,text,answerText,guide,reference,subjectLabel,reason,onClose}) {
  return <Drawer title={relation?'关系端点定位':'要素原文定位'} onClose={onClose}>
    <p className={'teaching-status '+row.status}>{statusName[row.status]}</p>
    {reason && <p className="case-hint"><strong>教学解析：</strong>{reason}</p>}
    {Object.entries({expected:reference,actual:subjectLabel}).map(([side,name])=>{
      const node=row[side];
      if(!node)return null;
      const positions=relation?node.endpoints:[node];
      return <section className="case-detail" key={side}>
        <h3>{name}</h3>
        {relation && <code>{node.expression}</code>}
        {positions.length?<Context positions={positions} name={name} relation={relation} guide={guide} text={side==='actual'?answerText:text}/>:
          <p className="case-hint">此记录缺少可定位的端点。</p>}
      </section>;
    })}
  </Drawer>;
}

function excerpt(text='',term){
  const query=term.trim().toLowerCase();
  const start=Math.max(0,text.toLowerCase().indexOf(query)-6);
  const end=start+Math.max(22,query.length+6);
  return (start?'…':'')+text.slice(start,end)+(text.length>end?'…':'');
}

function AnswerCell({node,relation,guide,differences,hint,term}) {
  if(!node)return <span className="case-hint">—</span>;
  if(relation)return <>
    <b>{node.number}</b>　<code>{node.expression}</code>
    {!!node.endpoints.length && <p className="feedback-excerpts">
      {node.endpoints.map((p,i)=><React.Fragment key={p.number}>
        {i>0 && (p.role==='target' && node.endpoints[i-1].role!=='target'?' → ':' ')}
        <span title={p.text}><b data-role={p.role}>{p.number}</b> {excerpt(p.text,term)}</span>
      </React.Fragment>)}
    </p>}
    {hint && <small>{hint}</small>}
  </>;
  return <>
    <b>{node.number} · {labelPath(node.label,guide)}</b>
    {Number.isInteger(node.start) && <small> [{node.start}, {node.end})</small>}
    <p>{node.text}</p>
    {node.originalRange===null && <small>这段文字已改写，无法定位到原题。</small>}
    {node.originalRange && <small>对应题面 [{node.originalRange.start}, {node.originalRange.end})</small>}
    {differences.map(d=><p className="feedback-difference" key={d.edge}>
      {d.edge}{d.side==='expected'?'少选':'多选'}「<mark>{d.text}</mark>」
    </p>)}
    {hint && <small>{hint}</small>}
  </>;
}

function Comparison({title,rows,relation=false,filter,term,onLocate,guide,reference,subjectLabel,sameSource,reasons}) {
  const [page,setPage]=useState(1);
  const visible=rows.filter(r=>{
    if(filter==='differences' ? r.status==='correct' : (filter && r.status!==filter))return false;
    return [r.expected,r.actual].some(n=>n && (containsTerm(term,n.number,n.expression,n.text,n.label) ||
      (relation && n.endpoints.some(p=>containsTerm(term,p.text)))));
  });
  const pageSize=10;
  const info=pageOf(visible,page,pageSize);
  const offset=(info.page-1)*pageSize;
  return <section className="teach-comparison">
    <div className="case-bar">
      <h3>{title}</h3>
      <small aria-live="polite">
        {info.total>0 && <>第 {offset+1}–{offset+info.items.length} 项 · </>}
        {info.total===rows.length ? '共 '+rows.length+' 项' : '筛选命中 '+info.total+' 项，共 '+rows.length+' 项'}
      </small>
    </div>
    {info.total ? <div className="teaching-table"><table aria-label={title}>
      <thead><tr><th scope="col">核对结果</th><th scope="col">{reference}</th><th scope="col">{subjectLabel}</th><th scope="col">原文</th></tr></thead>
      <tbody>{info.items.map((r,i)=>{
        const number=(r.expected||r.actual).number;
        const differences=relation?[]:boundaryDifferences(r,sameSource);
        const labelNote=labelDifference(r.expected?.label,r.actual?.label,guide);
        const note=(r.expected?.id && reasons?.[r.expected.id]) || '';
        const expectedHint=[r.hint,note && '教学解析：'+note].filter(Boolean).join(' · ');
        return <tr key={i}>
          <th scope="row"><span className={'teaching-status '+r.status}>{statusName[r.status]}</span></th>
          <td data-label={reference}><AnswerCell node={r.expected} relation={relation} guide={guide} term={term}
            differences={differences.filter(d=>d.side==='expected')} hint={expectedHint}/></td>
          <td data-label={subjectLabel}><AnswerCell node={r.actual} relation={relation} guide={guide} term={term}
            differences={differences.filter(d=>d.side==='actual')} hint={r.expected?labelNote:r.hint}/></td>
          <td><button className="teach-link" aria-label={'定位'+(r.expected?'标准':'提交')+' '+number}
            onClick={()=>onLocate({row:r,relation,reason:note})}>{relation?'定位端点':'定位原文'}</button></td>
        </tr>;
      })}</tbody>
    </table></div> : <p className="teach-empty">{rows.length?'没有符合筛选条件的条目。':reference+'和本次提交均无此类条目。'}</p>}
    <Pages name={title} info={info} onPage={setPage}/>
  </section>;
}

export default function TeachingFeedback({feedback,text,answerText,guide,expectedGraph,actualGraph,reasons,subjectLabel='我的提交'}) {
  const {elements,relations}=feedback.summary;
  return <section className="panel case-box teach-feedback">
    <h2>逐项反馈</h2>
    <div className="teach-summary">
      <div><span>边界一致</span><strong>{elements.boundaryCorrect} <small>/ {elements.expected} 个</small></strong>
        <small>提交 {elements.actual} 个要素</small></div>
      <div><span>边界和标签均正确</span><strong>{elements.labelCorrect} <small>/ {elements.expected} 个</small></strong>
        <small>漏标 {elements.missing} 个 · 多标 {elements.extra} 个</small></div>
      <div><span>关系正确</span><strong>{relations.correct} <small>/ {relations.expected} 条</small></strong>
        <small>漏标 {relations.missing} 条 · 多标 {relations.extra} 条</small></div>
    </div>
    <p className="case-hint">教师标准含 {elements.expected} 个要素、{relations.expected} 条关系。{subjectLabel}含 {elements.actual} 个要素、{relations.actual} 条关系。两侧按各自的原文顺序编号。</p>
    <FeedbackComparison feedback={feedback} guide={guide} text={text} answerText={answerText}
      expectedGraph={expectedGraph} actualGraph={actualGraph} reasons={reasons} subjectLabel={subjectLabel}/>
  </section>;
}

export function FeedbackComparison({feedback,text,answerText=text,guide,reference='教师标准',expectedGraph,actualGraph,reasons,subjectLabel='我的提交'}) {
  const [filter,setFilter]=useState(''),[term,setTerm]=useState(''),[located,setLocated]=useState(null);
  const relations=useMemo(()=>feedback.relations.map(row=>({...row,
    expected:withEndpoints(row.expected,feedback.elements,'expected',guide),
    actual:withEndpoints(row.actual,feedback.elements,'actual',guide)
  })),[feedback.relations,feedback.elements,guide]);
  const all=[...feedback.elements,...feedback.relations];
  const key=JSON.stringify([filter,term]);
  const shared={filter,term,onLocate:setLocated,reference,subjectLabel,guide,reasons,sameSource:text===answerText};
  return <>
    {(actualGraph || expectedGraph) && <section className="feedback-diagrams">
      <h3>论证图对照<small>（{subjectLabel} vs {reference}）</small></h3>
      <div className="feedback-graph-grid">
        <DiagramSide name={subjectLabel} graph={actualGraph} guide={guide}/>
        <DiagramSide name={reference} graph={expectedGraph} guide={guide}/>
      </div>
    </section>}
    <div className="teach-controls">
      <div className="teach-switch">
        <button aria-pressed={!filter} onClick={()=>setFilter('')}>全部条目 <span>{all.length}</span></button>
        <button aria-pressed={filter==='differences'} onClick={()=>setFilter('differences')}>只看差异 <span>{all.filter(r=>r.status!=='correct').length}</span></button>
      </div>
      <div className="case-actions">
        <input type="search" value={term} onChange={e=>setTerm(e.target.value)} aria-label="搜索反馈" placeholder="搜索原文、标签或公式"/>
        <select aria-label="核对结果" value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">全部结果</option><option value="differences">所有差异</option>
          {Object.entries(statusName).map(([k,v])=><option key={k} value={k}>{v}（{all.filter(r=>r.status===k).length}）</option>)}
        </select>
      </div>
    </div>
    <Comparison key={'elements'+key} title="要素逐项对照" rows={feedback.elements} {...shared}/>
    <Comparison key={'relations'+key} title="关系逐项对照" rows={relations} {...shared} relation/>
    {located && <Location {...located} text={text} answerText={answerText}
      guide={guide} reference={reference} subjectLabel={subjectLabel} onClose={()=>setLocated(null)}/>}
  </>;
}

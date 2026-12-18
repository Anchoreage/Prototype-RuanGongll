import React,{useEffect,useRef,useState} from 'react';
import {Drawer,Pages} from './TeachingUI';
import {containsTerm,feedbackLocations,pageOf} from './teachingProgress';

const statusName={correct:'正确',label:'标签差异',boundary:'边界差异',missing:'漏标',extra:'多标'};
const sideNames={expected:'教师标准',actual:'我的提交'};

function Context({node,text}) {
  const area=useRef(null),mark=useRef(null);
  // The parent dialog must already be open before measuring the text.
  useEffect(()=>{
    const pane=area.current,selected=mark.current;
    const offset=selected.getBoundingClientRect().top-pane.getBoundingClientRect().top;
    const line=parseFloat(getComputedStyle(pane).lineHeight);
    const top=pane.scrollTop+offset-Math.max(12,(pane.clientHeight-selected.offsetHeight)/2);
    pane.scrollTop=Math.round(top/line)*line;
  },[node]);
  return <div>
    <p><b>{node.number} · {node.label}</b>　<small>字符区间 [{node.start}, {node.end})</small></p>
    <p ref={area} className="teach-source" tabIndex={0}>{text.slice(0,node.start)}<mark ref={mark}>{text.slice(node.start,node.end)}</mark>{text.slice(node.end)}</p>
  </div>;
}

function Location({row,relation,elements,text,answerText,onClose}) {
  const [selected,setSelected]=useState({});
  return <Drawer title={relation?'关系端点定位':'要素原文定位'} onClose={onClose}>
    <p className={'teaching-status '+row.status}>{statusName[row.status]}</p>
    {Object.entries(sideNames).map(([side,name])=>{
      const node=row[side],positions=feedbackLocations(node,relation,elements,side);
      return <section className="case-detail" key={side}>
        <h3>{name}</h3>
        {!node ? <p className="case-hint">此侧没有对应条目。</p> : <>
          {relation && <>
            <code>{node.expression}</code>
            <div className="teach-switch" role="group" aria-label={name+'关系端点'}>
              {positions.map((item,i)=><button key={item.number} aria-pressed={i===(selected[side]||0)}
                onClick={()=>setSelected({...selected,[side]:i})}>{item.number}</button>)}
            </div>
          </>}
          {!!positions.length && <Context node={positions[selected[side]||0]} text={side==='actual'?answerText:text}/>}
        </>}
      </section>;
    })}
  </Drawer>;
}

function AnswerCell({node,relation}) {
  if(!node)return <span className="case-hint">—</span>;
  if(relation)return <><b>{node.number}</b>　<code>{node.expression}</code></>;
  return <><b>{node.number} · {node.label}</b>　<small>[{node.start}, {node.end})</small><p>{node.text}</p></>;
}

function Comparison({title,rows,relation=false,filter,term,onLocate}) {
  const [page,setPage]=useState(1);
  const visible=rows.filter(r=>{
    if(filter==='differences' ? r.status==='correct' : (filter && r.status!==filter))return false;
    return [r.expected,r.actual].some(n=>n && containsTerm(term,n.number,n.expression,n.text,n.label));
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
      <thead><tr><th scope="col">核对结果</th><th scope="col">教师标准</th><th scope="col">我的提交</th><th scope="col">原文</th></tr></thead>
      <tbody>{info.items.map((r,i)=>{
        const number=(r.expected||r.actual).number;
        return <tr key={i}>
          <th scope="row"><span className={'teaching-status '+r.status}>{statusName[r.status]}</span></th>
          <td data-label="教师标准"><AnswerCell node={r.expected} relation={relation}/></td>
          <td data-label="我的提交"><AnswerCell node={r.actual} relation={relation}/></td>
          <td><button className="teach-link" aria-label={'定位'+(r.expected?'标准':'提交')+' '+number}
            onClick={()=>onLocate({row:r,relation})}>{relation?'定位端点':'定位原文'}</button></td>
        </tr>;
      })}</tbody>
    </table></div> : <p className="teach-empty">{rows.length?'没有符合筛选条件的条目。':'教师标准和本次提交均无此类条目。'}</p>}
    <Pages name={title} info={info} onPage={setPage}/>
  </section>;
}

export default function TeachingFeedback({feedback,text,answerText}) {
  const {elements,relations}=feedback.summary;
  const [filter,setFilter]=useState(''),[term,setTerm]=useState(''),[located,setLocated]=useState(null);
  const all=[...feedback.elements,...feedback.relations];
  const key=JSON.stringify([filter,term]);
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
    <p className="case-hint">教师标准含 {elements.expected} 个要素、{relations.expected} 条关系。你提交了 {elements.actual} 个要素、{relations.actual} 条关系。两侧按各自的原文顺序编号。</p>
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
    <Comparison key={'elements'+key} title="要素逐项对照" rows={feedback.elements} filter={filter} term={term} onLocate={setLocated}/>
    <Comparison key={'relations'+key} title="关系逐项对照" rows={feedback.relations} filter={filter} term={term} onLocate={setLocated} relation/>
    {located && <Location {...located} elements={feedback.elements} text={text} answerText={answerText} onClose={()=>setLocated(null)}/>}
  </section>;
}

import React from 'react';

const statusName={correct:'正确',label:'标签差异',boundary:'边界差异',missing:'漏标',extra:'多标'};
function AnswerCell({node,relation}) {
  if(!node)return <span className="case-hint">—</span>;
  if(relation)return <><b>{node.number}</b>　<code>{node.expression}</code></>;
  return <><b>{node.number} · {node.label}</b>　<small>[{node.start}, {node.end})</small><p>{node.text}</p></>;
}

function Comparison({title,rows,relation=false}) {
  return <section><h3>{title}</h3>
    {rows.length ? <div className="teaching-table"><table>
      <thead><tr><th scope="col">核对结果</th><th scope="col">教师标准</th><th scope="col">我的提交</th></tr></thead>
      <tbody>{rows.map((r,i)=><tr key={i}><th scope="row"><span className={'teaching-status '+r.status}>{statusName[r.status]}</span></th>
        <td><AnswerCell node={r.expected} relation={relation}/></td><td><AnswerCell node={r.actual} relation={relation}/></td></tr>)}</tbody>
    </table></div> : <p className="case-hint">教师标准和本次提交均无此类条目。</p>}
  </section>;
}

export default function TeachingFeedback({feedback}) {
  const {elements,relations}=feedback.summary;
  return <section className="panel case-box">
    <h2>逐项反馈</h2>
    <div className="case-columns">
      <div className="case-subpanel"><h3>要素核对</h3><p>教师标准 {elements.expected} 个，提交 {elements.actual} 个。边界一致 {elements.boundaryCorrect} 个，边界和标签均正确 {elements.labelCorrect} 个。</p><p>漏标 {elements.missing} 个，多标 {elements.extra} 个。</p></div>
      <div className="case-subpanel"><h3>关系核对</h3><p>教师标准 {relations.expected} 条，提交 {relations.actual} 条。关系正确 {relations.correct} 条。</p><p>漏标 {relations.missing} 条，多标 {relations.extra} 条。</p></div>
    </div>
    <Comparison title="要素逐项对照" rows={feedback.elements}/>
    <Comparison title="关系逐项对照" rows={feedback.relations} relation/>
  </section>;
}

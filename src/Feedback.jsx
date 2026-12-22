import React from 'react';
import {feedback} from './data';
import Icon from './Icon';

function relationHint(expression){
  if(expression.includes('M('))return '区分事实、法律关系与一般规范，保留组合 → 匹配 → 支持的嵌套层级。';
  if(expression.startsWith('J'))return '组合成员需共同成立，核对各成员编号。';
  if(expression.startsWith('A'))return '箭头从反对者指向被反对的判断。';
  return '核对支持者和被支持者，箭头从理由指向结论。';
}

export default function Feedback({state,onWork,onRestart,onTeaching,onRecords}){
  const heading=<div className="page-heading feedback-heading">
    <div><h1>学习反馈</h1>
      <p>{onTeaching?'本机练习与课程示例对照。已交作业按教师发布的标准核对。':'这里展示本机独立练习的结果。'}</p>
    </div>
    <div className="case-actions">
      <button className="button" aria-haspopup="dialog" onClick={onRecords}>{onTeaching?'本机练习记录':'练习记录'}</button>
      {onTeaching&&<button className="button" onClick={onTeaching}>查看教学作业反馈<Icon name="arrow"/></button>}
      {state.submitted&&<button className="button primary" onClick={onRestart}>重新独立练习<Icon name="arrow"/></button>}
    </div>
  </div>;
  if(!state.submitted)return <>
    {heading}
    <div className="empty page-empty">
      <Icon name="chart" size={42}/>
      <h2>{onTeaching?'当前本机练习还没有提交':'完成练习后，查看你的学习反馈'}</h2>
      <p>提交练习后，这里会展示命题边界、标签和关系结构的具体差异与解释。</p>
      <button className="button primary" onClick={onWork}>返回标注工作台<Icon name="arrow"/></button>
    </div>
  </>;

  const f=feedback(state);
  return <>
    {heading}
    <div className="feedback-summary">
      <div><span>命题完全一致</span><strong>{f.propCorrect}<small> / {f.expected.length}</small></strong>
        <p>边界与标签均一致</p><p>额外命题 {f.extras} 个</p></div>
      <div><span>关系结构一致</span><strong>{f.relCorrect}<small> / {f.expectedR.length}</small></strong>
        <p>包含方向与嵌套</p><p>额外关系 {f.extraR} 个</p></div>
      <div><span>本次用时</span><strong>{Math.floor(state.elapsedSeconds/60)}<small> 分 {state.elapsedSeconds%60} 秒</small></strong>
        <p>{state.mode==='guided'?'示例演练包含预置命题，不作为独立成绩':'独立练习'} · 指南 {state.guide.version}</p></div>
    </div>
    <section className="panel feedback-table">
      <div className="panel-heading"><h2>命题差异与解释</h2>
        <button className="text-button" onClick={onWork}>回看原始标注<Icon name="arrow"/></button>
      </div>
      <div className="table-scroll"><table>
        <thead><tr><th>命题</th><th>原文与学习提示</th><th>你的标签</th><th>标准标签</th><th>对照结果</th></tr></thead>
        <tbody>{[...f.expected,...(f.extraProps||[])].map(x=>{
          const badgeClass=x.status==='正确'?'result-ok':x.status==='缺少要素'||x.status==='额外要素'?'result-missing':'result-diff';
          return <tr key={x.id}>
            <td>{x.id}</td>
            <td><p>{x.text}</p><small>{x.hint}</small></td>
            <td data-label="你的标签">{x.actual}</td>
            <td data-label="标准标签">{x.expected}</td>
            <td><span className={badgeClass}>{x.status}</span></td>
          </tr>;
        })}</tbody>
      </table></div>
    </section>
    <section className="panel relation-feedback"><h2>关系结构对照</h2>
      {f.expectedR.map(r=><div key={r.id}>
        <span className={r.correct?'result-ok':'result-missing'}>{r.correct?'一致':'缺少或不同'}</span>
        <code>{r.expected}</code><p>{relationHint(r.expected)}</p>
      </div>)}
      {(f.extraRels||[]).map(r=><div key={r.id}>
        <span className="result-extra">额外关系</span>
        <code>{r.actual}</code><p>该关系未出现在课程参考结构中，请核对端点编号、方向与嵌套层级。</p>
      </div>)}
    </section>
    <p className="muted">此对照衡量与教学标注框架的一致程度。学习成效需结合独立前后测的正确率、关系完整率及用时验证。</p>
  </>;
}

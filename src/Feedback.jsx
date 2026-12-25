import React from 'react';
import {caseForAttempt,feedback} from './data';
import {FeedbackComparison} from './TeachingFeedback';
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
      <p>提交练习后，这里会展示要素边界、标签和关系结构的具体差异与解释。</p>
      <button className="button primary" onClick={onWork}>返回标注工作台<Icon name="arrow"/></button>
    </div>
  </>;

  const f=feedback(state);
  const {text,props:expected,rels:expectedR}=caseForAttempt(state);
  const relations=f.relations.map(row=>({...row,hint:row.expected?relationHint(row.expected.expression):
    '该关系未出现在课程参考结构中，请核对端点、方向与嵌套层级。'}));
  return <>
    {heading}
    <div className="feedback-summary">
      <div><span>要素完全一致</span><strong>{f.propCorrect}<small> / {f.expected.length}</small></strong>
        <p>边界与标签均一致</p><p>多标要素 {f.extras} 个</p></div>
      <div><span>关系结构一致</span><strong>{f.relCorrect}<small> / {f.expectedR.length}</small></strong>
        <p>包含方向与嵌套</p><p>多标关系 {f.extraR} 个</p></div>
      <div><span>本次用时</span><strong>{Math.floor(state.elapsedSeconds/60)}<small> 分 {state.elapsedSeconds%60} 秒</small></strong>
        <p>{state.mode==='guided'?'示例演练包含预置命题，不作为独立成绩':'独立练习'} · 指南 {state.guide.version}</p></div>
    </div>
    <div className="case-ui teaching-space practice-feedback">
      <section className="panel case-box teach-feedback">
        <div className="case-bar">
          <h2>逐项反馈</h2>
          <button className="text-button" onClick={onWork}>回看原始标注<Icon name="arrow"/></button>
        </div>
        <p className="case-hint">要素按完整标签和选区计分。两侧各自编号，关系按原文位置、方向和嵌套结构核对。</p>
        <FeedbackComparison feedback={{elements:f.elements,relations}} guide={state.guide}
          text={text} reference="课程参考" expectedGraph={{props:expected,rels:expectedR}} actualGraph={state}/>
      </section>
    </div>
    <p className="muted">此对照衡量与教学标注框架的一致程度。学习成效需结合独立前后测的正确率、关系完整率及用时验证。</p>
  </>;
}

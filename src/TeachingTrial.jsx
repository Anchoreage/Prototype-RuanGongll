import React,{useState} from 'react';
import {AttemptEditor,AnswerSteps} from './Assignment';
import TeachingFeedback from './TeachingFeedback';
import {CopyNotice} from './TemporaryText';
import {startRehearsal,saveRehearsal} from './rehearsal';
import {feedbackReasons} from './teachingReasons';

export default function TeachingTrial({material,onBack}){
  const [record,setRecord]=useState(()=>startRehearsal(material));
  const {standard,attempt}=record;
  const submitted=attempt.status==='submitted';
  function save(input){
    const next=saveRehearsal(record,input,material.final);
    if(next)setRecord(next);
    return next;
  }
  return <div className="case-detail assignment teaching-trial" data-draft={!submitted||undefined}>
    {submitted ? <>
      <section className="panel case-box teach-detail-title">
        <button className="button" onClick={onBack}>退出试做</button>
        <div className="case-bar"><h1>{standard.title}</h1><span className="stage-tag active">学生视角 · 本次试做</span></div>
        {standard.instructions && <details className="assignment-instructions"><summary>作业说明</summary><p>{standard.instructions}</p></details>}
        <button className="button" onClick={()=>setRecord(startRehearsal(material))}>重新试做</button>
      </section>
      <CopyNotice standard={standard} attempt={attempt}/>
      <AnswerSteps step="feedback"/>
      <TeachingFeedback guide={standard.guide} feedback={attempt.feedback} text={standard.text} answerText={attempt.text||standard.text}
        expectedGraph={material.final} actualGraph={attempt}
        reasons={feedbackReasons(material,attempt.feedback)}/>
    </> : <AttemptEditor record={record} busy={false} save={save} rehearsal onBack={onBack} backLabel="退出试做"/>}
  </div>;
}

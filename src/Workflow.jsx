import React,{useState} from 'react';
import {FLOW_STAGES,REVIEW_CHECKS,freshAttempt,emptyReviewChecks,reviewComplete} from './data';
import GuideLearning from './GuideLearning';
import Icon from './Icon';

export default function Workflow({workspace,onSubmit,resetSelection,notify}){
 const {state,change,replace}=workspace;
 const [understood,setUnderstood]=useState(false);
 const stage=state.stage;
 const current=FLOW_STAGES.findIndex(x=>x.code===stage);

 function beginTrial(){
  if(!understood)return;
  replace({...freshAttempt(false,state.guide,state.caseKey||'legacy'),mode:'trial',stage:'trial',trainingConfirmedAt:new Date().toISOString()});
  resetSelection();
  notify('试标结果单独保存，不计入正式标注。');
 }
 function beginAnnotation(){
  if(!state.props.length){notify('请至少完成一个试标命题，再开始正式标注。');return;}
  const trialResult={props:state.props,rels:state.rels,guideVersion:state.guide.version,startedAt:state.startedAt,completedAt:new Date().toISOString()};
  replace({...freshAttempt(false,state.guide,state.caseKey||'legacy'),stage:'annotation',trainingConfirmedAt:state.trainingConfirmedAt,trialResult});
  resetSelection();
  notify('已保留试标结果，请从空白稿开始正式标注。');
 }
 function beginRevision(){
  if(!state.props.length){notify('请至少创建一个命题，再进入复核修订。');return;}
  change(s=>({...s,stage:'revision',reviewChecks:emptyReviewChecks()}));
  notify('修改命题或关系后，需重新确认复核项。');
 }

 return <>
  <section className="practice-progress" aria-label="当前阶段">
   <ol className="workflow-steps" aria-label="四阶段标注流程">
    {FLOW_STAGES.map((s,i)=>{
     const complete=i<current||state.submitted;
     return <li key={s.code} title={s.task} className={complete?'complete':''} aria-current={stage===s.code?'step':undefined}>
      <b>{complete?<Icon name="check" size={15}/>:i+1}</b><span>{s.name}</span>
     </li>;
    })}
   </ol>
   {state.submitted?<h2>复核完成 · 已提交</h2>:<>
    {stage==='training'&&<>
     <label className="stage-confirm"><input type="checkbox" checked={understood} onChange={e=>setUnderstood(e.target.checked)}/>我已阅读并理解当前指南 {state.guide.version}</label>
     <button className="button primary" disabled={!understood} onClick={beginTrial}>开始试标<Icon name="arrow"/></button>
    </>}
    {stage==='trial'&&<>
     <p>{state.props.length?'试标结果将单独保留':'至少标注一个要素后可继续'}</p>
     <button className="button primary" disabled={!state.props.length} onClick={beginAnnotation}>完成试标，开始正式标注<Icon name="arrow"/></button>
    </>}
    {stage==='annotation'&&<>
     <p>{state.trialResult?`已保留试标：${state.trialResult.props.length} 个命题、${state.trialResult.rels.length} 个关系`:'请独立完成命题与关系标注'}</p>
     <button className="button primary" disabled={!state.props.length} onClick={beginRevision}>进入复核修订<Icon name="arrow"/></button>
    </>}
    {stage==='revision'&&<>
     <p>修改标注后需重新确认</p>
     <button className="button primary" disabled={!reviewComplete(state)} onClick={onSubmit}><Icon name="send"/>提交练习</button>
    </>}
   </>}
   {stage==='revision'&&!state.submitted&&<div className="review-checks">
    {REVIEW_CHECKS.map(check=><label key={check.code}>
     <input type="checkbox" checked={state.reviewChecks?.[check.code]===true} onChange={e=>{
      const checked=e.target.checked;
      change(s=>({...s,reviewChecks:{...s.reviewChecks,[check.code]:checked}}));
     }}/>
     <strong>{check.name}</strong><span>{check.description}</span>
    </label>)}
   </div>}
  </section>
  {stage==='training'&&<GuideLearning guide={state.guide}/>}
 </>;
}

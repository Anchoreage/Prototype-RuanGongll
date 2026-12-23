import React from 'react';
import {FLOW_STAGES,REVIEW_CHECKS,emptyReviewChecks,practiceReview} from './data';
import Icon from './Icon';

export default function Workflow({workspace,onSubmit,notify}){
 const {state,change}=workspace;
 const stage=state.stage;
 const current=FLOW_STAGES.findIndex(x=>x.code===stage);
 const review=practiceReview(state);

 function switchStage(next){
  if(next==='revision'&&!review.canReview)return;
  change(s=>({...s,stage:next,reviewChecks:emptyReviewChecks(),reviewConfirmedAt:null}));
  if(next==='revision')notify('修改要素或关系后，需重新确认复核项。');
 }

 return <section className="practice-progress" aria-label="当前阶段">
   <ol className="workflow-steps" aria-label="自主练习流程">
    {FLOW_STAGES.map((s,i)=>{
     const complete=i<current||state.submitted;
     return <li key={s.code} title={s.task} className={complete?'complete':''} aria-current={stage===s.code?'step':undefined}>
      <b>{complete?<Icon name="check" size={15}/>:i+1}</b><span>{s.name}</span>
     </li>;
    })}
   </ol>
   {state.submitted?<h2>复核完成 · 已提交</h2>:<>
    {(!state.props.length || state.props.some(p=>!p.label)) && <p>{review.issue}</p>}
    {stage==='annotation'?
     <button className="button primary" disabled={!review.canReview} onClick={()=>switchStage('revision')}>进入复核修订<Icon name="arrow"/></button>
    :<>
     <button className="button" onClick={()=>switchStage('annotation')}>返回标注</button>
     <button className="button primary" title={review.reason} disabled={!review.canSubmit} onClick={onSubmit}><Icon name="send"/>提交练习</button>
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
  </section>;
}

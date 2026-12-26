import React from 'react';
import {REVIEW_CHECKS,practiceReview} from './data';

export function ReviewButton({state,open,onEnter,onReturn,onFeedback}){
  if(state.submitted)return <button className="aw-primary" aria-label="返回学习反馈" onClick={onFeedback}>反馈</button>;
  const resume=state.stage==='revision';
  return open?<button className="aw-return" aria-label="返回标注" onClick={onReturn}>返回<span>标注</span></button>:
    <button className="aw-primary" aria-label={resume?'继续复核修订':'进入复核修订'}
      onClick={onEnter}>复核<span>{resume?'修订':'练习'}</span></button>;
}

// This stays in view across all three tools. Only the final submission
// confirmation is modal, so the evidence being checked stays accessible.
export default function Workflow({workspace,busy,onSubmit}){
  const {state,updateReview}=workspace;
  const {issue,reason,canSubmit}=practiceReview(state);
  return <section className="aw-review" aria-label="复核修订">
    <header>
      <h2>复核修订</h2>
      <button type="button" className="aw-primary" disabled={!!busy || !canSubmit}
        title={busy||reason||undefined} onClick={onSubmit}>提交练习</button>
    </header>
    <div className="review-checks aw-checks">
      {REVIEW_CHECKS.map(({code,name,description})=><label key={code} title={description}>
        <input type="checkbox" checked={state.reviewChecks?.[code]===true} disabled={!!issue || !!busy}
          aria-label={name} aria-description={description}
          onChange={e=>updateReview({reviewChecks:{...state.reviewChecks,[code]:e.target.checked}})}/>
        <strong>{name}</strong>
      </label>)}
    </div>
    {issue && <span className="aw-review-issue">{issue}</span>}
  </section>;
}

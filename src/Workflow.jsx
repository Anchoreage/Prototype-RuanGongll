import React,{useState} from 'react';
import {REVIEW_CHECKS,practiceReview} from './data';
import Dialog from './Dialog';

export default function Workflow({workspace,onSubmit,onFeedback,ready,onIssue}){
  const {state,change}=workspace;
  const [open,setOpen]=useState(false);
  if(state.submitted)return <button className="aw-primary" aria-label="返回学习反馈" onClick={onFeedback}>反馈</button>;
  const reviewing=state.stage==='revision';
  const review=open && practiceReview(state);
  function begin(){
    if(!ready())return;
    const {issue}=practiceReview(state);
    if(issue){onIssue(issue);return;}
    if(!reviewing)change(s=>({...s,stage:'revision'}));
    setOpen(true);
  }
  function back(){
    setOpen(false);
    change(s=>({...s,stage:'annotation'}));
  }
  return <>
    <button className="aw-primary" aria-label={reviewing?'继续复核修订':'进入复核修订'} aria-haspopup="dialog"
      onClick={begin}>复核<span>{reviewing?'修订':'练习'}</span></button>
    {open && reviewing && <Dialog title="复核修订" onClose={()=>setOpen(false)}>
      <div className="review-checks aw-checks">
        {REVIEW_CHECKS.map(check=><label key={check.code}>
          <input type="checkbox" checked={state.reviewChecks?.[check.code]===true}
            onChange={e=>{
              const checked=e.target.checked;
              change(s=>({...s,reviewChecks:{...s.reviewChecks,[check.code]:checked}}));
            }}/>
          <div><strong>{check.name}</strong><span>{check.description}</span></div>
        </label>)}
      </div>
      <div className="dialog-actions">
        <button className="button" onClick={back}>返回标注</button>
        <button className="button primary" title={review.reason} disabled={!review.canSubmit}
          onClick={()=>{setOpen(false);onSubmit();}}>提交练习</button>
      </div>
    </Dialog>}
  </>;
}

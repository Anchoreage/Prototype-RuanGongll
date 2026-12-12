import {fail,string} from './cases.js';
import {compareTeachingAnswer} from './teachingFeedback.js';
import {composeRuns,initialRuns,replacement,replayEdits,transferSpans} from '../src/textEdits.js';

export function workingCopy(original,attempt,input) {
  const before=attempt.text ?? original;
  const text=input.text===undefined ? before : input.text;
  string(text,'作业临时文本',1_000_000);
  if (text.includes('\r') && text!==original) fail(400,'请将临时文本的换行统一为 LF');
  const edits=input.textEdits===undefined ? [replacement(before,text)] : input.textEdits;
  const runs=replayEdits(before,text,edits);
  if (!runs) fail(400,'临时文本修改与已保存的草稿不一致，请重新核对。');
  if (text===original) return {};
  const previous=attempt.textRuns ?? initialRuns(original);
  return {text,textRuns:text===before ? previous : composeRuns(runs,previous)};
}

export function compareWorkingCopy(standard,answer,copy) {
  if (!copy.text) return compareTeachingAnswer(standard.text,standard.final,answer,standard.guide);
  const positions=transferSpans(answer.props,copy.textRuns);
  const display=new Map();
  let cursor=0;
  const projected=answer.props.map((p,i)=>{
    const mapped=positions[i];
    display.set(p.id,{start:p.start,end:p.end,text:copy.text.slice(p.start,p.end),
      originalRange:mapped ? {start:mapped.start,end:mapped.end} : null});
    if (mapped) {cursor=mapped.end;return mapped;}
    // Internal comparison only. An empty interval cannot match or overlap a
    // teacher span, even as a nested endpoint. Preserve the student's order.
    return {...p,start:cursor,end:cursor};
  });
  const feedback=compareTeachingAnswer(standard.text,standard.final,{...answer,props:projected},standard.guide);
  for (const row of feedback.elements) if (row.actual) Object.assign(row.actual,display.get(row.actual.id));
  return feedback;
}

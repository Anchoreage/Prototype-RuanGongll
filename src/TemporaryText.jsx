import React,{useMemo,useState} from 'react';
import {composeRuns,editsForCopy,initialRuns,inverseRuns,replacement,replayEdits,transferVersion} from './textEdits';

export function TextEditor({standard,attempt,version,restore,cancel,save}) {
  const before=attempt.text ?? standard.text;
  const [draft,setDraft]=useState(()=>restore ? {text:standard.text,runs:inverseRuns(attempt.textRuns)}
    : {text:before,runs:initialRuns(before)});
  const [approved,setApproved]=useState(false);
  function change(event) {
    const {value:text,selectionEnd}=event.target;
    const op=replacement(draft.text,text,selectionEnd);
    const runs=composeRuns(replayEdits(draft.text,text,[op]),draft.runs);
    setDraft({text,runs});setApproved(false);
  }
  const runs=useMemo(()=>{
    if (draft.text===before) return initialRuns(before);
    if (draft.text===standard.text && attempt.textRuns) return inverseRuns(attempt.textRuns);
    return draft.runs;
  },[draft,before,attempt,standard]);
  const next=useMemo(()=>transferVersion(version,runs),[version,runs]);
  const removed=version.props.length-next.props.length;
  function apply() {
    save({...next,phase:'cut',submit:false,text:draft.text,textEdits:editsForCopy(before,draft.text,runs)});
  }
  return <div className="case-subpanel">
    <h3>{restore?'恢复题面原文':'编辑临时文本'}</h3>
    <p>修改仅保存在你的答卷中。未改动的片段会随文字移动。新增或改写的片段可以标注，提交时不计为正确项。</p>
    <label>临时文本<textarea className="case-source" aria-label="临时文本" rows={10} readOnly={restore}
      maxLength={1000000} value={draft.text} onChange={change}/></label>
    {!draft.text.trim() && <p role="alert" className="case-error">请保留至少一个非空白字符。</p>}
    {removed>0 && <>
      <p className="case-warning" role="alert">修改涉及 {removed} 个已切割片段和 {version.rels.length-next.rels.length} 条关联关系。保存后将移除这些标注，保留其余 {next.props.length} 个片段。</p>
      <label className="teaching-confirm"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>确认移除受影响的标注</label>
    </>}
    <div className="case-actions">
      <button className="button primary" disabled={draft.text===before || !draft.text.trim() || (removed>0 && !approved)}
        onClick={apply}>{restore?'确认恢复并保存':'应用修改并保存'}</button>
      <button className="button" onClick={cancel}>取消编辑</button>
    </div>
  </div>;
}

export function CopyNotice({standard,attempt}) {
  if (!attempt.text) return null;
  const changed=attempt.feedback?.elements.filter(r=>r.actual?.originalRange===null).map(r=>r.actual.number) || [];
  return <div className="case-subpanel">
    <h3>我的临时文本</h3>
    {attempt.feedback ? <>
      <p>教师标准与我的提交分别使用各自的字符位置。系统按编辑记录对齐未改动的片段。</p>
      {changed.length>0 && <p className="case-warning">无法按原文比对的片段有 {changed.join('、')}。这些片段和依赖它们的关系在下表中列为多标，不计为正确项。</p>}
      <details><summary>查看提交的临时文本</summary><p className="case-original">{attempt.text}</p></details>
    </> : <p>仅你可以查看此副本。教师的题面和其他学生的作业保持不变。</p>}
    <details><summary>查看教师题面原文</summary><p className="case-original">{standard.text}</p></details>
  </div>;
}

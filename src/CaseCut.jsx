import {useEditHistory} from './useEditHistory';
import React, {useMemo, useRef, useState} from 'react';
import {useCaseChanges} from './CaseControls';
import CaseStudio,{caseRecord} from './CaseStudio';
import AnnotationEditor from './AnnotationEditor';
import {versionFromSpans} from './editSession';
import {CutOptions,StudioMenu} from './StudioToolbar';
import {authorName} from './CaseTeam';
import {canUnify} from './casePurpose';
import {cutGaps} from './textEdits';
import Dialog from './Dialog';
import {MarkedText,SpanList} from './MarkedText';

export default function CaseCut({item,user,act,busy,draftRef}) {
  const isReviewer=item.reviewerId===user.id || item.reviewerIds?.includes(user.id);
  const isAnnotator=item.annotatorIds.includes(user.id);
  const own=item.cuts?.[user.id];
  // IDs live only in this editor so a moving boundary keeps its selection.
  // Research drafts, conflict copies and decisions contain offsets only.
  const history=useEditHistory(()=>versionFromSpans(own?.spans||[]),
    busy || (item.stage==='cut'?own?.submitted||!isAnnotator:!isReviewer||!canUnify(item)));
  const {value:version}=history;
  const spans=useMemo(()=>version.props.map(({start,end})=>({start,end})),[version.props]);
  const editor=useRef(null);
  const gaps=useMemo(()=>spans.length?cutGaps(item.text,spans):[],[item.text,spans]);
  const [reason,setReason]=useState('');
  const [confirmation,setConfirmation]=useState(null);
  const cancel=()=>setConfirmation(null);
  useCaseChanges(history.dirty || !!reason);
  React.useImperativeHandle(draftRef,()=>({spans,reason}),[spans,reason]);
  const save=()=>{if(!busy)act('cuts',{spans,submit:false},history);};
  if (isAnnotator && own?.submitted && (item.stage==='cut' || (item.stage==='unify' && !isReviewer))) {
    return <section className="panel case-box">
      <h2>{item.stage==='cut'?'独立切割':'等待边界裁定'}</h2>
      {item.feedback && <p className="case-warning">裁定者反馈　{item.feedback}</p>}
      <p>{item.stage==='cut'?'你的切割已提交。待其余参与者完成后，裁定者将审查边界。':'你的切割已提交。裁定者正在审查边界，请刷新案件查看进展。'}</p>
      <MarkedText text={item.text} spans={own.spans}/>
      <details>
        <summary>查看已提交的切割片段（{own.spans.length} 段）</summary>
        <SpanList spans={own.spans} text={item.text}/>
      </details>
    </section>;
  }
  if (item.stage==='cut' && isAnnotator) return <>
    <CaseStudio {...{item,user,history,busy,save}} canSubmit={!!spans.length} submit={()=>setConfirmation('cuts')}/>
    {confirmation==='cuts' && <Dialog title="确认提交独立切割" busy={busy} onClose={cancel}>
      <p>共切割 <strong>{spans.length} 段</strong></p>
      {gaps.length?<p className="case-warning" style={{color:'var(--amber)'}}>仍有 {gaps.length} 处非空白原文未切割</p>
        :<p className="case-success">原文已全部覆盖</p>}
      <p>提交后本轮独立切割将锁定，等待裁定者审查统一边界。</p>
      <div className="dialog-actions">
        <button type="button" className="button" disabled={busy} onClick={cancel}>取消</button>
        <button type="button" className="button primary" disabled={busy} onClick={()=>{
          cancel();
          act('cuts',{spans,submit:true},history);
        }}>确认提交</button>
      </div>
    </Dialog>}
  </>;
  if (!isReviewer) return <section className="panel case-box"><h2>{item.stage==='cut'?'等待标注员提交切割':'等待边界裁定'}</h2>
    <p>全部标注员提交切割后，裁定者才能统一边界。请刷新案件查看进展。</p></section>;
  const ready=item.stage==='unify';
  const eligible=canUnify(item);
  const entries=item.annotatorIds.map((id,index)=>({id,name:authorName(index),cut:item.cuts?.[id]}));
  return <section className="panel case-box"><h2>审查切割结果</h2>
    {ready && <p>{item.agreement==null?'单稿由裁定者人工审查。':'切割一致性 '+(item.agreement*100).toFixed(1)+'%。'+
      (item.purpose==='team-pilot'?'团队试标保留各人的原始切割。可记录分歧并统一边界，继续比较要素与关系。':'任意两人一致性须超过 80% 才可统一。')}</p>}
    <div className="case-columns">{entries.map(({id,name,cut})=><div className="case-subpanel" key={id}><h3>{name}</h3>
      {cut?.submitted?<><MarkedText spans={cut.spans} text={item.text}/>{ready&&eligible && <button disabled={busy} className="button" onClick={()=>{if(editor.current.ready())history.change(versionFromSpans(cut.spans));}}>采用{name} 的切割</button>}</>:<p>等待提交。</p>}
    </div>)}</div>
    {ready && <><label>边界审查意见<textarea aria-label="边界审查意见" rows="2" maxLength={5000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="记录分歧、遗漏或需要重切的位置"/></label>
      {eligible && <AnnotationEditor ref={editor} title={item.title} text={item.text} guide={item.guide}
        actorId={user.id} recordId={caseRecord(item)} scope="cut" stageTitle="统一边界"
        version={version} disabled={busy} onChange={history.change} undo={history.undo} redo={history.redo}
        status={gaps.length?gaps.length+' 处原文未切割':null}
        options={pending=><StudioMenu label="边界选项">
          <CutOptions editor={editor} text={item.text} props={version.props} pending={pending}/>
        </StudioMenu>}/>}
      <div className="case-actions"><button disabled={busy||!reason.trim()} className="button" onClick={()=>act('return-cuts',{reason})}>退回切割并反馈</button>
      {eligible && <button disabled={busy||!spans.length||!!gaps.length} className="button primary" onClick={()=>{if(editor.current.ready())setConfirmation('unify');}}>确认统一边界</button>}</div>
      {eligible && confirmation==='unify' && <Dialog title="确认统一边界" busy={busy} onClose={cancel}>
        <p>统一稿共 <strong>{spans.length} 段</strong>，确认后将用于要素标注。</p>
        <p className="case-warning" style={{maxHeight:'30vh',overflow:'auto'}}>边界审查意见　{reason.trim() || '未填写'}</p>
        <div className="dialog-actions">
          <button type="button" className="button" disabled={busy} onClick={cancel}>取消</button>
          <button type="button" className="button primary" disabled={busy} onClick={()=>{
            cancel();
            act('unify',{spans,reason});
          }}>确认统一</button>
        </div>
      </Dialog>}</>}
  </section>;
}

import React,{useRef,useState} from 'react';
import AnnotationEditor from './AnnotationEditor';
import {CutOptions,StudioMenu} from './StudioToolbar';
import {ToolIcon} from './StudioTools';
import {SourceActionsSlot,useCaseControls} from './CaseControls';
import {CorrectionFeedback} from './CorrectionFeedback';
import {STAGES} from './caseQueue';
import LectureLaunch from './LectureLaunch';
import ArgumentRoles from './ArgumentRoles.jsx';
import './caseStudio.css';

const commands={
  cut:['cut','保存切割草稿','提交独立切割'],
  elements:['elements','保存要素草稿','提交要素标注'],
  annotate:['relations','保存标注草稿','提交独立标注']
};

// An editor never persists a peer's draft or a draft from a different
// review round. Only view coordinates are stored on this device.
export function caseRecord(item){
  return ['case',item.id,item.stage,item.round,item.elementRound||1,item.annotationRound||1].join(':');
}

export default function CaseStudio({item,user,history,busy,error,save,submit,canSubmit=true}){
  const editor=useRef(null);
  const [lecture,setLecture]=useState(null);
  const controls=useCaseControls();
  const {navigation,infoLabel,progress,role,dirty,saved}=controls;
  const {title,text,guide,stage}=item;
  const {value:version,undo,redo}=history;
  const [phase,saveLabel,submitLabel]=commands[stage];
  const scope=stage==='annotate' && !item.elementDecision?'fixed':phase;
  const kind=stage==='elements'?'elements':'annotations';
  const reason=stage==='cut'?item.feedback:saved?.feedback;
  const recordId=caseRecord(item);
  const state=busy?'处理中…':dirty?'未保存':saved?'已保存':'';
  const {setMessage}=controls;
  React.useLayoutEffect(()=>{
    if(reason)setMessage('裁定者反馈 · '+reason);
  },[reason,setMessage]);
  function options(pending,focusId){
    return <StudioMenu label="案件选项">
      <div className="aw-record">
        <strong>{title}</strong>
        <span>{role} · {STAGES[stage]} {progress.round}</span>
      </div>
      {reason && (stage==='cut'?<div className="aw-record">{reason}</div>:
        <CorrectionFeedback item={item} version={version} kind={kind} reason={reason} userId={user.id}
          onLocate={location=>editor.current.locate(location)}/>)}
      <button disabled={busy} aria-keyshortcuts="Control+s Meta+s" onClick={save}><ToolIcon name="save"/>{saveLabel}</button>
      {stage==='cut' && <CutOptions {...{editor,text,pending}} props={version.props}/>}
      {stage==='annotate' && !!version.rels.length && <button onClick={()=>setLecture({focusId})}><ToolIcon name="projector"/>演示此图</button>}
      <button aria-label="案件信息" aria-haspopup="dialog" onClick={navigation.info}><ToolIcon name="book"/>{infoLabel}</button>
      <SourceActionsSlot/>
      <button onClick={navigation.refresh}><ToolIcon name="refresh"/>刷新案件</button>
      <button disabled={!navigation.next} onClick={navigation.next}><ToolIcon name="arrow"/>下一条</button>
      <button onClick={navigation.back}><ToolIcon name="back"/>返回案件列表</button>
    </StudioMenu>;
  }
  function primary(pending){
    return <button className="aw-primary" aria-label={submitLabel} disabled={busy||!canSubmit||!!pending}
      title={pending||submitLabel} aria-haspopup="dialog" onClick={submit}>提交<span>{submitLabel.slice(2)}</span></button>;
  }
  return <>
    <AnnotationEditor ref={editor} {...{scope,title,text,guide,recordId,version,undo,redo,options}}
      actorId={user.id} layoutKey={stage==='annotate'?item.id+':'+user.id+':'+(item.round||1):null}
      disabled={busy} onChange={history.change} onSave={save} renderPrimary={primary}
      stageTitle={STAGES[stage]} problem={error||controls.error}
      notice={controls.message||undefined} notify={controls.message?controls.setMessage:undefined}
      status={state && <span className={'save-state'+(dirty?' dirty':'')} role="status">{state}</span>}/>
    {lecture && <LectureLaunch lesson={{...version,title,text,guide}} focusId={lecture.focusId} showMap startOpen showTrigger={false} onLeave={()=>setLecture(null)}/>}
  </>;
}

export function ReviewStudio({item,user,history,busy,editor}){
  const {title,text,guide}=item;
  const {value:version}=history;
  const [lecture,setLecture]=useState(null);
  return <>
    <AnnotationEditor ref={editor} {...{title,text,guide,version}} scope="fixed"
      actorId={user.id} recordId={caseRecord(item)} layoutKey={item.id+':'+user.id+':'+(item.round||1)}
      disabled={busy} onChange={history.change} undo={history.undo} redo={history.redo}
      options={(_,focusId)=>!!version.rels.length && <StudioMenu label="重标选项">
        <button onClick={()=>setLecture({focusId})}><ToolIcon name="projector"/>演示此图</button>
      </StudioMenu>}/>
    {!!version.rels.length && <ArgumentRoles {...{version,guide}}/>}
    {lecture && <LectureLaunch lesson={{...version,title,text,guide}} focusId={lecture.focusId} showMap startOpen showTrigger={false} onLeave={()=>setLecture(null)}/>}
  </>;
}

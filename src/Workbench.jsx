import React,{useMemo,useState} from 'react';
import {caseForAttempt,practiceSubmission} from './data';
import {numbering,canonicalizeRelations} from './annotationRules';
import AnnotationEditor from './AnnotationEditor';
import {StudioMenu} from './StudioToolbar';
import {downloadJSON} from './downloadJSON.js';
import {PracticeTime} from './PracticeRecords';
import {Drawer} from './SharedUI';
import {GuideContents} from './GuideLibrary';
import {ToolIcon} from './StudioTools';

export default function Workbench({workspace,actorId,onGuide,onSubmit,onFeedback,onRestart,onRecords,onSave,notify,notice}){
  const {state,change,undo,redo,canUndo,canRedo,recordId}=workspace;
  const {title,text}=caseForAttempt(state);
  const {structureError,reason}=useMemo(()=>practiceSubmission(state),[state]);
  const options=<PracticeOptions {...{workspace,title,text,structureError,onGuide,onRecords,onRestart,onSave}}/>;
  function renderPrimary(pending){
    if(state.submitted)return <button className="aw-primary" aria-label="返回学习反馈" onClick={onFeedback}>反馈</button>;
    const disabled=pending || reason;
    return <button className="aw-primary" aria-label="提交并对照" disabled={!!disabled}
      title={disabled||'提交后锁定本次标注，与课程示例对照'} onClick={onSubmit}>提交<span>并对照</span></button>;
  }
  return <AnnotationEditor {...{title,text,actorId,recordId,onSave,notify,notice,options,renderPrimary}}
    guide={state.guide} version={state} locked={state.submitted} historyLabel="练习编辑历史"
    layoutKey={'practice:'+actorId+':'+state.startedAt+':formal'} onChange={next=>change(s=>({...s,...next}))}
    undo={canUndo?undo:null} redo={canRedo?redo:null} problem={workspace.storageError||structureError}
    savedMessage={workspace.savedAt?'本机已保存':'仅存当前浏览器'}/>;
}

function PracticeOptions({workspace,title,text,structureError,onGuide,onRecords,onRestart,onSave}){
  const {state,recordName,savedAt,unsaved}=workspace;
  const {props,rels,guide,submitted}=state;
  const [guideOpen,setGuideOpen]=useState(false);
  function exportResult(){
    downloadJSON({
      ...state,rels:submitted||structureError?rels:canonicalizeRelations(props,rels,guide),
      caseTitle:title,caseText:text,offsetEncoding:'UTF-16',numbering:numbering(props,rels)
    },'法律论证标注结果.json');
  }
  return <>
    <StudioMenu label="练习选项">
      <div className="aw-record"><strong>{recordName||title}</strong>
        {recordName && <span>{title}</span>}
        {savedAt && !unsaved?<span>本机已存 · <PracticeTime value={savedAt} compact/></span>:<span>仅存当前浏览器 · 按账号区分</span>}
      </div>
      <button aria-label="查看指南" onClick={()=>setGuideOpen(true)}><ToolIcon name="book"/>指南 {guide.version}</button>
      <button onClick={onRecords}><ToolIcon name="folder"/>练习记录</button>
      <button aria-label="开始新的独立练习" onClick={onRestart}><ToolIcon name="plus"/>新建练习</button>
      {!submitted && <button aria-label="保存标注草稿" aria-keyshortcuts="Control+s Meta+s" onClick={onSave}>
        <ToolIcon name="save"/>保存草稿</button>}
      <button disabled={!props.length} onClick={exportResult}><ToolIcon name="download"/>导出标注</button>
    </StudioMenu>
    {guideOpen && <Drawer title={'标注指南 · '+guide.version} onClose={()=>setGuideOpen(false)}>
      <div className="case-ui case-detail"><GuideContents guide={guide}/></div>
      <div className="case-ui case-actions teach-drawer-actions">
        <button className="button" onClick={()=>{setGuideOpen(false);onGuide();}}>打开完整指南页<ToolIcon name="arrow" size={16}/></button>
        <button className="button primary" onClick={()=>setGuideOpen(false)}>继续练习</button>
      </div>
    </Drawer>}
  </>;
}

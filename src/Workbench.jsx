import React,{useRef,useState} from 'react';
import {caseForAttempt,numbering,validateRelations} from './data';
import {canonicalizeRelations} from './annotationRules';
import {downloadJSON} from './downloadJSON.js';
import Icon from './Icon';
import {Drawer} from './SharedUI';
import Workflow from './Workflow';
import {PracticeTime} from './PracticeRecords';
import GuideLearning from './GuideLearning';
import FreeEditor from './FreeEditor';

export default function Workbench({workspace,actorId,onGuide,onSubmit,onFeedback,onRestart,onRecords,onSave,notify,notice}) {
  const {state,change,undo,redo,canUndo,canRedo}=workspace;
  const {props,rels,guide,submitted:locked}=state;
  const {title,text:caseText}=caseForAttempt(state);
  const editor=useRef(null);
  const [guideOpen,setGuideOpen]=useState(false);
  const nums=numbering(props,rels);
  const structureError=locked?null:validateRelations(props,rels,{guide});

  function restore(action,message){
    editor.current?.clear();
    action();
    notify(message);
  }
  const onUndo=!locked && canUndo?()=>restore(undo,'已撤销。'):null;
  const onRedo=!locked && canRedo?()=>restore(redo,'已重做。'):null;

  function exportResult() {
    downloadJSON({
      ...state,
      rels:locked||structureError?rels:canonicalizeRelations(props,rels,guide),
      caseTitle:title,caseText,offsetEncoding:'UTF-16',numbering:nums
    },'法律论证标注结果.json');
  }

  return <div className="practice-shell">
    <header className="practice-head">
      <div className="practice-title">
        <h1 title={workspace.recordName||title}>{workspace.recordName||title}</h1>
        {workspace.recordName && <span className="practice-case" title={title}>{title}</span>}
        {workspace.savedAt && !workspace.unsaved
          ? <span>此浏览器 · 当前账号 · 已存 <PracticeTime value={workspace.savedAt} compact/></span>
          : <span>仅存当前浏览器 · 按账号区分</span>}
      </div>
      {!locked && <div className="practice-history" role="group" aria-label="练习编辑历史">
        <button type="button" className="icon-button" aria-label="撤销" title="撤销 (Ctrl / ⌘ + Z)"
          aria-keyshortcuts="Control+z Meta+z" disabled={!onUndo} onClick={onUndo}><Icon name="undo"/></button>
        <button type="button" className="icon-button" aria-label="重做" title="重做 (Ctrl / ⌘ + Shift + Z 或 Ctrl + Y)"
          aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y" disabled={!onRedo} onClick={onRedo}><Icon name="redo"/></button>
      </div>}
      <div className="practice-actions">
        <button className="button" aria-label="查看指南" aria-haspopup="dialog" onClick={()=>setGuideOpen(true)}>
          <Icon name="book"/>指南 {guide.version}
        </button>
        <button className="button" aria-label="练习记录" aria-haspopup="dialog" onClick={onRecords}><Icon name="folder"/>记录</button>
        <button className="button" aria-label="开始新的独立练习" onClick={onRestart}>新建</button>
        <button className="button" aria-label="导出标注" disabled={!props.length} onClick={exportResult}><Icon name="download"/>导出</button>
        {locked ? <button className="button primary" onClick={onFeedback}>返回学习反馈</button> :
          <button className="button" aria-label="保存标注草稿" title="保存到当前浏览器，按账号区分 (Ctrl / ⌘ + S)"
          aria-keyshortcuts="Control+s Meta+s" onClick={onSave}><Icon name="save"/>保存草稿</button>}
      </div>
    </header>
    {structureError && <p className="error" role="alert">旧稿需复核。{structureError} 请修改关系后再提交。</p>}
    <div className="practice-stage">
      <Workflow workspace={workspace} onSubmit={editor.current?.pending?()=>notify('请先完成或取消当前关系操作。'):onSubmit} notify={notify}/>
    </div>
    <FreeEditor ref={editor} className="case-ui" title={title} text={caseText} guide={guide} props={props} rels={rels}
      actorId={actorId} recordKey={workspace.recordId} layoutKey={'practice:'+actorId+':'+state.startedAt+':formal'}
      locked={locked} reviewing={state.stage==='revision'} onUndo={onUndo} onRedo={onRedo} onSave={onSave}
      onNotify={notify} notice={notice}
      onChange={(after,msg)=>{change(s=>({...s,...after}));if(msg)notify(msg);}}
      footer={<>
        <span>{props.length} 个要素 · {rels.length} 条关系</span>
        {locked ? <span>已提交</span> : workspace.storageError ? <span>未保存，请导出备份</span> : null}
      </>}/>
    {guideOpen && <Drawer title={'标注指南 · '+guide.version} onClose={()=>setGuideOpen(false)}>
      <div className="case-ui case-detail">
        <div>
          <h3>{guide.name}</h3>
          <p className="case-hint">版本 {guide.version} · 来源 {guide.sourceName||'内置课程指南'}</p>
        </div>
        <GuideLearning guide={guide}/>
      </div>
      <div className="case-ui case-actions teach-drawer-actions">
        <button type="button" className="button" onClick={()=>{setGuideOpen(false);onGuide();}}>打开完整指南页<Icon name="arrow" size={16}/></button>
        <button type="button" className="button primary" onClick={()=>setGuideOpen(false)}>继续练习</button>
      </div>
    </Drawer>}
  </div>;
}

import React,{useEffect,useRef,useState} from 'react';
import {canonicalizeRelations} from './annotationRules';
import {downloadJSON} from './downloadJSON.js';
import {PracticeTime} from './PracticeRecords';
import {Drawer} from './SharedUI';
import {GuideContents} from './GuideLibrary';
import {ToolIcon} from './StudioTools';

const views=[['cut','cut','切割',''],['label','pen','要素','标注'],['graph','graph','关系','构建']];

function PracticeOptions({workspace,title,text,nums,structureError,onGuide,onRecords,onRestart,onSave}){
  const {state,recordName,savedAt,unsaved}=workspace;
  const {props,rels,guide,submitted}=state;
  const [open,setOpen]=useState(false);
  const [guideOpen,setGuideOpen]=useState(false);
  const button=useRef(null);
  useEffect(()=>{
    if(!open)return;
    function dismiss(e){
      if(!button.current?.parentElement.contains(e.target))setOpen(false);
    }
    document.addEventListener('pointerdown',dismiss);
    return ()=>document.removeEventListener('pointerdown',dismiss);
  },[open]);

  function exportResult(){
    downloadJSON({
      ...state,rels:submitted||structureError?rels:canonicalizeRelations(props,rels,guide),
      caseTitle:title,caseText:text,offsetEncoding:'UTF-16',numbering:nums
    },'法律论证标注结果.json');
  }
  return <>
    <div className="aw-options" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}
      onKeyDown={e=>{if(open && e.key==='Escape'){e.preventDefault();setOpen(false);button.current.focus();}}}>
      <button ref={button} title="练习选项" aria-label="练习选项" aria-expanded={open}
        onClick={()=>setOpen(!open)}><ToolIcon name="dots" size={23}/></button>
      {open && <div className="aw-popover" onClick={e=>{if(e.target.closest('button'))setOpen(false);}}>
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
      </div>}
    </div>
    {guideOpen && <Drawer title={'标注指南 · '+guide.version} onClose={()=>setGuideOpen(false)}>
      <div className="case-ui case-detail"><GuideContents guide={guide}/></div>
      <div className="case-ui case-actions teach-drawer-actions">
        <button className="button" onClick={()=>{setGuideOpen(false);onGuide();}}>打开完整指南页<ToolIcon name="arrow" size={16}/></button>
        <button className="button primary" onClick={()=>setGuideOpen(false)}>继续练习</button>
      </div>
    </Drawer>}
  </>;
}

export default function StudioToolbar({workspace,mode,onMode,compact,onToggle,onUndo,onRedo,submitBlocked,onSubmit,onFeedback,...options}){
  const toggle=compact?'显示':'隐藏';
  return <div className="aw-toolbar" role="group" aria-label="编辑工具">
    {!workspace.state.submitted && <div className="aw-history" role="group" aria-label="练习编辑历史">
      <button aria-label="撤销" title="撤销 (Ctrl / ⌘ + Z)" aria-keyshortcuts="Control+z Meta+z"
        disabled={!onUndo} onClick={onUndo}><ToolIcon name="undo"/></button>
      <button aria-label="重做" title="重做 (Ctrl / ⌘ + Shift + Z 或 Ctrl + Y)" aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y"
        disabled={!onRedo} onClick={onRedo}><ToolIcon name="redo"/></button>
    </div>}
    <div className="aw-modes" role="group" aria-label="工作视图">
      {views.map(([key,icon,name,suffix])=><button key={key} data-mode={key} aria-pressed={mode===key}
        aria-label={name+suffix} onClick={()=>onMode(key)}><ToolIcon name={icon}/>{name}<span>{suffix}</span></button>)}
    </div>
    {mode==='graph' && <button className="aw-compact" aria-label={toggle+'命题文字'} title={toggle+'命题文字'}
      aria-pressed={compact} onClick={onToggle}><ToolIcon name={compact?'paragraph':'eyeOff'}/><span>{toggle}文字</span></button>}
    <PracticeOptions workspace={workspace} {...options}/>
    {workspace.state.submitted
      ?<button className="aw-primary" aria-label="返回学习反馈" onClick={onFeedback}>反馈</button>
      :<button className="aw-primary" aria-label="提交并对照" disabled={!!submitBlocked}
        title={submitBlocked||'提交后锁定本次标注，与课程示例对照'} onClick={onSubmit}>提交<span>并对照</span></button>}
  </div>;
}

export function StudioStatus({mode,session,message,error,onInspect,zoom,setZoom}){
  const {props,rels}=session;
  const progress=mode==='label'?'已标 '+props.filter(p=>p.label).length+' / '+props.length:
    mode==='cut'?'已切 '+props.length+' 段':rels.length+' 条关系';
  return <footer className="aw-status">
    <div role={error?'alert':'status'} title={message} className="aw-message">
      <ToolIcon name={!error && message==='本机已保存'?'check':'info'} size={17}/><span>{message}</span>
      {onInspect && <button onClick={onInspect}>查看关系</button>}
    </div>
    <span className="aw-progress">{progress}</span>
    <div className="aw-zoom">
      <button aria-label="缩小" disabled={zoom<=(mode==='graph'?40:80)} onClick={()=>setZoom(zoom-10)}><ToolIcon name="minus"/></button>
      <button aria-label="恢复原始大小" onClick={()=>setZoom(100)}>{zoom}%</button>
      <button aria-label="放大" disabled={zoom>=(mode==='graph'?180:150)} onClick={()=>setZoom(zoom+10)}><ToolIcon name="plus"/></button>
    </div>
  </footer>;
}

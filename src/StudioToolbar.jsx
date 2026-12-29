import React,{useEffect,useRef,useState} from 'react';
import {cutGaps} from './textEdits';
import {ToolIcon} from './StudioTools';

const views=[['cut','cut','切割',''],['label','pen','要素','标注'],['graph','graph','关系','构建']];

export function StudioMenu({label,children}){
  const [open,setOpen]=useState(false);
  const button=useRef(null);
  useEffect(()=>{
    if(!open)return;
    function dismiss(e){
      if(!button.current?.parentElement.contains(e.target))setOpen(false);
    }
    document.addEventListener('pointerdown',dismiss);
    return ()=>document.removeEventListener('pointerdown',dismiss);
  },[open]);

  return <div className="aw-options" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}
      onKeyDown={e=>{if(open && e.key==='Escape'){e.preventDefault();setOpen(false);button.current.focus();}}}>
      <button ref={button} title={label} aria-label={label} aria-expanded={open}
        onClick={()=>setOpen(!open)}><ToolIcon name="dots" size={23}/></button>
      {open && <div className="aw-popover" onClick={e=>{if(e.target.closest('button'))setOpen(false);}}>
        {children}
      </div>}
    </div>;
}

// Mounted only while the options menu is open.
export function CutOptions({editor,text,props,pending}){
  const gaps=cutGaps(text,props);
  const gap=gaps.find(g=>g.index>0 && g.index<props.length) || gaps[0];
  return <>
    <button disabled={!!pending || !gap} onClick={()=>editor.current.autoSplit()}><ToolIcon name="cut"/>按标点预分句</button>
    {!!props.length && gap && <>
      <button disabled={!!pending} onClick={()=>editor.current.jumpGap(gap)}><ToolIcon name="select"/>定位未切原文</button>
      {/^\p{P}+$/u.test(gap.value) && <button disabled={!!pending} onClick={()=>editor.current.includePunctuation(gap)}>
        <ToolIcon name="arrow"/>{gap.index?'并入前段':'并入后段'}</button>}
    </>}
  </>;
}

export default function StudioToolbar({locked,mode,onMode,onUndo,onRedo,options,primary,allowed,stageTitle,historyLabel='编辑历史'}){
  return <div className="aw-toolbar" role="group" aria-label="编辑工具">
    {allowed.length===1?<strong className="aw-stage">{stageTitle}</strong>:
    <div className="aw-modes" role="group" aria-label="工作视图">
      {views.filter(([key])=>allowed.includes(key)).map(([key,icon,name,suffix])=><button key={key} data-mode={key} aria-pressed={mode===key}
        aria-label={name+suffix} onClick={()=>onMode(key)}><ToolIcon name={icon}/>{name}<span>{suffix}</span></button>)}
    </div>}
    {options}
    {!locked && <div className="aw-history" role="group" aria-label={historyLabel}>
      <button aria-label="撤销" title="撤销 (Ctrl / ⌘ + Z)" aria-keyshortcuts="Control+z Meta+z"
        disabled={!onUndo} onClick={onUndo}><ToolIcon name="undo"/></button>
      <button aria-label="重做" title="重做 (Ctrl / ⌘ + Shift + Z 或 Ctrl + Y)" aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y"
        disabled={!onRedo} onClick={onRedo}><ToolIcon name="redo"/></button>
    </div>}
    {primary}
  </div>;
}

export function StudioStatus({mode,session,message,status,error,onInspect,zoom,setZoom}){
  const {props,rels}=session;
  const progress=mode==='label'?'已标 '+props.filter(p=>p.label).length+' / '+props.length:
    mode==='cut'?'已切 '+props.length+' 段':rels.length+' 条关系';
  return <footer className="aw-status">
    {message && <div role={error?'alert':'status'} title={message} className="aw-message">
      <ToolIcon name={!error && message==='本机已保存'?'check':'info'} size={17}/><span>{message}</span>
      {onInspect && <button onClick={onInspect}>查看关系</button>}
    </div>}
    <span className="aw-progress">{status || progress}</span>
    <div className="aw-zoom">
      <button aria-label="缩小" disabled={zoom<=(mode==='graph'?40:80)} onClick={()=>setZoom(zoom-10)}><ToolIcon name="minus"/></button>
      <button aria-label="恢复原始大小" onClick={()=>setZoom(100)}>{zoom}%</button>
      <button aria-label="放大" disabled={zoom>=(mode==='graph'?180:150)} onClick={()=>setZoom(zoom+10)}><ToolIcon name="plus"/></button>
    </div>
  </footer>;
}

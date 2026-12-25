import React,{useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';

const symbols={
  search:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M16 16l5 5',
  new:'M9 15l6-6 M4 15a3.5 3.5 0 1 0 5 5 3.5 3.5 0 0 0-5-5 M15 4a3.5 3.5 0 1 0 5 5 3.5 3.5 0 0 0-5-5',
  select:'M4 3l7 17 2-7 7-2L4 3 M13 13l7 7',
  move:'M12 2v20 M9 5l3-3 3 3 M9 19l3 3 3-3 M2 12h20 M5 9l-3 3 3 3 M19 9l3 3-3 3',
  reset:'M3 4v6h6 M3 10a9 9 0 1 1 1.3 7',
  align:'M4 2v20 M7 5h12v5H7z M7 14h8v5H7z',
  full:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  exit:'M9 3v6H3 M15 3v6h6 M21 15h-6v6 M9 21v-6H3',
  fit:'M2 8V3h5 M17 3h5v5 M22 16v5h-5 M7 21H2v-5 M7 8h10v8H7z',
  minus:'M5 12h14',plus:'M5 12h14 M12 5v14',
  help:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14 M12 17h.01',
  close:'M6 6l12 12 M6 18L18 6',remove:'M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  check:'M4 12l5 5L20 6',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7'
};

export function Tool({icon,label,shortLabel,title=label,children,...props}) {
  return <button type="button" className="ge-button" data-tool={icon} aria-label={label} title={title} {...props}>
    {icon && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={symbols[icon]}/></svg>}
    {shortLabel && <span className="ge-short-label" aria-hidden="true">{shortLabel}</span>}
    {children}
  </button>;
}

const helpTopics=[
  ['连线','C 连线。先点起点再点终点，或拖线连接，选关系类型后生效。点空白或 Esc 取消。'],
  ['编辑','E 编辑。点关系节点可换端点、改类型或编辑成员。Delete 删除，被其他关系引用时先检查影响。'],
  ['布局','L 切换布局。拖动节点或用方向键移动，按住 Alt 暂停吸附。位置仅保存在本机。'],
  ['导航','矩形是命题，圆角框是关系。拖动空白处平移，悬停看原文。用 Tab 或方向键定位，回车追踪关联。'],
  ['缩放','按 +、− 或 Ctrl 加滚轮缩放。按 0 恢复原始大小，按 F 让全图适应画布。']
];

export function GraphHelp({readOnly,moving,onClose}){
  const topics=readOnly?helpTopics.slice(3):helpTopics;
  const [topic,setTopic]=useState(moving?'布局':topics[0][0]);
  return <section className="ge-help" aria-label="图上操作说明">
    <div role="group" aria-label="操作分类">
      {topics.map(([name])=><Tool key={name} aria-pressed={name===topic} onClick={()=>setTopic(name)}>{name}</Tool>)}
      <Tool icon="close" label="关闭操作说明" onClick={onClose}/>
    </div>
    <div className="ge-help-body" aria-live="polite">
      {topics.map(([name,body])=><p key={name} aria-hidden={name!==topic}>{body}</p>)}
    </div>
  </section>;
}

export function useGraphFullscreen(ref,embedded=false) {
  const [full,setFull]=useState(false);
  const slot=useRef(null),scrollTop=useRef(0);
  // Switching portal targets remounts the canvas. Move one stable host instead.
  const [host]=useState(()=>embedded || typeof document==='undefined' ? null : document.createElement('div'));
  function render(content){
    if(!host)return content;
    return <><div className="ge-mount" ref={slot}/>{createPortal(content,host)}</>;
  }
  useLayoutEffect(()=>{
    if(!host)return;
    host.className='ge-mount';
    slot.current.append(host);
    return ()=>host.remove();
  },[host]);
  // A body portal is outside the editor's disabled fieldset during saves.
  // Keep its lock, and reveal the conflict panel if the editor is hidden.
  useLayoutEffect(()=>{
    if(!full)return;
    host.inert=!!slot.current.closest('fieldset:disabled,[inert]');
    if(slot.current.closest('[hidden]'))setFull(false);
  });
  useLayoutEffect(()=>{
    if(!full)return;
    const el=ref.current,home=slot.current;
    const trigger=el.querySelector('[data-tool=exit]');
    // Move before requesting native fullscreen. Reparenting afterwards would
    // exit native mode, and refused requests still need a viewport-sized host.
    document.body.append(host);
    trigger?.focus({preventScroll:true});
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    function changed(){
      if(document.fullscreenElement!==el)setFull(false);
    }
    function close(e){
      if(e.key!=='Escape' || e.defaultPrevented || e.isComposing || e.target.closest?.('dialog[open]'))return;
      // Exit before an editor shortcut can cancel the in-progress relation.
      e.preventDefault();
      e.stopPropagation();
      exit(el);
    }
    el.addEventListener('fullscreenchange',changed);
    document.addEventListener('keydown',close,true);
    async function enter(){
      if(!document.fullscreenEnabled || !el.requestFullscreen)return;
      try {await el.requestFullscreen();} catch { /* Keep the viewport-sized portal. */ }
    }
    enter();
    return ()=>{
      document.body.style.overflow=previous;
      el.removeEventListener('fullscreenchange',changed);
      document.removeEventListener('keydown',close,true);
      home.append(host);
      host.inert=false;
      const main=home.closest('main');
      if(main)main.scrollTop=scrollTop.current;
      trigger?.focus({preventScroll:true});
    };
  },[full,host,ref]);
  async function exit(el){
    if(document.fullscreenElement===el){
      try {await document.exitFullscreen();} catch { /* Already exiting. */ }
    }
    setFull(false);
  }
  function toggle(){
    if(full)return exit(ref.current);
    // Removing a tall graph from normal flow can clamp the page scroll.
    scrollTop.current=slot.current.closest('main')?.scrollTop??0;
    setFull(true);
  }
  const button=<Tool icon={full?'exit':'full'} label={full?'退出全屏':'全屏'} onClick={toggle}/>;
  return {full,button,render};
}

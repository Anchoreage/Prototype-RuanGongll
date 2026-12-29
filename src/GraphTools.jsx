import React,{useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';

const symbols={
  full:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  exit:'M9 3v6H3 M15 3v6h6 M21 15h-6v6 M9 21v-6H3',
  fit:'M2 8V3h5 M17 3h5v5 M22 16v5h-5 M7 21H2v-5 M7 8h10v8H7z',
  minus:'M5 12h14',plus:'M5 12h14 M12 5v14',
  close:'M6 6l12 12 M6 18L18 6',remove:'M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  check:'M4 12l5 5L20 6'
};

export function Tool({icon,label,title=label,children,...props}) {
  return <button type="button" className="ge-button" data-tool={icon} aria-label={label} title={title} {...props}>
    {icon && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={symbols[icon]}/></svg>}
    {children}
  </button>;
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

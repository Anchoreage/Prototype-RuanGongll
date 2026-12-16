import React,{useEffect,useState} from 'react';

const symbols={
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

export function useGraphFullscreen(ref) {
  const [full,setFull]=useState(false);
  useEffect(()=>{
    const changed=()=>setFull(document.fullscreenElement===ref.current);
    document.addEventListener('fullscreenchange',changed);
    return ()=>document.removeEventListener('fullscreenchange',changed);
  },[ref]);
  useEffect(()=>{
    if(!full)return;
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    function close(e){if(e.key==='Escape' && !document.fullscreenElement)setFull(false);}
    document.addEventListener('keydown',close);
    return ()=>{document.body.style.overflow=previous;document.removeEventListener('keydown',close);};
  },[full]);
  async function toggle() {
    const el=ref.current;
    if (full) {
      if (document.fullscreenElement===el) await document.exitFullscreen();
      setFull(false);
    } else {
      // Embedded browsers may disallow the native API. In that case the
      // same mounted editor expands to the available application viewport.
      if (document.fullscreenEnabled && el.requestFullscreen) {
        try {await el.requestFullscreen();} catch { /* CSS fallback */ }
      }
      setFull(true);
    }
  }
  return {full,button:<Tool icon={full?'exit':'full'} label={full?'退出全屏':'全屏'} onClick={toggle}/>};
}

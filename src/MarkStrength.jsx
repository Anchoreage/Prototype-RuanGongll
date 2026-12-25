import React,{useLayoutEffect,useRef,useState} from 'react';
import {markColors,tintColor} from './markPalette';
import useChoiceMenu from './useChoiceMenu';

const levels=new WeakMap();

function paint(root,level){
  for(const [name,hex] of Object.entries(markColors)){
    const {fill,ink}=tintColor(hex,level);
    root.style.setProperty('--fill-'+name,fill);
    root.style.setProperty('--ink-'+name,ink);
  }
}

// This preference is local to the reader. It is never part of an edit,
// and animation frames never capture one particular draft or label.
export default function MarkStrength(){
  const [level,setLevel]=useState(null);
  const previous=useRef(100);
  const {wrap,trigger,open,toggle,close}=useChoiceMenu();
  const scope=useRef(null);
  useLayoutEffect(()=>{
    const editor=wrap.current.closest('.teaching-editor,.practice-shell')||wrap.current.closest('.version-editor,.point-cut');
    scope.current=editor;
    const initial=levels.get(editor)??100;
    previous.current=initial;
    setLevel(initial);
  },[]);
  useLayoutEffect(()=>{
    if(level==null)return;
    const root=wrap.current.closest('.version-editor,.point-cut');
    const start=previous.current;
    const time=performance.now();
    let frame;
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:
      Math.abs(start-level)>30?1450:160;
    function tick(now){
      const t=duration?Math.min(1,Math.max(0,(now-time)/duration)):1;
      previous.current=start+(level-start)*t*(2-t);
      paint(root,previous.current);
      if(t<1)frame=requestAnimationFrame(tick);
    }
    if(level===start)paint(root,level);
    else tick(time);
    levels.set(scope.current,level);
    return ()=>cancelAnimationFrame(frame);
  },[level]);
  return <div ref={wrap} className="ink-control" onKeyDown={e=>{
    if(open && e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
  }}>
    <button type="button" ref={trigger} onClick={toggle} aria-expanded={open} aria-label="调节色块浓度" title="调节正文色块浓度">
      <i/>{level===100?'全色块':level+'%'}
    </button>
    {open && <div className="ink-options">
      <label>色块浓度 <output>{level}%</output>
        <input type="range" min="10" max="100" value={level} aria-label="色块浓度" onChange={e=>setLevel(e.target.valueAsNumber)}/>
      </label>
      <div><button type="button" onClick={()=>setLevel(12)}>渐淡</button>
        <button type="button" onClick={()=>setLevel(100)}>全色块</button></div>
    </div>}
  </div>;
}

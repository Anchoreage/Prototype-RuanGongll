import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {compactCards} from './workspaceLayout';
import {captionFrame,workspaceCaptions} from './workspaceCaptions';

// The whole graph shares one spring. A second click picks up both the current
// size and its velocity. Never scale the SVG text or the user's zoom.
function useCaptionMotion(show){
  const [amount,setAmount]=useState(Number(show));
  const spring=useRef({value:Number(show),speed:0});
  useLayoutEffect(()=>{
    const target=Number(show);
    const {value,speed}=spring.current;
    if(value===target && !speed)return;
    function draw(value,speed){
      spring.current={value,speed};
      setAmount(value);
    }
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){
      draw(target,0);
      return;
    }
    const start=performance.now(),duration=show?320:240;
    const decay=show?20:29,freq=show?16:12;
    const a=value-target,b=(speed+decay*a)/freq;
    let frame;
    function tick(now){
      if(now-start>=duration){draw(target,0);return;}
      const t=Math.max(0,(now-start)/1000);
      const cos=Math.cos(freq*t),sin=Math.sin(freq*t),damp=Math.exp(-decay*t);
      const delta=damp*(a*cos+b*sin);
      draw(target+delta,damp*freq*(b*cos-a*sin)-decay*delta);
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[show]);
  return amount;
}

export default function useWorkspaceCards(points,free,show,text,viewport,width){
  const progress=useCaptionMotion(free && show);
  const compact=useMemo(()=>free?compactCards(points):points,[points,free]);
  const [font,setFont]=useState('');
  useLayoutEffect(()=>{
    if(free)setFont(getComputedStyle(viewport.current).getPropertyValue('--ui-font'));
  },[free,viewport]);
  // Wrap once at the final size, not once per frame. Hide the captions only
  // after closing, so the same lines can fade out without reflowing.
  const visible=free && (show || progress!==0);
  const captions=useMemo(()=>{
    if(!visible || !font)return null;
    const context=document.createElement('canvas').getContext('2d');
    context.font='450 11px '+font;
    const widths=new Map();
    return workspaceCaptions(points,text,s=>{
      if(!widths.has(s))widths.set(s,context.measureText(s).width);
      return widths.get(s);
    },width);
  },[visible,font,points,text,width]);
  const cards=useMemo(()=>captionFrame(compact,captions,progress),[compact,captions,progress]);
  return {cards,captions,progress};
}

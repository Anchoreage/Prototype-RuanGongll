import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';

const REDUCE='(prefers-reduced-motion: reduce)';
const MANUAL=REDUCE+', (max-width: 1000px)';
export const SLIDE_INTERVAL=5000;

function usePlayback(stage,index,step,paused){
  const [enabled,setEnabled]=useState(()=>!matchMedia(MANUAL).matches);
  const [visible,setVisible]=useState(false);
  const [busy,setBusy]=useState(false);
  const playing=enabled && visible && !busy && !paused;

  useEffect(()=>{
    const preference=matchMedia(MANUAL);
    const reduce=()=>{if(preference.matches)setEnabled(false);};
    reduce();
    let inView=false;
    const update=()=>setVisible(inView && !document.hidden);
    const observer=new IntersectionObserver(entries=>{
      const entry=entries.at(-1);
      inView=entry.intersectionRatio>=.35;
      update();
    },{threshold:.35});
    observer.observe(stage.current);
    document.addEventListener('visibilitychange',update);
    preference.addEventListener('change',reduce);
    return ()=>{
      observer.disconnect();
      document.removeEventListener('visibilitychange',update);
      preference.removeEventListener('change',reduce);
    };
  },[stage]);

  useEffect(()=>{
    if(!playing)return;
    const timer=setTimeout(()=>step(1),SLIDE_INTERVAL);
    return ()=>clearTimeout(timer);
  },[playing,index,step]);

  return {playing,enabled,setEnabled,setBusy};
}

// Each window follows the same path in either direction. The two visible
// windows meet edge-to-edge at half a turn, so swapping their depth is invisible.
function paint(track,position,stacked){
  const count=track.childElementCount;
  for(let i=0;i<count;i++){
    const slide=track.children[i];
    const delta=i-position;
    const offset=delta-count*Math.round(delta/count);
    const distance=Math.abs(offset);
    if(!stacked){
      slide.style.transform=`translate3d(calc(${offset} * (100% + 18px)),0,0) scale(${1-distance*.025})`;
      slide.style.opacity=Math.max(0,Math.min(1,(1-distance)*5));
      slide.style.zIndex='';
      slide.firstElementChild.style.opacity='';
      slide.firstElementChild.style.filter='';
      continue;
    }
    // Ease to a stop at the outermost point, then tuck the card back.
    // A triangular path would reverse at full speed just as the layers swap.
    const d=Math.max(0,Math.min(distance,1-distance));
    const travel=d+2*d*d*(1-2*d);
    const scale=1-.09*Math.min(1,distance)-.4*travel*travel;
    const direction=Math.sign(offset);
    // The back windows keep their own content and state. Only the third
    // window fades out completely while wrapping behind the stack.
    const rear=Math.max(0,1-Math.abs(1-distance)*2);
    const side=rear*rear*(3-2*rear);
    const x=direction*(100*scale*travel+4.5*side);
    slide.style.transform=`translate3d(calc(${x}% + ${direction*side} * var(--shadow-edge)),0,0) scale(${scale})`;
    slide.style.zIndex=distance<=.5?2:distance<=1?1:0;
    slide.style.opacity=Math.min(1,3-2*distance);
    const depth=distance>=1?1:side;
    const app=slide.firstElementChild;
    app.style.opacity=1-.54*depth;
    app.style.filter=depth?`saturate(${1-.4*depth}) blur(${1.2*depth}px)`:'';
  }
}

export function useShowcaseSlides(stage,count,paused,stacked){
  const area=useRef(null);
  const track=useRef(null);
  const gesture=useRef(null);
  const motion=useRef({position:0,target:0,speed:0,frame:0});
  const [index,setIndex]=useState(0);
  useLayoutEffect(()=>{
    const m=motion.current;
    const preference=matchMedia(MANUAL);
    function settle(){
      cancelAnimationFrame(m.frame);
      m.position=m.target;
      m.speed=0;
      paint(track.current,m.position,stacked);
    }
    settle();
    preference.addEventListener('change',settle);
    return ()=>{
      preference.removeEventListener('change',settle);
      cancelAnimationFrame(m.frame);
    };
  },[stacked]);

  const step=useCallback(delta=>{
    const m=motion.current;
    cancelAnimationFrame(m.frame);
    if(delta){
      if(track.current.contains(document.activeElement))stage.current.focus({preventScroll:true});
      m.target+=(delta+count)%count===1?1:-1;
      setIndex((m.target%count+count)%count);
    }
    const start=performance.now(),distance=m.position-m.target,initialSpeed=m.speed;
    const duration=Math.min(.44,.2+.2*Math.abs(distance));
    // Cubic Hermite interpolation carries a flick into the next turn.
    // Bound the initial tangent so interrupting the animation cannot overshoot.
    const tangent=distance*initialSpeed<0
      ?Math.sign(initialSpeed)*Math.min(Math.abs(initialSpeed)*duration,3*Math.abs(distance)):0;
    function tick(now){
      if(!track.current)return;
      const elapsed=Math.max(0,(now-start)/1000);
      if(stacked){
        const t=Math.min(1,elapsed/duration);
        m.position=m.target+(1-t)**2*((1+2*t)*distance+t*tangent);
        m.speed=(1-t)*((1-3*t)*tangent-6*t*distance)/duration;
      }else{
        // Keep the original linear carousel's critically damped spring.
        const coefficient=initialSpeed+13*distance;
        const decay=Math.exp(-13*elapsed);
        const gap=(distance+coefficient*elapsed)*decay;
        m.position=m.target+gap;
        m.speed=coefficient*decay-13*gap;
      }
      if(Math.abs(m.position-m.target)<.00025 && Math.abs(m.speed)<.01){
        m.position=m.target;
        m.speed=0;
      }else m.frame=requestAnimationFrame(tick);
      paint(track.current,m.position,stacked);
    }
    if(matchMedia(REDUCE).matches){
      m.position=m.target;
      m.speed=0;
      paint(track.current,m.position,stacked);
    }else tick(start);
  },[stage,count,stacked]);
  const playback=usePlayback(stage,index,step,paused);
  const {setEnabled}=playback;
  const navigate=useCallback(delta=>{
    setEnabled(false);
    step(delta);
  },[setEnabled,step]);

  useEffect(()=>{
    const el=area.current;
    const idleGap=stacked?85:180;
    const threshold=stacked?16:44;
    let last=0,sum=0,turnedAt=0,previous=0;
    function wheel(e){
      if(e.ctrlKey || e.metaKey || gesture.current?.dragging)return;
      const dx=e.shiftKey && !e.deltaX?e.deltaY:e.deltaX;
      if(!dx || (!e.shiftKey && Math.abs(dx)<=Math.abs(e.deltaY)*(stacked?1:1.4)))return;
      e.preventDefault();
      const pixels=dx*(e.deltaMode===1?16:e.deltaMode===2?el.clientWidth:1);
      // A fresh acceleration can interrupt a trackpad's decaying tail.
      // Discrete wheel notches and reversals don't need an idle gap.
      const renewed=stacked && turnedAt && (e.deltaMode ||
        (e.timeStamp-turnedAt>100 && Math.abs(pixels)>Math.max(8,previous*1.5)));
      if(e.timeStamp-last>idleGap || pixels*sum<0 || renewed){
        sum=0;
        turnedAt=0;
      }
      last=e.timeStamp;
      previous=Math.abs(pixels);
      sum+=pixels;
      if(!turnedAt && Math.abs(sum)>=threshold){
        turnedAt=last;
        navigate(Math.sign(sum));
      }
    }
    el.addEventListener('wheel',wheel,{passive:false});
    return ()=>el.removeEventListener('wheel',wheel);
  },[navigate,stacked]);

  function start(e){
    if(!e.isPrimary || e.button!==0)return;
    playback.setBusy(true);
    gesture.current=null;
    // Dragging the source text must continue to select a passage for tagging.
    const selectable=stacked?'.lt-statute-prose,.lt-tri-prose p,pre code':'.lt-statute-prose,.lt-tri-prose,pre';
    if(e.pointerType!=='touch' && e.target.closest(selectable))return;
    gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,width:stage.current.clientWidth,
      time:e.timeStamp,dragging:false};
  }
  function move(e){
    const g=gesture.current;
    if(g?.id!==e.pointerId)return;
    if(e.pointerType==='mouse' && !e.buttons){finish(e);return;}
    const dx=e.clientX-g.x;
    const m=motion.current;
    if(!g.dragging){
      const dy=Math.abs(e.clientY-g.y);
      if(stacked){
        if(dy>12 && dy>Math.abs(dx)*1.25){gesture.current=null;return;}
        if(Math.abs(dx)<5 || Math.abs(dx)<=dy)return;
      }else{
        if(Math.max(Math.abs(dx),dy)<8)return;
        if(Math.abs(dx)<dy*1.35 || !window.getSelection()?.isCollapsed){gesture.current=null;return;}
      }
      cancelAnimationFrame(m.frame);
      g.origin=m.position;
      g.reduced=matchMedia(REDUCE).matches;
      m.speed=0;
      g.dragging=true;
      e.currentTarget.setPointerCapture(g.id);
      stage.current.dataset.dragging='';
    }
    const speed=(g.dx-dx)*1000/(Math.max(4,e.timeStamp-g.time)*g.width);
    m.speed=.55*m.speed+.45*Math.max(-5,Math.min(5,speed));
    g.time=e.timeStamp;
    g.dx=dx;
    if(g.reduced)return;
    const pan=Math.max(-1,Math.min(1,dx/g.width));
    if(!stacked)stage.current.style.setProperty('--pan',pan);
    m.position=g.origin-pan;
    paint(track.current,m.position,stacked);
  }
  function finish(e){
    // Ignore the implicit touch capture lost by a child when its parent takes over.
    if(!e.isPrimary || (e.type==='lostpointercapture' && e.target!==e.currentTarget))return;
    playback.setBusy(false);
    const g=gesture.current;
    if(g?.id!==e.pointerId)return;
    gesture.current=null;
    if(!g.dragging)return;
    delete stage.current.dataset.dragging;
    const m=motion.current;
    if(e.timeStamp-g.time>80 || e.type!=='pointerup')m.speed=0;
    if(!stacked){
      stage.current.style.removeProperty('--pan');
      const projected=g.dx-m.speed*g.width*.1;
      const advance=e.type==='pointerup' && Math.abs(projected)>=Math.min(64,g.width*.16);
      navigate(advance?-Math.sign(projected):0);
      return;
    }
    const dx=e.clientX-g.x;
    const flick=Math.abs(dx)>=12 && -Math.sign(dx)*m.speed*g.width>260;
    const advance=e.type==='pointerup' && (flick || Math.abs(dx)>=Math.min(40,g.width*.1));
    navigate(advance?-Math.sign(dx):0);
  }
  return {index,step:navigate,track,playback,areaProps:{
    ref:area,onPointerDown:start,onPointerMove:move,onPointerUp:finish,onPointerLeave:finish,
    onPointerCancel:finish,onLostPointerCapture:finish
  }};
}

import {useCallback,useEffect,useRef,useState} from 'react';

const REDUCE='(prefers-reduced-motion: reduce)';
export const SLIDE_INTERVAL=5000;

function usePlayback(stage,index,step,paused){
  const [enabled,setEnabled]=useState(()=>!matchMedia(REDUCE).matches);
  const [visible,setVisible]=useState(false);
  const [busy,setBusy]=useState(false);
  const playing=enabled && visible && !busy && !paused;

  useEffect(()=>{
    const preference=matchMedia(REDUCE);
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

// The shared position is measured in window widths. Wrap the third window
// only when it is completely outside the viewport.
function paint(track,position){
  const count=track.childElementCount;
  for(let i=0;i<count;i++){
    const delta=i-position;
    const offset=delta-count*Math.round(delta/count);
    track.children[i].style.setProperty('--offset',offset);
  }
}

export function useShowcaseSlides(stage,count,paused){
  const area=useRef(null);
  const track=useRef(null);
  const gesture=useRef(null);
  const motion=useRef({position:0,target:0,speed:0,frame:0});
  const [index,setIndex]=useState(0);
  useEffect(()=>{
    const m=motion.current;
    return ()=>cancelAnimationFrame(m.frame);
  },[]);

  const step=useCallback(delta=>{
    const m=motion.current;
    cancelAnimationFrame(m.frame);
    if(delta){
      if(track.current.contains(document.activeElement))stage.current.focus({preventScroll:true});
      m.target+=(delta+count)%count===1?1:-1;
      setIndex((m.target%count+count)%count);
    }
    // A critically damped spring preserves the release velocity without
    // bouncing. Solve it at each frame's real time, including on 120 Hz displays.
    const start=performance.now(),distance=m.position-m.target;
    const omega=13,coefficient=m.speed+omega*distance;
    function tick(now){
      if(!track.current)return;
      const t=Math.max(0,(now-start)/1000),decay=Math.exp(-omega*t);
      const gap=(distance+coefficient*t)*decay;
      m.speed=coefficient*decay-omega*gap;
      m.position=m.target+gap;
      if(Math.abs(gap)<.00025 && Math.abs(m.speed)<.01){
        m.position=m.target;
        m.speed=0;
      }else m.frame=requestAnimationFrame(tick);
      paint(track.current,m.position);
    }
    if(matchMedia(REDUCE).matches){
      m.position=m.target;
      m.speed=0;
      paint(track.current,m.position);
    }else tick(start);
  },[stage,count]);
  const playback=usePlayback(stage,index,step,paused);

  useEffect(()=>{
    const el=area.current;
    let last=0,sum=0,locked=false;
    function wheel(e){
      if(e.ctrlKey || e.metaKey || gesture.current?.dragging)return;
      const dx=e.shiftKey && !e.deltaX?e.deltaY:e.deltaX;
      if(!dx || (!e.shiftKey && Math.abs(dx)<Math.abs(e.deltaY)*1.4))return;
      // Keep vertical scroll and pinch zoom native, and coalesce the inertial
      // tail of a trackpad swipe into a single turn.
      e.preventDefault();
      if(e.timeStamp-last>180 || dx*sum<0){sum=0;locked=false;}
      last=e.timeStamp;
      sum+=dx*(e.deltaMode===1?16:e.deltaMode===2?el.clientWidth:1);
      if(!locked && Math.abs(sum)>=44){
        locked=true;
        step(Math.sign(sum));
      }
    }
    el.addEventListener('wheel',wheel,{passive:false});
    return ()=>el.removeEventListener('wheel',wheel);
  },[step]);

  function start(e){
    if(!e.isPrimary || e.button!==0)return;
    playback.setBusy(true);
    gesture.current=null;
    // Dragging the source text must continue to select a passage for tagging.
    if(e.pointerType!=='touch' && e.target.closest('.lt-statute-prose,.lt-tri-prose,pre'))return;
    gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,width:stage.current.clientWidth,
      time:e.timeStamp,dragging:false};
  }
  function move(e){
    const g=gesture.current;
    if(g?.id!==e.pointerId)return;
    if(!e.buttons){finish(e);return;}
    const dx=e.clientX-g.x;
    const m=motion.current;
    if(!g.dragging){
      const dy=Math.abs(e.clientY-g.y);
      if(Math.max(Math.abs(dx),dy)<8)return;
      if(Math.abs(dx)<dy*1.35 || !window.getSelection()?.isCollapsed){
        gesture.current=null;
        return;
      }
      cancelAnimationFrame(m.frame);
      g.origin=m.position;
      g.dragging=true;
      e.currentTarget.setPointerCapture(g.id);
      stage.current.dataset.dragging='';
    }
    const speed=(g.dx-dx)*1000/(Math.max(4,e.timeStamp-g.time)*g.width);
    m.speed=.55*m.speed+.45*Math.max(-5,Math.min(5,speed));
    g.time=e.timeStamp;
    g.dx=dx;
    const pan=Math.max(-1,Math.min(1,dx/g.width));
    m.position=g.origin-pan;
    paint(track.current,m.position);
    stage.current.style.setProperty('--pan',pan);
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
    stage.current.style.removeProperty('--pan');
    const m=motion.current;
    if(e.timeStamp-g.time>80 || e.type!=='pointerup')m.speed=0;
    const projected=g.dx-m.speed*g.width*.1;
    const advance=e.type==='pointerup' && Math.abs(projected)>=Math.min(64,g.width*.16);
    step(advance?-Math.sign(projected):0);
  }
  return {index,step,track,playback,areaProps:{
    ref:area,onPointerDown:start,onPointerMove:move,onPointerUp:finish,onPointerLeave:finish,
    onPointerCancel:finish,onLostPointerCapture:finish
  }};
}

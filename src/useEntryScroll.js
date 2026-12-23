import {useCallback,useLayoutEffect,useRef} from 'react';

// Only the interval in which both pages are visible needs snapping. A short
// viewport can have extra scrollable content on either side of that interval.
export function entrySnap(y,second,height,touchOrigin){
  const first=Math.max(0,second-height);
  if(y<=first+1 || y>=second-1)return null;
  if(touchOrigin!=null){
    const origin=Math.min(second,Math.max(first,touchOrigin));
    if(Math.abs(y-origin)>=Math.min(56,height*.12))return y>origin?1:0;
  }
  return y>=(first+second)/2?1:0;
}

function canScrollInside(target,main,delta){
  for(let el=target;el && el!==main;el=el.parentElement){
    if(el.scrollHeight<=el.clientHeight+1 || !/^(auto|scroll)$/.test(getComputedStyle(el).overflowY))continue;
    if(delta>0 ? el.scrollTop+el.clientHeight<el.scrollHeight-1 : el.scrollTop>1)return true;
  }
  return false;
}

export default function useEntryScroll(root,paused){
  const request=useRef(null);
  useLayoutEffect(()=>{
    const main=root.current.closest('main');
    const hero=root.current.querySelector('.lt-hero');
    if(paused){
      // A modal makes the page inert, but focus and viewport changes can
      // still scroll its container. Don't start a page turn on dismissal.
      const top=main.scrollTop,height=hero.offsetHeight;
      const second=top>=height-1;
      function keepPosition(){
        const y=second?hero.offsetHeight+(top-height):top;
        if(Math.abs(main.scrollTop-y)>0.5)main.scrollTop=y;
      }
      const resize=new ResizeObserver(keepPosition);
      resize.observe(hero);
      main.addEventListener('scroll',keepPosition,{passive:true});
      return ()=>{
        resize.disconnect();
        main.removeEventListener('scroll',keepPosition);
        if(main.isConnected)keepPosition();
      };
    }
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let previousHeight=hero.offsetHeight;
    let frame,idle,moving=null,touching=false,touchOrigin=null;
    let sum=0,lastWheel=-Infinity;
    function cancel(){
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      moving=null;
    }
    function releaseHiddenFocus(){
      const active=document.activeElement;
      if(!main.contains(active) || active===main)return;
      const y=main.scrollTop,second=hero.offsetHeight;
      if(hero.contains(active) ? y>=second-1 : y+main.clientHeight<=second+1)active.blur();
    }
    function go(index,onSettled,target){
      cancel();
      touchOrigin=null;
      const from=main.scrollTop;
      const second=hero.offsetHeight;
      let to=index?second:Math.max(0,second-main.clientHeight);
      if(index && target){
        const box=target.getBoundingClientRect();
        const top=from+box.top-main.getBoundingClientRect().top;
        if(top+box.height>second+main.clientHeight-16)to=Math.max(second,top-16);
      }
      to=Math.min(to,main.scrollHeight-main.clientHeight);
      const start=performance.now();
      const initialFocus=document.activeElement;
      const distance=Math.abs(to-from);
      const duration=Math.min(580,220+distance*.32);
      moving=index;
      function tick(now){
        const t=reduced.matches || distance<=1?1:Math.min(1,Math.max(0,(now-start)/duration));
        main.scrollTop=from+(to-from)*t*t*(3-2*t);
        if(t<1)frame=requestAnimationFrame(tick);
        else {
          moving=null;
          if(document.activeElement===initialFocus)onSettled?.();
          releaseHiddenFocus();
        }
      }
      tick(start);
    }
    request.current=go;

    // Native touch scrolling, momentum and scrollbar drags keep their normal
    // behaviour. Correct just the final position after the scrollport settles.
    function settle(){
      clearTimeout(idle);
      if(touching || moving!==null)return;
      idle=setTimeout(()=>{
        const page=entrySnap(main.scrollTop,hero.offsetHeight,main.clientHeight,touchOrigin);
        touchOrigin=null;
        if(page!==null)go(page);
        else releaseHiddenFocus();
      },110);
    }
    function touch(e){
      touching=e.touches.length>0;
      if(touching){
        cancel();
        touchOrigin=main.scrollTop;
      }else settle();
    }
    function navigate(e,delta){
      const index=delta>0?1:0;
      const y=main.scrollTop,second=hero.offsetHeight;
      const first=Math.max(0,second-main.clientHeight);
      if(moving===null && (index ? y<first-1 || y>=second-1 : y<=first+1 || y>second+1))return;
      if(canScrollInside(e.target,main,delta))return;
      e.preventDefault();
      if(e.type==='wheel'){
        // Accumulate fine trackpad deltas, ignoring decaying noise and letting
        // a deliberate reversal interrupt an in-flight page turn.
        if(e.timeStamp-lastWheel>140 || sum*delta<0)sum=0;
        lastWheel=e.timeStamp;
        sum+=delta;
        if(Math.abs(sum)<14)return;
        sum=0;
      }
      if(moving!==index)go(index);
    }
    function wheel(e){
      if(e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
      navigate(e,e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?main.clientHeight:1));
    }
    function key(e){
      if(e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing)return;
      if(e.target!==document.body && !main.contains(e.target))return;
      if(e.target.closest('input,textarea,select,[contenteditable]'))return;
      if(e.key===' ' && e.target.closest('button,a,[role=button]'))return;
      const delta={PageDown:1,PageUp:-1,ArrowDown:1,ArrowUp:-1,' ':e.shiftKey?-1:1}[e.key];
      if(delta)navigate(e,delta);
    }
    const ctrl=new AbortController();
    const options={passive:true,signal:ctrl.signal};
    main.addEventListener('wheel',wheel,{passive:false,signal:ctrl.signal});
    main.addEventListener('scroll',settle,options);
    for(const type of ['touchstart','touchend','touchcancel'])main.addEventListener(type,touch,options);
    document.addEventListener('keydown',key,{signal:ctrl.signal});
    const resize=new ResizeObserver(()=>{
      // Keep page two anchored when a short landscape viewport rotates upright.
      const height=hero.offsetHeight;
      if(height!==previousHeight && !touching && moving===null && main.scrollTop>=previousHeight-1){
        main.scrollTop+=height-previousHeight;
      }
      previousHeight=height;
      settle();
    });
    resize.observe(hero);
    return ()=>{
      request.current=null;
      cancel();
      ctrl.abort();
      resize.disconnect();
    };
  },[root,paused]);
  return useCallback((index,onSettled,target)=>request.current?.(index,onSettled,target),[]);
}

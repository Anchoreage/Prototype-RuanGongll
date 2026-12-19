import {useLayoutEffect} from 'react';

// The same two buttons travel between the hero and the toolbar. Their empty
// slot stays in the grid so the headline and canvas don't move as they dock.
export default function useDockActions(slot,enabled){
  useLayoutEffect(()=>{
    if(!enabled)return;
    const home=slot.current;
    const actions=home.firstElementChild;
    const main=home.closest('main');
    const bar=main.parentElement.querySelector('.studio-bar');
    const brand=bar.querySelector('.lt-brand');
    const picker=bar.querySelector('.theme-picker');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    function reset(){
      if(!actions.dataset.dock)return;
      delete actions.dataset.dock;
      actions.style.removeProperty('transform');
      actions.style.removeProperty('width');
      actions.style.removeProperty('--dock');
    }
    function position(){
      const start=home.getBoundingClientRect();
      const end=picker.getBoundingClientRect();
      const y=end.top+end.height/2-17;
      const remaining=start.top-y;
      const travel=Math.min(130,main.clientHeight*.36);
      const t=reduced.matches ? Number(start.top<=bar.getBoundingClientRect().bottom) : Math.min(1,1-remaining/travel);
      if(t<=0){reset();return;}
      const progress=t*t*(3-2*t);
      const narrow=bar.clientWidth<=540;
      const gap=narrow?8:12;
      const w=Math.max(74,Math.min(narrow?124:172,end.left-brand.getBoundingClientRect().right-2*gap));
      const left=end.left-w-gap;
      const x=start.left+(left-start.left)*progress;
      actions.dataset.dock=progress===1?'pinned':'moving';
      actions.style.setProperty('--dock',progress);
      actions.style.width=start.width+(w-start.width)*progress+'px';
      actions.style.transform='translate3d('+x+'px,'+(progress===1?y:start.top)+'px,0)';
    }
    position();
    const resize=new ResizeObserver(position);
    for(const element of [main,home,bar,brand,picker])resize.observe(element);
    main.addEventListener('scroll',position,{passive:true});
    reduced.addEventListener('change',position);
    return ()=>{
      resize.disconnect();
      main.removeEventListener('scroll',position);
      reduced.removeEventListener('change',position);
      reset();
    };
  },[slot,enabled]);
}

import React,{useEffect,useLayoutEffect,useRef} from 'react';
import {drawSymbols,scatterSymbols} from './radialField';
import {drawLoginGraph,loginGraphLayout,pickGraph} from './loginGraph';

export default function ArgumentField({gathering,departing=false}){
  const canvas=useRef(null);
  const repaint=useRef(null);
  const gather=useRef(null);
  useEffect(()=>{gather.current?.(gathering,departing);},[gathering,departing]);
  // The theme provider sets the root attribute in its layout effect. Only
  // sample colors after that, and repaint even if animations are disabled.
  useEffect(()=>{repaint.current?.();},[]);

  useLayoutEffect(()=>{
    const el=canvas.current,hero=el.parentElement;
    const bar=hero.closest('.studio-body')?.querySelector('.studio-bar');
    const copy=hero.querySelector('.lt-hero-copy');
    const ctx=el.getContext('2d');
    if(!ctx)return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let width,height,copyCenterY,clearX,clearY,points=[],frame,last=0,time=0,visible=false;
    let fieldWidth=0,fieldHeight=0;
    let nodes=[],open=false,splitWidth=0,changed=0,from=0,progress=0,lastInput=-Infinity;
    let graphLayout,graphTime=0,departure=null,ratio;
    let mouseX=0,mouseY=0,targetX=0,targetY=0,influence=0,inside=false,movedAt=0;
    function draw(now){
      frame=null;
      const age=now-changed;
      const animating=age<(open?2700:500) || !open || departure!==null;
      const motion=(visible || open || progress>0) && !reduced.matches && !document.hidden;
      let retreat=0;
      if(departure){
        retreat=motion?Math.max(0,(now-departure.start)/departure.duration):1;
        if(retreat>=1){ctx.clearRect(0,0,width,height);return;}
      }
      const t=motion?Math.min(1,Math.max(0,age/(open?1100:490))):1;
      if(!retreat)progress=open?1-(1-from)*(1-t)**3:from*(1-t*t*(3-2*t));
      if(open && !splitWidth && age>800 && !departure)return;
      if(motion)frame=requestAnimationFrame(draw);
      // Keep the idle motion inexpensive on large projection displays.
      if(motion && now-last<(animating || now-movedAt<500 ? 7 : 31))return;
      const elapsed=Math.min(60,now-last);
      last=now;
      if(motion)time+=elapsed/1000*(open && now-lastInput<2000 ? .12 : 1);
      ctx.clearRect(0,0,width,height);
      const ease=1-Math.exp(-elapsed/175);
      mouseX+=(targetX-mouseX)*ease;
      mouseY+=(targetY-mouseY)*ease;
      influence+=((inside?1:0)-influence)*(1-Math.exp(-elapsed/200));
      const amount=splitWidth?progress:0;
      // Carry each symbol into the left pane. The graph picks up its
      // source nodes at their current animated coordinates.
      const span=width+(splitWidth-width)*amount;
      drawSymbols(ctx,points,{width:span,height,time,mouseX,mouseY,influence,progress:amount,retreat,graph:graphLayout,copyCenterY,clearX,clearY});
      if(!amount)return;
      // Keep the current step if Escape or a quick login interrupts gathering.
      if(open && !retreat)graphTime=motion?age:Infinity;
      drawLoginGraph(ctx,nodes,{...graphLayout,progress:amount,retreat,elapsed:graphTime});
    }
    function refresh(){
      cancelAnimationFrame(frame);
      if(!width)return;
      const style=getComputedStyle(el);
      splitWidth=width*parseFloat(style.getPropertyValue('--login-edge'))/100;
      if(splitWidth)graphLayout=loginGraphLayout(splitWidth,height,el.getBoundingClientRect().top,ratio);
      // Keep the field in place through small resizes, including mobile keyboards.
      if(Math.abs(width-fieldWidth)>fieldWidth*.3 || Math.abs(height-fieldHeight)>fieldHeight*.5){
        fieldWidth=width;fieldHeight=height;
        points=scatterSymbols(width,height);
        nodes=pickGraph(points);
      }
      last=0;
      draw(performance.now());
    }
    repaint.current=refresh;
    gather.current=(value,departing)=>{
      const exit=value && departing;
      if(open===value && exit===!!departure)return;
      // Keep the field in its pane on success. Phones have only the dots
      // behind the full-screen panel, so retire them as the panel slides out.
      const now=performance.now();
      departure=exit?{start:now+(splitWidth?280:0),duration:splitWidth?520:320}:null;
      if(open!==value){
        from=progress;
        open=value;
        // Release the login button's old pointer position as the field narrows.
        if(open)inside=false;
        changed=now;
      }
      refresh();
    };
    function resize(){
      const w=el.clientWidth,h=el.clientHeight,dpr=Math.min(2,devicePixelRatio);
      if(!w || !h)return;
      if(w!==width || h!==height || ratio!==dpr){
        width=w;height=h;ratio=dpr;
        el.width=Math.round(width*ratio);el.height=Math.round(height*ratio);
        ctx.scale(ratio,ratio);ctx.textAlign='center';ctx.textBaseline='middle';
      }
      copyCenterY=copy.offsetTop+copy.offsetHeight/2;
      clearX=copy.offsetWidth/2+42;
      clearY=copy.offsetHeight/2+28;
      refresh();
    }
    function move(e){
      if(e.pointerType!=='mouse' || reduced.matches)return;
      // The fixed field starts below the toolbar. Track both as one surface.
      if(open?e.clientX>splitWidth:!hero.contains(e.target) && !bar?.contains(e.target)){leave();return;}
      const rect=el.getBoundingClientRect();
      targetX=e.clientX-rect.left;
      targetY=Math.max(0,e.clientY-rect.top);
      // A quick return while the previous focus is fading must keep easing.
      if(!inside && influence<.001){mouseX=targetX;mouseY=targetY;}
      movedAt=performance.now();inside=true;
    }
    function leave(){inside=false;}
    function typing(){if(open)lastInput=performance.now();}
    const size=new ResizeObserver(resize);
    size.observe(el);size.observe(copy);
    const view=new IntersectionObserver(([entry])=>{
      visible=entry.intersectionRatio>=.001;
      refresh();
    },{threshold:.001});
    view.observe(hero);
    document.addEventListener('pointermove',move);
    document.addEventListener('input',typing);
    document.addEventListener('pointerleave',leave);
    window.addEventListener('blur',leave);
    reduced.addEventListener('change',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      repaint.current=null;gather.current=null;
      cancelAnimationFrame(frame);size.disconnect();view.disconnect();
      document.removeEventListener('pointermove',move);
      document.removeEventListener('input',typing);
      document.removeEventListener('pointerleave',leave);
      window.removeEventListener('blur',leave);
      reduced.removeEventListener('change',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[]);
  return <canvas ref={canvas} className="argument-field" aria-hidden="true"/>;
}

import React,{useEffect,useLayoutEffect,useRef} from 'react';
import {useTheme} from './ThemeSwitch';
import {drawLoginGraph,pickGraph} from './loginGraph';

// Random positions with a little separation. Only connect nearby neighbours,
// and keep the same connections as the field drifts.
function scatter(width,height){
  const small=width<650;
  const count=Math.min(1100,Math.round(width*height/(small?1100:1510)));
  const points=[];
  let number=0;
  for(let i=0;i<count;i++){
    const value=Math.random();
    const kind=value<.16?'box':value<.25?'join':value<.61?'ring':'dot';
    const depth=Math.random();
    const scale=(.7+depth*.46)*(small ? .86 : 1);
    const radius=scale*({box:16,join:7.5,ring:2.4+depth*2.4,dot:1.2+depth*1.9}[kind]);
    const x=Math.random()*width,y=Math.random()*height;
    if(kind==='box' && (x<20 || x>width-20 || y<12 || y>height-12))continue;
    let closest=null,distance=105;
    for(const other of points){
      const d=Math.sqrt((other.x-x)**2+(other.y-y)**2);
      if(d<distance){closest=other;distance=d;}
    }
    if(closest && distance<radius+closest.radius+9)continue;
    points.push({x,y,kind,scale,radius,depth,phase:Math.random()*Math.PI*2,
      label:kind==='box'?'P'+(++number):null,
      neighbor:Math.random()<.46?closest:null,accent:Math.random()<.22});
  }
  return points;
}

function symbol(ctx,p,paper,ink){
  const {px:x,py:y,radius:r,alpha,kind}=p;
  ctx.strokeStyle=ink;
  ctx.fillStyle=kind==='dot'?ink:paper;
  ctx.lineWidth=1;
  ctx.beginPath();
  if(kind==='box')ctx.rect(x-r,y-r/2,2*r,r);
  else ctx.arc(x,y,r,0,2*Math.PI);
  ctx.globalAlpha=kind==='dot'?alpha:1;
  ctx.fill();
  if(kind==='dot')return;
  ctx.globalAlpha=alpha*.8;
  if(kind==='join'){
    ctx.moveTo(x-r/2,y);ctx.lineTo(x+r/2,y);
    ctx.moveTo(x,y-r/2);ctx.lineTo(x,y+r/2);
  }
  ctx.stroke();
  if(kind==='box'){
    ctx.globalAlpha=alpha;
    ctx.fillStyle=ink;
    ctx.font=Math.round(11*p.scale)+'px "Workspace Mono", monospace';
    ctx.fillText(p.label,x,y+.5);
  }
}

export default function ArgumentField({gathering}){
  const canvas=useRef(null);
  const {theme}=useTheme();
  const repaint=useRef(null);
  const gather=useRef(null);
  useEffect(()=>{gather.current?.(gathering);},[gathering]);
  // The theme provider sets the root attribute in its layout effect. Only
  // sample colors after that, and repaint even if animations are disabled.
  useEffect(()=>{repaint.current?.();},[theme]);

  useLayoutEffect(()=>{
    const el=canvas.current,hero=el.parentElement;
    const copy=hero.querySelector('.lt-hero-copy');
    const ctx=el.getContext('2d');
    if(!ctx)return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let width,height,copyCenterY,clearX,clearY,points=[],frame,last=0,time=0,visible=false;
    let fieldWidth=0,fieldHeight=0,ink,accent,paper;
    let nodes=[],open=false,splitWidth=0,changed=0,from=0,progress=0,lastInput=-Infinity;
    let graphTime=0;
    let mouseX=0,mouseY=0,targetX=0,targetY=0,influence=0,inside=false,movedAt=0;
    function draw(now){
      frame=null;
      const age=now-changed;
      const animating=age<(open?2700:500);
      const motion=(visible || open || progress>0) && !reduced.matches && !document.hidden;
      const t=motion?Math.min(1,Math.max(0,age/(open?1100:490))):1;
      progress=open?1-(1-from)*(1-t)**3:from*(1-t*t*(3-2*t));
      if(open && !splitWidth && age>800)return;
      if(motion)frame=requestAnimationFrame(draw);
      // Keep the idle motion inexpensive on large projection displays.
      if(motion && now-last<(animating || now-movedAt<500 ? 7 : 31))return;
      const elapsed=Math.min(60,now-last);
      last=now;
      if(motion)time+=elapsed/1000*(open && now-lastInput<2000 ? .12 : 1);
      ctx.clearRect(0,0,width,height);
      const ease=1-Math.exp(-elapsed/115);
      mouseX+=(targetX-mouseX)*ease;
      mouseY+=(targetY-mouseY)*ease;
      influence+=((inside?1:0)-influence)*(1-Math.exp(-elapsed/200));
      const mx=mouseX-width/2,my=mouseY-height/2;
      const scale=Math.min(1.36,Math.max(1,splitWidth/605),height/445);
      const x=splitWidth/2+Math.sin(time*.45)*4+mx*influence*.015;
      const y=height*.425+Math.cos(time*.6)*4+my*influence*.015;
      const amount=splitWidth?progress:0;
      for(const p of points){
        const phase=p.phase+time*(.28+.22*p.depth);
        const shift=(.25+p.depth)*influence;
        const baseX=p.x*width/fieldWidth-amount*(18+42*p.depth),baseY=p.y*height/fieldHeight;
        const dx=baseX-mouseX,dy=baseY-mouseY;
        const push=Math.max(0,1-Math.hypot(dx,dy)/175)**2*.78;
        p.px=motion?baseX+Math.sin(phase)*5+shift*(mx/width*20+dx*push):baseX;
        p.py=motion?baseY+Math.cos(phase*.81)*6+shift*(my/height*16+dy*push):baseY;
        // Fade around the actual copy and scroll cue, including after a resize.
        const center=Math.hypot((p.px-width/2)/clearX,(p.py-copyCenterY)/clearY);
        const cue=Math.hypot((p.px-width/2)/70,(height-p.py-40)/48);
        const fade=Math.max(0,Math.min(1,(center-.96)*1.75,cue-.6));
        const aroundGraph=p.gathers?0:.57;
        p.alpha=(fade*(1-amount)+aroundGraph*amount)*(.23+.44*p.depth);
      }
      ctx.strokeStyle=ink;ctx.lineWidth=.85;
      for(const p of points){
        const q=p.neighbor;
        if(!q)continue;
        ctx.globalAlpha=Math.min(p.alpha,q.alpha)*.45;
        ctx.beginPath();ctx.moveTo(p.px,p.py);ctx.lineTo(q.px,q.py);ctx.stroke();
      }
      for(const p of points)if(p.alpha>.02)symbol(ctx,p,paper,p.accent?accent:ink);
      // Preserve the current step during dismissal, even if Esc interrupted gathering.
      if(open)graphTime=motion?age:Infinity;
      if(amount)drawLoginGraph(ctx,nodes,{x,y,scale,progress:amount,elapsed:graphTime});
    }
    function refresh(){
      cancelAnimationFrame(frame);
      const style=getComputedStyle(el);
      paper=style.backgroundColor;ink=style.color;accent=style.getPropertyValue('--field-accent');
      splitWidth=width*parseFloat(style.getPropertyValue('--login-edge'))/100;
      last=0;
      draw(performance.now());
    }
    repaint.current=refresh;
    gather.current=value=>{
      if(open===value)return;
      from=progress;
      open=value;
      changed=performance.now();
      refresh();
    };
    function resize(){
      const w=el.clientWidth,h=el.clientHeight;
      if(!w || !h)return;
      if(w!==width || h!==height){
        width=w;height=h;
        const ratio=Math.min(2,devicePixelRatio);
        el.width=Math.round(width*ratio);el.height=Math.round(height*ratio);
        ctx.scale(ratio,ratio);ctx.textAlign='center';ctx.textBaseline='middle';
        // A mobile address bar or keyboard should not reshuffle the diagram.
        if(Math.abs(width-fieldWidth)>fieldWidth*.3 || Math.abs(height-fieldHeight)>fieldHeight*.5){
          fieldWidth=width;fieldHeight=height;
          points=scatter(width,height);
          nodes=pickGraph(points);
        }
      }
      copyCenterY=copy.offsetTop+copy.offsetHeight/2;
      clearX=copy.offsetWidth/2+42;
      clearY=copy.offsetHeight/2+28;
      refresh();
    }
    function move(e){
      if(e.pointerType!=='mouse' || reduced.matches || (!open && !hero.contains(e.target)))return;
      if(open && e.clientX>splitWidth){inside=false;return;}
      const rect=el.getBoundingClientRect();
      targetX=e.clientX-rect.left;targetY=e.clientY-rect.top;
      if(!inside){mouseX=targetX;mouseY=targetY;}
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
    hero.addEventListener('pointerleave',leave);
    reduced.addEventListener('change',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      repaint.current=null;gather.current=null;
      cancelAnimationFrame(frame);size.disconnect();view.disconnect();
      document.removeEventListener('pointermove',move);
      document.removeEventListener('input',typing);
      hero.removeEventListener('pointerleave',leave);
      reduced.removeEventListener('change',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[]);
  return <canvas ref={canvas} className="argument-field" aria-hidden="true"/>;
}

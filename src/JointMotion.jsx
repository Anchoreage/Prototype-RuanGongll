import React,{useLayoutEffect,useRef,useState} from 'react';
import {blend,ease,wireMotion} from './workspaceMotion';

function jointChange(before,after,split){
  const joined=split?before:after,separate=split?after:before;
  for(const [id,hub] of joined.points){
    if(hub.node.base!=='J' || separate.points.has(id))continue;
    const members=hub.node.sources.filter(key=>joined.points.get(key)?.node.kind==='prop' &&
      separate.points.has(key));
    if(members.length<2)continue;
    const parts=members.map(key=>({id:key,apart:separate.points.get(key),together:joined.points.get(key)}));
    return {split,hub,parts,before:before.edges,after:after.edges};
  }
}

// Move the real cards so their labels and hit targets stay together. The
// transient hub and its two short links sit underneath the moving cards.
function JointTransition({plan,renderLabel,finish}){
  const {hub,parts,split,before,after}=plan;
  const layer=useRef(null),clock=useRef(null);
  useLayoutEffect(()=>{
    const svg=layer.current.ownerSVGElement;
    const node=id=>svg.querySelector('[data-graph-node="'+CSS.escape(id)+'"]');
    const joint=node(hub.node.id);
    const cards=parts.map(p=>node(p.id));
    const links=layer.current.querySelectorAll('line');
    const badge=layer.current.querySelector('g');
    const paths=svg.querySelectorAll(':scope > path.ge-edge');
    const hidden=joint?[joint]:[];
    const moving=new Set(parts.map(p=>p.id));
    const wires=wireMotion(svg,after,edge=>{
      if(!moving.has(edge.from) && !moving.has(edge.to))return;
      return before.find(old=>old.owner===edge.owner && old.from===edge.from && old.to===edge.to);
    });
    after.forEach((edge,i)=>{
      if(edge.owner===hub.node.id && paths[i])hidden.push(paths[i]);
    });
    for(const el of hidden)el.style.opacity='0';
    const travel=Math.max(...parts.map(({apart:a,together:b})=>Math.hypot(a.x-b.x,a.y-b.y)));
    const duration=400+Math.min(160,travel*.65);
    const last=clock.current;
    const reversing=last?.id===hub.node.id && last.split!==split;
    const from=reversing?last.t:(split?1:0);
    const start=performance.now();
    let frame;
    function draw(t){
      clock.current={id:hub.node.id,split,t};
      const pull=ease(t,0,.85)+.022*(ease(t,.55,.8)-ease(t,.8,1));
      // Open room above and below the hub before closing the horizontal gap.
      const vertical=pull+.75*pull*(1-pull);
      const scale=.55+.5*ease(t,.16,.68)-.05*ease(t,.68,.93);
      layer.current.style.opacity=ease(t,.16,.55);
      badge.setAttribute('transform','translate('+hub.x+' '+hub.y+') scale('+scale+')');
      parts.forEach(({apart:a,together:b},i)=>{
        const x=blend(a.x,b.x,pull),y=blend(a.y,b.y,vertical);
        cards[i].style.transform='translate('+x+'px,'+y+'px)';
        links[i].setAttribute('x1',x);
        links[i].setAttribute('y1',y);
      });
      wires(split?1-pull:pull,split?1-vertical:vertical);
    }
    function tick(now){
      const elapsed=Math.max(0,(now-start)/duration);
      const t=split?from-elapsed:from+elapsed;
      if(split?t<=0:t>=1){finish();return;}
      draw(t);
      frame=requestAnimationFrame(tick);
    }
    draw(from);
    frame=requestAnimationFrame(tick);
    svg.addEventListener('pointerdown',finish,true);
    return ()=>{
      cancelAnimationFrame(frame);
      svg.removeEventListener('pointerdown',finish,true);
      for(const el of hidden)el.style.removeProperty('opacity');
      for(const card of cards)card.style.removeProperty('transform');
      wires(1);
    };
  },[plan]);
  return <g ref={layer} data-joint-motion={split?'split':'join'} aria-hidden="true" pointerEvents="none">
    {parts.map(({id})=><line key={id} x2={hub.x} y2={hub.y} className="edge-J" strokeWidth="1.8"/>)}
    <g className="graph-object relation" aria-current="true">
      <rect x={-hub.hw} y={-hub.hh} width={hub.hw*2} height={hub.hh*2} rx={hub.hh}/>
      {renderLabel(hub.node,hub.hw)}
    </g>
  </g>;
}

export default function JointMotion({points,edges,renderLabel}){
  const previous=useRef(null);
  const [plan,setPlan]=useState(null);
  useLayoutEffect(()=>{
    const old=previous.current,next={points,edges};
    previous.current=next;
    if(!old)return;
    const change=jointChange(old,next,false) || jointChange(old,next,true);
    if(change){
      setPlan(matchMedia('(prefers-reduced-motion: reduce)').matches?null:change);
    }else if(plan && plan.parts.some(({id})=>{
      const a=old.points.get(id),b=points.get(id);
      return !a || !b || a.x!==b.x || a.y!==b.y || a.hw!==b.hw || a.hh!==b.hh;
    }))setPlan(null);
  },[points,edges]);
  return plan?<JointTransition plan={plan} renderLabel={renderLabel} finish={()=>setPlan(null)}/>:null;
}

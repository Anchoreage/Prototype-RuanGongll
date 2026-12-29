import React,{useLayoutEffect,useRef,useState} from 'react';

const blend=(a,b,t)=>a+(b-a)*t;
function ease(t,start,end){
  const x=Math.max(0,Math.min(1,(t-start)/(end-start)));
  return x*x*(3-2*x);
}

// The two routed paths can have different numbers of bends. Sample only the
// affected wires, once at the start, so they travel with the joining boxes.
function wireMotion(svg,{before,after,parts,target}){
  const paths=svg.querySelectorAll(':scope > path.ge-edge');
  const ids=new Set(parts.map(p=>p.node.id));
  const moving=[];
  function sample(d){
    const curve=document.createElementNS(svg.namespaceURI,'path');
    curve.setAttribute('d',d);
    const length=curve.getTotalLength();
    return Array.from({length:41},(_,i)=>curve.getPointAtLength(length*i/40));
  }
  after.forEach((edge,i)=>{
    const from=edge.from===target.node.id;
    if(!from && edge.to!==target.node.id)return;
    const old=before.find(e=>e.owner===edge.owner && (from?
      ids.has(e.from) && e.to===edge.to:ids.has(e.to) && e.from===edge.from));
    const path=paths[i];
    if(!path || !old || old.path===edge.path)return;
    const start=sample(old.path),end=sample(edge.path);
    let last=edge.path;
    moving.push(t=>{
      // An immediate undo or reconnect may already have reused this SVG path.
      if(path.getAttribute('d')!==last)return;
      last=t>=1?edge.path:'M'+start.map((p,j)=>
        blend(p.x,end[j].x,t)+' '+blend(p.y,end[j].y,t)).join(' L');
      path.setAttribute('d',last);
    });
  });
  return t=>moving.forEach(update=>update(t));
}

// Animate a transient layer in the SVG's own coordinates. It has no hit
// targets or draft state. A new operation can interrupt it immediately.
function Converge({plan,renderLabel,onFinish}){
  const {target,parts,oldLabels,labels}=plan;
  const layer=useRef(null);
  const [t,setTime]=useState(0);
  useLayoutEffect(()=>{
    const svg=layer.current.ownerSVGElement;
    const box=svg.querySelector('[data-graph-node="'+CSS.escape(target.node.id)+'"]');
    if(!box)return;
    const wires=wireMotion(svg,plan);
    wires(0);
    box.style.opacity='0';
    const travel=Math.max(...parts.map(p=>Math.hypot(p.x-target.x,p.y-target.y)));
    const duration=450+Math.min(140,travel*.65);
    const start=performance.now();
    let frame;
    function tick(now){
      const progress=Math.max(0,(now-start)/duration);
      if(progress>=1){onFinish();return;}
      wires(ease(progress,0,.72));
      setTime(progress);
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    svg.addEventListener('pointerdown',onFinish,true);
    return ()=>{
      cancelAnimationFrame(frame);
      svg.removeEventListener('pointerdown',onFinish,true);
      box.style.removeProperty('opacity');
      wires(1);
    };
  },[plan]);

  const pull=ease(t,0,.72);
  // Round the joining rims, compress slightly at contact, then settle using
  // a damped spring. Time the text handoff by distance, even on diagonal pulls.
  const u=Math.max(0,t-.42);
  const spring=1-Math.exp(-11*u)*(Math.cos(14*u)+11/14*Math.sin(14*u));
  const contact=ease(t,.12,.43);
  const forms=parts.map(p=>{
    const x=blend(p.x,target.x,pull),y=blend(p.y,target.y,pull);
    const hw=blend(p.hw*(1-.13*contact),target.hw,spring);
    const hh=blend(p.hh*(1-.08*contact),target.hh,spring);
    return {key:p.node.id,x:x-hw,y:y-hh,width:hw*2,height:hh*2,rx:7+5*(contact-spring)};
  });
  const [a,b]=forms;
  const separation=Math.max(Math.abs(a.x+a.width/2-b.x-b.width/2)*2/(a.width+b.width),
    Math.abs(a.y+a.height/2-b.y-b.height/2)*2/(a.height+b.height));
  const fade=ease(separation,.88,1.42);
  return <g ref={layer} data-identity-motion="" aria-hidden="true" pointerEvents="none">
    <g className="aw-merge-shell">
      {/* All fills above all strokes produce one continuous outline at contact. */}
      {forms.map(({key,...rect})=><rect key={key} data-merge-source="" {...rect} stroke="#183960"
        strokeWidth={2.5+1.5*contact} fill="white"/>)}
      {forms.map(({key,...rect})=><rect key={key} {...rect} fill="white"/>)}
    </g>
    {parts.map((p,i)=>{
      const form=forms[i];
      return <g key={p.node.id} className="graph-object prop" opacity={fade}
        transform={'translate('+(form.x+form.width/2)+' '+(form.y+form.height/2)+') scale('+Math.min(1,form.width/(2*p.hw))+')'}>
        {renderLabel(p.node,p.hw,oldLabels?.get(p.node.id))}
      </g>;
    })}
    <g className="graph-object prop" opacity={1-ease(separation,.16,1.02)}
      transform={'translate('+target.x+' '+target.y+')'}>
      {renderLabel(target.node,target.hw,labels?.get(target.node.id))}
    </g>
  </g>;
}

export default function IdentityMotion({points,excerpts,edges,renderLabel}){
  const previous=useRef(null);
  const [plan,setPlan]=useState(null);
  useLayoutEffect(()=>{
    const old=previous.current;
    previous.current={points,excerpts,edges};
    if(!old)return;
    if(plan && (edges!==plan.after || excerpts!==plan.labels)){
      // Layout persistence can re-create the same geometry on the next paint.
      const card=points.get(plan.target.node.id);
      if(!card || card.x!==plan.target.x || card.y!==plan.target.y ||
        card.hw!==plan.target.hw || card.hh!==plan.target.hh || excerpts!==plan.labels)setPlan(null);
    }
    for(const [id,target] of points){
      if(!target.node.identity || old.points.has(id))continue;
      const members=new Set(target.node.members);
      const parts=Array.from(old.points.values()).filter(p=>p.node.kind==='prop' &&
        p.node.members.every(key=>members.has(key)));
      if(parts.length<2 || matchMedia('(prefers-reduced-motion: reduce)').matches)continue;
      setPlan({target,parts,oldLabels:old.excerpts,labels:excerpts,before:old.edges,after:edges});
      break;
    }
  },[points,edges,excerpts]);
  return plan?<Converge plan={plan} renderLabel={renderLabel} onFinish={()=>setPlan(null)}/>:null;
}

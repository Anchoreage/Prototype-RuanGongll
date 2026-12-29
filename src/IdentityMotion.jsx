import React,{useLayoutEffect,useRef,useState} from 'react';

const blend=(a,b,t)=>a+(b-a)*t;
function ease(t,start,end){
  const x=Math.max(0,Math.min(1,(t-start)/(end-start)));
  return x*x*(3-2*x);
}

// The two routed paths can have different numbers of bends. Sample only the
// affected wires, once at the start, so they travel with the moving boxes.
function wireMotion(svg,{before,after,parts,group,split}){
  const paths=svg.querySelectorAll(':scope > path.ge-edge');
  const ids=new Set(parts.map(p=>p.node.id));
  const wasMoving=id=>split?id===group.node.id:ids.has(id);
  const isMoving=id=>split?ids.has(id):id===group.node.id;
  const moving=[];
  function sample(d){
    const curve=document.createElementNS(svg.namespaceURI,'path');
    curve.setAttribute('d',d);
    const length=curve.getTotalLength();
    return Array.from({length:41},(_,i)=>curve.getPointAtLength(length*i/40));
  }
  after.forEach((edge,i)=>{
    const from=isMoving(edge.from);
    if(!from && !isMoving(edge.to))return;
    const old=before.find(e=>e.owner===edge.owner && (from?
      wasMoving(e.from) && e.to===edge.to:wasMoving(e.to) && e.from===edge.from));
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
function IdentityTransition({plan,renderLabel,onFinish}){
  const {group,parts,split,destinations,partLabels,groupLabels}=plan;
  const layer=useRef(null),playhead=useRef(null);
  const [t,setTime]=useState(split?1:0);
  useLayoutEffect(()=>{
    const svg=layer.current.ownerSVGElement;
    const boxes=destinations.map(p=>svg.querySelector('[data-graph-node="'+CSS.escape(p.node.id)+'"]'));
    if(boxes.some(box=>!box)){onFinish();return;}
    const wires=wireMotion(svg,plan);
    for(const box of boxes)box.style.opacity='0';
    const travel=Math.max(...parts.map(p=>Math.hypot(p.x-group.x,p.y-group.y)));
    const duration=450+Math.min(140,travel*.65);
    // The same timeline runs both ways. Skip the settled tail on release,
    // and reverse an interrupted gesture exactly where the last frame left it.
    const last=playhead.current;
    const reversing=last?.id===group.node.id && last.split!==split;
    const from=reversing?last.time:(split?0.8:0);
    function draw(time){
      playhead.current={id:group.node.id,split,time};
      const pull=ease(time,0,.72);
      wires(split?1-pull:pull);
      setTime(time);
    }
    draw(from);
    const start=performance.now();
    let frame;
    function tick(now){
      const elapsed=Math.max(0,(now-start)/duration);
      const time=split?from-elapsed:from+elapsed;
      if(split?time<=0:time>=1){onFinish();return;}
      draw(time);
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    svg.addEventListener('pointerdown',onFinish,true);
    return ()=>{
      cancelAnimationFrame(frame);
      svg.removeEventListener('pointerdown',onFinish,true);
      for(const box of boxes)box.style.removeProperty('opacity');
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
    const x=blend(p.x,group.x,pull),y=blend(p.y,group.y,pull);
    const hw=blend(p.hw*(1-.13*contact),group.hw,spring);
    const hh=blend(p.hh*(1-.08*contact),group.hh,spring);
    return {key:p.node.id,x:x-hw,y:y-hh,width:hw*2,height:hh*2,rx:7+5*(contact-spring)};
  });
  const [a,b]=forms;
  const separation=Math.max(Math.abs(a.x+a.width/2-b.x-b.width/2)*2/(a.width+b.width),
    Math.abs(a.y+a.height/2-b.y-b.height/2)*2/(a.height+b.height));
  const fade=ease(separation,.84,1.24);
  // A dissolved group has no selection outline. Ease back to the idle rim.
  const rim=split?0.2+0.8*ease(t,0,.24):1;
  return <g ref={layer} data-identity-motion={split?'split':'merge'} aria-hidden="true" pointerEvents="none">
    <g className="aw-merge-shell">
      {/* All fills above all strokes produce one continuous outline at contact. */}
      {forms.map(({key,...rect})=><rect key={key} data-merge-source="" {...rect} stroke="#183960"
        strokeOpacity={rim} strokeWidth={2.5+1.5*contact} fill="white"/>)}
      {forms.map(({key,...rect})=><rect key={key} {...rect} fill="white"/>)}
    </g>
    {parts.map((p,i)=>{
      const form=forms[i];
      return <g key={p.node.id} className="graph-object prop" opacity={fade}
        transform={'translate('+(form.x+form.width/2)+' '+(form.y+form.height/2)+') scale('+Math.min(1,form.width/(2*p.hw))+')'}>
        {renderLabel(p.node,p.hw,partLabels?.get(p.node.id))}
      </g>;
    })}
    <g className="graph-object prop" opacity={1-ease(separation,.32,.98)}
      transform={'translate('+group.x+' '+group.y+')'}>
      {renderLabel(group.node,group.hw,groupLabels?.get(group.node.id))}
    </g>
  </g>;
}

// Only animate a full partition of the same propositions. A subgroup that
// survives dissolution is itself a single moving rectangle.
function identityChange(before,after,split){
  const joined=split?before:after,separate=split?after:before;
  for(const [id,group] of joined.points){
    if(!group.node.identity || separate.points.has(id))continue;
    const members=new Set(group.node.members);
    const parts=Array.from(separate.points.values()).filter(p=>p.node.kind==='prop' &&
      p.node.members.every(key=>members.has(key)));
    if(parts.length<2 || parts.reduce((n,p)=>n+p.node.members.length,0)!==members.size)continue;
    return {group,parts,split,destinations:split?parts:[group],
      groupLabels:joined.excerpts,partLabels:separate.excerpts,
      before:before.edges,after:after.edges,labels:after.excerpts};
  }
}

export default function IdentityMotion({points,excerpts,edges,renderLabel}){
  const previous=useRef(null);
  const [plan,setPlan]=useState(null);
  useLayoutEffect(()=>{
    const old=previous.current;
    const next={points,excerpts,edges};
    previous.current=next;
    if(!old)return;
    const change=identityChange(old,next,false) || identityChange(old,next,true);
    if(change){
      setPlan(matchMedia('(prefers-reduced-motion: reduce)').matches?null:change);
    }else if(plan && (edges!==plan.after || excerpts!==plan.labels)){
      // Layout persistence can re-create the same geometry on the next paint.
      if(excerpts!==plan.labels || plan.destinations.some(p=>{
        const card=points.get(p.node.id);
        return !card || card.x!==p.x || card.y!==p.y || card.hw!==p.hw || card.hh!==p.hh;
      }))setPlan(null);
    }
  },[points,edges,excerpts]);
  return plan?<IdentityTransition plan={plan} renderLabel={renderLabel} onFinish={()=>setPlan(null)}/>:null;
}

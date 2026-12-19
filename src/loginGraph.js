import {GUIDE_EXAMPLE,expression} from './data.js';

// The second half of the course example: combine P6 and P8, match P3,
// then support P9. Reuse the field's own objects, including their motion.
const {props,rels}=GUIDE_EXAMPLE;
const relation=id=>rels.find(item=>item.id===id);
const support=relation('R7');
const match=relation(support.sources[0]);
const [a,b]=relation(match.sources[0]).sources;
const formula=expression(support.id,props,rels).toUpperCase();
// Guide §6.3: J and M share a single ⊕. The support stem leaves M's target.
const layout=[
  [a,-91,-128,0],[b,91,-128,0],['join',0,-66,1],
  [match.target,0,0,2],['dot',0,63,3],[support.target,0,128,4]
];
const links=[[0,2],[1,2],[2,3],[3,4],[4,5]];
const halfHeight=17;
const clamp=x=>Math.min(1,Math.max(0,x));
const mix=(from,to,t)=>from+(to-from)*t;

export function pickGraph(points){
  return layout.map(([key,x,y,arrival])=>{
    const source=points.find(p=>p.label===key || p.kind===key);
    if(source)source.gathers=true;
    return {key,x,y,arrival,source};
  });
}

function wire(ctx,from,to,light,progress){
  const {px:x,py:y}=from;
  const arrow=to.key.startsWith('P');
  const end=to.py-(arrow?halfHeight+2:0);
  const dx=to.px-x,dy=end-y;
  ctx.beginPath();
  ctx.moveTo(x,y);
  if(to.key==='join'){
    const bend=Math.min(14,Math.abs(dx),Math.abs(dy));
    ctx.lineTo(x,end-bend);
    ctx.quadraticCurveTo(x,end,x+Math.sign(dx)*bend,end);
  }
  ctx.lineTo(to.px,end);
  const length=Math.abs(dx)+Math.abs(dy);
  ctx.setLineDash([length*progress,length+1]);
  ctx.strokeStyle='#7498d4';ctx.lineWidth=1.4;
  ctx.stroke();
  if(light>0 && light<1){
    ctx.strokeStyle='#245adc';ctx.lineWidth=2.3;
    ctx.setLineDash([length*.45,length*2]);
    ctx.lineDashOffset=length*(.45-light*1.45);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineDashOffset=0;
  if(arrow && progress>.96){
    ctx.beginPath();
    ctx.moveTo(to.px-4,end-6);
    ctx.lineTo(to.px,end);
    ctx.lineTo(to.px+4,end-6);
    ctx.strokeStyle='#345fa9';ctx.lineWidth=1.7;ctx.stroke();
  }
}

export function drawLoginGraph(ctx,nodes,frame){
  const {x,y,scale,progress,elapsed}=frame;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  // Wash out both the scattered symbols and the fine grid behind the figure.
  ctx.save();
  ctx.globalAlpha=progress;
  ctx.translate(0,8);
  ctx.scale(1,1.12);
  const wash=ctx.createRadialGradient(0,0,110,0,0,274);
  wash.addColorStop(0,'#fff');
  wash.addColorStop(.44,'rgba(255,255,255,.96)');
  wash.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=wash;
  ctx.fillRect(-274,-274,548,548);
  ctx.restore();
  const gatheredAt=.96;
  const gather=clamp(progress/gatheredAt);
  for(const node of nodes){
    const p=node.source;
    node.px=mix(p?(p.px-x)/scale:node.x*1.6,node.x,gather);
    node.py=mix(p?(p.py-y)/scale:node.y*1.6,node.y,gather);
  }
  ctx.lineCap='round';
  ctx.lineJoin='round';
  const lines=clamp((progress-gatheredAt)/(1-gatheredAt));
  const pulse=(elapsed-1000)/380;
  ctx.globalAlpha=lines;
  if(lines>0)for(const [i,j] of links)wire(ctx,nodes[i],nodes[j],pulse-nodes[i].arrival,lines);
  for(const node of nodes){
    const {key,px,py}=node;
    const final=node===nodes.at(-1);
    ctx.save();
    ctx.globalAlpha=clamp(progress*2);
    ctx.translate(px,py);
    const size=.46+.54*progress;
    ctx.scale(size,size);
    ctx.beginPath();
    if(key.startsWith('P')){
      ctx.roundRect(-29,-halfHeight,58,halfHeight*2,4);
      ctx.shadowColor='#1d4f9b1f';ctx.shadowBlur=10;ctx.shadowOffsetY=3;
      const lit=final?clamp((pulse-node.arrival+.45)/.55):0;
      ctx.fillStyle='#fff';ctx.fill();
      ctx.shadowColor='transparent';
      if(lit){ctx.fillStyle='rgba(24,62,129,'+lit+')';ctx.fill();}
      ctx.strokeStyle=final?'#183e81':'#6386cb';ctx.lineWidth=1.25;ctx.stroke();
      ctx.font='500 15px "Workspace Mono",monospace';
      ctx.fillStyle=lit>.5?'white':'#204788';
      ctx.fillText(key,0,.5);
    }else{
      const r=key==='join'?12:5.5;
      ctx.arc(0,0,r,0,Math.PI*2);
      ctx.strokeStyle='#3366c1';ctx.lineWidth=1.6;
      ctx.fillStyle=key==='dot'?'#3366c1':'#f8fbff';
      ctx.fill();ctx.stroke();
      if(key==='join'){
        ctx.beginPath();ctx.moveTo(-5,0);ctx.lineTo(5,0);ctx.moveTo(0,-5);ctx.lineTo(0,5);ctx.stroke();
      }
    }
    // A single highlight follows the four segments; no repeating flashes.
    const phase=pulse-node.arrival;
    if(Math.abs(phase)<.45){
      ctx.lineWidth=8;ctx.strokeStyle='rgba(75,139,255,'+(.18*(1-Math.abs(phase)/.45))+')';
      ctx.stroke();
    }
    ctx.restore();
  }
  const caption=clamp((elapsed-2500)/420)*clamp((5450-elapsed)/850);
  if(caption>0){
    ctx.globalAlpha=caption*progress;
    ctx.font='500 12px "Workspace Mono",monospace';
    ctx.fillStyle='#526e9a';
    ctx.fillText(formula,0,179);
  }
  ctx.restore();
}

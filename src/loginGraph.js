import {GUIDE_EXAMPLE,expression} from './data.js';

// The second half of the course example: combine P6 and P8, match P3,
// then support P9. Reuse the field's own objects, including their motion.
const {props,rels,text}=GUIDE_EXAMPLE;
const relation=id=>rels.find(item=>item.id===id);
const support=relation('R7');
const match=relation(support.sources[0]);
const [a,b]=relation(match.sources[0]).sources;
const formula=expression(support.id,props,rels).toUpperCase();
const debt=props.find(p=>p.id===b);
const amount=text.slice(debt.start,debt.end).match(/\d+元/)?.[0];
const meanings={
  [a]:'应按约付报酬',[b]:amount?'尚欠 '+amount:'尚欠劳务报酬',
  [match.target]:'可请求支付欠款',[support.target]:amount?'应支付 '+amount:'应支付欠款'
};
export const loginExampleDescription=Object.entries(meanings).map(([id,meaning])=>id+' '+meaning).join('，')+'。'+formula;
// Guide §6.3: J and M share a single ⊕. The support stem leaves M's target.
const layout=[
  [a,-91,-128,0],[b,91,-128,0],['join',0,-66,1],
  [match.target,0,0,2],['dot',0,63,3],[support.target,0,128,4]
];
const links=[[0,2],[1,2],[2,3],[3,4],[4,5]];
const halfHeight=19;
export const GRAPH_HANDOFF=1/6;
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

function clearBehind(ctx,x,y,width,height,opacity){
  ctx.save();
  ctx.globalAlpha=opacity;
  ctx.translate(x,y);
  ctx.scale(width,height);
  const wash=ctx.createRadialGradient(0,0,.56,0,0,1);
  wash.addColorStop(0,'#fff');
  wash.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=wash;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}

export function drawLoginGraph(ctx,nodes,frame){
  const {x,y,scale,progress,elapsed,retreat=0}=frame;
  if(retreat>=1)return;
  // Retrace the explanation from the conclusion back to the two premises.
  const steps=nodes.at(-1).arrival+1;
  const remaining=steps*(1-retreat);
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  // Protect the upper fork and the stem without hiding the whole circle field.
  clearBehind(ctx,0,-100,210,104,progress*(1-retreat));
  clearBehind(ctx,0,45,112,214,progress*(1-retreat));
  const gatheredAt=.96;
  const gather=clamp((progress-GRAPH_HANDOFF)/(gatheredAt-GRAPH_HANDOFF));
  for(const node of nodes){
    const p=node.source;
    node.px=p?mix((p.px-x)/scale,node.x,gather):node.x;
    node.py=p?mix((p.py-y)/scale,node.y,gather):node.y;
  }
  ctx.lineCap='round';
  ctx.lineJoin='round';
  const lines=clamp((progress-gatheredAt)/(1-gatheredAt));
  const pulse=(elapsed-1000)/380;
  ctx.globalAlpha=lines;
  if(lines>0)for(const [i,j] of links){
    const length=lines*clamp(remaining-nodes[i].arrival-.5);
    if(length>0)wire(ctx,nodes[i],nodes[j],length===1?pulse-nodes[i].arrival:0,length);
  }
  for(const node of nodes){
    const {key,px,py}=node;
    const visible=clamp(remaining-node.arrival);
    if(!visible)continue;
    const final=node===nodes.at(-1);
    ctx.save();
    // Only the circles travel in from the background. Proposition labels
    // appear in place when the diagram is ready to connect.
    ctx.globalAlpha=visible*(node.source?clamp(progress/GRAPH_HANDOFF):clamp((gather-.68)/.32));
    ctx.translate(px,py);
    const size=(.46+.54*progress)*visible;
    ctx.scale(size,size);
    ctx.beginPath();
    if(key.startsWith('P')){
      ctx.roundRect(-80,-halfHeight,160,halfHeight*2,5);
      ctx.shadowColor='#1d4f9b1f';ctx.shadowBlur=10;ctx.shadowOffsetY=3;
      const lit=final?clamp((pulse-node.arrival+.45)/.55):0;
      ctx.fillStyle='#fff';ctx.fill();
      ctx.shadowColor='transparent';
      if(lit){ctx.fillStyle='rgba(24,62,129,'+lit+')';ctx.fill();}
      ctx.strokeStyle=final?'#183e81':'#6386cb';ctx.lineWidth=1.25;ctx.stroke();
      ctx.font='600 14px "Workspace Mono",monospace';
      ctx.fillStyle=lit>.5?'white':'#204788';
      ctx.fillText(key,-58,.5);
      ctx.font='500 14px system-ui,sans-serif';
      ctx.fillText(meanings[key],14,.5,114);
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
  ctx.restore();
}

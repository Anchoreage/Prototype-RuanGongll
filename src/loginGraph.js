import {GUIDE_EXAMPLE} from './data';

// The second half of the course example: combine P6 and P8, match P3,
// then support P9. Reuse the field's own objects, including their motion.
const relation=id=>GUIDE_EXAMPLE.rels.find(item=>item.id===id);
const [a,b]=relation('R5').sources;
const layout=[
  [a,-144,-140,0],[b,12,-140,0],['join',-66,-44,1],[relation('R6').target,116,-44,1],
  ['ring',25,37,2],['dot',25,92,3],[relation('R7').target,25,150,4]
];
const links=[[0,2,0],[1,2,0],[2,4,1],[3,4,1],[4,5,2],[5,6,3]];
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
  const dx=to.px-x,dy=to.py-y;
  const bend=Math.sign(dx)*Math.min(20,Math.abs(dx),Math.abs(dy));
  ctx.beginPath();
  ctx.moveTo(x,y);
  if(Math.abs(dx)>30){
    ctx.lineTo(x,to.py-Math.abs(bend));
    ctx.quadraticCurveTo(x,to.py,x+bend,to.py);
  }
  ctx.lineTo(to.px,to.py);
  const length=Math.abs(dx)+Math.abs(dy);
  ctx.setLineDash([length*progress,length+1]);
  ctx.strokeStyle='#88a8e2';ctx.lineWidth=1.5;
  ctx.stroke();
  if(light>0 && light<1){
    ctx.strokeStyle='#245adc';ctx.lineWidth=2.3;
    ctx.setLineDash([length*.45,length*2]);
    ctx.lineDashOffset=length*(.45-light*1.45);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

export function drawLoginGraph(ctx,nodes,frame){
  const {x,y,scale,progress,elapsed}=frame;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  for(const node of nodes){
    const p=node.source;
    node.px=mix(p?(p.px-x)/scale:node.x*1.6,node.x,progress);
    node.py=mix(p?(p.py-y)/scale:node.y*1.6,node.y,progress);
  }
  ctx.lineCap='round';
  const lines=clamp((progress-.68)/.32);
  const pulse=(elapsed-1000)/380;
  ctx.globalAlpha=lines;
  if(lines>0)for(const [i,j,level] of links)wire(ctx,nodes[i],nodes[j],pulse-level,lines);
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
      ctx.roundRect(-36,-21,72,42,8);
      ctx.shadowColor='#1d4f9b24';ctx.shadowBlur=13;ctx.shadowOffsetY=4;
      const lit=final && pulse>=node.arrival-.4;
      ctx.fillStyle=lit?'#183e81':'#fff';ctx.fill();
      ctx.shadowColor='transparent';
      ctx.strokeStyle=final?'#183e81':'#6386cb';ctx.lineWidth=1.4;ctx.stroke();
      ctx.font='500 18px "Workspace Mono",monospace';
      ctx.fillStyle=lit?'white':'#204788';
      ctx.fillText(key,0,.5);
    }else{
      const r=key==='join'?16:8;
      ctx.arc(0,0,r,0,Math.PI*2);
      ctx.strokeStyle='#3366c1';ctx.lineWidth=1.8;
      ctx.fillStyle=key==='dot'?'#3366c1':'#f8fbff';
      ctx.fill();ctx.stroke();
      if(key==='join'){
        ctx.beginPath();ctx.moveTo(-6,0);ctx.lineTo(6,0);ctx.moveTo(0,-6);ctx.lineTo(0,6);ctx.stroke();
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

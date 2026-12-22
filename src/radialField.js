import {GRAPH_HANDOFF,graphClearance} from './loginGraph.js';

// Interpolate in a small palette once, so the entire field can share a
// continuous colour wave without constructing CSS colours in every frame.
const stops=[[50,96,255],[91,89,226],[170,73,158],[255,61,67],[255,136,28],[255,190,15]];
const colours=Array.from({length:256},(_,i)=>{
  const at=i/255*(stops.length-1);
  const left=Math.floor(at),right=Math.ceil(at);
  return 'rgb('+stops[left].map((c,j)=>Math.round(c+(stops[right][j]-c)*(at-left))).join(',')+')';
});
const clamp=x=>Math.min(1,Math.max(0,x));

const tau=Math.PI*2;

// The wave moves across a stable, jittered grid of particle anchors.
export function scatterSymbols(width,height){
  const stride=Math.max(27,Math.min(43,width/39),Math.sqrt(width*height/1450));
  const columns=Math.ceil(width/stride),rows=Math.ceil(height/(stride*.91));
  const points=[];
  let marker=0;
  for(let row=0;row<rows;row++){
    for(let col=0;col<columns;col++){
      const x=(col+.32+row%2*.36+(Math.random()-.5)*.62)/columns;
      const y=(row+.5+(Math.random()-.5)*.64)/rows;
      // One relation marker per dozen, with no repeating columns.
      const slot=points.length%36;
      if(slot%12===0)marker=slot+Math.floor(Math.random()*12);
      const kind=slot!==marker?'dot':slot<12?'join':'ring';
      points.push({x,y,kind,phase:Math.random()*tau,depth:Math.random()});
    }
  }
  return points;
}

function drawParticle(ctx,p,ux,uy,weight,size){
  const {px:x,py:y,kind}=p;
  ctx.beginPath();
  if(kind==='dot'){
    // A round cap becomes a directional dash as the wave passes it.
    const half=(.025+2.65*weight*weight)*size;
    ctx.lineWidth=(.86+2.36*weight)*size;
    ctx.moveTo(x-ux*half,y-uy*half);
    ctx.lineTo(x+ux*half,y+uy*half);
  }else{
    const r=(.84+(kind==='join'?5.3:3.1)*weight)*size;
    ctx.lineWidth=(.86+.56*weight)*size;
    ctx.arc(x,y,r,0,tau);
    if(kind==='join'){
      ctx.moveTo(x-r*.48,y);ctx.lineTo(x+r*.48,y);
      ctx.moveTo(x,y-r*.48);ctx.lineTo(x,y+r*.48);
    }
  }
  ctx.stroke();
}

export function drawSymbols(ctx,points,{width,height,time,mouseX,mouseY,influence,progress,retreat=0,graph,copyCenterY,clearX,clearY}){
  if(retreat>=1)return;
  const follow=influence*.75;
  const cx=width*.5+(mouseX-width*.5)*follow+width*.125*Math.sin(time*.67)*(1-follow);
  const cy=height*.48+(mouseY-height*.48)*follow+height*.13*Math.cos(time*.81)*(1-follow);
  const radius=Math.max(210,Math.min(760,Math.max(width*.45,280),height*.66,Math.hypot(width,height)*.35));
  const crest=.68+.075*Math.sin(time*1.63);
  const vx=Math.cos(time*.73),vy=Math.sin(time*.73);
  const shrink=1-retreat*retreat*(3-2*retreat);
  const size=Math.min(1,.69+width/1500)*(1-.2*progress)*shrink;
  const opacity=1-retreat*retreat;
  ctx.lineCap='round';
  for(const p of points){
    const x=p.x*width+Math.sin(time*.94+p.phase)*5;
    const y=p.y*height+Math.cos(time*.83+p.phase)*6;
    const dx=x-cx,dy=y-cy;
    const length=Math.sqrt(dx*dx+dy*dy)||1;
    const ux=dx/length,uy=dy/length;
    const r=length/radius;
    // Rotate a soft, uneven wavefront around the focus. Displacing the
    // anchors moves the particles in and out of the crest without respawning.
    const wave=crest+.092*Math.sin(ux*3.6+time)*Math.cos(uy*4-time*.7);
    const band=clamp(1-((r-wave)/(r<wave ? .58 : .42))**2);
    const weight=band*(.53+.47*p.depth);
    const push=length*clamp(1-r/1.06)*(.55+.09*Math.sin(time*1.25+p.phase));
    p.px=x+ux*push;
    p.py=y+uy*push;
    const clear=clamp((((p.px-width*.5)/clearX)**4+((p.py-copyCenterY)/clearY)**4-.92)*.85);
    const room=progress && graph?graphClearance(p.px,p.py,graph):1;
    const fade=clear+(room-clear)*progress;
    const colour=.36+.51*Math.sin((dx*vx+dy*vy)*2.72/radius+time*1.25)
      +.18*Math.cos((dx*vy-dy*vx)*4/radius-time*.8);
    ctx.strokeStyle=colours[Math.round(clamp(colour)*255)];
    ctx.globalAlpha=opacity*fade*(.44+.56*band)*(p.gathers?clamp(1-progress/GRAPH_HANDOFF):1-progress*.32);
    drawParticle(ctx,p,ux,uy,weight,size);
  }
}

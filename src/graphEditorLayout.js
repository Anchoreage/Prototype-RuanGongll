import {layoutFigure} from './graphLayout.js';

export const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
export const nodeCaption=n=>n.number+' · '+(n.kind==='prop'?n.label:n.type);

// The guide projection joins several semantic objects. In the editor each
// object gets its own rectangular port, using the same ranking and routing.
function parts(nodes) {
  const adjacent=new Map(nodes.map(n=>[n.id,new Set()]));
  const outgoing=new Map(nodes.map(n=>[n.id,[]]));
  function connect(from,to,r,arrow) {
    if (!adjacent.has(from) || !adjacent.has(to)) return;
    adjacent.get(from).add(to);adjacent.get(to).add(from);
    outgoing.get(from).push({from,to,owner:r.id,type:r.base,arrow});
  }
  for (const r of nodes) if (r.kind==='relation') {
    for (const id of r.sources) connect(id,r.id,r,!['J','I'].includes(r.base));
    if (r.target) connect(r.id,r.target,r,true);
  }
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const seen=new Set(),groups=[];
  for (const n of nodes) {
    if (seen.has(n.id)) continue;
    if (!adjacent.get(n.id).size) {
      if (!groups.at(-1)?.loose) groups.push({loose:[]});
      groups.at(-1).loose.push(n);
      continue;
    }
    const ids=new Set([n.id]);
    for (const id of ids) {
      seen.add(id);
      for (const other of adjacent.get(id)) ids.add(other);
    }
    const boxes=Array.from(ids,id=>({id,caption:[nodeCaption(byId.get(id))]}));
    groups.push(layoutFigure(boxes,Array.from(ids).flatMap(id=>outgoing.get(id))));
  }
  return {groups,byId};
}

export function editorLayout(nodes,viewportWidth) {
  const {groups,byId}=parts(nodes);
  viewportWidth=Math.max(viewportWidth,310,...nodes.map(n=>nodeCaption(n).length*10+48));
  const width=Math.max(310,viewportWidth,...groups.map(g=>g.width?Math.ceil(g.width*1.16):0));
  const points=new Map(),edges=[];
  let top=0;
  for (const group of groups) {
    if (group.loose) {
      // Keep disconnected sentences in text order and ready to connect.
      const cell=Math.max(130,...group.loose.map(n=>nodeCaption(n).length*10+48));
      const count=Math.max(1,Math.min(5,Math.floor(viewportWidth/cell)));
      const pitch=Math.min(190,viewportWidth/count);
      group.loose.forEach((node,i)=>{
        const row=Math.floor(i/count),n=Math.min(count,group.loose.length-row*count);
        const x=viewportWidth/2+(i%count-(n-1)/2)*pitch;
        points.set(node.id,{node,x,y:top+47+row*78,hw:Math.max(51,nodeCaption(node).length*5+13),hh:20});
      });
      top+=Math.ceil(group.loose.length/count)*78+12;
    } else {
      const sx=clamp(viewportWidth/group.width,1.16,1.46),sy=1.5;
      const left=Math.max(0,(viewportWidth-group.width*sx)/2);
      const map=p=>({x:left+p.x*sx,y:top+p.y*sy});
      for (const [id,p] of group.positions) {
        points.set(id,{...map(p),hw:p.hw*sx,hh:p.hh*sy,node:byId.get(id)});
      }
      for (const edge of group.paths) edges.push({...edge,points:edge.points.map(map)});
      top+=group.height*sy;
    }
  }
  return {points,edges,width,height:top+8};
}

export function placedLayout(base,positions) {
  const points=new Map(base.points);
  let height=base.height;
  for (const [id,p] of positions) {
    const point=points.get(id);
    if (!point || !Number.isFinite(p?.x) || !Number.isFinite(p.y)) continue;
    const x=clamp(p.x*base.width,point.hw+6,base.width-point.hw-6);
    const y=clamp(p.y,point.hh+6,base.height+800);
    points.set(id,{...point,x,y,moved:true});
    height=Math.max(height,y+46);
  }
  return {...base,points,height};
}

export function alignedPoint(points,id,x,y,threshold) {
  const guides={};
  for (const p of points.values()) {
    if (p.node.id===id) continue;
    if (Math.abs(x-p.x)<Math.min(threshold,Math.abs(x-(guides.x??Infinity)))) guides.x=p.x;
    if (Math.abs(y-p.y)<Math.min(threshold,Math.abs(y-(guides.y??Infinity)))) guides.y=p.y;
  }
  return {x:guides.x??x,y:guides.y??y,guides};
}

export function editorPath(edge,a,b) {
  if (a.moved || b.moved) {
    if (Math.abs(a.x-b.x)<a.hw+b.hw+18 && Math.abs(a.y-b.y)>a.hh+b.hh) {
      const dir=Math.sign(b.y-a.y),mid=(a.y+b.y)/2;
      return `M${a.x} ${a.y+dir*a.hh} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y-dir*b.hh}`;
    }
    const dir=b.x>=a.x?1:-1,mid=(a.x+b.x)/2;
    return `M${a.x+dir*a.hw} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${b.x-dir*b.hw} ${b.y}`;
  }
  const [first,...rest]=edge.points;
  let path='M'+first.x+' '+first.y,previous=first;
  for (const p of rest) {
    const mid=(previous.x+p.x)/2;
    path+=p.y===previous.y ? ' H'+p.x : ` C${mid} ${previous.y} ${mid} ${p.y} ${p.x} ${p.y}`;
    previous=p;
  }
  return path;
}

// Walk each direction independently. Branches sharing a premise do not
// become upstream of one another. A claim cycle must terminate here too.
export function traceNodes(edges,focusId) {
  function walk(from,to) {
    const next=new Map();
    for (const e of edges) {
      if (!next.has(e[from])) next.set(e[from],[]);
      next.get(e[from]).push(e[to]);
    }
    const result=new Set([focusId]);
    for (const id of result) for (const n of next.get(id)||[]) result.add(n);
    return result;
  }
  return {up:walk('to','from'),down:walk('from','to')};
}

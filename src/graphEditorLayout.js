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
  const seen=new Set(),groups=[],loose=[];
  for (const n of nodes) {
    if (seen.has(n.id)) continue;
    if (!adjacent.get(n.id).size) {
      loose.push(n);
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
  return {groups,loose,byId};
}

// A long chain that would overflow a pane reads from top to bottom instead.
// Transpose the ranked lanes as well as the ports, keeping labels horizontal.
function project(group,available,vertical,workspace){
  // The workspace reserves the second line even when excerpts are hidden.
  const rowScale=workspace ? 0.45 : available<500 ? 0.36 : 0.41;
  const sx=vertical?rowScale:clamp(available/group.width,1.1,1.46);
  // On a vertical branch, each 62-unit lane must fit the widest label
  // and leave at least 12 units between its box and the next one.
  const sy=vertical?Math.max(1.7,...Array.from(group.positions.values(),p=>(p.hw+9)/31)):1.45;
  return {
    group,vertical,
    width:vertical?group.height*sy:group.width*sx,
    height:vertical?group.width*sx:group.height*sy,
    map:(p,left,top)=>vertical?{x:left+p.y*sy,y:top+p.x*sx}:{x:left+p.x*sx,y:top+p.y*sy},
    // Before transposition hh includes the full port fan. Keep that span
    // plus the rounded end caps inside the rotated box, even for large joins.
    size:p=>vertical?{hw:Math.max(workspace?47:43,p.hw+3,p.hh*sy+p.hw*sx),hh:p.hw*sx}:{hw:p.hw*sx,hh:p.hh*sy}
  };
}

export function editorLayout(nodes,viewportWidth,adaptive=true,workspace=false) {
  const {groups,loose,byId}=parts(nodes);
  const available=Math.max(viewportWidth,workspace?200:310,...nodes.map(n=>nodeCaption(n).length*10+30));
  const points=new Map(),edges=[];
  const rows=[];
  let width=available;
  for(const group of groups){
    let block=project(group,available,false,workspace);
    if(adaptive && block.width>available){
      const vertical=project(group,available,true,workspace);
      if(vertical.width<block.width)block=vertical;
    }
    // Pack adjacent independent components when there is enough space.
    let row=rows.at(-1);
    if(!row || row.width+block.width>available){
      row={blocks:[],width:0,height:0};
      rows.push(row);
    }
    row.blocks.push(block);
    row.width+=block.width;
    row.height=Math.max(row.height,block.height);
    width=Math.max(width,row.width);
  }
  let top=0;
  for(const row of rows){
    let left=(width-row.width)/2;
    for(const {group,vertical,map,size,width:blockWidth} of row.blocks){
      for(const [id,p] of group.positions){
        points.set(id,{...map(p,left,top),...size(p),node:byId.get(id)});
      }
      for(const edge of group.paths){
        edges.push({...edge,vertical,points:edge.points.map(p=>map(p,left,top))});
      }
      left+=blockWidth;
    }
    top+=row.height;
  }
  // Collect unconnected propositions in one balanced grid in source order.
  if(loose.length){
    const cell=Math.max(workspace?108:100,...loose.map(n=>nodeCaption(n).length*9+28));
    const capacity=Math.max(1,Math.min(6,Math.floor(available/cell)));
    const nRows=Math.ceil(loose.length/capacity);
    const count=Math.ceil(loose.length/nRows);
    const pitch=Math.min(160,available/count);
    loose.forEach((node,i)=>{
      const row=Math.floor(i/count),n=Math.min(count,loose.length-row*count);
      const x=width/2+(i%count-(n-1)/2)*pitch;
      points.set(node.id,{node,x,y:top+36+row*58,hw:Math.max(workspace?47:43,nodeCaption(node).length*4.5+9),hh:18});
    });
    top+=nRows*58+16;
  }
  return {points,edges,width,height:top+8};
}

export function placedLayout(base,positions,free=false) {
  const points=new Map(base.points);
  let height=base.height;
  for (const [id,p] of positions) {
    const point=points.get(id);
    if (!point || !Number.isFinite(p?.x) || !Number.isFinite(p.y)) continue;
    const x=free?p.x*base.width:clamp(p.x*base.width,point.hw+6,base.width-point.hw-6);
    const y=free?p.y:clamp(p.y,point.hh+6,base.height+800);
    points.set(id,{...point,x,y,moved:true});
    height=Math.max(height,y+46);
  }
  return {...base,points,height};
}

// The workspace has a movable viewport over the layout. Keep the original
// coordinate system even when a node crosses the top or left of the grid.
export function workspaceFrame(base,points,view){
  let left=0,top=0,right=base.width,bottom=base.height;
  for(const {x,y,hw,hh} of points.values()){
    left=Math.min(left,x-hw);
    top=Math.min(top,y-hh);
    right=Math.max(right,x+hw);
    bottom=Math.max(bottom,y+hh);
  }
  // Extend in whole steps to avoid accumulating fractional scroll rounding.
  const offsetX=view.width+Math.ceil(-left/100)*100;
  const offset=view.height+Math.ceil(-top/100)*100;
  return {offsetX,offset,width:offsetX+right+view.width,height:offset+bottom+view.height};
}

export function alignedPoint(points,id,x,y,threshold,moving) {
  const guides={};
  for (const p of points.values()) {
    if (p.node.id===id || moving?.has(p.node.id)) continue;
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
    if(edge.vertical){
      const y=(previous.y+p.y)/2;
      path+=p.x===previous.x ? ' V'+p.y : ` C${previous.x} ${y} ${p.x} ${y} ${p.x} ${p.y}`;
    }else path+=p.y===previous.y ? ' H'+p.x : ` C${mid} ${previous.y} ${mid} ${p.y} ${p.x} ${p.y}`;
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

// A support or attack may itself be the target of another relation. Keep both
// ends of that target and every co-premise, without following unrelated uses.
export function reasoningContext(nodes,edges,id){
  const {up,down}=traceNodes(edges,id);
  const branch=new Set([...up,...down]);
  const byId=new Map(nodes.map(node=>[node.id,node]));
  for(const key of branch){
    const item=byId.get(key);
    if(item?.kind==='relation')for(const member of item.members)branch.add(member);
  }
  return branch;
}

export function findGraphNodes(nodes,text,query){
  const q=query.trim().toLowerCase();
  if(!q)return [];
  const hits=[],exact=[];
  for(const n of nodes){
    if(n.number.toLowerCase()===q){exact.push(n);continue;}
    const body=n.kind==='prop'?text.slice(n.start,n.end):n.label;
    if((n.number+' '+(n.type||n.label)+' '+body).toLowerCase().includes(q))hits.push(n);
  }
  return [...exact,...hits];
}

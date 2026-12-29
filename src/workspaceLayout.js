export function workspaceExcerpt(chars){
  if(chars.length<=8)return chars.join('');
  // A short last clause can reverse the meaning of the entire proposition.
  let end=chars.length;
  while(end && /[，。！？；：、,.!?;:]/.test(chars[end-1]))end--;
  if(end<=8)return chars.slice(0,end).join('');
  // Never present a fragment of an amount as though it were the whole sum.
  const digit=i=>/[0-9０-９]/.test(chars[i]);
  const number=i=>digit(i) || (/[.,，．]/.test(chars[i]) && digit(i-1) && digit(i+1));
  function start(i){
    while(i && number(i-1) && number(i))i--;
    return i;
  }
  const tail=start(end-4);
  if(end-tail>7)return chars.slice(0,start(8)).join('')+'…';
  const head=start(Math.min(4,9-(end-tail)));
  return chars.slice(0,head).join('')+'…'+chars.slice(tail,end).join('');
}

// Coordinates are in unscaled units from the original centre of the page.
// Keep the size independent of the graph's rank, orientation and caption mode.
const gap=20;
const pitch=124;
const workspaceColumns=width=>Math.max(1,Math.min(6,Math.floor(width/120)));
// One- and two-column screens need separate arrangements. On the desktop,
// resizing the navigator must preserve the entire user-arranged canvas.
export const workspaceSize=width=>Math.min(3,workspaceColumns(width));
export const badgeWidth=code=>Math.max(22,code.length*9+12);

// Reserve space for an excerpt when placing propositions. Switching captions
// only changes the visible rims and their ports, never the saved centres.
function workspaceCard(node,snippets){
  const prop=node.kind==='prop';
  const width=22+node.number.length*9+(node.mixed?0:badgeWidth(prop?node.label:node.type));
  return prop && snippets?{hw:Math.max(47,width/2),hh:18}:{hw:width/2,hh:14};
}
export function compactCards(points){
  return new Map(Array.from(points,([id,p])=>[id,p.node.kind==='prop'?{...p,...workspaceCard(p.node,false)}:p]));
}
const valid=p=>Number.isFinite(p?.x) && Number.isFinite(p.y);

// Project the desired centre onto the nearest free part of the plane. A
// minimum is either on the requested row or level with a box's outer margin.
// For each such row, merge the occupied spans outwards from the requested x.
export function freePosition(points,id,at){
  const {hw,hh}=points.get(id);
  const obstacles=[];
  for(const [other,p] of points){
    if(id===other)continue;
    const dx=hw+p.hw+gap,dy=hh+p.hh+gap;
    obstacles.push({left:p.x-dx,right:p.x+dx,top:p.y-dy,bottom:p.y+dy});
  }
  const {x,y}=at;
  if(!obstacles.some(o=>o.left<x && o.right>x && o.top<y && o.bottom>y))return {x,y};
  const rows=new Set([y]);
  for(const o of obstacles){rows.add(o.bottom);rows.add(o.top);}
  const leftward=[...obstacles].sort((a,b)=>b.right-a.right);
  const rightward=obstacles.sort((a,b)=>a.left-b.left);
  let best,dist=Infinity;
  for(const row of rows){
    if(Math.abs(row-y)>=dist)continue;
    let left=x,right=x;
    for(const o of leftward)if(o.top<row && row<o.bottom && o.left<left && left<o.right)left=o.left;
    for(const o of rightward)if(o.top<row && row<o.bottom && o.left<right && right<o.right)right=o.right;
    const column=x-left<right-x?left:right;
    const d=Math.hypot(column-x,row-y);
    if(d<dist){dist=d;best={x:column,y:row};}
  }
  return best;
}

function grid(props,width,height,existing){
  const cols=workspaceColumns(width);
  const rows=Math.ceil(props.length/cols),count=Math.ceil(props.length/rows);
  const span=(rows-1)*pitch;
  let top=Math.max(-span/2,42-height/2);
  if(existing.size){
    // A second pass over the document adds a coherent strip of new
    // propositions. Keep those out of previously arranged reasoning chains.
    const ys=Array.from(existing.values(),p=>p.y);
    const below=Math.max(...ys)+72,above=Math.min(...ys)-72-span;
    top=below+span+24<=height/2 || above-24< -height/2?below:above;
  }
  return new Map(props.map(({node},i)=>{
    const row=Math.floor(i/count),n=Math.min(count,props.length-row*count);
    const step=Math.min(n===2?250:160,width/n);
    return [node.id,{x:(i%count-(n-1)/2)*step,y:top+row*pitch}];
  }));
}

export function workspaceLayout(base,positions,{width,height}){
  const points=new Map();
  const origin={x:base.width/2,y:Math.min(height,base.height)/2};
  const ordered=Array.from(base.points.values(),({node})=>({node,...workspaceCard(node,true)}));
  function place(p,at){
    const id=p.node.id;
    points.set(id,p);
    points.set(id,{...p,...freePosition(points,id,at)});
  }

  // Reserve all previous locations first. Legacy coordinates were measured
  // from the top left of the old ranked diagram, with x stored as a fraction.
  let incremental=false;
  for(const p of ordered){
    const saved=positions.get(p.node.id);
    if(!valid(saved) || saved.foldedInto)continue;
    if(!saved.legacy)incremental=true;
    place(p,saved.legacy?{x:saved.x*base.width-origin.x,y:saved.y-origin.y}:saved);
  }
  // A new identity joins the visible boxes, not the individual hidden
  // propositions. Existing neighbours get first claim on their positions.
  for(const p of ordered){
    const {node}=p;
    if(points.has(node.id))continue;
    const saved=positions.get(node.id);
    if(saved?.foldedInto && valid(saved)){
      place(p,saved);
      incremental=true;
    }else if(node.identity){
      const ids=new Set(node.members.map(id=>positions.get(id)?.foldedInto??id));
      const boxes=Array.from(ids,id=>positions.get(id)).filter(valid);
      if(!boxes.length)continue;
      const mean=axis=>boxes.reduce((sum,b)=>sum+b[axis],0)/boxes.length;
      place(p,{x:mean('x'),y:mean('y')});
      incremental=true;
    }
  }
  if(!incremental && (base.edges.length || points.size)){
    // Imported or legacy diagram: keep its existing ranked reading order.
    for(const p of ordered)if(!points.has(p.node.id)){
      const {x,y}=base.points.get(p.node.id);
      place(p,{x:x-origin.x,y:y-origin.y});
    }
  }else{
    const props=ordered.filter(p=>p.node.kind==='prop' && !points.has(p.node.id)).sort((a,b)=>a.node.start-b.node.start);
    if(props.length){
      const places=grid(props,width,height,points);
      for(const p of props)place(p,places.get(p.node.id));
    }
    for(const p of ordered){
      if(points.has(p.node.id))continue;
      const members=p.node.members.map(id=>points.get(id)).filter(Boolean);
      const middle=axis=>members.reduce((s,a)=>s+a[axis],0)/Math.max(1,members.length);
      place(p,{x:middle('x'),y:middle('y')});
    }
  }
  return {...base,points};
}

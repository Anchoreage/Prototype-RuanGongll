export function workspaceExcerpt(chars,limit=9){
  if(chars.length<limit)return chars.join('');
  // A short last clause can reverse the meaning of the entire proposition.
  let end=chars.length;
  while(end && /[，。！？；：、,.!?;:]/.test(chars[end-1]))end--;
  if(end<limit)return chars.slice(0,end).join('');
  // Never present a fragment of an amount as though it were the whole sum.
  const digit=i=>/[0-9０-９]/.test(chars[i]);
  const number=i=>digit(i) || (/[.,，．]/.test(chars[i]) && digit(i-1) && digit(i+1));
  function start(i){
    while(i && number(i-1) && number(i))i--;
    return i;
  }
  const tail=start(end-Math.floor((limit-1)/2));
  if(end-tail>limit-2)return chars.slice(0,start(limit-1)).join('')+'…';
  const head=start(Math.min(Math.ceil((limit-1)/2),limit-(end-tail)));
  return chars.slice(0,head).join('')+'…'+chars.slice(tail,end).join('');
}

// Coordinates are in unscaled units from the original centre of the page.
// Keep the size independent of the graph's rank, orientation and caption mode.
const gap=20;
const oldJointStep=54;
const compactHalfHeight=14;
// Reserve room for both ports even with expanded captions (18 + 14).
const jointClearance=13;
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
  return prop && snippets?{hw:Math.max(47,width/2),hh:18}:{hw:width/2,hh:compactHalfHeight};
}
export function compactCards(points){
  return new Map(Array.from(points,([id,p])=>[id,p.node.kind==='prop'?{...p,...workspaceCard(p.node,false)}:p]));
}
const valid=p=>Number.isFinite(p?.x) && Number.isFinite(p.y);

// Only the J handle carries its direct proposition cards. Never follow a
// shared premise through its other relations.
export function workspaceDragIds(points,id){
  const ids=new Set([id]);
  const {node}=points.get(id);
  if(node.kind==='relation' && node.base==='J')for(const key of node.sources){
    if(points.get(key)?.node.kind==='prop')ids.add(key);
  }
  return ids;
}

// Preview from the fixed layout on every frame. On release translate the
// saved centres by one collision-free delta, keeping their pre-join history.
export function moveWorkspaceCards(points,move,saved){
  const {id,ids}=move;
  const anchor=points.get(id);
  const target=saved?freePosition(points,id,move,undefined,ids):move;
  const next=new Map(saved??points);
  for(const key of ids){
    const p=points.get(key);
    if(p)next.set(key,{...next.get(key),x:target.x+(p.x-anchor.x),y:target.y+(p.y-anchor.y)});
  }
  return next;
}

function jointMember(hub,card){
  return hub?.kind==='relation' && hub.base==='J' && card?.kind==='prop' && hub.sources.includes(card.id);
}

// Project the desired centre onto the nearest free part of the plane. A
// minimum is either on the requested row or level with a box's outer margin.
// For each such row, merge the occupied spans outwards from the requested x.
export function freePosition(points,id,at,bounds,moving=new Set([id])){
  const anchor=points.get(id);
  const obstacles=[];
  for(const key of moving){
    const card=points.get(key);
    if(!card)continue;
    // Express each member's forbidden area relative to the handle. Gaps
    // between manually separated cards remain usable by other nodes.
    const ox=key===id?0:card.x-anchor.x,oy=key===id?0:card.y-anchor.y;
    for(const [other,p] of points){
      if(moving.has(other))continue;
      const linked=jointMember(card.node,p.node) || jointMember(p.node,card.node);
      const dx=card.hw+p.hw+gap,dy=card.hh+p.hh+(linked?jointClearance:gap);
      obstacles.push({left:p.x-ox-dx,right:p.x-ox+dx,top:p.y-oy-dy,bottom:p.y-oy+dy});
    }
  }
  const {left=-Infinity,right=Infinity,top=-Infinity,bottom=Infinity}=bounds??{};
  const x=Math.max(left,Math.min(right,at.x)),y=Math.max(top,Math.min(bottom,at.y));
  if(left>right || top>bottom)return null;
  if(!obstacles.some(o=>o.left<x && o.right>x && o.top<y && o.bottom>y))return {x,y};
  const rows=new Set([y]);
  for(const o of obstacles){rows.add(o.bottom);rows.add(o.top);}
  const leftward=[...obstacles].sort((a,b)=>b.right-a.right);
  const rightward=obstacles.sort((a,b)=>a.left-b.left);
  let best,dist=Infinity;
  for(const row of rows){
    if(row<top || row>bottom || Math.abs(row-y)>=dist)continue;
    let lo=x,hi=x;
    for(const o of leftward)if(o.top<row && row<o.bottom && o.left<lo && lo<o.right)lo=o.left;
    for(const o of rightward)if(o.top<row && row<o.bottom && o.left<hi && hi<o.right)hi=o.right;
    if(lo<left && hi>right)continue;
    const column=hi>right || (lo>=left && x-lo<hi-x)?lo:hi;
    const d=Math.hypot(column-x,row-y);
    if(d<dist){dist=d;best={x:column,y:row};}
  }
  return best;
}

// Apply only to the editable practice canvas. A join is an initial placement,
// not a constraint on later drags. Keep its previous centres with the layout,
// never in the annotation. A proposition can participate in successive joins.
export function arrangeJoints(layout,positions,viewport,compact=true){
  const {points}=layout;
  const returning=[];
  for(const [id,p] of points){
    let home=positions.get(id)?.beforeJoint;
    if(!home)continue;
    let at;
    while(home){
      const joint=points.get(home.id)?.node;
      if(joint?.base==='J' && joint.sources.includes(id))break;
      at=home;
      home=home.beforeJoint;
    }
    if(at)returning.push({p,at,home});
  }
  // Clear both slots before restoring either member. If an old slot has
  // since been occupied, move only the returning card to the nearest gap.
  for(const {p} of returning)points.delete(p.node.id);
  for(const {p,at,home} of returning){
    const id=p.node.id;
    points.set(id,p);
    points.set(id,{...p,...freePosition(points,id,at),beforeJoint:home});
  }
  for(const {node,hw,hh} of points.values()){
    if(node.kind!=='relation' || node.base!=='J' || node.sources.length!==2)continue;
    const pair=node.sources.map(id=>points.get(id));
    if(!pair.every(p=>p?.node.kind==='prop' && valid(positions.get(p.node.id))))continue;
    pair.sort((a,b)=>a.y-b.y || a.x-b.x || a.node.start-b.node.start);
    const [a,b]=pair;
    // Reduce the visible wire by one third. Caption toggles keep the saved
    // centres. Only tighten old groups still in the exact automatic layout.
    const rims=hh+(compact?compactHalfHeight:Math.max(a.hh,b.hh));
    const step=oldJointStep-(oldJointStep-rims)/3;
    if(positions.has(node.id)){
      const hub=points.get(node.id);
      if(pair.every(p=>positions.get(p.node.id)?.beforeJoint?.id===node.id &&
        Math.abs(p.x-hub.x)<.01 && Math.abs(Math.abs(p.y-hub.y)-oldJointStep)<.01)){
        for(const p of pair)points.set(p.node.id,{...p,y:hub.y+(p===a?-step:step)});
      }
      continue;
    }
    // Reserve the entire column, including its two short wires, at once.
    const obstacles=new Map(points);
    obstacles.delete(a.node.id);
    obstacles.delete(b.node.id);
    // Allow subpixel rounding when the three independent boxes are restored.
    const column={hw:Math.max(hw,a.hw,b.hw)+.01,hh:step+Math.max(a.hh,b.hh)+.01};
    obstacles.set(node.id,column);
    const middle={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    const bounds=viewport && {
      left:viewport.left+column.hw+4,right:viewport.right-column.hw-4,
      top:viewport.top+column.hh+4,bottom:viewport.bottom-column.hh-4
    };
    const centre=freePosition(obstacles,node.id,middle,bounds)??freePosition(obstacles,node.id,middle);
    points.set(node.id,{...points.get(node.id),...centre});
    for(const p of pair){
      const {id}=p.node;
      const beforeJoint={id:node.id,x:p.x,y:p.y,beforeJoint:positions.get(id)?.beforeJoint};
      points.set(id,{...p,x:centre.x,y:centre.y+(p===a?-step:step),beforeJoint});
    }
  }
  return layout;
}

// The in-memory cache can retain hidden nodes for undo. Only the current
// canvas and the coordinates needed to unfold it belong in local storage.
export function workspacePositions(points,positions){
  const next=new Map();
  let changed=false;
  for(const [id,p] of points){
    const {x,y,node}=p;
    const old=positions.get(id);
    const beforeJoint='beforeJoint' in p?p.beforeJoint:old?.beforeJoint;
    const joint=node.base==='J'||undefined;
    next.set(id,{x,y,beforeJoint,joint});
    if(old?.legacy || old?.foldedInto || old?.x!==x || old?.y!==y ||
      old?.beforeJoint!==beforeJoint || old?.joint!==joint)changed=true;
    if(node.identity)for(const member of node.members){
      const prior=positions.get(member);
      if(prior?.foldedInto!==id)changed=true;
      next.set(member,{x:prior?.x??x,y:prior?.y??y,foldedInto:id,beforeJoint:prior?.beforeJoint});
    }
  }
  // A redo must be able to place the joint again. Keep the other cached
  // centres (including folded identity groups) for undo as before.
  const removed=[];
  for(const [id,at] of positions)if(at?.joint && !next.has(id))removed.push(id);
  if(changed || removed.length){
    const updated=new Map([...positions,...next]);
    for(const id of removed)updated.delete(id);
    return {updated};
  }
  return {saved:next};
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

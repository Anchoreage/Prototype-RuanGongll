// Free placement invalidates the ports and lanes of the ranked graph. Give
// incoming and outgoing links distinct ports, even on the same side of a box.
const gap=6;
const track=v=>Math.round(v/4)*4;
function ports(edges,points){
  const groups=new Map(),routes=edges.map(edge=>({edge}));
  function add(route,side,box,other,axis,sign){
    const cross=axis==='x'?'y':'x';
    const key=box.node.id+':'+axis+sign;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({route,side,box,axis,cross,sign,other});
  }
  for(const route of routes){
    const a=points.get(route.edge.from),b=points.get(route.edge.to);
    const dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);
    const h=dx-a.hw-b.hw,v=dy-a.hh-b.hh;
    const axis=h>=v?'x':'y';
    const sign=a[axis]<=b[axis]?1:-1;
    add(route,'start',a,b,axis,sign);
    add(route,'end',b,a,axis,-sign);
  }
  for(const list of groups.values()){
    const {box,axis,cross,sign}=list[0];
    list.sort((a,b)=>a.other[cross]-b.other[cross] || a.other[axis]-b.other[axis]);
    const radius=box.node.kind==='relation'?box.hh:7;
    const extent=axis==='x'?box.hh:box.hw;
    const span=2*Math.max(0,extent-6),intervals=list.length-1;
    // On a short vertical link, use the width of both cards instead of
    // squeezing a long sideways sweep into the gap between the rows.
    const first=list[0].other[cross],last=list.at(-1).other[cross];
    const desired=axis==='y'?Math.min(48,(last-first)*.4):0;
    const width=Math.min(span,Math.max(desired,intervals*14));
    const room=axis==='y'?Math.max(0,extent-radius-width/2-2):0;
    const centre=Math.max(-room,Math.min(room,((first+last)/2-box[cross])*.4));
    list.forEach(({route,side},i)=>{
      const shift=centre+(intervals?width*(i/intervals-.5):0);
      // Meet the rounded edge of a relation capsule, not its bounding box.
      const dy=Math.max(0,Math.abs(shift)-extent+radius);
      const inset=radius-Math.sqrt(Math.max(0,radius*radius-dy*dy));
      const rim=box[axis]+sign*(axis==='x'?box.hw:box.hh);
      const port={[axis]:rim-sign*inset,[cross]:box[cross]+shift};
      route[side]={port,outer:{...port,[axis]:track(rim+sign*gap)},handle:{...port,[axis]:rim+sign*5}};
      route.axis=axis;
    });
  }
  return routes;
}

// Only obstructed wires need a detour. A grid line along each padded box
// side gives a route independent of canvas size (including negative space).
function detour(a,b,boxes,axis,lanes){
  function tracks(values,used){
    const positions=new Set(values);
    for(const v of values)if(used.has(v)){
      positions.add(v-4);positions.add(v+4);
    }
    return [...positions].sort((a,b)=>a-b);
  }
  const xs=tracks([a.x,b.x,...boxes.flatMap(r=>[r.left,r.right])],lanes[1]);
  const ys=tracks([a.y,b.y,...boxes.flatMap(r=>[r.top,r.bottom])],lanes[0]);
  const w=xs.length,n=w*ys.length;
  const col=new Map(xs.map((v,i)=>[v,i])),row=new Map(ys.map((v,i)=>[v,i*w]));
  const at=p=>row.get(p.y)+col.get(p.x);
  const point=i=>({x:xs[i%w],y:ys[Math.floor(i/w)]});
  const blocked=new Uint8Array(n);
  for(const box of boxes){
    const left=col.get(box.left),right=col.get(box.right),top=row.get(box.top);
    for(let y=top;y<row.get(box.bottom);y+=w){
      for(let x=left;x<right;x++){
        if(y>top)blocked[y+x]|=1; // cannot go right
        if(x>left)blocked[y+x]|=2; // cannot go down
      }
    }
  }
  const rows=ys.map(y=>lanes[0].get(track(y)));
  const cols=xs.map(x=>lanes[1].get(track(x)));
  // Track the arrival axis to penalise bends. A slight bias toward the
  // destination avoids flooding open space while dragging in a large graph.
  const costs=new Float64Array(2*n).fill(Infinity),previous=new Int32Array(2*n),done=new Uint8Array(2*n);
  const start=at(a)*2+(axis==='x'?0:1),goal=at(b);
  const queue=[{id:start,score:0}];
  costs[start]=0;
  while(queue.length){
    const {id}=queue.pop(),i=id>>1,p=point(i);
    if(done[id])continue;
    done[id]=1;
    if(i===goal){
      const path=[p];
      for(let j=id;j!==start;j=previous[j]){
        if(previous[j]!==start && (j&1)!==(previous[j]&1))path.push(point(previous[j]>>1));
      }
      return [a,...path.reverse()];
    }
    function visit(j,dir){
      const next=j*2+dir;
      if(done[next])return;
      const q=point(j);
      const turns=Number((id&1)!==dir)+Number(j===goal && (start&1)!==dir);
      const used=dir?cols[i%w]:rows[Math.floor(i/w)];
      const u=dir?p.y:p.x,v=dir?q.y:q.x;
      let cost=costs[id]+Math.abs(u-v)+turns*16;
      // Crossing an existing wire is fine. Running along it can make two
      // distinct claims look like a single wire with two opposing arrows.
      if(used)for(const [lo,hi] of used){
        cost+=2*Math.max(0,Math.min(hi,Math.max(u,v))-Math.max(lo,Math.min(u,v)));
      }
      if(cost>=costs[next])return;
      costs[next]=cost;previous[next]=id;
      const score=cost+1.25*(Math.abs(q.x-b.x)+Math.abs(q.y-b.y));
      let pos=0,end=queue.length;
      while(pos<end){
        const mid=(pos+end)>>1;
        if(queue[mid].score<score)end=mid;
        else pos=mid+1;
      }
      queue.splice(pos,0,{id:next,score});
    }
    if(i%w && !(blocked[i-1]&1))visit(i-1,0);
    if(i%w<w-1 && !(blocked[i]&1))visit(i+1,0);
    if(i>=w && !(blocked[i-w]&2))visit(i-w,1);
    if(i<n-w && !(blocked[i]&2))visit(i+w,1);
  }
  // A moving card can momentarily cover a port before drop resolves it.
  return [a,b];
}

function reserve(lanes,points){
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],vertical=a.x===b.x;
    const u=vertical?a.y:a.x,v=vertical?b.y:b.x;
    if(Math.abs(u-v)<8)continue;
    const map=lanes[vertical?1:0],key=track(vertical?a.x:a.y);
    if(!map.has(key))map.set(key,[]);
    map.get(key).push([Math.min(u,v),Math.max(u,v)]);
  }
}

const xy=p=>p.x+' '+p.y;
function rounded(points){
  let path='M'+xy(points[0]);
  for(let i=1;i<points.length-1;i++){
    const p=points[i],a=points[i-1],b=points[i+1];
    if((a.x===p.x && b.x===p.x) || (a.y===p.y && b.y===p.y))continue;
    function toward(q){
      const x=q.x-p.x,y=q.y-p.y;
      const ratio=Math.min(.5,gap/Math.hypot(x,y));
      return xy({x:p.x+x*ratio,y:p.y+y*ratio});
    }
    path+=' L'+toward(a)+' Q'+xy(p)+' '+toward(b);
  }
  return path+' L'+xy(points.at(-1));
}

export function workspacePaths(edges,points){
  const lanes=[new Map(),new Map()];
  const boxes=Array.from(points.values(),p=>({
    id:p.node.id,left:track(p.x-p.hw-gap),right:track(p.x+p.hw+gap),
    top:track(p.y-p.hh-gap),bottom:track(p.y+p.hh+gap)
  }));
  return ports(edges,points).map(({edge,start,end,axis})=>{
    const a=start.port,b=end.port;
    const clear=boxes.every(r=>r.id===edge.from || r.id===edge.to ||
      r.left>=Math.max(a.x,b.x) || r.right<=Math.min(a.x,b.x) ||
      r.top>=Math.max(a.y,b.y) || r.bottom<=Math.min(a.y,b.y));
    const mid=(a[axis]+b[axis])/2;
    let path;
    if(clear)path='M'+xy(a)+' C'+xy({...a,[axis]:mid})+' '+xy({...b,[axis]:mid})+' '+xy(b);
    else{
      // Reversing a relation should reverse its arrows on the same path.
      const via=a[axis]<b[axis]?detour(start.outer,end.outer,boxes,axis,lanes):
        detour(end.outer,start.outer,boxes,axis,lanes).reverse();
      reserve(lanes,via);
      path=rounded([a,...via,b]);
    }
    return {...edge,path,startHandle:start.handle,endHandle:end.handle};
  });
}

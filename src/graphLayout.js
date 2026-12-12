// Rank left-to-right while keeping the original semantic edge direction.
// A support or attack cycle can exist without a circular relation *reference*.
// In a cycle, start with a blocked vertex and route backward edges in reverse.
function rankVertices(vertices) {
  const queue=vertices.filter(v=>!v.pending);
  let gap=0;
  for (let i=0;i<vertices.length;i++) {
    if (i===queue.length) {
      while (vertices[gap].rank!=null) gap++;
      queue.push(vertices[gap]);
    }
    const v=queue[i];
    v.rank=0;
    for (const other of v.neighbours) {
      if (other.rank!=null) v.rank=Math.max(v.rank,other.rank+1);
    }
    for (const next of v.outgoing) {
      if (next.rank==null && --next.pending===0) queue.push(next);
    }
  }
}

// An edge which skips a column gets its own lane *in that column*. Within a
// column every path runs horizontally at a distinct port or lane. All diagonal
// segments lie entirely in gaps between columns, even beside wide identity boxes.
function connect(vertices,edges) {
  const columns=[];
  for (const v of vertices.values()) {
    columns[v.rank] ??= [];
    columns[v.rank].push(v);
  }
  const routes=[];
  for (const edge of edges) {
    let first=vertices.get(edge.from),last=vertices.get(edge.to);
    const reverse=first.rank>last.rank;
    if (reverse) [first,last]=[last,first];
    const chain=[first];
    for (let rank=first.rank+1;rank<last.rank;rank++) {
      const lane={rank,left:[],right:[]};
      columns[rank].push(lane);
      chain.push(lane);
    }
    chain.push(last);
    const route={edge,reverse,chain};
    for (let i=1;i<chain.length;i++) {
      chain[i-1].right.push({other:chain[i],route});
      chain[i].left.push({other:chain[i-1],route});
    }
    routes.push(route);
  }
  return {columns,routes};
}

// Stable barycentre sweeps put branches near their neighbours. Crossings are
// still possible for non-planar graphs, but cannot run under a node.
function orderRows(columns) {
  const setOrder=col=>col.forEach((v,i)=>{v.order=i-(col.length-1)/2;});
  columns.forEach(setOrder);
  for (const side of ['left','right','left','right']) {
    for (const col of side==='left'?columns:[...columns].reverse()) {
      for (const v of col) {
        v.middle=v[side].length?v[side].reduce((sum,p)=>sum+p.other.order,0)/v[side].length:v.order;
      }
      col.sort((a,b)=>a.middle-b.middle);
      setOrder(col);
    }
  }
}

function place(columns) {
  const gap=64;
  let x=24,height=100;
  for (const col of columns) {
    let width=0,h=0;
    for (const v of col) {
      const box=v.node?.caption;
      const extent=4*(Math.max(v.left.length,v.right.length)-1)+4;
      v.hh=v.node?Math.max(box?13:11,extent):0;
      v.hw=box?Math.max(19,box.join('/').length*4.5+8):v.hh;
      v.pitch=v.node?Math.max(62,2*v.hh+26):34;
      h+=v.pitch;
      width=Math.max(width,2*v.hw);
    }
    col.height=h;
    height=Math.max(height,h+28);
    for (const v of col) {
      v.x=x+width/2;
      v.entrance=x-10;
      v.exit=x+width+10;
    }
    x+=width+gap;
  }
  for (const col of columns) {
    let y=(height-col.height)/2;
    for (const v of col) {v.y=y+v.pitch/2;y+=v.pitch;}
  }
  return {width:x-gap+24,height};
}

function ports(v,side) {
  const sign=side==='left'?-1:1;
  const list=v[side].sort((a,b)=>a.other.y-b.other.y);
  list.forEach(({route},i)=>{
    const dy=8*(i-(list.length-1)/2);
    const dx=v.node.caption?v.hw:Math.sqrt(v.hw*v.hw-dy*dy);
    route[side==='left'?'end':'start']={x:v.x+sign*dx,y:v.y+dy};
  });
}

export function layoutFigure(nodes,edges) {
  const vertices=new Map(nodes.map(node=>[node.id,{node,pending:0,outgoing:[],neighbours:[],left:[],right:[]}]));
  for (const e of edges) {
    const a=vertices.get(e.from),b=vertices.get(e.to);
    a.outgoing.push(b);b.pending++;
    a.neighbours.push(b);b.neighbours.push(a);
  }
  rankVertices([...vertices.values()]);
  const {columns,routes}=connect(vertices,edges);
  orderRows(columns);
  const bounds=place(columns);
  const positions=new Map();
  for (const [id,v] of vertices) {
    positions.set(id,{x:v.x,y:v.y,hw:v.hw,hh:v.hh});
    ports(v,'left');ports(v,'right');
  }
  const paths=routes.map(({edge,chain,reverse,start,end})=>{
    const points=[start,{x:chain[0].exit,y:start.y}];
    for (const v of chain.slice(1,-1)) points.push({x:v.entrance,y:v.y},{x:v.exit,y:v.y});
    points.push({x:chain.at(-1).entrance,y:end.y},end);
    return {...edge,points:reverse?points.reverse():points};
  });
  return {...bounds,positions,paths};
}

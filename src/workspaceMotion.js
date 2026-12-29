export const blend=(a,b,t)=>a+(b-a)*t;
export function ease(t,start,end){
  const x=Math.max(0,Math.min(1,(t-start)/(end-start)));
  return x*x*(3-2*x);
}

// The two routed paths can have different numbers of bends. Sample only the
// affected wires, once at the start, so they travel with the moving boxes.
export function wireMotion(svg,after,priorEdge){
  const paths=svg.querySelectorAll(':scope > path.ge-edge');
  const moving=[];
  function sample(d){
    const curve=document.createElementNS(svg.namespaceURI,'path');
    curve.setAttribute('d',d);
    const length=curve.getTotalLength();
    return Array.from({length:41},(_,i)=>curve.getPointAtLength(length*i/40));
  }
  after.forEach((edge,i)=>{
    const old=priorEdge(edge);
    const path=paths[i];
    if(!path || !old || old.path===edge.path)return;
    const hit=path.nextElementSibling?.matches('.ge-edge-hit')?path.nextElementSibling:null;
    const start=sample(old.path),end=sample(edge.path);
    let last=edge.path;
    moving.push((t,y)=>{
      // An immediate undo or reconnect may already have reused this SVG path.
      if(path.getAttribute('d')!==last)return;
      const matchingHit=hit?.getAttribute('d')===last;
      last=t>=1?edge.path:'M'+start.map((p,j)=>
        blend(p.x,end[j].x,t)+' '+blend(p.y,end[j].y,y)).join(' L');
      path.setAttribute('d',last);
      if(matchingHit)hit.setAttribute('d',last);
    });
  });
  return (t,y=t)=>moving.forEach(update=>update(t,y));
}

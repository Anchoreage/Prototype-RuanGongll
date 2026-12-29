import test from 'node:test';
import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE} from '../src/data.js';
import {graphEditorNodes} from '../src/graphEditing.js';
import {editorLayout} from '../src/graphEditorLayout.js';
import {workspaceLayout,compactCards} from '../src/workspaceLayout.js';
import {workspacePaths} from '../src/workspacePaths.js';
import {captionFrame,workspaceCaptions} from '../src/workspaceCaptions.js';

function boxes(coords){
  return new Map(Object.entries(coords).map(([id,[x,y]])=>
    [id,{x,y,hw:47,hh:18,node:{id,kind:id.startsWith('p')?'prop':'relation'}}]));
}

// Read the final SVG, including the curved sections near the arrowhead.
function samples(path){
  const result=[];
  for(const [,cmd,args] of path.matchAll(/([MLQC])([^MLQC]+)/g)){
    const nums=args.trim().split(/\s+/).map(Number);
    const controls=[];
    for(let i=0;i<nums.length;i+=2)controls.push([nums[i],nums[i+1]]);
    if(cmd==='M'){result.push(controls[0]);continue;}
    controls.unshift(result.at(-1));
    const end=controls.at(-1),start=controls[0];
    const steps=Math.max(8,Math.ceil(Math.hypot(end[0]-start[0],end[1]-start[1])));
    for(let i=1;i<=steps;i++){
      const t=i/steps;
      let row=controls;
      while(row.length>1){
        row=row.slice(1).map((p,j)=>p.map((v,k)=>row[j][k]*(1-t)+v*t));
      }
      result.push(row[0]);
    }
  }
  return result;
}

function verify({points,edges}){
  const paths=workspacePaths(edges,points);
  const ports=new Set();
  for(const [i,wire] of paths.entries()){
    const {path,from,to,startHandle,endHandle}=wire;
    assert.doesNotMatch(path,/NaN|Infinity|undefined/);
    assert.deepEqual({from,to,arrow:wire.arrow},{from:edges[i].from,to:edges[i].to,arrow:edges[i].arrow});
    const line=samples(path);
    for(const [id,[x,y],handle] of [[from,line[0],startHandle],[to,line.at(-1),endHandle]]){
      const p=points.get(id);
      assert.ok(Math.abs(x-p.x)<=p.hw+.01 && Math.abs(y-p.y)<=p.hh+.01);
      assert.ok(Math.abs(handle.x-p.x)>p.hw || Math.abs(handle.y-p.y)>p.hh);
      const key=[id,x,y].join(',');
      assert.ok(!ports.has(key),'进出线共用了同一端口 '+key);
      ports.add(key);
    }
    for(const [id,p] of points)if(id!==from && id!==to){
      assert.ok(!line.some(([x,y])=>Math.abs(x-p.x)<p.hw+2 && Math.abs(y-p.y)<p.hh+2),
        from+' → '+to+' 穿过 '+id);
    }
  }
  return paths;
}

test('手动布局后，两个支持分别进入结论。换向只反转本支路，两端不共用箭头',()=>{
  const points=boxes({p1:[-166,-62],r1:[0,-62],p2:[-110,80],r2:[0,62],p3:[166,0]});
  const edges=[['p1','r1'],['r1','p3'],['p2','r2'],['r2','p3']].map(([from,to])=>({from,to,arrow:true}));
  const before=verify({points,edges});
  const after=verify({points,edges:edges.map((e,i)=>i<2?e:{...e,from:e.to,to:e.from})});
  assert.ok(Math.abs(before[1].endHandle.y-before[3].endHandle.y)>=12);
  assert.deepEqual(after[1],before[1]);
  assert.deepEqual(after[3].startHandle,before[3].endHandle);
});

test('竖排、负坐标与横排障碍均绕行，同一路径反向时不另换走道',()=>{
  for(const points of [
    boxes({r1:[0,-150],p1:[0,0],p2:[0,-75]}),
    boxes({r1:[-210,0],p1:[135,0],p2:[-47,0]}),
  ]){
    const [forward]=verify({points,edges:[{from:'p1',to:'r1',arrow:false}]});
    const [back]=verify({points,edges:[{from:'r1',to:'p1',arrow:true}]});
    assert.match(forward.path,/Q/);
    const a=samples(forward.path),b=samples(back.path).reverse();
    assert.equal(a.length,b.length);
    for(let i=0;i<a.length;i++)assert.ok(Math.hypot(a[i][0]-b[i][0],a[i][1]-b[i][1])<.001);
  }
});

for(const compact of [true,false])test((compact?'精简':'带文字')+'模式，课程样例十条关系逐次加入，组合、匹配、反对与嵌套关系避开卡片，长平行线分道',()=>{
  const {props,rels}=GUIDE_EXAMPLE;
  const desk={width:776/1.4,height:754/1.4};
  let layout={points:new Map()},paths;
  for(let i=0;i<=rels.length;i++){
    const graph=graphEditorNodes(props,rels.slice(0,i));
    layout=workspaceLayout(editorLayout(graph,desk.width,true,true),layout.points,desk);
    paths=verify(compact?{...layout,points:compactCards(layout.points)}:layout);
  }
  const lanes=[];
  for(const {path,from,to} of paths){
    let y0,x0;
    for(const [,cmd,args] of path.matchAll(/([MLQC])([^MLQC]+)/g)){
      const [x,y]=args.trim().split(/\s+/).slice(-2).map(Number);
      if(cmd==='L' && x0===x && Math.abs(y-y0)>12){
        const lo=Math.min(y,y0),hi=Math.max(y,y0);
        for(const other of lanes){
          if(Math.min(other.hi,hi)-Math.max(other.lo,lo)>12){
            assert.ok(Math.abs(other.x-x)>=3,from+'→'+to+' 与 '+other.id+' 的走线重合');
          }
        }
        lanes.push({lo,hi,x,id:from+'→'+to});
      }
      y0=y;x0=x;
    }
  }
});

test('文字展开、轻微回弹与收起中，十条关系仍连在边缘，命题不相互遮挡或换位',()=>{
  const {props,rels,text}=GUIDE_EXAMPLE;
  const size={width:776/1.4,height:754/1.4};
  let layout={points:new Map()};
  for(let i=0;i<=rels.length;i++){
    const graph=graphEditorNodes(props,rels.slice(0,i));
    layout=workspaceLayout(editorLayout(graph,size.width,true,true),layout.points,size);
  }
  const compact=compactCards(layout.points);
  const captions=workspaceCaptions(layout.points,text,s=>s.length*11,size.width);
  for(const t of [.45,.85,1.02,1,.6,0]){
    const points=captionFrame(compact,captions,t);
    for(const [id,p] of points){
      const start=compact.get(id);
      assert.deepEqual([p.x,p.y],[start.x,start.y]);
      if(p.node.kind==='relation')assert.equal(p,start);
      for(const q of points.values())if(p!==q)assert.ok(
        Math.abs(p.x-q.x)>p.hw+q.hw || Math.abs(p.y-q.y)>p.hh+q.hh);
    }
    verify({points,edges:layout.edges});
  }
});

test('同一组与反对该组的关系共享一侧，短距离及拖动瞬时重叠时输出仍有限',()=>{
  const points=boxes({p1:[-60,-56],p2:[60,-56],r1:[0,0],r2:[0,56]});
  const edges=[{from:'p1',to:'r1',arrow:false},{from:'p2',to:'r1',arrow:false},{from:'r2',to:'r1',arrow:true}];
  verify({points,edges});
  points.get('r2').y=0;
  for(const edge of workspacePaths(edges,points))assert.doesNotMatch(edge.path,/NaN|Infinity/);
});

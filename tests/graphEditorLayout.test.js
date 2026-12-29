import test from 'node:test';
import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as sample} from '../src/data.js';
import {graphEditorNodes} from '../src/graphEditing.js';
import {alignedPoint,editorLayout,editorPath,placedLayout,traceNodes,workspaceFrame} from '../src/graphEditorLayout.js';

const nodes=graphEditorNodes(sample.props,sample.rels);

test('编辑视图保留分拆对象和孤立命题，常用窗宽下每个框可单独命中',()=>{
  for(const width of [310,475,655,1250]){
    const {points,edges,width:w,height:h}=editorLayout(nodes,width);
    assert.equal(points.size,23);
    assert.equal(edges.length,20);
    assert.ok(points.has('P1') && points.has('R1') && points.has('R2'));
    for(const a of points.values()){
      assert.ok(a.x>=a.hw && a.x+a.hw<=w && a.y>=a.hh && a.y+a.hh<=h);
      for(const b of points.values())if(a!==b){
        assert.ok(Math.abs(a.x-b.x)>=a.hw+b.hw || Math.abs(a.y-b.y)>=a.hh+b.hh);
      }
    }
    for(const e of edges)assert.doesNotMatch(editorPath(e,points.get(e.from),points.get(e.to)),/NaN|Infinity/);
  }
});

test('移动节点吸附到最近的同轴坐标，关闭吸附或恢复布局不改变语义',()=>{
  const base=editorLayout(nodes,510),node=base.points.get('P4');
  const x=node.x+1,y=node.y-2;
  const snap=alignedPoint(base.points,'P7',x,y,6);
  assert.equal(snap.x,node.x);
  assert.equal(snap.y,node.y);
  assert.deepEqual(alignedPoint(base.points,'P7',x,y,0),{x,y,guides:{}});
  const placed=placedLayout(base,new Map([['P7',{x:.4,y:87}],['P8',{x:Infinity,y:-20}]]));
  assert.equal(placed.points.get('P7').x,.4*base.width);
  assert.equal(placed.points.get('P8'),base.points.get('P8'));
  assert.deepEqual(placed.edges,base.edges);
  assert.deepEqual(placedLayout(base,new Map()),base);
});

test('工作区在四边扩展，移动不改变布局基准或其他节点',()=>{
  const view={width:680,height:540};
  const base=editorLayout(nodes,view.width/1.4,true,true);
  const positions=new Map([['P4',{x:-.7,y:-350}],['P7',{x:1.6,y:base.height+1500}]]);
  const {points}=placedLayout(base,positions,true);
  const frame=workspaceFrame(base,points,view);
  for(const [id,pos] of positions){
    const {x,y,hw,hh}=points.get(id);
    assert.equal(x,pos.x*base.width);
    assert.equal(y,pos.y);
    assert.ok(x-hw+frame.offsetX>0 && x+hw+frame.offsetX<frame.width);
    assert.ok(y-hh+frame.offset>0 && y+hh+frame.offset<frame.height);
  }
  assert.equal(points.get('P2'),base.points.get('P2'));
  const fixed=placedLayout(base,positions);
  assert.ok(fixed.points.get('P4').x>0 && fixed.points.get('P7').x<base.width);
});

test('上下游分别追踪，旁支不串联，论证环不会反复遍历',()=>{
  const {edges}=editorLayout(nodes,495);
  const {up,down}=traceNodes(edges,'R1');
  assert.deepEqual([...up].sort(),['P4','P5','R1']);
  assert.ok(down.has('R2') && down.has('P9') && !down.has('P7') && !down.has('P10'));
  const cycle=traceNodes([{from:'a',to:'b'},{from:'b',to:'a'}],'a');
  assert.deepEqual(cycle.up,new Set(['a','b']));
  assert.deepEqual(cycle.down,cycle.up);
});

test('窄屏长链转置时高连边节点的每个端口都落在节点边框上',()=>{
  for(const count of [8,16]){
    const nodes=Array.from({length:2*count},(_,i)=>({kind:'prop',id:'p'+i,number:'p'+i,label:'SF'}));
    function connect(from,to){
      const id='r'+nodes.length;
      nodes.push({kind:'relation',id,number:id,sources:['p'+from],target:'p'+to,type:'S',base:'S'});
    }
    for(let i=0;i<count;i++)connect(i,count);
    for(let i=count+1;i<2*count;i++)connect(i-1,i);
    const {points,edges}=editorLayout(nodes,400);
    const hub=points.get('p'+count),incoming=edges.filter(e=>e.to===hub.node.id);
    assert.equal(incoming.length,count);
    for(const edge of incoming){
      assert.ok(edge.vertical);
      const port=edge.points.at(-1);
      assert.ok(Math.abs(port.x-hub.x)<=hub.hw);
      assert.ok(Math.abs(Math.abs(port.y-hub.y)-hub.hh)<.001);
    }
  }
});

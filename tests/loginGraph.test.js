import assert from 'node:assert/strict';
import test from 'node:test';
import {loginGraphLayout,pickGraph} from '../src/loginGraph.js';

test('登录示例用同一个 ⊕ 表示组合和匹配，经 P3 和支持点到达 P9',()=>{
  const points=[{kind:'ring'},{kind:'join'},{kind:'dot'},{kind:'box',label:'P6'}];
  const nodes=pickGraph(points);
  assert.deepEqual(nodes.map(n=>n.key),['P6','P8','join','P3','dot','P9']);
  assert.equal(nodes[0].source,points[3]);
  assert.equal(nodes[2].source,points[1]);
  assert.equal(nodes[4].source,points[2]);
  assert.ok(!points[0].gathers,'空心圆表示反对，不参与这条推理');
});

test('背景缺少对应图元时，登录示例仍能在左右对称的前提下沿中轴向下展开',()=>{
  const [left,right,...stem]=pickGraph([]);
  assert.equal(left.x,-right.x);
  assert.equal(left.y,right.y);
  let previous=left;
  for(const node of stem){
    assert.equal(node.x,0);
    assert.ok(node.y>previous.y && node.arrival>previous.arrival);
    previous=node;
  }
});

test('登录图与右侧表单对齐，非整数缩放时中心对齐画布像素',()=>{
  for(const [width,height,top,ratio] of [[1440,838,62,2],[1365,790,59.5,1.25],[801,414,54,1]]){
    const left=width*.55;
    const {x,y,scale}=loginGraphLayout(left,height,top,ratio);
    assert.ok(Math.abs(x-left/2)<=.5/ratio);
    assert.ok(Math.abs(y+top-(height+top)/2)<=.5/ratio);
    assert.ok(Number.isInteger(x*ratio) && Number.isInteger(y*ratio));
    assert.ok(120*scale<Math.min(x,left-x) && 145*scale<Math.min(y,height-y));
  }
});

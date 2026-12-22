import assert from 'node:assert/strict';
import test from 'node:test';
import {drawLoginGraph,graphClearance,loginGraphLayout,pickGraph} from '../src/loginGraph.js';
import {drawSymbols,scatterSymbols} from '../src/radialField.js';

for(const [width,height] of [[1440,838],[390,785],[320,646]]){
  test(`现代法科 ${width}px 首屏仅显示三种关系符号，实心圆为主且覆盖四周`,()=>{
    const points=scatterSymbols(width,height);
    assert.deepEqual(new Set(points.map(p=>p.kind)),new Set(['dot','ring','join']));
    assert.ok(points.filter(p=>p.kind==='dot').length>points.length/2);
    assert.ok(points.every(({x,y,label})=>x>=0 && x<=1 && y>=0 && y<=1 && !label));
    for(const x of [0,1])for(const y of [0,1]){
      assert.ok(points.some(p=>Math.hypot(p.x-x,p.y-y)<.2),'粒子应分布到四角');
    }
    const nodes=pickGraph(points);
    for(const key of ['join','dot']){
      const {source}=nodes.find(node=>node.key===key);
      assert.ok(points.includes(source) && source.kind===key,'登录示例复用首屏关系符号');
    }
  });
}

test('首页与登录左侧背景不绘制编号或方框，静置时粒子位置和颜色持续变化',()=>{
  const points=scatterSymbols(1440,838);
  function frame(time,progress){
    const positions=[],colours=[];
    const ctx={
      beginPath(){},lineTo(){},
      moveTo(x,y){positions.push([x,y]);},
      arc(x,y){positions.push([x,y]);},
      stroke(){colours.push(this.strokeStyle);}
    };
    drawSymbols(ctx,points,{width:progress?792:1440,height:838,time,progress,
      mouseX:0,mouseY:0,influence:0,copyCenterY:335,clearX:232,clearY:130});
    assert.ok(positions.length && new Set(colours).size>1);
    return {positions,colours};
  }
  for(const progress of [0,1]){
    const start=frame(0,progress),later=frame(2,progress);
    assert.notDeepEqual(start.positions,later.positions);
    assert.notDeepEqual(start.colours,later.colours);
  }
});

test('登录成功时三种关系符号保持当前坐标、逐渐缩小至无笔画',()=>{
  const points=['dot','ring','join'].map(kind=>({kind,x:.4,y:.3,phase:0,depth:.5}));
  function frame(retreat){
    const strokes=[];
    const ctx={beginPath(){},moveTo(){},lineTo(){},arc(){},
      stroke(){strokes.push([this.lineWidth,this.globalAlpha]);}};
    drawSymbols(ctx,points,{width:792,height:838,time:2,progress:1,retreat,
      mouseX:0,mouseY:0,influence:0,copyCenterY:335,clearX:232,clearY:130});
    return {strokes,positions:points.map(p=>[p.px,p.py])};
  }
  const start=frame(0),mid=frame(.5);
  assert.deepEqual(mid.positions,start.positions);
  assert.equal(mid.strokes.length,3);
  mid.strokes.forEach(([width,alpha],index)=>{
    assert.ok(width>0 && width<start.strokes[index][0]);
    assert.ok(alpha>0 && alpha<start.strokes[index][1]);
  });
  assert.deepEqual(frame(1).strokes,[]);
});

function graphFrame(nodes,frame){
  const labels=[],geometry=[];
  const record=(...args)=>geometry.push(args);
  const ctx={
    save(){},restore(){},translate:record,scale:record,fillRect(){},fill(){},stroke(){},
    beginPath(){},moveTo:record,lineTo:record,arc:record,roundRect:record,quadraticCurveTo:record,setLineDash(){},
    fillText(text,x){assert.equal(x,0);labels.push(text);}
  };
  drawLoginGraph(ctx,nodes,frame);
  return {labels,geometry};
}

test('登录图收拢后连续 120 帧保持原位，不受粒子移动影响，只显示命题代号',()=>{
  const points=[{kind:'dot',px:23,py:127},{kind:'join',px:45,py:246}];
  const nodes=pickGraph(points);
  const layout=loginGraphLayout(750.75,790,59.5,1.25);
  const frame=(elapsed,progress=1)=>graphFrame(nodes,{...layout,elapsed,progress});
  const stable=frame(3000);
  assert.deepEqual(stable.labels,['P6','P8','P3','P9']);
  assert.notDeepEqual(frame(200,.35).geometry,stable.geometry);
  for(let i=0;i<120;i++){
    for(const p of points){p.px+=3.4;p.py-=2.65;}
    assert.deepEqual(frame(3000+i*1000/60),stable);
  }
  assert.deepEqual(frame(Infinity),stable,'减少动态效果使用同一终态');
});

test('流程图由结论向前提逐层撤回，最后清空',()=>{
  const nodes=pickGraph([]);
  const labels=retreat=>graphFrame(nodes,{x:300,y:320,scale:1,progress:1,elapsed:6000,retreat}).labels;
  const steps=['P6','P8','P3','P9'];
  assert.deepEqual(labels(0),steps);
  assert.deepEqual(labels(.3),steps.slice(0,3));
  assert.deepEqual(labels(.7),steps.slice(0,2));
  assert.deepEqual(labels(1),[]);
});

test('登录图上下留白只衰减附近粒子，图外保留完整背景',()=>{
  const graph=loginGraphLayout(750,790,60,2);
  const alpha=(x,y)=>graphClearance(graph.x+x*graph.scale,graph.y+y*graph.scale,graph);
  assert.equal(alpha(-91,-128),0);
  assert.equal(alpha(0,128),0);
  assert.ok(alpha(155,-100)>0 && alpha(155,-100)<1);
  assert.equal(alpha(230,-100),1);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {drawLoginGraph,pickGraph} from '../src/loginGraph.js';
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

test('流程图由结论向前提逐层撤回，最后清空',()=>{
  const nodes=pickGraph([]);
  function labels(retreat){
    const seen=[];
    const ctx={
      save(){},restore(){},translate(){},scale(){},fillRect(){},fill(){},stroke(){},
      beginPath(){},moveTo(){},lineTo(){},arc(){},roundRect(){},quadraticCurveTo(){},setLineDash(){},
      createRadialGradient(){return {addColorStop(){}};},
      fillText(text){seen.push(text);}
    };
    drawLoginGraph(ctx,nodes,{x:300,y:320,scale:1,progress:1,elapsed:6000,retreat});
    return seen;
  }
  const steps=['P6','应按约付报酬','P8','尚欠 11000元','P3','可请求支付欠款','P9','应支付 11000元'];
  assert.deepEqual(labels(0),steps);
  assert.deepEqual(labels(.3),steps.slice(0,6));
  assert.deepEqual(labels(.7),steps.slice(0,4));
  assert.deepEqual(labels(1),[]);
});

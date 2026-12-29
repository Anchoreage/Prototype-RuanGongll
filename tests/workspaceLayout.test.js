import assert from 'node:assert/strict';
import test from 'node:test';
import {GUIDE_EXAMPLE as sample} from '../src/data.js';
import {graphEditorNodes} from '../src/graphEditing.js';
import {alignedPoint,editorLayout} from '../src/graphEditorLayout.js';
import {workspaceCaptions} from '../src/workspaceCaptions.js';
import {arrangeJoints,freePosition,moveWorkspaceCards,workspaceDragIds,workspaceSize,workspaceExcerpt,workspaceLayout,workspacePositions} from '../src/workspaceLayout.js';

const desk={width:776/1.4,height:754/1.4};
const spans=[2,7,8,10,11].map(i=>sample.props[i]);
const support=(from,to,id)=>({id,type:'S',sources:[from],target:to});
const links=[support('P8','P9','r1'),support('P3','P9','r2'),support('P11','P12','r3')];

function draw(props,rels,saved=new Map(),size=desk){
  const nodes=graphEditorNodes(props,rels);
  const base=editorLayout(nodes,size.width,true,true);
  const {points}=workspaceLayout(base,saved,size);
  assert.equal(points.size,nodes.length);
  for(const a of points.values())for(const b of points.values())if(a!==b){
    assert.ok(Math.abs(a.x-b.x)>=a.hw+b.hw+19.99 || Math.abs(a.y-b.y)>=a.hh+b.hh+19.99,
      a.node.number+' 与 '+b.node.number+' 应留出独立的连线端口');
  }
  return points;
}
function coordinates(points){
  return new Map(Array.from(points,([id,{x,y}])=>[id,{x,y}]));
}
function preserved(saved,points){
  for(const [id,at] of saved)assert.deepEqual(coordinates(points).get(id),at,id+' 原位保留');
}

function practice(props,rels,saved=new Map(),compact=true){
  const base=editorLayout(graphEditorNodes(props,rels),desk.width,true,true);
  const viewport={left:-desk.width/2,right:desk.width/2,top:-desk.height/2,bottom:desk.height/2};
  const draw=positions=>arrangeJoints(workspaceLayout(base,positions,desk),positions,viewport,compact).points;
  const first=draw(saved);
  const {updated}=workspacePositions(first,saved);
  const positions=updated??saved;
  const settled=draw(positions);
  preserved(coordinates(first),settled);
  const stored=workspacePositions(settled,positions).saved;
  assert.ok(stored,'布局应在记录位置后稳定');
  return new Map(JSON.parse(JSON.stringify([...stored])));
}

test('密集图中组合优先在视口内上下排列，其他卡片原位不动，解散可恢复',()=>{
  const {props,rels}=sample;
  const original=practice(props,[]);
  const grouped=practice(props,rels.slice(0,1),original);
  const a=grouped.get('P4'),b=grouped.get('P5'),j=grouped.get('R1');
  assert.equal(a.x,j.x);
  assert.equal(b.x,j.x);
  const step=28+26*2/3;
  assert.ok(Math.abs(j.y-a.y-step)<.001 && Math.abs(b.y-j.y-step)<.001);
  assert.ok(Math.abs(j.x)+47<desk.width/2 && a.y-18>-desk.height/2 && b.y+18<desk.height/2);
  for(const [id,p] of original)if(!['P4','P5'].includes(id))assert.deepEqual(grouped.get(id),p);
  assert.deepEqual(practice(props,[],grouped),original);
});

test('带文字创建组合也把可见间距缩短三分之一，旧布局仅收紧仍在默认位置的组合',()=>{
  const props=spans.slice(0,3),rels=[{id:'j',type:'J',sources:['P3','P8']}];
  const expanded=practice(props,rels,practice(props,[]),false);
  const j=expanded.get('j');
  assert.ok(Math.abs(j.y-expanded.get('P3').y-32-22*2/3)<.001);
  assert.deepEqual(practice(props,rels,expanded),expanded,'切换精简视图不重排');
  const prior=structuredClone(expanded);
  prior.get('P3').y=j.y-54;
  prior.get('P8').y=j.y+54;
  const tighter=practice(props,rels,prior);
  assert.ok(Math.abs(j.y-tighter.get('P3').y-28-26*2/3)<.001);
  prior.get('P3').x+=15;
  assert.deepEqual(practice(props,rels,prior),prior,'手动移过的旧组合应保持原位');
});

test('组合拖动时成员之间不吸附，松手避让碰到成员的障碍物，保留相对位置和解散记录',()=>{
  const props=spans.slice(0,3),rels=[{id:'j',type:'J',sources:['P3','P8']}];
  const original=practice(props,[]),saved=practice(props,rels,original);
  saved.get('P3').x-=60;
  const base=editorLayout(graphEditorNodes(props,rels),desk.width,true,true);
  const {points}=workspaceLayout(base,saved,desk);
  const ids=workspaceDragIds(points,'j');
  assert.deepEqual(ids,new Set(['j','P3','P8']));
  assert.deepEqual(workspaceDragIds(points,'P3'),new Set(['P3']));
  const top=points.get('P3'),anchor=points.get('j'),obstacle=points.get('P9');
  assert.deepEqual(alignedPoint(points,'j',top.x+1,top.y-1,5,ids).guides,{});
  const move={id:'j',ids,x:obstacle.x-(top.x-anchor.x),y:obstacle.y-(top.y-anchor.y)};
  const preview=moveWorkspaceCards(points,move);
  assert.equal(preview.get('P3').x,obstacle.x);
  assert.equal(preview.get('P3').y,obstacle.y);
  const dropped=moveWorkspaceCards(points,move,saved);
  assert.deepEqual(dropped.get('P9'),saved.get('P9'));
  assert.ok(Math.abs(dropped.get('P3').y-obstacle.y)>=56 || Math.abs(dropped.get('P3').x-obstacle.x)>=114);
  for(const id of ids)for(const axis of ['x','y']){
    const offset=points.get(id)[axis]-anchor[axis];
    assert.ok(Math.abs(dropped.get(id)[axis]-dropped.get('j')[axis]-offset)<.001);
  }
  assert.deepEqual(practice(props,rels,dropped),dropped);
  assert.deepEqual(practice(props,[],dropped),original);
});

test('组合后手动移动并重开仍保持新位置，解散遇到旧位置被占只避让返回的命题',()=>{
  const props=spans.slice(0,3),joint={id:'joint',type:'J',sources:['P3','P8']};
  const original=practice(props,[]);
  original.set('P3',{x:-220,y:0});
  original.set('P8',{x:30,y:0});
  const grouped=practice(props,[joint],original);
  grouped.get('P3').x-=40;
  grouped.set('P9',original.get('P8'));
  const moved=practice(props,[joint],grouped);
  assert.deepEqual(moved,grouped);
  const released=practice(props,[],moved);
  assert.deepEqual(released.get('P3'),original.get('P3'));
  assert.deepEqual(released.get('P9'),original.get('P8'));
  assert.ok(Math.abs(released.get('P8').y-released.get('P9').y)>=56);
});

test('同一命题参与两次组合，逐次解散恢复各次聚拢前的位置',()=>{
  const props=spans.slice(0,3);
  const one={id:'one',type:'J',sources:['P3','P8']};
  const two={id:'two',type:'J',sources:['P8','P9']};
  const original=practice(props,[]);
  const grouped=practice(props,[one],original);
  const both=practice(props,[one,two],grouped);
  const back=practice(props,[one],both);
  assert.deepEqual(back,grouped);
  assert.deepEqual(practice(props,[],back),original);
});

test('两支支持、移位、换向与撤销不带动无关卡片，补切后仍可沿原位续连',()=>{
  const first=spans.slice(0,3);
  let points=draw(first,[]),saved=coordinates(points);
  for(let n=1;n<=2;n++){
    points=draw(first,links.slice(0,n),saved);
    preserved(saved,points);
    saved=coordinates(points);
  }
  const moved=freePosition(points,'P8',{x:-desk.width/6,y:desk.height*.27});
  saved.set('P8',moved);
  preserved(saved,draw(first,[links[0],support('P9','P3','r2')],saved));
  preserved(saved,draw(first,links.slice(0,2),saved));
  points=draw(spans,links.slice(0,2),saved);
  preserved(saved,points);
  const added=coordinates(points);
  const completed=draw(spans,links,added);
  preserved(added,completed);
  for(const {x,y,hw,hh} of completed.values()){
    assert.ok(Math.abs(x)+hw<desk.width/2 && Math.abs(y)+hh<desk.height/2);
  }
  const restored=new Map(JSON.parse(JSON.stringify([...coordinates(completed)])));
  preserved(restored,draw(spans,links,restored,{width:390,height:350}));
});

test('拖放到其他卡片时只避让自身，负坐标与远距离布局保留，键盘微调不回弹',()=>{
  const initial=draw(spans,links),saved=coordinates(initial);
  const {x,y}=initial.get('P9');
  const other=freePosition(initial,'P3',{x,y});
  assert.equal(other.x,x);
  assert.equal(Math.abs(other.y-y),56);
  saved.set('P3',other);
  preserved(saved,draw(spans,links,saved));
  const far={x:-430,y:-1350};
  assert.deepEqual(freePosition(initial,'P3',far),far);
  saved.set('P3',far);
  const moved=draw(spans,links,saved);
  const step=freePosition(moved,'P3',{x:far.x+8,y:far.y});
  assert.equal(step.x,far.x+8);
  saved.set('P3',step);
  preserved(saved,draw(spans,links,saved));
});

test('旧稿的水平比例和顶部像素坐标可迁入新坐标系，旧位置相叠时自动避让',()=>{
  const props=spans.slice(0,3);
  const base=editorLayout(graphEditorNodes(props,links.slice(0,2)),desk.width,true,true);
  const old={legacy:true,x:-.2,y:-310};
  const positions=new Map([['P3',old],['P8',old],['P9',{legacy:true,x:NaN,y:5}]]);
  const points=draw(props,links.slice(0,2),positions);
  const at=points.get('P3');
  assert.equal(at.x,old.x*base.width-base.width/2);
  assert.equal(at.y,old.y-base.height/2);
  preserved(coordinates(points),draw(props,links.slice(0,2),coordinates(points)));
});

test('长图的十条嵌套、组合及反对关系逐次接入，已布局的卡片保留位置',()=>{
  for(const size of [desk,{width:268,height:325}]){
    let saved=new Map();
    for(let n=0;n<=sample.rels.length;n++){
      const points=draw(sample.props,sample.rels.slice(0,n),saved,size);
      preserved(saved,points);
      saved=coordinates(points);
    }
    assert.equal(saved.size,23);
  }
});

test('节点按正文实际宽度收紧，换行不拆金额，空间不足保留末尾否定',()=>{
  const measure=s=>Array.from(s).reduce((w,c)=>w+(/[0-9]/.test(c)?6:11),0);
  function show(text){
    const card={x:0,y:0,hw:47,hh:18,node:{kind:'prop',start:0,end:text.length}};
    const {lines,hw}=workspaceCaptions(new Map([['p',card]]),text,measure).get('p');
    assert.ok(lines.length>=1 && lines.length<=3 && hw<=94);
    assert.equal(2*hw,Math.max(...lines.map(measure))+12);
    return lines;
  }
  assert.deepEqual(show('本院不予支持。'),['本院不予支持。']);
  const amount='被告应当向原告支付人民币11,000元。';
  const lines=show(amount);
  assert.equal(lines.join(''),amount);
  assert.ok(lines.some(line=>line.includes('11,000元')));
  assert.match(show('原告主张'+'合同成立，'.repeat(12)+'本院不予支持。').join(''),/^原告主张.*….*本院不予支持$/);
  assert.deepEqual(show('。'.repeat(50)),['…']);
});

test('图上短句不重复，长句保留末尾否定和首尾完整字符',()=>{
  const show=text=>workspaceExcerpt(Array.from(text));
  assert.equal(show('本院不予支持。'),'本院不予支持。');
  assert.equal(show('甲乙丙丁戊己庚辛。'),'甲乙丙丁戊己庚辛');
  assert.equal(show('对其主张被告支付600元劳务报酬的请求，本院不予支持。'),'对其主张…不予支持');
  assert.equal(show('𠮷某合同纠纷已经审结！'),'𠮷某合同…已经审结');
});

test('同一份复核图在 390 与 375 宽切换后可看全，返回桌面保留原来的拖动位置',()=>{
  const layouts=new Map(),props=[sample.props[0],sample.props[6],sample.props[7]];
  const rels=[support('P7','P8','r1')];
  const view=(width,height)=>{
    const size={width:width/1.4,height:height/1.4},cols=workspaceSize(size.width);
    const points=draw(props,rels,layouts.get(cols),size);
    layouts.set(cols,coordinates(points));
    return points;
  };
  const wide=view(685,575);
  const manual={x:-345,y:-310};
  layouts.get(workspaceSize(685/1.4)).set('P1',manual);
  for(const [w,h] of [[390,660],[375,455],[375,455],[320,430]]){
    const phone=view(w,h);
    for(const {x,y,hw,hh} of phone.values())assert.ok(
      Math.abs(x)+hw<w/2.8 && Math.abs(y)+hh<h/2.8,'小屏复核不应裁切节点');
  }
  preserved(layouts.get(3),view(950,754));
  const returned=view(776,754);
  assert.equal(returned.get('P1').x,manual.x);
  assert.equal(returned.get('P1').y,manual.y);
  assert.equal(returned.get('P7').x,wide.get('P7').x);
});

test('金额须完整显示，过长时只显示可用的句首，不留下金额片段',()=>{
  const show=text=>workspaceExcerpt(Array.from(text));
  assert.equal(show('被告尚欠原告劳务报酬11000元，'),'被告尚…11000元');
  assert.equal(show('被告应向原告支付该11000元。'),'被告应…11000元');
  assert.equal(show('被告应向原告支付该11,000元。'),'被告…11,000元');
  assert.equal(show('原告请求支付123456789元。'),'原告请求支付…');
  assert.equal(show('原告请求支付110.25元。'),'原告…110.25元');
  assert.equal(show('被告支付１１０００元。'),'被告支…１１０００元');
});

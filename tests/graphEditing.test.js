import test from 'node:test';
import assert from 'node:assert/strict';
import {editGraphRelation, graphEditorNodes, relatedPropositions, removeGraphRelation, planRelationRemoval, toggleMember, connectionCandidate} from '../src/graphEditing.js';
import {expression,validateRelations} from '../src/annotationRules.js';
import {GUIDE_EXAMPLE} from '../src/data.js';

const rel=(id,type,sources,target=null)=>({id,type,sources,target});
const p=(id,start,label)=>({id,start,end:start+1,label});
const props=[p('first',0,'SF'),p('heading',1,'IS'),p('second',2,'SF'),
  p('rule',3,'GM-L'),p('other',4,'GF'),p('third',5,'SM'),p('spare',6,'SF')];

test('编辑投影包含所有可连命题及独立嵌套对象，规范图合并不会丢失可编辑 ID',()=>{
  const nodes=graphEditorNodes(GUIDE_EXAMPLE.props,GUIDE_EXAMPLE.rels);
  assert.equal(nodes.length,23);
  assert.ok(nodes.some(n=>n.id==='P1' && n.kind==='prop'));
  for (const id of ['R1','R2','R3']) assert.ok(nodes.some(n=>n.id===id && n.kind==='relation'));
  const ordered=graphEditorNodes([...props].reverse(),[rel('ident','I',['first','second'])]);
  assert.deepEqual(ordered.map(n=>n.id),['first','second','rule','other','third','spare','ident']);
  assert.equal(ordered[1].number,'p3');
  assert.equal(ordered.at(-1).label,'I(p1, p3)');
  assert.deepEqual(ordered.at(-1).members,['first','second']);
});

test('更改底层 J 更新上层嵌套表达式，保留稳定 ID 和 r 编号，拖动坐标不写入案卷',()=>{
  const {props,rels}=GUIDE_EXAMPLE;
  const before=structuredClone(rels);
  const changed=editGraphRelation(props,rels,{...rel('R1','J',['P7','P5']),x:10,y:20,handle:'left'});
  assert.equal(changed.error,null);
  assert.deepEqual(rels,before);
  assert.deepEqual(changed.rels.map(r=>r.id),rels.map(r=>r.id));
  assert.deepEqual(changed.rels[0],rel('R1','J',['P5','P7']));
  assert.equal(expression('R3',props,changed.rels),'S(M(J(p5, p7), p2), p6)');
  assert.deepEqual(changed.rels.slice(1),rels.slice(1));
});

test('整图验证能发现自身／间接循环、无效上层匹配、错误攻击目标，且不改变旧图',()=>{
  const {props,rels}=GUIDE_EXAMPLE;
  const invalid=[
    [rel('R1','J',['R1','P4']),/循环/],
    [rel('R1','J',['R3','P4']),/循环/],
    [rel('R1','J',['P1','P4']),/个别判断/],
    [rel('R1','S',['P4'],'P5'),/匹配的组合起点/],
    [rel('R9','A',['P11'],'R1'),/反对关系/],
    [rel('new','S',['P1'],'R3'),/终点须为命题/],
    [rel('R9','A',['P11'],'missing'),/有效终点/],
    [rel('new','J',['P4','P5']),/已存在/],
    [rel('P1','J',['P4','P5']),/编号/]
  ];
  for (const [candidate,reason] of invalid) {
    const result=editGraphRelation(props,rels,candidate);
    assert.match(result.error,reason);
    assert.strictEqual(result.rels,rels);
  }
});

test('等同代表依文本序号解析，跨组修改不能使更上层的 M 使用一般命题作为匹配者',()=>{
  const initial=[rel('i','I',['first','second']),rel('j','J',['second','third']),rel('m','M',['j'],'rule')];
  const bad=editGraphRelation(props,initial,rel('i','I',['second','other']));
  assert.match(bad.error,/个别判断/);
  assert.strictEqual(bad.rels,initial);
  const good=editGraphRelation(props,initial,rel('new','S',['first'],'third'));
  assert.equal(good.error,null);
  assert.deepEqual(good.rels.at(-1),rel('new','S',['second'],'third'));
  for (const candidate of [rel('new','A',['heading'],'second'),rel('new','S',['i'],'third')]) {
    assert.ok(editGraphRelation(props,initial,candidate).error);
  }
  const history=[rel('s','S',['first'],'third'),rel('i','I',['first','second'])];
  assert.equal(validateRelations(props,history),null);
  assert.match(editGraphRelation(props,history,rel('again','S',['second'],'third')).error,/已存在/);
});

test('旧 J 可重连到较晚的匹配节点，排序仍按原文命题编号，删除被引用关系原子拒绝',()=>{
  const initial=[rel('j','J',['first','third']),rel('m1','M',['first'],'rule'),rel('m2','M',['third'],'other'),
    rel('s','S',['j'],'spare')];
  const changed=editGraphRelation(props,initial,rel('j','J',['m2','m1']));
  assert.equal(changed.error,null);
  assert.deepEqual(changed.rels[0].sources,['m1','m2']);
  assert.equal(expression('s',props,changed.rels),'S(J(M(p1, p4), M(p6, p5)), p7)');
  const denied=removeGraphRelation(props,changed.rels,'m1');
  assert.match(denied.error,/r1 仍引用 r2/);
  assert.strictEqual(denied.rels,changed.rels);
  assert.ok(removeGraphRelation(props,changed.rels,'missing').error);
  const removed=removeGraphRelation(props,changed.rels,'s');
  assert.equal(removed.error,null);
  assert.equal(removed.rels.length,3);
  assert.equal(changed.rels.length,4);
});

test('有向边改向保留原 ID，反对关系可指向被编辑后的支持，角色和非命题校验一致',()=>{
  const base=[rel('low','S',['first'],'second'),rel('upper','A',['third'],'low')];
  const flipped=editGraphRelation(props,base,rel('low','S',['second'],'first'));
  assert.equal(flipped.error,null);
  assert.equal(expression('upper',props,flipped.rels),'A(p6, S(p3, p1))');
  assert.equal(editGraphRelation(props,base,rel('low','A',['second'],'first')).error,null);
  assert.match(editGraphRelation(props,base,rel('low','J',['second','first'])).error,/反对关系/);
  for (const candidate of [rel('new','I',['first','low']),rel('new','I',['first','heading']),rel('new','M',['first'],'third'),
    rel('new','J',['first','first']),rel('new','X',['first'],'second')]) {
    assert.strictEqual(editGraphRelation(props,base,candidate).rels,base);
  }
});

test('先选关系工具，按指南区分有向端点与无向成员，保留成员顺序和数量',()=>{
  const endpoints=['first','second'];
  const guide={relations:[{code:'E',base:'S'},{code:'G',base:'J'}]};
  assert.deepEqual(connectionCandidate('new','E',endpoints,guide),rel('new','E',['first'],'second'));
  assert.deepEqual(connectionCandidate('new','G',endpoints,guide),rel('new','G',['first','second']));
  assert.deepEqual(connectionCandidate('g','G',[...endpoints,'third'],guide),rel('g','G',['first','second','third']));
});

test('多层依赖汇合只删除一次，成员替换不改变其余关系',()=>{
  const group=rel('g','J',['first','second']);
  const links=[group,rel('s','S',['g'],'third'),rel('a','A',['g'],'s'),rel('m','M',['second'],'rule')];
  const after=planRelationRemoval(props,links,'g');
  assert.equal(after.error,null);
  assert.deepEqual(after.dependents,['s','a']);
  assert.deepEqual(after.rels,[links.at(-1)]);
  assert.deepEqual(after.changes,[]);
  const add=id=>({...group,sources:toggleMember(group.sources,id)});
  const edited=editGraphRelation(props,links,add('spare'));
  assert.equal(edited.error,null);
  assert.strictEqual(edited.rels[1],links[1]);
  for(const id of ['third','first','a'])assert.strictEqual(editGraphRelation(props,links,add(id)).rels,links);
});

test('解散重叠同一组前仅报告实际变化的代表，预览不改存储值',()=>{
  const links=[rel('s','S',['first'],'spare'),rel('a','A',['second'],'spare'),
    rel('i1','I',['first','second']),rel('i2','I',['second','third'])];
  const plan=planRelationRemoval(props,links,'i1');
  assert.deepEqual(plan.dependents,[]);
  assert.deepEqual(plan.changes,[{id:'s',before:rel('s','S',['third'],'spare'),after:links[0]}]);
  assert.strictEqual(plan.rels[0],links[0]);
});

test('重连另一端或给组合加成员时保留原始同一组引用，解散后重新可见',()=>{
  const links=[rel('s','S',['first'],'third'),rel('j','J',['first','third']),rel('i','I',['first','second'])];
  const changed=editGraphRelation(props,links,rel('s','S',['second'],'spare'));
  assert.equal(changed.error,null);
  assert.deepEqual(changed.rels[0].sources,['first']);
  const added=editGraphRelation(props,changed.rels,rel('j','J',['first','third','spare']));
  assert.equal(added.error,null);
  assert.deepEqual(added.rels[1].sources,['first','third','spare']);
  assert.equal(expression('s',props,added.rels),'S(p3, p7)');
  const split=planRelationRemoval(props,added.rels,'i');
  assert.equal(expression('s',props,split.rels),'S(p1, p7)');
});

test('从选中关系展开相关命题，包含被反对关系的两端，去重且不串到其他分支',()=>{
  const links=[rel('j','J',['first','second']),rel('s','S',['j'],'third'),
    rel('a','A',['first'],'s'),rel('otherUse','S',['second'],'spare')];
  const index=new Map(graphEditorNodes(props,links).map(node=>[node.id,node]));
  assert.deepEqual(relatedPropositions(index,'a').map(node=>node.id),['first','second','third']);
  assert.deepEqual(relatedPropositions(index,'second').map(node=>node.id),['second']);
});

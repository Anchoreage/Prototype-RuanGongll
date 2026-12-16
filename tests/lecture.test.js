import assert from 'node:assert/strict';
import test from 'node:test';
import {classroomExample,lectureModel,premiseLeaves} from '../src/lectureModel.js';
import {GUIDE_EXAMPLE,DEFAULT_GUIDE,validateRelations} from '../src/data.js';

test('课堂演示独立于练习，按指南展示五类关系，反对对象可以是一条关系',()=>{
  const {props,rels,text}=classroomExample;
  assert.notEqual(text,GUIDE_EXAMPLE.text);
  assert.equal(validateRelations(props,rels,{guide:DEFAULT_GUIDE}),null);
  const {steps,byId,indices}=lectureModel(classroomExample);
  assert.deepEqual(new Set(steps.map(s=>s.base)),new Set(['S','A','J','M','I']));
  assert.equal(steps[0].target,null);
  assert.equal(steps[6].target,null);
  assert.equal(byId.get(steps[8].target).number,'r8');
  assert.equal(indices.get('p11'),8);
  assert.deepEqual(premiseLeaves(steps[2],byId).map(n=>n.number),['p1','p2','p3']);
  assert.equal(byId.get('p6').name,'合同及合同解释');
});

test('当前稿按真实编号讲解嵌套推理，保留原文及指南的自定义名称',()=>{
  const original=structuredClone(GUIDE_EXAMPLE);
  const guide=structuredClone(DEFAULT_GUIDE);
  guide.relations.find(r=>r.code==='J').name='共同理由';
  const {steps,byId,indices}=lectureModel({...GUIDE_EXAMPLE,guide});
  assert.equal(steps[0].name,'共同理由');
  assert.equal(indices.get('P4'),0);
  assert.equal(byId.get('P5').content,'原告已依约提供劳务，');
  assert.equal(steps[1].label,'M(J(p4, p5), p2)');
  assert.equal(steps[1].description,guide.relations.find(r=>r.code==='M').description);
  assert.deepEqual(GUIDE_EXAMPLE,original);
});

test('课堂空稿不生成步骤或虚构的示例数据',()=>{
  for(const lesson of [null,{}, {...classroomExample,rels:[]}, {...classroomExample,nodes:[]}]){
    const model=lectureModel(lesson);
    assert.equal(model.steps.length,0);
    assert.equal(model.indices.size,0);
    assert.match(model.message,/暂无可讲解/);
  }
});

test('已删除的前提或目标不会被当作完整推理进行讲解',()=>{
  const {nodes}=lectureModel(classroomExample);
  const {props,rels}=classroomExample;
  for(const lesson of [
    {...classroomExample,nodes:nodes.filter(n=>n.id!=='r1')},
    {...classroomExample,nodes:nodes.filter(n=>n.id!=='r8')},
    {...classroomExample,guide:{...DEFAULT_GUIDE,relations:[null]}},
    {...classroomExample,stored:true,props:props.filter(p=>p.id!=='p3')},
    {...classroomExample,rels:[{...rels[0],sources:null}]}
  ]){
    const model=lectureModel(lesson);
    assert.match(model.message,/引用不完整/);
    assert.equal(model.steps.length,0);
    assert.equal(model.indices.size,0);
  }
});

test('稿件调整顺序后按关系 ID 定位步骤，移除的编号不再可跳转',()=>{
  const {rels}=classroomExample;
  const current=lectureModel(classroomExample).steps[9];
  const adjusted=lectureModel({...classroomExample,rels:[rels[9],...rels.slice(0,8)]});
  assert.equal(adjusted.indices.get(current.id),0);
  assert.equal(adjusted.indices.get('r9'),undefined);
  assert.equal(adjusted.steps[0].number,'r1');
});

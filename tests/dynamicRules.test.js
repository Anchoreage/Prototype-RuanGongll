import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_GUIDE} from '../src/data.js';
import {guideSnapshot} from '../src/guideSchema.js';
import {canonicalizeRelations,checkRelation,expression,isPropositionLabel,labelBase,relationBase,relationOptions,validateRelations} from '../src/annotationRules.js';
import {editGraphRelation,graphEditorNodes,removeGraphRelation} from '../src/graphEditing.js';
import {buildGraphFigures} from '../src/caseGraph.js';
import {validateExpression} from '../src/relationExpression.js';
import {compareRelations} from '../src/relationComparison.js';
import {annotation} from '../server/cases.js';
import {compareTeachingAnswer} from '../server/teachingFeedback.js';
import {compareWorkingCopy} from '../server/temporaryFeedback.js';
import {initialRuns} from '../src/textEdits.js';

const guide=guideSnapshot({...DEFAULT_GUIDE,version:'v2',subtypes:[...DEFAULT_GUIDE.subtypes,
  {code:'FACT',name:'证据',parent:'SF'},{code:'RECEIPT',name:'收据',parent:'FACT'},
  {code:'LAW',name:'条文细则',parent:'GM-L'},{code:'SF-NOTE',name:'提示',parent:'AS'}],
  relations:[...DEFAULT_GUIDE.relations,{code:'P2',base:'S',name:'引证'},
    {code:'TEST-S',base:'S',name:'佐证'},{code:'PAIR_J',base:'J',name:'联合'},
    {code:'MAP',base:'M',name:'涵摄'},{code:'OPPOSE',base:'A',name:'反驳'},
    {code:'ALIAS',base:'I',name:'同义'}]});
const text='甲乙丙丁戊己庚';
const props=['FACT','RECEIPT','SF','SM','LAW','SM','SF-NOTE'].map((label,i)=>({label,id:'p'+(i+1),start:i,end:i+1}));
const item={guide,text,unified:props.map(({start,end})=>({start,end}))};
const rel=(id,type,sources,target=null)=>({id,type,sources,target});
const joint=rel('j','PAIR_J',['p4','p1']),match=rel('m','MAP',['j'],'p5');
const support=rel('s','TEST-S',['m'],'p6'),attack=rel('a','OPPOSE',['p4'],'s');
const ab=rel('ab','ALIAS',['p2','p1']),bc=rel('bc','ALIAS',['p3','p2']);
const rels=[joint,match,support,attack,ab,bc];

test('表单按指南基础类型、同一组代表命题和组合前提过滤端点',()=>{
  const ids=nodes=>nodes.map(n=>n.id);
  const options=(type,first)=>relationOptions(type,props,rels,guide,first);
  assert.deepEqual(ids(options('MAP').sources),['p3','p4','p6','j']);
  assert.deepEqual(ids(options('MAP','j').targets),['p5']);
  assert.deepEqual(ids(options('TEST-S','m').targets),['p6']);
  assert.deepEqual(ids(options('S','p4').targets),['p3','p5','p6']);
  assert.deepEqual(ids(options('OPPOSE','j').targets),['p5','p6','s','a']);
  assert.deepEqual(ids(options('ALIAS').sources),['p1','p2','p3','p4','p5','p6']);
  assert.ok(!options('S').sources.some(n=>['p7','ab','bc'].includes(n.id)));
  const mixed=rel('mix','J',['p5','p6']);
  assert.ok(!relationOptions('M',props,[mixed],guide).sources.includes(mixed));
  const nested=[...rels,rel('group','J',['p4','s'])];
  assert.equal(checkRelation(rel('attack','A',['group'],'s'),props,nested,guide),null);
  assert.ok(relationOptions('A',props,nested,guide,'group').targets.includes(support));
});

test('按指南上级判定命题及匹配方向，图节点和多层公式保留用户代码',()=>{
  assert.equal(labelBase('LAW',guide),'GM');
  assert.equal(labelBase('GM-L'),'GM');
  assert.equal(isPropositionLabel('RECEIPT',guide),true);
  assert.equal(isPropositionLabel('RECEIPT'),false);
  assert.equal(isPropositionLabel('SF-NOTE',guide),false);
  assert.equal(relationBase('OPPOSE',guide),'A');
  assert.equal(validateRelations(props,rels,{guide}),null);
  const submitted=annotation(item,{props,rels},true);
  assert.deepEqual(submitted.rels,canonicalizeRelations(props,rels,guide));
  assert.deepEqual(submitted.rels[0],rel('j','PAIR_J',['p3','p4']));
  assert.equal(expression('a',props,rels,{guide}),'OPPOSE(p4, TEST-S(MAP(PAIR_J(p3, p4), p5), p6))');
  assert.equal(expression('m',props,rels,{guide,stored:true}),'MAP(PAIR_J(p1, p4), p5)');
  const nodes=graphEditorNodes(props,rels,guide);
  assert.deepEqual(nodes.filter(n=>n.kind==='prop').map(n=>n.id),props.slice(0,-1).map(p=>p.id));
  assert.deepEqual(nodes.slice(-6).map(n=>n.base),['J','M','S','A','I','I']);
  assert.equal(nodes.find(n=>n.id==='s').type,'TEST-S');
  assert.equal(buildGraphFigures(props,rels,guide).length,1);
  assert.equal(validateExpression('P2(MAP(PAIR_J(P4, P2), P5), p6)',props,guide),'P2(MAP(PAIR_J(p2,p4),p5),p6)');
  assert.equal(validateExpression('TEST-S(p1,p2)',props,guide),'TEST-S(p1,p2)');
});

test('未声明、伪造基础码和越过案内指南的关系，在编辑、提交及历史模式中都不能通过',()=>{
  const invalid={...rel('x','OTHER',['p1'],'p2'),base:'S'};
  for (const options of [{},{guide},{guide,stored:true},{guide,legacy:true}]) {
    assert.match(validateRelations(props,[invalid],options),/关系类型/);
  }
  assert.equal(relationBase('S',{relations:[{code:'Y',base:'S'}]}),null);
  assert.equal(relationBase('Y',{relations:[{code:'Y',base:'OTHER'}]}),null);
  assert.match(editGraphRelation(props,rels,invalid,guide).error,/关系类型/);
  assert.throws(()=>annotation(item,{props,rels:[invalid]},true),/关系类型/);
  assert.throws(()=>validateExpression('OTHER(p1,p2)',props,guide),/关系代码/);
  assert.throws(()=>buildGraphFigures(props,[invalid],guide),/未定义/);
  assert.throws(()=>annotation({...item,guide:DEFAULT_GUIDE},{props,rels},true),/标签/);
  assert.equal(relationBase('TEST-S',DEFAULT_GUIDE),null);
});

test('动态关系继承约束，编辑或删除下层对象时整图复验',()=>{
  for (const [candidate,error] of [
    [rel('x','TEST-S',['p7'],'p2'),/非命题/],
    [rel('x','ALIAS',['p1','s']),/只能连接命题/],
    [rel('x','TEST-S',['ab'],'p6'),/最大序号/],
    [rel('x','MAP',['p5'],'p4'),/一般规范/],
    [rel('x','OPPOSE',['p4'],'m'),/反对关系/],
    [rel('x','ALIAS',['p1','p3']),/已存在/],
    [rel('x','ALIAS',['p1','p6']),/前提/],
    [rel('x','PAIR_J',['p3','p4']),/已存在/]
  ]) {
    assert.match(checkRelation(candidate,props,rels,guide),error);
    assert.match(editGraphRelation(props,rels,candidate,guide).error,error);
  }
  const bad=editGraphRelation(props,rels,rel('j','PAIR_J',['p1','p5']),guide);
  assert.match(bad.error,/个别判断/);
  assert.strictEqual(bad.rels,rels);
  assert.match(removeGraphRelation(props,rels,'s',guide).error,/仍引用/);
  const split=removeGraphRelation(props,rels,'bc',guide);
  assert.equal(split.error,null);
  assert.equal(expression('m',props,split.rels,{guide}),'MAP(PAIR_J(p2, p4), p5)');
});

test('教学对照按完整代码判分，同码重叠同一组合并计一次，异码同一共享端点但分别计分',()=>{
  const standard={props,rels};
  const answer={props,rels:[attack,support,match,rel('j','PAIR_J',['p3','p4']),rel('all','ALIAS',['p1','p2','p3'])]};
  const score=compareTeachingAnswer(text,standard,answer,guide);
  assert.deepEqual(score.summary.relations,{expected:5,actual:5,correct:5,missing:0,extra:0});
  assert.equal(score.relations.at(-1).expected.expression,'ALIAS(p1, p2, p3)');
  for (const copy of [{},{text:text+'。',textRuns:initialRuns(text)}]) {
    assert.deepEqual(compareWorkingCopy({text,guide,final:standard},answer,copy).summary,score.summary);
  }
  const changed={props:props.map(p=>p.id==='p2'?{...p,label:'FACT'}:p),
    rels:answer.rels.map(r=>r.id==='s'?{...r,type:'S'}:r)};
  const other=compareTeachingAnswer(text,standard,changed,guide);
  assert.equal(other.summary.elements.labelCorrect,6);
  assert.equal(other.summary.relations.correct,3);
  const mixed={props,rels:[ab,{...bc,type:'I'},rel('s','TEST-S',['p1'],'p4')]};
  const swapped={props,rels:[{...ab,type:'I'},bc,rel('s','TEST-S',['p3'],'p4')]};
  const rows=compareRelations(mixed,swapped,guide);
  assert.deepEqual(rows.map(row=>row.status),['missing','missing','correct','extra','extra']);
});

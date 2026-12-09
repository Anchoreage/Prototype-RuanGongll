import test from 'node:test';
import assert from 'node:assert/strict';
import {compareTeachingAnswer} from '../server/teachingFeedback.js';

const p=(id,start,end,label='SF')=>({id,start,end,label});
const r=(id,type,sources,target=null)=>({id,type,sources,target});
const version=(props,rels=[])=>({props,rels});
const text='甲说甲说乙到乙到定论终结补注';

test('比较任意样例并区分同文异处、边界、两级标签、缺失及额外要素',()=>{
  const standard=version([p('one',0,2),p('two',2,4),p('rule',4,6,'GM-L'),p('seven',6,8),p('nine',8,10)]);
  const answer=version([p('a',2,4),p('b',4,6,'GM-I'),p('c',7,8),p('d',8,10),p('extra',11,12,'AS')]);
  const f=compareTeachingAnswer(text,standard,answer);
  assert.deepEqual(f.summary.elements,{expected:5,actual:5,boundaryCorrect:3,labelCorrect:2,missing:1,extra:1});
  assert.deepEqual(f.elements.map(x=>x.status),['missing','correct','label','boundary','correct','extra']);
  assert.equal(f.elements[0].expected.text,f.elements[1].expected.text);
  assert.equal(f.elements[0].actual,null);
  assert.deepEqual([f.elements[2].expected.label,f.elements[2].actual.label],['GM-L','GM-I']);
  assert.deepEqual(f.summary.relations,{expected:0,actual:0,correct:0,missing:0,extra:0});
});

test('跨两个标准要素的同一个选区仅记一次，优先最大的一对一对应数，再看重叠长度',()=>{
  const s=version([p('one',0,4),p('two',4,7)]);
  const split=compareTeachingAnswer(text,s,version([p('short',0,1),p('long',1,7)]));
  assert.deepEqual(split.elements.map(x=>[x.expected.id,x.actual.id]),[['one','short'],['two','long']]);
  assert.equal(split.summary.elements.boundaryCorrect,0);
  const merged=compareTeachingAnswer(text,s,version([p('combined',2,7)]));
  assert.deepEqual(merged.elements.map(x=>x.actual?.id),[undefined,'combined']);
  assert.equal(merged.summary.elements.missing,1);
});

test('原文位置而非重复文字或节点 ID 确定关系端点，方向、类型、嵌套及缺少整层均可区分',()=>{
  const props=[p('x',0,2),p('y',2,4),p('g',4,6,'GM-L'),p('c',6,8,'SM'),p('v',8,10)];
  const rels=[r('j','J',['x','y']),r('m','M',['j'],'g'),r('s','S',['m'],'c'),r('a','A',['v'],'s'),r('i','I',['x','v'])];
  const standard=version(props,rels);
  const mapped=version([p('Q',8,10),p('Z',6,8,'SM'),p('T',4,6,'GM-L'),p('B',2,4),p('A',0,2)],[
    r('attack','A',['Q'],'support'),r('support','S',['match'],'Z'),r('match','M',['joint'],'T'),
    r('joint','J',['B','A']),r('iden','I',['Q','A'])]);
  const f=compareTeachingAnswer(text,standard,mapped);
  assert.deepEqual(f.summary.relations,{expected:5,actual:5,correct:5,missing:0,extra:0});
  assert.equal(f.relations[3].actual.expression,'A(p5, S(M(J(p1, p2), p3), p4))');
  const changed={...mapped,rels:mapped.rels.map(x=>x.id==='support'?{...x,sources:['T']}:x)};
  const bad=compareTeachingAnswer(text,standard,changed);
  assert.deepEqual(bad.summary.relations,{expected:5,actual:5,correct:3,missing:2,extra:2});
  assert.deepEqual(bad.relations.filter(x=>x.status==='missing').map(x=>x.expected.id),['s','a']);
  for (const other of [r('a','S',['y'],'c'),r('a','S',['c'],'x'),r('a','A',['x'],'c')]) {
    const otherResult=compareTeachingAnswer(text,version(props,[r('a','S',['x'],'c')]),version(props,[other]));
    assert.equal(otherResult.summary.relations.correct,0);
    assert.equal(otherResult.summary.relations.extra,1);
  }
});

test('重复表达式按多重集一对一计数，错标标签不会掩盖正确端点结构',()=>{
  const props=[p('one',0,2),p('two',2,4)];
  const standard=version(props,[r('r1','S',['one'],'two')]);
  const answer=version([props[0],{...props[1],label:'SM'}],[r('a','S',['one'],'two'),r('b','S',['one'],'two')]);
  const f=compareTeachingAnswer(text,standard,answer);
  assert.deepEqual(f.summary.relations,{expected:1,actual:2,correct:1,missing:0,extra:1});
  assert.equal(f.summary.elements.labelCorrect,1);
  const inverse=compareTeachingAnswer(text,answer,standard);
  assert.deepEqual(inverse.summary.relations,{expected:2,actual:1,correct:1,missing:1,extra:0});
});

test('显示编号采用各自顺序，额外要素改变编号仍可匹配，反馈只返回展示字段',()=>{
  const s=version([p('one',2,4),p('two',4,6)],[r('proof','S',['one'],'two')]);
  const a=version([p('extra',0,2,'AS'),...s.props],[...s.rels]);
  s.privateTeacherNotes='unpublished memo';
  s.props[0].privateAnnotation='internal';
  const f=compareTeachingAnswer(text,s,a);
  assert.equal(f.relations[0].expected.expression,'S(p1, p2)');
  assert.equal(f.relations[0].actual.expression,'S(p2, p3)');
  assert.equal(f.relations[0].status,'correct');
  assert.ok(!JSON.stringify(f).includes('internal') && !JSON.stringify(f).includes('unpublished memo'));
});

test('部分提交可报告整组缺失，补图但错位的边界不会获得关系分',()=>{
  const s=version([p('x',0,2),p('y',2,4)],[r('r','S',['x'],'y')]);
  const partial=compareTeachingAnswer(text,s,version([]));
  assert.equal(partial.summary.elements.missing,2);
  assert.equal(partial.summary.relations.missing,1);
  const shifted=compareTeachingAnswer(text,s,version([p('x',0,1),p('y',2,4)],s.rels));
  assert.equal(shifted.summary.elements.boundaryCorrect,1);
  assert.equal(shifted.summary.relations.correct,0);
});

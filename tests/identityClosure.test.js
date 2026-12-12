import test from 'node:test';
import assert from 'node:assert/strict';
import {strFromU8,unzipSync} from 'fflate';
import {canonicalizeRelations,checkRelation,expression,validateRelations} from '../src/annotationRules.js';
import {editGraphRelation,graphEditorNodes,removeGraphRelation} from '../src/graphEditing.js';
import {DEFAULT_GUIDE,GUIDE_EXAMPLE,feedback,freshAttempt} from '../src/data.js';
import {annotation} from '../server/cases.js';
import {compareTeachingAnswer} from '../server/teachingFeedback.js';
import {finalRecord,makeWorkbook} from '../src/caseExport.js';
import {validateCaseReference} from '../src/caseReference.js';

const props=['SF','SF','SF','SF','GM-L','SM'].map((label,i)=>({id:'p'+(i+1),start:i,end:i+1,label}));
const text='甲乙丙丁戊己';
const item={text,guide:DEFAULT_GUIDE,unified:props.map(({start,end})=>({start,end}))};
const rel=(id,type,sources,target=null)=>({id,type,sources,target});
const ab=rel('ab','I',['p2','p1']),bc=rel('bc','I',['p2','p3']);
const joint=rel('j','J',['p4','p1']),match=rel('m','M',['j'],'p5'),support=rel('s','S',['m'],'p6');
const ordinary=rel('o','S',['p1'],'p4');

test('先后建同一组、跨组与前向引用按最终最大序号处理，原版不变',()=>{
  for (const rels of [[support,match,joint,ab,bc],[bc,joint,ab,match,support],[ab,bc,joint,match,support]]) {
    const initial=structuredClone(rels);
    assert.equal(validateRelations(props,rels),null);
    const normalized=canonicalizeRelations(props,rels);
    assert.deepEqual(normalized.find(r=>r.id==='j').sources,['p3','p4']);
    assert.deepEqual(normalized.find(r=>r.id==='ab').sources,['p1','p2']);
    assert.deepEqual(canonicalizeRelations(props,normalized),normalized);
    assert.equal(expression('s',props,rels),'S(M(J(p3, p4), p5), p6)');
    assert.deepEqual(rels,initial);
    assert.deepEqual(annotation(item,{props,rels},true).rels,normalized);
  }
});

test('同一组导致自指、重复关系、重复组合成员及上层匹配失效时前后端均拒绝',()=>{
  for (const [before,change,error] of [
    [[rel('s','S',['p1'],'p2')],ab,/不同于起点/],
    [[rel('a','A',['p3'],'p1'),ab],bc,/不同于起点/],
    [[ordinary,rel('s','S',['p2'],'p4')],ab,/已存在/],
    [[rel('a','A',['p4'],'p1'),rel('b','A',['p4'],'p3'),bc],ab,/已存在/],
    [[rel('j','J',['p1','p3']),ab],bc,/不能重复/],
    [[joint,match],rel('id','I',['p1','p5']),/个别判断/],
    [[joint,match,support],rel('id','I',['p1','p6']),/前提/],
    [[ab,bc],rel('id','I',['p1','p3']),/已存在/]
  ]) {
    assert.match(checkRelation(change,props,before),error);
    const result=editGraphRelation(props,before,change);
    assert.match(result.error,error);
    assert.strictEqual(result.rels,before);
    for(const rels of [[...before,change],[change,...before]]) {
      assert.match(validateRelations(props,rels),error);
      assert.throws(()=>annotation(item,{props,rels},true),error);
    }
  }
});

test('草稿保存再读、编辑和拆分同一组可恢复早期关系，显示、引用和稳定 ID 一致',()=>{
  let rels=editGraphRelation(props,[ordinary],ab).rels;
  rels=editGraphRelation(props,rels,bc).rels;
  const saved=JSON.parse(JSON.stringify(annotation(item,{props,rels},false)));
  const node=graphEditorNodes(props,saved.rels).find(n=>n.id==='o');
  assert.equal(node.label,'S(p3, p4)');
  assert.deepEqual(node.sources,['p3']);
  const changed=editGraphRelation(props,saved.rels,rel('bc','I',['p2','p6']));
  assert.equal(changed.error,null);
  assert.equal(expression('o',props,changed.rels),'S(p6, p4)');
  const split=removeGraphRelation(props,changed.rels,'bc');
  assert.equal(expression('o',props,split.rels),'S(p2, p4)');
  const original=removeGraphRelation(props,split.rels,'ab');
  assert.deepEqual(original.rels,[ordinary]);
  assert.equal(expression('o',props,original.rels),'S(p1, p4)');
});

test('反馈按最终同一组核对嵌套结构并保留原始关系编号，方向相反不得分',()=>{
  const teacher={props,rels:[joint,match,support,ab,bc]};
  const student={props,rels:[rel('i','I',['p3','p1','p2']),rel('j','J',['p3','p4']),match,support]};
  const score=compareTeachingAnswer(text,teacher,student);
  assert.deepEqual(score.summary.relations,{expected:4,actual:4,correct:4,missing:0,extra:0});
  assert.equal(score.relations.at(-1).expected.number,'r4、r5');
  assert.equal(score.relations.at(-1).expected.expression,'I(p1, p2, p3)');
  const reversed=compareTeachingAnswer(text,{props,rels:[ordinary,ab]},{props,rels:[ab,rel('s','S',['p4'],'p2')]});
  assert.deepEqual(reversed.summary.relations,{expected:2,actual:2,correct:1,missing:1,extra:1});
  const exercise={...freshAttempt(),props:GUIDE_EXAMPLE.props,rels:[...GUIDE_EXAMPLE.rels,rel('other','S',['P7'],'P8')]};
  assert.equal(feedback(exercise).extraR,1);
});

test('定稿 JSON 和 Excel 采用最终端点，历史回导保留原始引用且不放宽新提交',()=>{
  const at='2026-11-01T00:00:00Z',reviewer={reviewerId:'r',reviewerName:'裁定人',at};
  const final=annotation(item,{props,rels:[ordinary,ab]},true);
  const record=finalRecord({...item,id:'a',title:'测试',metadata:{},type:'参考案例',stage:'final',
    boundaryDecision:{...reviewer,agreement:null,round:1,method:'人工审查',reason:''},
    final:{...reviewer,...final,version:3,guideVersion:DEFAULT_GUIDE.version,choice:'accept',
      reason:'确认',sourceUserId:'u',submittedVersions:[{userId:'u',version:2,at}]}});
  const formulas=record=>strFromU8(unzipSync(makeWorkbook(record))['xl/worksheets/sheet3.xml']);
  assert.equal(validateCaseReference(record),null);
  assert.deepEqual(record.final.rels[0].sources,['p2']);
  assert.match(formulas(record),/S\(p2, p4\)/);
  const past=structuredClone(record);
  delete past.final.identityPolicy;
  past.final.rels[0]=ordinary;
  assert.equal(validateCaseReference(past),null);
  assert.match(formulas(past),/S\(p1, p4\)/);
  past.final.rels[0]=rel('o','S',['p1'],'p2');
  assert.equal(validateCaseReference(past),null);
  assert.throws(()=>annotation(item,past.final,true),/不同于起点/);
  past.final.identityPolicy='closure-v1';
  assert.match(validateCaseReference(past),/不同于起点/);
});

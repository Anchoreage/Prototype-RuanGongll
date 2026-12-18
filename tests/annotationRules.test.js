import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {caseForAttempt, DEFAULT_GUIDE, expression, feedback, freshAttempt, GUIDE_EXAMPLE, isPropositionLabel, STANDARD_PROPS, validateGuide} from '../src/data.js';
import {canonicalizeRelation, checkRelation, validateRelations} from '../src/annotationRules.js';
import {validateExpression} from '../src/relationExpression.js';

const {props,rels,text} = GUIDE_EXAMPLE;
const rel = (type,sources,target=null,id='new') => ({id,type,sources,target});

test('structured guide and public template reflect the revision and load legacy guides',()=>{
  const template=JSON.parse(readFileSync(new URL('../public/标注指南模板.json',import.meta.url),'utf8'));
  assert.deepEqual(template,DEFAULT_GUIDE);
  assert.equal(validateGuide(template),null);
  const legacy={...template,version:'v1.1',tags:template.tags.filter(t=>isPropositionLabel(t.code))};
  assert.equal(validateGuide(legacy),null);
  assert.match(validateGuide({...legacy,version:'v1.2'}),/Non-O/);
  assert.equal(validateGuide({...legacy,version:'v1.2'},{legacy:true}),null);
  assert.match(validateGuide({...template,subtypes:[]}),/SM-C/);
  for(const code of ['IS','AS','SS','JG','JD','Non-O']) assert.equal(isPropositionLabel(code),false);
  assert.equal(isPropositionLabel('GM-C'),false);
});

test('table 9 covers the original text once, table 10 includes canonical expressions',()=>{
  assert.equal(props.length,13);
  assert.equal(rels.length,10);
  assert.equal(props[0].start,0);
  assert.equal(props.at(-1).end,text.length);
  for(let i=1;i<props.length;i++) assert.equal(props[i].start,props[i-1].end);
  assert.equal(validateRelations(props,rels),null);
  assert.deepEqual(rels.map(r=>expression(r.id,props,rels).replaceAll(' ','')),[
    'J(p4,p5)','M(J(p4,p5),p2)','S(M(J(p4,p5),p2),p6)','S(p7,p8)','J(p6,p8)',
    'M(J(p6,p8),p3)','S(M(J(p6,p8),p3),p9)','S(p10,p12)','A(p11,p10)','S(p11,p13)',
  ]);
  const f=feedback({...freshAttempt(),props,rels});
  assert.equal(f.propCorrect,13);assert.equal(f.relCorrect,10);
  assert.equal(caseForAttempt({}).props,STANDARD_PROPS);
  assert.equal(feedback({props:[],rels:[]}).expected.length,6);
});

test('case-local numbers preserve non-proposition gaps and recognize arbitrary node IDs',()=>{
  const custom=[
    {id:'z',start:3,end:4,label:'SM'},
    {id:'real',start:1,end:2,label:'GM-L'},
    {id:'aside',start:0,end:1,label:'AS'},
    {id:'a',start:2,end:3,label:'SF'},
  ];
  assert.equal(validateExpression('M(J(P4, P3), P2)', custom),'M(J(p3,p4),p2)');
  assert.throws(()=>validateExpression('S(p1,p2)',custom),/非命题/);
  assert.throws(()=>validateExpression('S(p2,p5)',custom),/不存在/);
  for(const code of ['IS','AS','SS','JG','JD','Non-O','']) {
    const one=[{...props[0],label:code},props[1]];
    assert.match(checkRelation(rel('S',['P2'],'P1'),one,[]),/非命题/);
    assert.match(checkRelation(rel('J',['P1','P2']),one,[]),/非命题/);
  }
});

test('unordered duplicates, identity representative, attack on support and indirect cycles',()=>{
  const joint=rel('J',['P10','P2'],null,'rj');
  assert.deepEqual(canonicalizeRelation(joint,props).sources,['P2','P10']);
  assert.match(checkRelation(rel('J',['P2','P10']),props,[joint]),/已存在/);
  const a=rel('I',['P5','P7'],null,'ri1'), b=rel('I',['P7','P10'],null,'ri2');
  assert.equal(canonicalizeRelation(rel('S',['P5'],'P11'),props,[a,b]).sources[0],'P10');
  assert.match(checkRelation(rel('S',['P5'],'P10'),props,[a,b]),/不同于起点/);
  assert.equal(validateExpression('A(P11,S(P10,P12))',props),'A(p11,S(p10,p12))');
  assert.equal(validateExpression('A(P11,A(P10,P12))',props),'A(p11,A(p10,p12))');
  assert.match(validateRelations(props,[rel('S',['r2'],'P2','r1'),rel('S',['r1'],'P3','r2')]),/循环/);
  assert.match(validateRelations(props,[joint,{...joint,id:'rj2',sources:['P2','P10']}]),/已存在/);
  assert.equal(validateRelations(props,[joint,{...joint,id:'rj2',sources:['P2','P10']}],{legacy:true}),null);
  assert.match(validateRelations(props,[rel('S',['absent'],'P4')]),/有效/);
  assert.match(validateRelations(props,[rel('S',['P4'],'P9','P10')]),/编号/);
});

test('独立反馈区分边界和标签，每份命题只参与一次对照',()=>{
  const one={...props[0],label:'SF',end:props[1].start+1};
  const f=feedback({...freshAttempt(),props:[one],rels:[]});
  assert.equal(f.expected[0].status,'边界和标签均不同');
  assert.equal(f.expected[1].status,'缺少要素');
  assert.equal(f.extras,0);
  assert.equal(feedback({...freshAttempt(),props:[one,props[0],props[1]],rels:[]}).extras,1);
});

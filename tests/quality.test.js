import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {qualityReport} from '../server/quality.js';
import {qualitySummary} from '../src/qualityMetrics.js';

function database(t,...cases) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec("CREATE TABLE cases (id TEXT PRIMARY KEY,data TEXT NOT NULL); CREATE TABLE users(id TEXT PRIMARY KEY, display TEXT); INSERT INTO users VALUES('author-1','甲'),('author-2','乙')");
  const insert=db.prepare('INSERT INTO cases VALUES(?,?)');
  for (const c of cases) insert.run(c.id,JSON.stringify(c));
  return db;
}
const relation=(id,type,sources,target=null)=>({id,type,sources,target});
const owner={id:'owner',canCreate:true};
function fixture(id='A',authors=['author-1','author-2'],at='2026-11-29T16:01:00Z') {
  const unified=Array.from({length:6},(_,start)=>({start,end:start+1}));
  const props=unified.map((span,i)=>({...span,id:'p'+(i+1),label:'SF'}));
  const rels=[relation('s','S',['p1'],'p3')];
  const row={id,title:'文书'+id,type:'普通裁判文书',stage:'final',text:'private-text',
    creatorId:'owner',reviewerId:'review',annotatorIds:authors,unified,
    cuts:{},elements:{},annotations:{},history:[],elementHistory:[],annotationHistory:[],
    elementDecision:{reason:'private-decision',submittedVersions:[]},
    final:{at,version:27,choice:'accept',expertOpinion:'private-expert',guideVersion:'v1.2',props,rels,submittedVersions:[]}};
  for (const [i,author] of authors.entries()) {
    const p=structuredClone(props);
    if (i) p[1].label='SM';
    row.cuts[author]={submitted:true,version:1+i,spans:i?unified.slice(1):unified};
    row.elements[author]={submitted:true,version:6+i,props:p,feedback:'private-feedback'};
    row.elementDecision.submittedVersions.push({userId:author,version:6+i});
    row.annotations[author]={submitted:true,version:10+i,props:p,feedback:'private-correction',
      rels:i?[relation('r','S',['p3'],'p1')]:rels};
    row.final.submittedVersions.push({userId:author,version:10+i});
  }
  row.history=[{cuts:row.cuts,reason:'private-cut'}];
  row.elementHistory=[{targets:[authors[0]],elements:row.elements,reason:'private-element'}];
  row.annotationHistory=[{targets:[authors.at(-1)],annotations:row.annotations,reason:'private-annotation'}];
  return row;
}

test('同伴与定稿两种口径独立，只统计已定稿案件。按北京时间分月并从匹配数复算',t=>{
  const one=fixture('A'),two=fixture('B',['author-1'],'2026-11-30T16:01:00Z');
  delete two.elementDecision;
  delete two.elements;
  const db=database(t,one,two,{...fixture('other'),stage:'review'});
  const report=qualityReport(db,owner);
  assert.deepEqual(report.cases.map(c=>c.id),['B','A']);
  assert.equal(report.peer.single,0);
  assert.equal(report.soloPilot.peer.single,1);
  assert.equal(report.peer.pairs,1);
  assert.equal(report.peer.metrics.cuts.score,10/11);
  assert.equal(report.peer.metrics.labels.score,5/6);
  assert.equal(report.peer.metrics.relations.score,0);
  assert.equal(report.final.pairs,2);
  assert.equal(report.final.metrics.cuts.score,22/23);
  assert.equal(report.final.metrics.labels.score,11/12);
  assert.equal(report.final.metrics.relations.score,1/2);
  assert.deepEqual(report.final.trend.map(item=>[item.month,item.pairs]),[['2026-11',2]]);
  assert.deepEqual(report.soloPilot.final.trend.map(item=>[item.month,item.pairs]),[['2026-12',1]]);
  assert.equal(report.soloPilot.peer.trend[0].metrics.cuts.score,null);
  const single=qualitySummary(report.cases.filter(c=>c.single),'final');
  assert.equal(single.pairs,1);
  assert.equal(single.metrics.labels.score,1);
  assert.equal(report.cases[0].elementReviewed,false);
  const detail=report.cases[1];
  assert.deepEqual(detail.returns,{cuts:1,labels:1,relations:1});
  assert.deepEqual(detail.peer[0].cuts.leftOnly,['[0, 1)「p」']);
  assert.match(detail.peer[0].labels.rightOnly[0],/p2 SM/);
  assert.deepEqual(detail.peer[0].relations.rightOnly,['r1 S(p3, p1)']);
  assert.doesNotMatch(JSON.stringify(report),/private-/);
  assert.doesNotMatch(JSON.stringify(report.cases),/author-1|author-2/);
  assert.deepEqual(report.memberStats[1],{userId:'author-2',displayName:'乙',cases:1,returns:2,
    cuts:{matched:5,left:5,right:6,score:10/11},labels:{matched:5,left:6,right:6,score:5/6},
    relations:{matched:0,left:1,right:1,score:0}});
  assert.equal(report.soloPilot.memberStats.length,1);
  assert.deepEqual(report.ruleDisputes,[{kind:'relation',code:'S',count:2},
    {kind:'label',code:'SF',count:1},{kind:'label',code:'SM',count:1}]);
});

test('创建者可看团队画像，裁定者可看匿名跨稿对照，标注者仅可比本人',t=>{
  const c=fixture();
  c.reviewerIds=['review','other-reviewer'];
  const db=database(t,c);
  assert.equal(qualityReport(db,owner).peer.pairs,1);
  assert.deepEqual(qualityReport(db,{id:'owner'}).cases,[]);
  for(const id of ['review','other-reviewer']){
    const reviewed=qualityReport(db,{id});
    assert.equal(reviewed.cases[0].scope,'review');
    assert.equal(reviewed.peer.pairs,1);
    assert.equal(reviewed.final.pairs,2);
    assert.deepEqual(reviewed.cases[0].submissions.map(s=>s.name),['标注员 A','标注员 B']);
    assert.doesNotMatch(JSON.stringify(reviewed),/private-|author-|甲|乙|memberStats|ruleDisputes/);
  }
  const external=qualityReport(db,{id:'review',canCreate:true});
  assert.equal(external.cases[0].scope,'review');
  assert.deepEqual(external.memberStats,[]);
  assert.deepEqual(external.ruleDisputes,[]);
  assert.deepEqual(qualityReport(db,{id:'unrelated',canCreate:true,isAdmin:true}).cases,[]);
  const mine=qualityReport(db,{id:'author-1'});
  assert.equal(mine.peer.cases,0);
  assert.equal(mine.final.pairs,1);
  assert.equal(mine.final.metrics.relations.score,1);
  assert.deepEqual(mine.cases[0].returns,{cuts:1,labels:1,relations:0});
  assert.deepEqual(mine.cases[0].peer,[]);
  assert.equal(mine.cases[0].submissions.length,1);
  assert.doesNotMatch(JSON.stringify(mine),/private-|author-2|p2 SM|S\(p3, p1\)/);
  assert.equal(qualityReport(db,{id:'author-2'}).final.metrics.relations.score,0);
});

test('画像按成员累计分母及被退回轮次，排行不受示例上限影响，摘录不含整篇原文或控制符',t=>{
  const first=fixture(),second=fixture('B'),outside={...fixture('C'),creatorId:'else',reviewerId:'owner'};
  second.text='双方\n约定\u0000本案所涉合同由双方共同履行。保密尾段';
  second.cuts['author-1'].spans=[{start:0,end:second.text.length}];
  second.elements['author-2'].props.forEach(p=>p.label='SM');
  const report=qualityReport(database(t,first,second,outside),owner);
  const stats=report.memberStats.find(m=>m.userId==='author-1');
  assert.equal(stats.cases,2);
  assert.equal(stats.returns,4);
  assert.deepEqual(stats.cuts,{matched:6,left:7,right:12,score:12/19});
  assert.equal(report.ruleDisputes[0].count,7);
  const pairs=report.cases.find(c=>c.id==='B').final;
  assert.match(pairs[0].cuts.leftOnly[0],/「双方 约定 本案.*…」/);
  assert.equal(pairs[1].labels.leftOnly.length,3);
  assert.doesNotMatch(JSON.stringify(report),/保密尾段|\\u0000|private-/);
  assert.ok(!JSON.stringify(report).includes(first.text));
});

test('两份空关系不虚增一致率，草稿和非定稿引用的版本不能混入统计',t=>{
  const c=fixture('f',['author-1','author-2','author-3']);
  c.annotations['author-2'].submitted=false;
  c.annotations['author-3'].version++;
  c.elements['author-1'].submitted=false;
  c.cuts['author-1'].submitted=false;
  c.final.rels=[];
  c.annotations['author-1'].rels=[];
  const db=database(t,c);
  const report=qualityReport(db,owner);
  assert.equal(report.peer.pairs,0);
  assert.equal(report.final.pairs,0);
  assert.equal(report.single.final.pairs,1);
  for (const m of Object.values(report.single.final.metrics)) {
    assert.equal(m.score,null);
    assert.equal(m.samples,0);
  }
  assert.deepEqual(qualityReport(db,{id:'author-2'}).cases,[]);
  assert.deepEqual(qualityReport(db,{id:'author-3'}).cases,[]);
});

test('团队试标保留独立分歧，正式统计不含试标。标注员本人视角仍按整案凭据分类',t=>{
  const pilot={...fixture('trial'),purpose:'team-pilot'};
  pilot.cuts['author-2'].spans=[{start:0,end:6}];
  const db=database(t,fixture(),pilot);
  const report=qualityReport(db,owner);
  assert.equal(report.teamPilot.peer.pairs,1);
  assert.equal(report.teamPilot.peer.metrics.cuts.score,0);
  assert.equal(report.peer.pairs,1);
  assert.equal(report.peer.metrics.cuts.score,10/11);
  const mine=qualityReport(db,{id:'author-1'});
  assert.equal(mine.teamPilot.final.pairs,1);
  assert.equal(mine.teamPilot.peer.pairs,0);
  assert.equal(mine.final.pairs,1);
  assert.equal(mine.cases.find(c=>c.id==='trial').single,false);
});

test('三人两两比较，同一组不同写法和关系顺序按相同端点处理',t=>{
  const c=fixture('f',['author-1','author-2','author-3']);
  c.annotations['author-1'].rels=[relation('s','S',['p1'],'p3'),relation('i','I',['p1','p4','p5'])];
  c.annotations['author-2'].rels=[relation('a','I',['p4','p1']),relation('b','I',['p4','p5']),relation('c','S',['p5'],'p3')];
  c.annotations['author-3'].rels=[];
  const report=qualityReport(database(t,c),owner);
  assert.equal(report.peer.pairs,3);
  assert.equal(report.cases[0].peer[0].relations.score,1);
  assert.equal(report.peer.metrics.relations.score,0.5);
});

test('跨案质控使用案件自身的指南，动态同一组合并计分且不同关系原码保留分歧',t=>{
  const c=fixture();
  c.guide={version:'v2',relations:[{code:'S'},{code:'PROOF',base:'S'},{code:'ALIAS',base:'I'}]};
  c.final.guideVersion='v2';
  c.final.rels=[relation('a','ALIAS',['p1','p4','p5']),relation('b','PROOF',['p5'],'p3')];
  c.annotations['author-1'].rels=[relation('s','PROOF',['p1'],'p3'),relation('i','ALIAS',['p1','p4']),relation('j','ALIAS',['p4','p5'])];
  c.annotations['author-2'].rels=[relation('c','S',['p5'],'p3'),relation('d','ALIAS',['p1','p4','p5'])];
  const report=qualityReport(database(t,c),owner);
  assert.equal(report.peer.metrics.relations.score,0.5);
  assert.equal(report.final.metrics.relations.score,0.75);
  assert.deepEqual(report.cases[0].peer[0].relations.leftOnly,['r1 PROOF(p1, p3)']);
});

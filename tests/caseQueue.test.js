import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {caseProgress,compareCases,caseQueue,caseRole,caseTodo} from '../src/caseQueue.js';
import {caseBatchSchema,createCaseBatch} from '../server/caseBatch.js';
import {DEFAULT_GUIDE} from '../src/data.js';

const owner={id:'owner',canCreate:true};
const item={creatorId:'owner',annotatorIds:['a','b'],reviewerId:'r',reviewerIds:['r','s']};

test('待办只计当前用户可操作的阶段，保留草稿、退回和历史单裁定者',()=>{
  for (const [stage,key,name] of [['cut','cuts','独立切割'],['elements','elements','要素标注'],['annotate','annotations','关系标注']]) {
    const c={...item,stage,[key]:{a:{submitted:true},b:{submitted:false}}};
    assert.equal(caseTodo(c,{id:'a'}),'');
    assert.equal(caseTodo(c,{id:'b'}),name);
    assert.equal(caseTodo(c,{id:'s'}),'');
    assert.equal(caseTodo(c,{id:'other'}),'');
    delete c[key].b;
    assert.equal(caseTodo(c,{id:'b'}),name);
  }
  for (const [stage,name] of [['unify','边界裁定'],['elementReview','要素复核'],['review','标注裁定']]) {
    const c={...item,stage};
    assert.equal(caseRole(c,'s'),'裁定者');
    assert.equal(caseTodo(c,{id:'s'}),name);
    assert.equal(caseTodo(c,{id:'a'}),'');
    assert.equal(caseTodo(c,owner),'');
    delete c.reviewerIds;
    assert.equal(caseTodo(c,{id:'r'}),name);
    assert.equal(caseTodo(c,{id:'s'}),'');
  }
  const later={...item,reviewerId:null,reviewerIds:[],stage:'unify'};
  assert.equal(caseTodo(later,owner),'补派裁定者');
  assert.equal(caseTodo(later,{...owner,canCreate:false}),'');
  assert.equal(caseTodo({...later,stage:'cut',annotatorIds:['owner']},owner),'独立切割');
  assert.equal(caseTodo({...later,stage:'final'},owner),'');
  assert.equal(caseTodo({...item,stage:'final'},{id:'s'}),'');
});

test('下一条按原导入顺序循环，跳过本案、他人任务和筛选范围外的案件',()=>{
  const cases=[5,4,3,2,1].map(id=>({id,type:id===4?'参考案例':'指导性案例',todo:id===2?'':'独立切割'}));
  const ids=(...args)=>caseQueue(cases,...args).map(c=>c.id);
  assert.deepEqual(ids(),[1,3,4,5]);
  assert.deepEqual(ids('指导性案例',3),[5,1]);
  assert.deepEqual(ids('指导性案例',2),[3,5,1]);
  assert.deepEqual(ids('参考案例',4),[]);
  assert.deepEqual(ids('指导性案例',5),[1,3]);
  assert.deepEqual(ids('指导性案例',999),[1,3,5]);
  assert.equal(cases[0].id,5);
});

function database(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,disabled INTEGER NOT NULL DEFAULT 0); CREATE TABLE cases(id TEXT PRIMARY KEY,data TEXT);"+
    "INSERT INTO users(id) VALUES ('owner'),('a'),('b'),('r'),('s');"+caseBatchSchema);
  return db;
}
const doc=type=>({title:type+'文书',type,text:'双方已签字。'});
const input={requestId:'batch-1',documents:[doc('参考案例'),doc('指导性案例'),doc('参考案例')],guideVersion:'v1.2',assignments:[
  {type:'指导性案例',annotatorIds:['b'],reviewerIds:[]},
  {type:'参考案例',annotatorIds:['a','b'],reviewerIds:['s','r']}
]};

test('类型分派完整覆盖整批，人员和指南冻结，重试区分人员、指南与旧版请求',t=>{
  const db=database(t);
  const guide={...DEFAULT_GUIDE,version:'v2.0'};
  const batch={...input,guideVersion:guide.version};
  const {ids}=createCaseBatch(db,owner,batch,guide);
  const read=id=>JSON.parse(db.prepare('SELECT data FROM cases WHERE id=?').get(id).data);
  assert.deepEqual(ids.map(id=>read(id).reviewerIds),[['s','r'],[],['s','r']]);
  assert.deepEqual(ids.map(id=>read(id).annotatorIds),[['a','b'],['b'],['a','b']]);
  assert.deepEqual(ids.map(id=>read(id).reviewerId),['s',null,'s']);
  assert.ok(ids.every(id=>read(id).guide.version==='v2.0'));
  assert.deepEqual(createCaseBatch(db,owner,batch,guide),{ids,replayed:true});
  assert.throws(()=>createCaseBatch(db,owner,input),{status:409});
  const changed=structuredClone(batch);
  changed.assignments[0].reviewerIds=['r'];
  assert.throws(()=>createCaseBatch(db,owner,changed,guide),{status:409});
  const old={requestId:'batch-2',annotatorIds:['a'],reviewerId:'r',documents:[{...doc('参考案例'),reviewerIds:['a']}]};
  const previous=createCaseBatch(db,owner,old);
  assert.deepEqual(read(previous.ids[0]).reviewerIds,['r']);
  assert.deepEqual(createCaseBatch(db,owner,old),{...previous,replayed:true});
  const later={requestId:'batch-3',annotatorIds:['a'],reviewerIds:[],documents:input.documents};
  const more=createCaseBatch(db,owner,later);
  assert.ok(more.ids.every(id=>!read(id).reviewerIds.length));
  assert.throws(()=>createCaseBatch(db,owner,{...later,reviewerIds:['r']}),{status:409});
});

test('缺组、重复组、额外类型、混用全局设置或人员冲突时整批拒绝',t=>{
  const db=database(t);
  const [first,second]=input.assignments;
  for (const patch of [
    {assignments:[first]}, {assignments:[first,first]}, {assignments:[first,{...second,type:'普通裁判文书'}]},
    {annotatorIds:['a']}, {reviewerIds:[]}, {assignments:[{...first,reviewerIds:['b']},second]}
  ]) {
    db.exec('BEGIN');
    assert.throws(()=>createCaseBatch(db,owner,{...input,...patch}),{status:400});
    db.exec('ROLLBACK');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cases').get().n,0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM case_batches').get().n,0);
  }
});

test('案件按工作流正序和逆序排列，名称排序保留自然数规则',()=>{
  const order=['cut','unify','elements','elementReview','annotate','review','final'];
  const items=[...order].sort().map(stage=>({stage}));
  for(const desc of [true,false]){
    items.sort((a,b)=>compareCases(a,b,{key:'stage',desc}));
    assert.deepEqual(items.map(item=>item.stage),desc?[...order].reverse():order);
  }
  assert.ok(compareCases({title:'案2'},{title:'案10'},{key:'title'})<0);
});

test('案内四段遵循当前子状态、本人提交情况和各阶段轮次',()=>{
  const values={...item,round:3,elementRound:2,annotationRound:4};
  for(const [i,stage] of ['cut','unify','elements','elementReview','annotate','review','final'].entries()){
    const c={...values,stage},user={id:i%2?'r':'a'};
    const progress=caseProgress(c,user);
    assert.equal(progress.index,Math.floor(i/2));
    assert.equal(progress.round,['第 3 轮','第 2 轮','第 4 轮',''][progress.index]);
    assert.equal(progress.status,caseTodo(c,user)||'已定稿');
    assert.equal(caseProgress({...c,supersededBy:'new'},user).status,'旧版只读');
  }
  const c={...values,stage:'annotate',annotations:{a:{submitted:true}}};
  assert.equal(caseProgress(c,{id:'a'}).status,'本人已交');
  assert.equal(caseProgress(c,{id:'r'}).status,'等待交齐');
  assert.equal(caseProgress({...c,stage:'review'},{id:'a'}).status,'等待标注裁定');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {adoptionSources,adoptedGuide,adoptedGuides,guidesRequest,getGuide,guideSchema} from '../server/guides.js';
import {guideSnapshot,guideText,labelPath} from '../src/guideSchema.js';
import {DEFAULT_GUIDE} from '../src/data.js';
import {annotation,newCase} from '../server/cases.js';
import {createCaseBatch,caseBatchSchema} from '../server/caseBatch.js';

const actor={id:'author',displayName:'授课者',canCreate:true};
function custom(version='T1'){
  return {...structuredClone(DEFAULT_GUIDE),version,subtypes:[
    {code:'FACT',parent:'SF',name:'履约事实'},{code:'TRANSFER',parent:'FACT',name:'转账'}],
    relations:[...structuredClone(DEFAULT_GUIDE.relations),{code:'E',base:'S',name:'证据支持'}]};
}
function database(t){
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,disabled INTEGER NOT NULL DEFAULT 0); INSERT INTO users(id) VALUES ('author'), ('student');CREATE TABLE cases(id TEXT PRIMARY KEY,data TEXT NOT NULL);"+guideSchema+caseBatchSchema);
  t.after(()=>db.close());
  return db;
}
test('拒绝孤儿、四级、循环、重复及基础关系重定义，按父链派生语义',()=>{
  const g=guideSnapshot(custom());
  assert.deepEqual(labelPath(g,'TRANSFER'),['SF','FACT','TRANSFER']);
  assert.equal(g.subtypes[1].base,'SF');
  for(const change of [
    x=>x.subtypes.push({code:'FOUR',parent:'TRANSFER',name:'四级'}),
    x=>x.subtypes[0].parent='TRANSFER',x=>x.subtypes[1].parent='NOTFOUND',
    x=>x.subtypes[1].code='FACT',x=>x.relations[0].base='A',x=>x.relations.at(-1).base='X',
    x=>x.version=' ',x=>x.tags.pop(),x=>x.relations.push(null)
  ]){const x=custom();change(x);assert.throws(()=>guideSnapshot(x),{status:400});}
});
test('已发布指南只读、禁越权与伪造元数据，建案只使用服务端快照',t=>{
  const db=database(t);
  const post=(input,user=actor)=>guidesRequest(db,'POST',user,input);
  assert.throws(()=>post(custom(),{canCreate:false}),{status:403});
  assert.throws(()=>post(custom('v1.2')),{status:409});
  assert.throws(()=>getGuide(db,'未发布'),{status:400});
  const {guide}=post({...custom(),publishedBy:'冒名',publishedAt:'0'});
  assert.equal(guide.publishedBy,actor.displayName);
  const c=newCase({title:'验证',text:'甲乙',type:'普通',annotatorIds:['student'],reviewerId:actor.id,guide:DEFAULT_GUIDE},actor,new Set([actor.id,'student']),guide);
  assert.throws(()=>post(custom()),{status:409});
  const v2=custom('T2');v2.subtypes.pop();v2.basedOn='T1';post(v2);
  assert.equal(getGuide(db,'T2').basedOn,'T1');
  assert.equal(getGuide(db,'T2').subtypes.length,1);
  guide.subtypes.pop();assert.equal(c.guide.subtypes.length,2);
  assert.deepEqual(getGuide(db,'T1'),c.guide);
  const input={props:[{id:'a',start:0,end:1,label:'TRANSFER'},{id:'b',start:1,end:2,label:'SM'}],
    rels:[{id:'e',type:'E',sources:['a'],target:'b'}]};
  assert.equal(annotation({...c,unified:null},input,true).rels[0].type,'E');
  assert.throws(()=>annotation({text:c.text,guide:getGuide(db,'T2')},input,true),/要素标签/);
});
test('整批使用同一份指南，切换版本不得重复使用旧回执',t=>{
  const db=database(t);
  const {guide}=guidesRequest(db,'POST',actor,custom());
  const batch={requestId:'batch',documents:['甲','乙'].map(title=>({title,type:'普通',text:'甲乙'})),
    annotatorIds:['student'],reviewerId:actor.id,guideVersion:guide.version};
  createCaseBatch(db,actor,batch,guide);
  const rows=db.prepare('SELECT data FROM cases').all();assert.equal(rows.length,2);
  for(const row of rows)assert.deepEqual(JSON.parse(row.data).guide,guide);
  assert.throws(()=>createCaseBatch(db,actor,{...batch,guideVersion:'v1.2'},DEFAULT_GUIDE),{status:409});
});

test('团队意见与新版双向可查，权限、修订冲突和基础版本都受校验，公共快照无意见',t=>{
  const db=database(t),other={id:'student',canCreate:true};
  const c={id:'pilot',creatorId:actor.id,annotatorIds:['student','third'],reviewerIds:['reviewer'],
    purpose:'team-pilot',stage:'review',guide:DEFAULT_GUIDE,revision:8,title:'匿名案例',
    calibrations:[6,8].map(revision=>({revision,reason:'私人意见'+revision,guideVersion:DEFAULT_GUIDE.version}))};
  db.prepare('INSERT INTO cases VALUES (?,?)').run(c.id,JSON.stringify(c));
  const post=(version,patch={},who=actor,basedOn=DEFAULT_GUIDE.version)=>guidesRequest(db,'POST',who,{
    ...custom(version),basedOn,adoption:{caseId:c.id,revision:8,revisions:[6,8],...patch}
  });
  assert.throws(()=>post('new',{revision:7}),{status:409});
  assert.throws(()=>post('new',{revisions:[6,6]}),{status:400});
  assert.throws(()=>post('new',{revisions:[6,7]}),{status:400});
  assert.throws(()=>post('new',{},other),{status:403});
  assert.throws(()=>getGuide(db,'new'),{status:400});
  post('new');
  assert.throws(()=>post('next',{},actor,'new'),{status:400});
  post('next',{revisions:[6]});
  assert.equal(adoptionSources(db,actor).sources.length,3);
  assert.deepEqual(adoptionSources(db,other).sources,[]);
  assert.deepEqual(adoptedGuides(db,c,other),[]);
  assert.throws(()=>adoptedGuide(db,c,other,'new'),{status:404},'定稿前标注员不可查看');
  assert.deepEqual(adoptedGuide(db,c,{id:'reviewer'},'next'),getGuide(db,'next'));
  assert.throws(()=>adoptedGuide(db,{...c,id:'elsewhere'},actor,'next'),{status:404});
  assert.throws(()=>adoptedGuide(db,{...c,calibrations:[]},actor,'next'),{status:404});
  guidesRequest(db,'POST',actor,custom('unlinked'));
  assert.throws(()=>adoptedGuide(db,c,actor,'unlinked'),{status:404});
  c.stage='final';
  assert.deepEqual(adoptedGuide(db,c,other,'new'),getGuide(db,'new'));
  assert.throws(()=>adoptedGuide(db,c,{id:'outsider',canCreate:true},'new'),{status:404});
  assert.equal(adoptedGuides(db,c,other).length,3);
  assert.deepEqual(adoptedGuides(db,c,{id:'outsider',canCreate:true}),[]);
  assert.throws(()=>adoptionSources(db,{id:'t',isTeacher:true}),{status:403});
  assert.doesNotMatch(JSON.stringify(guidesRequest(db,'GET',{id:'t',isTeacher:true})),/私人意见|pilot|adoption/);
  assert.equal(db.prepare('SELECT data FROM cases').get().data,JSON.stringify({...c,stage:'review'}));
});

test('旧版指南不提供子类型时仍能生成指南文本',()=>{
  for(const subtypes of [null,undefined]){
    const output=guideText({...DEFAULT_GUIDE,subtypes});
    assert.match(output,/SF/);
    assert.match(output,/支持/);
    assert.doesNotMatch(output,/undefined|null/);
  }
});

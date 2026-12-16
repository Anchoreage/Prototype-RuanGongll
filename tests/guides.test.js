import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {guidesRequest,getGuide,guideSchema} from '../server/guides.js';
import {guideSnapshot,labelPath} from '../src/guideSchema.js';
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

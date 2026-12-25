import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {isFileLoadingAllowed,normalizePath,resolveConfig} from 'vite';
import config from '../vite.config.js';
import {assertPrivateDataDirectory} from '../server/privateStorage.js';
import {initializeClassroom} from '../server/classroom.js';
import {teachingRequest,teachingSchema} from '../server/teaching.js';
import {DEFAULT_GUIDE} from '../src/data.js';

const root=fileURLToPath(new URL('../',import.meta.url));
test('仅本人提交后可读取标准图，领取、保存及重开草稿均不返回标准答案',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE cases(id TEXT PRIMARY KEY,data TEXT);
    CREATE TABLE users(id TEXT PRIMARY KEY);
    INSERT INTO users VALUES ('student'),('other');
    ${teachingSchema}`);
  initializeClassroom(db);
  const props=[{id:'private-a',start:0,end:2,label:'SF'},{id:'private-b',start:2,end:4,label:'SM'}];
  const rels=[{id:'private-link',type:'S',sources:['private-a'],target:'private-b'}];
  const standard={id:'sample',version:1,access:'open',teacherId:'teacher',sourceMembers:[],
    text:'甲。乙。',guide:DEFAULT_GUIDE,final:{props,rels,notes:'private-notes'}};
  db.prepare('INSERT INTO teaching_standards VALUES(?,NULL,1,?)').run(standard.id,JSON.stringify(standard));
  const request=(action,input={},id='student')=>teachingRequest(db,action?'POST':'GET',
    action?['standards',standard.id,action]:['standards',standard.id],input,{id});
  function checkPrivate(response){
    assert.ok(!Object.hasOwn(response,'standardAnswer'));
    assert.doesNotMatch(JSON.stringify(response),/private-/);
    return response.attempt;
  }
  assert.equal(checkPrivate(request()),null);
  const draft=checkPrivate(request('claim'));
  const answer={props:[{id:'mine',start:0,end:2,label:'SF'}],rels:[]};
  const saved=checkPrivate(request('attempt',{...answer,revision:draft.revision,submit:false}));
  assert.deepEqual(checkPrivate(request()),saved);
  const submitted=request('attempt',{...answer,revision:saved.revision,submit:true});
  for(const result of [submitted,request()]){
    assert.equal(result.attempt.status,'submitted');
    assert.deepEqual(result.standardAnswer,{props,rels});
    assert.doesNotMatch(JSON.stringify(result),/private-notes/);
  }
  assert.equal(checkPrivate(request(null,{},'other')),null);
  assert.equal(checkPrivate(request('claim',{},'other')).status,'draft');
});

test('开发静态服务隔离私有标准、导出与数据库，同时保留公开课程资料',async()=>{
  const resolved=await resolveConfig({...config,root,configFile:false},'serve');
  const allowed=file=>isFileLoadingAllowed(resolved,normalizePath(join(root,file)));
  for (const name of ['server/standards/example.json','reference/solutions.json','deliverables/result.zip',
    '.qa/final.json','.publish/pack.zip','private-data/workspace.sqlite','private-data/workspace.sqlite-wal',
    'private-data/workspace.sqlite-shm','.env.local','.git/config']) assert.equal(allowed(name),false,name);
  assert.equal(allowed('src/TeachingWorkspace.jsx'),true);
  assert.equal(allowed('public/guides/法律论证结构标注与图示指南-v1.2.docx'),true);
});

test('SQLite 只写入静态发布目录之外，含尚未创建的子目录',()=>{
  for (const dir of ['public','dist','public/new/data','dist/assets/db']) {
    assert.throws(()=>assertPrivateDataDirectory(join(root,dir)),/静态网站/);
  }
  assert.doesNotThrow(()=>assertPrivateDataDirectory(join(root,'public-notes','data')));
});

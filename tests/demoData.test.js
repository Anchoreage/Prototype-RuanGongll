import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {createCaseApi,installDemoAccount,installDemoData} from '../server/api.js';
import {finalRecord} from '../src/caseExport.js';
import {validateCaseReference} from '../src/caseReference.js';

const script=fileURLToPath(new URL('../tools/demo-data.mjs',import.meta.url));
const credentials={username:'admin',password:'123456'};
function workspace(t) {
  const dataDir=mkdtempSync(join(tmpdir(),'course-demo-'));
  const app=createCaseApi({dataDir});
  t.after(()=>{app.close();rmSync(dataDir,{recursive:true,force:true});});
  function load(expected=0) {
    const result=spawnSync(process.execPath,[script],{encoding:'utf8',env:{...process.env,CASE_DATA_DIR:dataDir}});
    assert.equal(result.status,expected,result.stderr);
  }
  async function request(path,actor,body) {
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.url='/api/'+path;
    req.method=body?'POST':'GET';
    req.headers={'content-type':'application/json',authorization:actor && 'Bearer '+actor.token};
    let code,result;
    await app(req,{writeHead:status=>{code=status;},end:bytes=>{result=JSON.parse(bytes);}});
    assert.equal(code,200,result.error || path);
    return result;
  }
  return {load,request,dataDir};
}

test('空库单次载入可展示各阶段待办、分歧、成果、反馈和学生进度',async t=>{
  const {load,dataDir,request}=workspace(t);
  load();
  const db=new DatabaseSync(join(dataDir,'workspace.sqlite'),{readOnly:true});
  try {
    assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n,0);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally {db.close();}
  const admin=await request('login',null,credentials);
  assert.deepEqual(admin.user.pending,{student:1,research:3});
  const {cases}=await request('cases',admin);
  assert.deepEqual(cases.map(c=>c.todo),['独立切割','关系标注','标注裁定','']);
  assert.ok(cases.every(c=>c.title.startsWith('演示 · ')));
  const detail=async stage=>(await request('cases/'+cases.find(c=>c.stage===stage).id,admin)).case;
  assert.ok((await detail('cut')).cuts[admin.user.id].spans.length);
  assert.ok((await detail('annotate')).annotations[admin.user.id].rels.length);
  const reviewed=await detail('review');
  assert.deepEqual(reviewed.annotatorIds.map(id=>reviewed.annotations[id].rels.length),[3,1]);
  assert.equal(validateCaseReference(finalRecord(await detail('final'))),null);
  const {peer}=await request('quality',admin);
  const self=await request('quality/self',admin);
  assert.deepEqual(self.cases.map(c=>c.scope),['review']);
  assert.equal(self.peer.pairs,1);
  assert.equal(self.memberStats,undefined);
  assert.equal(self.ruleDisputes,undefined);
  assert.equal(peer.metrics.cuts.score,.96);
  assert.equal(peer.metrics.relations.score,18/19);
  const {standards}=await request('standards',admin);
  const assigned=standards.filter(s=>s.assigned);
  assert.deepEqual(assigned.map(s=>s.attemptStatus).sort(),['draft','submitted']);
  const submitted=assigned.find(s=>s.attemptStatus==='submitted');
  const {attempt}=await request('standards/'+submitted.id,admin);
  assert.ok(attempt.feedback.elements.some(e=>e.status==='label'));
  assert.ok(attempt.feedback.relations.some(e=>e.status==='missing'));
  const {assignments}=await request('teaching/progress',admin);
  assert.deepEqual(assignments.map(x=>x.status).sort(),['draft','submitted']);
  const unrelated={username:'unrelated',password:'sample-password'};
  await request('register',null,unrelated);
  const other=await request('login',null,unrelated);
  assert.deepEqual((await request('standards',other)).standards,[]);
  assert.deepEqual((await request('cases',other)).cases,[]);
});

test('现有演示账号的会话和原案保留，重复执行不覆盖演示中的修改',async t=>{
  const {load,dataDir,request}=workspace(t);
  installDemoAccount(dataDir);
  const admin=await request('login',null,credentials);
  const {case:original}=await request('cases',admin,{
    title:'原案件',type:'普通裁判文书',text:'原文',annotatorIds:[admin.user.id],reviewerIds:[]
  });
  load();
  const cases=(await request('cases',admin)).cases;
  assert.equal(cases.length,5);
  assert.equal((await request('cases/'+original.id,admin)).case.title,'原案件');
  const {id,revision}=cases.find(c=>c.stage==='cut');
  const {case:edited}=await request('cases/'+id+'/cuts',admin,{revision,spans:[],submit:false});
  const people=await request('users',admin);
  load();
  assert.deepEqual((await request('cases/'+id,admin)).case,edited);
  assert.equal((await request('cases',admin)).cases.length,5);
  assert.deepEqual(await request('users',admin),people);
});

test('载入中途失败整批回滚，拒绝向同名非演示账号写入',async t=>{
  const {load,dataDir,request}=workspace(t);
  assert.throws(()=>installDemoData(api=>{
    api('register',null,{username:'student',password:'sample-password'});
    throw Error('取消测试载入');
  },dataDir),/取消测试载入/);
  assert.deepEqual(await request('status'),{initialized:false});
  const owner={username:'admin',password:'my-own-password'};
  await request('register',null,owner);
  const original=await request('login',null,owner);
  load(1);
  assert.deepEqual((await request('me',original)).user,original.user);
  assert.equal((await request('users',original)).users.length,1);
  assert.deepEqual((await request('cases',original)).cases,[]);
});

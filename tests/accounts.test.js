import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createHash,scryptSync} from 'node:crypto';
import {createCaseApi,installDemoAccount} from '../server/api.js';

const original='first-password',replacement='second-password';
function workspace(t) {
  const dataDir=mkdtempSync(join(tmpdir(),'accounts-'));
  const api=createCaseApi({dataDir});
  t.after(()=>{api.close();rmSync(dataDir,{recursive:true,force:true});});
  const request=async(method,path,actor,input,expected=200)=>{
    const req=Readable.from(input?[Buffer.from(JSON.stringify(input))]:[]);
    req.method=method;req.url='/api'+path;
    req.headers={'content-type':'application/json'};
    if(actor)req.headers.authorization='Bearer '+actor.token;
    let code,result;
    await api(req,{writeHead:status=>{code=status;},end:body=>{result=JSON.parse(body);}});
    assert.equal(code,expected,method+' '+path+' '+(result.error||''));
    return result;
  };
  return {
    dataDir,close:api.close,request,
    register:(username,password=original,status)=>request('POST','/register',null,{username,password},status),
    login:(username,password=original,status)=>request('POST','/login',null,{username,password},status),
    me:(actor,status)=>request('GET','/me',actor,null,status),
    change:(actor,currentPassword,newPassword,status)=>request('POST','/me/password',actor,{currentPassword,newPassword},status)
  };
}

test('注册校验用户名和可选显示名，短时失败保护按工作区与账号隔离并按时解除',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const {register,login,request}=workspace(t);
  for (const username of ['name space','首\u200b尾','\uFEFF空白','不可\u0007见']) {
    await register(username,original,400);
  }
  const account=await request('POST','/register',null,{username:'Sample',password:original,displayName:'  \t '});
  assert.equal(account.user.displayName,'sample');
  assert.equal(account.user.hasCases,false);
  assert.equal(account.user.canReview,false);
  await register('peer');
  // Malformed passwords exercise the same counter without running a password search.
  for (let i=0;i<8;i++) await login(i%2?'Sample':'sample',null,401);
  await login('sample',original,429);
  await login('peer');
  const other=workspace(t);
  await other.register('sample');
  await other.login('sample');
  t.mock.timers.tick(60_000);
  await login('sample');
});

test('旧库保留账号、会话及案件，展示管理员仅显式创建，改密后不会被重置',async t=>{
  const {dataDir,login,request,me,change,register,close}=workspace(t);
  const db=new DatabaseSync(join(dataDir,'workspace.sqlite'));
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE NOT NULL,display TEXT NOT NULL,
    salt TEXT NOT NULL,pwd TEXT NOT NULL,can_create INTEGER NOT NULL,admin INTEGER NOT NULL);
    CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
    CREATE TABLE cases(id TEXT PRIMARY KEY,data TEXT NOT NULL);`);
  db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?)').run('1','teacher','原管理员','salt',scryptSync(original,'salt',64).toString('hex'),1,1);
  db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?)').run('2','old reviewer','旧裁定员','salt',scryptSync(original,'salt',64).toString('hex'),0,0);
  const legacy={token:'existing-session'};
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(legacy.token).digest('hex'),'1',Date.now()+60000);
  db.prepare('INSERT INTO cases VALUES(?,?)').run('c','{"id":"c","title":"旧案"}');
  db.prepare('INSERT INTO cases VALUES(?,?)').run('r','{"id":"r","reviewerId":"2","annotatorIds":[]}');
  db.close();
  assert.deepEqual(await request('GET','/status'),{initialized:true});
  assert.equal((await me(legacy)).user.displayName,'原管理员');
  const reviewer=await login('Old Reviewer');
  assert.equal(reviewer.user.canCreate,false);
  assert.equal(reviewer.user.hasCases,true);
  assert.equal(reviewer.user.canReview,true);
  await register('other','123456',400);
  assert.ok(installDemoAccount(dataDir));
  assert.equal(installDemoAccount(dataDir),false);
  assert.deepEqual(await request('GET','/status'),{initialized:true,demo:true});
  const demo=await login('admin','123456');
  assert.ok(demo.user.demo && demo.user.isAdmin && demo.user.canCreate);
  assert.ok((await me(legacy)).user.isAdmin);
  const changed=await change(demo,'123456',replacement);
  assert.equal(changed.user.demo,false);
  await me(demo,401);
  close();
  assert.throws(()=>installDemoAccount(dataDir),{status:409});
  await login('admin','123456',401);
  assert.equal((await login('admin',replacement)).user.id,demo.user.id);
  assert.deepEqual(await request('GET','/status'),{initialized:true});
  const verify=new DatabaseSync(join(dataDir,'workspace.sqlite'));
  try {assert.equal(verify.prepare('SELECT data FROM cases WHERE id=?').get('c').data,'{"id":"c","title":"旧案"}');}
  finally {verify.close();}
});

test('同名 admin 不被覆盖，资料只由本人修改，目录不公开班级与简介',async t=>{
  const {register,request,me,login,dataDir}=workspace(t);
  const owner=await register('teacher'),student=await register('Admin');
  assert.throws(()=>installDemoAccount(dataDir),{status:409});
  await login('admin','123456',401);
  assert.equal((await login('admin')).user.isAdmin,false);
  for(const input of [{isAdmin:true},{username:'new'},{displayName:' '},{organization:'x'.repeat(81)},{bio:'x'.repeat(201)}]){
    await request('PATCH','/me',student,input,400);
  }
  const profile={displayName:'王同学',organization:'软件工程二班',bio:'案例研读'};
  await request('PATCH','/me',student,profile);
  assert.deepEqual((await me(student)).user,{...student.user,...profile});
  const listed=(await request('GET','/users',owner)).users.find(u=>u.id===student.user.id);
  assert.equal(listed.displayName,profile.displayName);
  for(const name of ['bio','organization','pwd','salt','token','temporaryPassword'])assert.equal(Object.hasOwn(listed,name),false);
  await request('PATCH','/me',student,{bio:''});
  assert.equal((await me(student)).user.bio,'');
});

test('改密校验旧密码、长度和重复密码，成功后只保留新会话',async t=>{
  const {register,login,change,me}=workspace(t);
  const owner=await register('teacher'),other=await login('teacher');
  await change(owner,'wrong-value',replacement,400);
  await change(owner,original,'123456',400);
  await change(owner,original,original,400);
  await me(other);
  const current=await change(owner,original,replacement);
  assert.notEqual(current.token,owner.token);
  await me(current);
  await me(owner,401);
  await me(other,401);
  await login('teacher',original,401);
  await login('teacher',replacement);
});

test('重置需要管理员权限，临时会话仅可改密和退出，签发满 24 小时失效',async t=>{
  const {register,login,request,change,me}=workspace(t);
  const owner=await register('teacher'),student=await register('student');
  const reset=(actor,target,status)=>request('POST','/users/'+target.user.id+'/reset-password',actor,{},status);
  await reset(student,owner,403);
  await reset(owner,owner,409);
  const first=await reset(owner,student);
  await me(student,401);
  await login('student',original,401);
  const pending=await login('student',first.temporaryPassword);
  assert.ok((await me(pending)).user.mustChangePassword);
  await request('GET','/cases',pending,null,403);
  await request('PATCH','/me',pending,{displayName:'其他'},403);
  await request('POST','/logout',pending,{});
  const second=await reset(owner,student);
  await login('student',first.temporaryPassword,401);
  const expiring=await login('student',second.temporaryPassword);
  const now=Date.now();
  const clock=t.mock.method(Date,'now',()=>now+24*60*60*1000);
  await me(expiring,401);
  await login('student',second.temporaryPassword,401);
  clock.mock.restore();
  const last=await reset(owner,student);
  const next=await login('student',last.temporaryPassword);
  const current=await change(next,last.temporaryPassword,replacement);
  assert.equal(current.user.mustChangePassword,false);
  await me(next,401);
  await login('student',last.temporaryPassword,401);
  await request('GET','/cases',current);
});

test('停用收回旧会话和分派资格，恢复后可重新登录并查看原来的稿件',async t=>{
  const {register,login,request,me}=workspace(t);
  const owner=await register('teacher'),student=await register('student'),other=await register('other');
  const action=(actor,target,data,status)=>request('PATCH','/users/'+target.user.id,actor,data,status);
  await action(student,other,{disabled:true},403);
  await action(owner,owner,{disabled:true},409);
  await action(owner,other,{canCreate:true});
  const input={title:'停用与恢复',type:'普通裁判文书',text:'甲方已付款。',annotatorIds:[student.user.id],reviewerId:owner.user.id};
  const item=(await request('POST','/cases',owner,input)).case;
  const path='/cases/'+item.id,spans=[{start:0,end:6}];
  await request('POST',path+'/cuts',student,{spans,submit:false,revision:item.revision});
  await action(owner,student,{disabled:true});
  await me(student,401);
  await login('student',original,403);
  await action(owner,student,{canCreate:true},409);
  await request('POST','/users/'+student.user.id+'/reset-password',owner,{},409);
  assert.equal((await request('GET','/users',other)).users.some(u=>u.id===student.user.id),false);
  await request('POST','/cases',owner,input,400);
  await action(owner,student,{disabled:false});
  await me(student,401);
  const after=await login('student');
  assert.deepEqual((await request('GET',path,after)).case.cuts[student.user.id].spans,spans);
});

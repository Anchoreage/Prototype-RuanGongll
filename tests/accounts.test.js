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
  const register=(username,password=original,status)=>request('POST','/register',null,{username,password},status);
  const login=(username,password=original,status)=>request('POST','/login',null,{username,password},status);
  async function newSession(username) {
    await register(username);
    return login(username);
  }
  return {
    dataDir,close:api.close,request,register,login,newSession,
    me:(actor,status)=>request('GET','/me',actor,null,status),
    change:(actor,currentPassword,newPassword,status)=>request('POST','/me/password',actor,{currentPassword,newPassword},status)
  };
}

test('注册仅创建账号，首次和后续注册均不签发会话，显式登录后才能进入工作空间',async t=>{
  const {dataDir,register,login,me}=workspace(t);
  const first=await register('Owner'),second=await register('Member');
  assert.equal(first.user.username,'owner');
  assert.equal(first.user.isAdmin,true);
  assert.equal(second.user.isAdmin,false);
  for(const result of [first,second]){
    assert.deepEqual(Object.keys(result),['user']);
    for(const key of ['token','password','salt','pwd','pending'])assert.ok(!Object.hasOwn(result.user,key));
  }
  await me(null,401);
  const db=new DatabaseSync(join(dataDir,'workspace.sqlite'),{readOnly:true});
  try {
    const sessions=()=>db.prepare('SELECT count(*) AS n FROM sessions').get().n;
    assert.equal(sessions(),0);
    const signedIn=await login(first.user.username);
    assert.equal(sessions(),1);
    assert.equal((await me(signedIn)).user.id,first.user.id);
    assert.deepEqual(signedIn.user.pending,{student:0,research:0});
    await register('Third');
    await register('owner',original,409);
    assert.equal(sessions(),1);
    await me(signedIn);
  } finally {db.close();}
});

test('注册校验用户名和可选显示名，短时失败保护按工作区与账号隔离并按时解除',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const {register,login,request}=workspace(t);
  for (const username of ['name space','首\u200b尾','\uFEFF空白','不可\u0007见']) {
    await register(username,original,400);
  }
  const account=await request('POST','/register',null,{username:'Sample',password:original,displayName:'  \t '});
  assert.equal(account.user.displayName,'sample');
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
  db.prepare('INSERT INTO cases VALUES(?,?)').run('r','{"id":"r","reviewerId":"2","annotatorIds":[],"stage":"review"}');
  db.close();
  assert.deepEqual(await request('GET','/status'),{initialized:true});
  const migrated=(await me(legacy)).user;
  assert.equal(migrated.displayName,'原管理员');
  assert.ok(migrated.canCreate && migrated.isTeacher);
  await request('PATCH','/users/1',legacy,{isTeacher:false});
  close();
  assert.equal((await me(legacy)).user.isTeacher,false);
  assert.equal((await me(legacy)).user.canCreate,true);
  const reviewer=await login('Old Reviewer');
  assert.equal(reviewer.user.canCreate,false);
  assert.equal(reviewer.user.isTeacher,false);
  assert.equal(reviewer.user.pending.research,1);
  await register('other','123456',400);
  assert.ok(installDemoAccount(dataDir));
  assert.equal(installDemoAccount(dataDir),false);
  assert.deepEqual(await request('GET','/status'),{initialized:true,demo:true});
  const demo=await login('admin','123456');
  assert.ok(demo.user.demo && demo.user.isAdmin && demo.user.canCreate && demo.user.isTeacher);
  await request('PATCH','/users/'+demo.user.id,legacy,{isTeacher:false},409);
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
  const {newSession,request,me,login,dataDir}=workspace(t);
  const owner=await newSession('teacher'),student=await newSession('Admin');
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
  const {newSession,login,change,me}=workspace(t);
  const owner=await newSession('teacher'),other=await login('teacher');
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
  const {newSession,login,request,change,me}=workspace(t);
  const owner=await newSession('teacher'),student=await newSession('student');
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
  const {newSession,login,request,me}=workspace(t);
  const owner=await newSession('teacher'),student=await newSession('student'),other=await newSession('other');
  const action=(actor,target,data,status)=>request('PATCH','/users/'+target.user.id,actor,data,status);
  await action(student,other,{disabled:true},403);
  await action(owner,owner,{disabled:true},409);
  await action(owner,owner,{canCreate:true});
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

test('新用户默认学生与研究员，管理员、教师和负责人独立授权，同一会话立即生效',async t=>{
  const {newSession,login,request,me}=workspace(t);
  const admin=await newSession('first');
  await request('POST','/register',null,{username:'second',password:original,
    isAdmin:true,canCreate:true,isTeacher:true,demo:true});
  const student=await login('second');
  const patch=(by,target,input,status)=>request('PATCH','/users/'+target.user.id,by,input,status);
  for (const {user} of [admin,student]) {
    assert.equal(user.isAdmin,user===admin.user);
    assert.equal(user.isTeacher,false);
    assert.equal(user.canCreate,false);
    assert.equal(user.demo,false);
  }
  await request('GET','/users',admin);
  await request('GET','/teaching/catalog',admin,null,403);
  await request('POST','/cases',admin,{},403);
  await request('POST','/guides',admin,{},403);
  await patch(student,student,{isTeacher:true},403);
  await patch(student,student,{isAdmin:true},403);
  await patch(admin,admin,{isAdmin:false},409);
  await patch(admin,student,{isTeacher:'student'},400);
  await patch(admin,student,{demo:true},400);
  await patch(admin,student,{canCreate:true,isTeacher:true},400);
  await patch(admin,student,{isAdmin:true});
  await request('GET','/users',student);
  await patch(admin,student,{isAdmin:false});
  await request('GET','/users',student,null,403);

  await patch(admin,student,{isTeacher:true});
  await request('GET','/teaching/catalog',student);
  await request('GET','/guides',student);
  await request('POST','/guides',student,{},403);
  await request('POST','/cases',student,{},403);
  await request('GET','/users',student,null,403);
  await patch(admin,student,{isTeacher:false});
  await patch(admin,student,{canCreate:true});
  await request('GET','/guides',student);
  await request('GET','/teaching/catalog',student,null,403);
  const lead=(await me(student)).user;
  assert.ok(lead.canCreate && !lead.isTeacher && !lead.isAdmin);
  await request('POST','/cases',student,{title:'兼任',type:'普通',text:'甲乙',
    annotatorIds:[lead.id],reviewerIds:[admin.user.id]});
  await patch(admin,student,{canCreate:false},409);
  assert.equal((await me(student)).user.canCreate,true);
});

test('未完成作业阻止双方切换教学身份，已提交后保留本人反馈和教师进度',async t=>{
  const {newSession,request,me}=workspace(t);
  const teacher=await newSession('teacher'),student=await newSession('student');
  const role=(target,isTeacher,status)=>request('PATCH','/users/'+target.user.id,teacher,{isTeacher},status);
  await role(teacher,true);
  const props=[{id:'p1',start:0,end:2,label:'SF'}];
  const {candidates:[{id,revision}]}=await request('POST','/teaching/import',teacher,
    {records:[{title:'课堂练习',source:'示例',type:'普通',text:'甲。',props,rels:[]}]});
  const {standard}=await request('POST','/teaching/candidates/'+id+'/publish',teacher,{revision,confirmed:true});
  const path='/standards/'+standard.id;
  const assign={standardIds:[standard.id],userIds:[student.user.id]};
  await request('POST','/teaching/assign',teacher,assign);
  assert.equal((await me(student)).user.pending.student,1);
  await role(student,true,409);
  await role(teacher,false,409);
  const {attempt}=await request('POST',path+'/claim',student,{});
  assert.equal((await me(student)).user.pending.student,1);
  await role(student,true,409);
  await role(teacher,false,409);
  const result=await request('POST',path+'/attempt',student,{revision:attempt.revision,submit:true,props,rels:[]});
  assert.equal((await me(student)).user.pending.student,0);
  await role(student,true);
  assert.deepEqual((await request('GET',path,student)).attempt,result.attempt);
  assert.equal((await request('GET','/standards',student)).standards[0].attemptStatus,'submitted');
  const history=await request('GET','/teaching/progress',teacher);
  assert.deepEqual(history.students,[]);
  assert.equal(history.inactiveStudents[0].id,student.user.id);
  assert.equal(history.inactiveStudents[0].isTeacher,true);
  assert.equal(history.inactiveStudents[0].disabled,false);
  await request('POST','/teaching/assign',teacher,assign,400);
  await role(teacher,false);
  await request('GET','/teaching/progress',teacher,null,403);
  await request('GET',path,teacher,null,404);
  await role(teacher,true);
  assert.equal((await request('GET','/teaching/progress',teacher)).assignments[0].status,'submitted');
});

test('旧创建者迁移后可继续已分派或已领取的作业，不可再以学生身份领取新题',async t=>{
  const {dataDir,newSession,request,close,me}=workspace(t);
  const teacher=await newSession('owner'),student=await newSession('legacy');
  for (const change of [{isTeacher:true},{canCreate:true}])
    await request('PATCH','/users/'+teacher.user.id,teacher,change);
  await request('PATCH','/users/'+student.user.id,teacher,{canCreate:true});
  const props=[{id:'p1',start:0,end:2,label:'SF'}];
  const records=['待领取','已领取','新题'].map(title=>({title,source:'示例',type:'普通',text:'甲。',props,rels:[]}));
  const {candidates}=await request('POST','/teaching/import',teacher,{records});
  const ids=[];
  for (const {id,revision} of candidates) {
    const {standard}=await request('POST','/teaching/candidates/'+id+'/publish',teacher,{revision,confirmed:true});
    ids.push(standard.id);
  }
  const assign=(standardIds,status)=>request('POST','/teaching/assign',teacher,{standardIds,userIds:[student.user.id]},status);
  const claim=id=>request('POST','/standards/'+id+'/claim',student,{});
  await assign(ids.slice(0,2));
  const draft=(await claim(ids[1])).attempt;
  close();
  const db=new DatabaseSync(join(dataDir,'workspace.sqlite'));
  try {db.exec('ALTER TABLE users DROP COLUMN teacher');} finally {db.close();}
  const {user}=await me(student);
  assert.ok(user.isTeacher && user.canCreate);
  assert.equal(user.pending.student,2);
  await assign([ids[2]],400);
  assert.equal((await request('GET','/standards',student)).standards.length,2);
  await claim(ids[0]);
  await request('POST','/standards/'+ids[1]+'/attempt',student,{revision:draft.revision,props,rels:[],submit:true});
  assert.equal((await me(student)).user.pending.student,1);
});

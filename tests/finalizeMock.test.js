import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {createCaseApi} from '../server/api.js';

// Mock the HTTP transport. Keep routing, authentication, authorization,
// version checks, relation validation and SQLite transactions real.
async function reviewFixture(t) {
  const dataDir=mkdtempSync(join(tmpdir(),'course-finalize-'));
  const api=createCaseApi({dataDir});
  t.after(()=>{api.close();rmSync(dataDir,{recursive:true,force:true});});
  async function http(route,actor,input,status=200,method=input?'POST':'GET') {
    const req=Readable.from(input?[Buffer.from(JSON.stringify(input))]:[]);
    Object.assign(req,{method,url:'/api'+route,headers:{
      'content-type':'application/json',authorization:actor?'Bearer '+actor.token:''}});
    const res={writeHead:t.mock.fn(),end:t.mock.fn()};
    await api(req,res);
    assert.equal(res.writeHead.mock.callCount(),1);
    assert.equal(res.end.mock.callCount(),1);
    const [code,headers]=res.writeHead.mock.calls[0].arguments;
    const body=JSON.parse(res.end.mock.calls[0].arguments[0]);
    assert.equal(code,status,JSON.stringify(body.error));
    assert.equal(headers['Cache-Control'],'no-store');
    return body;
  }
  async function account(username) {
    const data={username,password:'mock-only-123'};
    await http('/register',null,data);
    return http('/login',null,data);
  }
  const r=await account('测试裁定员'),a=await account('测试标注员');
  await http('/users/'+r.user.id,r,{canCreate:true},200,'PATCH');
  let c=(await http('/cases',r,{title:'测试案件',text:'甲乙',type:'普通',annotatorIds:[a.user.id],reviewerId:r.user.id})).case;
  const route='/cases/'+c.id;
  const props=['SF','SM'].map((label,i)=>({id:'p'+i,label,start:i,end:i+1}));
  const rels=[{id:'r',type:'S',sources:['p0'],target:'p1'}];
  const spans=props.map(({start,end})=>({start,end}));
  for(const [actor,action,data] of [[a,'cuts',{spans,submit:true}],[r,'unify',{spans}],
    [a,'elements',{props,submit:true}],[r,'approve-elements',{}],[a,'annotations',{props,rels,submit:true}]])
    c=(await http(route+'/'+action,actor,{...data,revision:c.revision})).case;
  assert.equal(c.stage,'review');
  const finish=(input,status=200)=>http(route+'/finalize',r,{sourceUserId:a.user.id,reason:'已核对',
    revision:c.revision,...input},status);
  const reload=async()=>{api.close();return (await http(route,r)).case;};
  return {c,finish,reload};
}

test('Mock HTTP 定稿正常路径，重启后只读，重放同一决定返回 409',async t=>{
  const {c,finish,reload}=await reviewFixture(t);
  const saved=(await finish({})).case;
  assert.equal(saved.stage,'final');assert.equal(saved.revision,c.revision+1);
  assert.deepEqual(saved.final.rels,c.annotations[c.annotatorIds[0]].rels);
  await finish({},409);
  assert.deepEqual((await reload()).final,saved.final);
});

test('Mock HTTP 定稿异常路径，重标引用缺失端点，事务回滚后可重新裁定',async t=>{
  const {c,finish,reload}=await reviewFixture(t);
  const {props,rels}=c.annotations[c.annotatorIds[0]];
  await finish({sourceUserId:null,props,rels:[{...rels[0],target:'missing'}]},400);
  const current=await reload();
  assert.equal(current.stage,'review');assert.equal(current.final,null);
  assert.equal(current.revision,c.revision);assert.deepEqual(current.annotations,c.annotations);
  assert.equal((await finish({sourceUserId:null,props,rels})).case.final.choice,'relabel');
});

test('Mock HTTP 定稿边界，理由 5001 字拒绝，5000 字完整持久化',async t=>{
  const {c,finish,reload}=await reviewFixture(t);
  const reason='核'.repeat(5000);
  await finish({reason:reason+'对'},400);
  assert.equal((await reload()).revision,c.revision);
  await finish({reason});
  assert.equal((await reload()).final.reason,reason);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {caseRequest} from '../src/CaseApi.js';

test('旧服务缺少教学身份时提示重启，区分教师、学生和旧版演示账号',async t=>{
  const user={demo:true,canCreate:true,isAdmin:true};
  t.mock.method(globalThis,'fetch',async()=>Response.json({user}));
  await assert.rejects(caseRequest('/me'),/版本不一致.*重启案件服务/);
  await assert.rejects(caseRequest('/login',null,'POST'),/版本不一致.*重启案件服务/);
  for(const isTeacher of [true,false]){
    user.isTeacher=isTeacher;
    assert.deepEqual(await caseRequest('/me'),{user});
    assert.deepEqual(await caseRequest('/login',null,'POST'),{user});
  }
});

test('断网和响应中断使用中文提示，保留原始错误供诊断', async t => {
  const offline=new TypeError('Failed to fetch');
  const fetch=t.mock.method(globalThis,'fetch',async()=>{ throw offline; });
  await assert.rejects(caseRequest('/cases'),{message:/无法连接案件服务/,cause:offline});
  fetch.mock.mockImplementation(async()=>({ok:true,json:async()=>{throw offline;}}));
  await assert.rejects(caseRequest('/cases'),{message:/连接中断/,cause:offline});
});

test('发出请求或读取正文时主动取消，不显示断网提示', async t => {
  const cancelled=new DOMException('Aborted','AbortError');
  const fetch=t.mock.method(globalThis,'fetch',async()=>{ throw cancelled; });
  await assert.rejects(caseRequest('/status'),e=>e===cancelled);
  fetch.mock.mockImplementation(async()=>({ok:true,json:async()=>{throw cancelled;}}));
  await assert.rejects(caseRequest('/status'),e=>e===cancelled);
});

test('空值、无效 JSON 和缺少消息的错误响应仍保留 HTTP 状态', async t => {
  const fetch=t.mock.method(globalThis,'fetch');
  for(const [status,body] of [[401,'null'],[409,''],[502,'<html>Bad Gateway</html>'],[500,'{"error":{}}']]){
    fetch.mock.mockImplementation(async()=>new Response(body,{status}));
    await assert.rejects(caseRequest('/cases'),{status,message:new RegExp('请求失败.*'+status)});
  }
});

test('保留后端的具体错误提示及正常响应，拒绝空的成功响应', async t => {
  const fetch=t.mock.method(globalThis,'fetch');
  for(const body of [{message:'版本冲突'},{error:{message:'版本冲突'}},{error:'版本冲突'}]){
    fetch.mock.mockImplementation(async()=>Response.json(body,{status:409}));
    await assert.rejects(caseRequest('/cases'),{status:409,message:'版本冲突'});
  }
  fetch.mock.mockImplementation(async()=>Response.json({cases:[]}));
  assert.deepEqual(await caseRequest('/cases'),{cases:[]});
  for(const body of ['null','not JSON']){
    fetch.mock.mockImplementation(async()=>new Response(body));
    await assert.rejects(caseRequest('/cases'),/未返回有效数据/);
  }
});

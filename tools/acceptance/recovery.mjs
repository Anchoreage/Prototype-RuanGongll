import {promoteLead,promoteTeacher} from './session.mjs';
import assert from 'node:assert/strict';
import {button,field,login,runBrowserCheck,selectIdentity} from './session.mjs';

await runBrowserCheck(async({base,account,api,pageFor})=>{
  const owner=await account('容错测试员'),reviewer=await account('容错复核员');
  await promoteLead(api,owner);await promoteTeacher(api,owner);
  const {case:item}=await api('/cases',owner,{title:'离线回退示例',text:'双方已签字。',
    type:'普通裁判文书',annotatorIds:[owner.id],reviewerId:reviewer.id});
  const p=await pageFor(owner,'manage');
  await p.locator('[data-open-case]').waitFor();
  // Simulate the missing Web Crypto method in an insecure HTTP context.
  await p.addInitScript(()=>Object.defineProperty(crypto,'randomUUID',{value:undefined}));
  await p.reload();
  await button(p,'创建案件').click();
  await button(p,'使用课程真实案例').click();
  await button(p,'下一步，分派人员').click();
  await field(p,'标注模式').waitFor();
  p.once('dialog',d=>d.accept());
  await button(p,'返回案件列表').click();
  await button(p,'批量导入与分派').click();
  await field(p,'选择多份文书').setInputFiles({
    name:'课堂测试.txt',mimeType:'text/plain',buffer:Buffer.from('本院认为，双方已签字。')
  });
  await button(p,'下一步，分派人员').click();
  await field(p,'按案例类型分派').waitFor();

  // Use a separate tab for intentional failed requests. Only the two expected
  // dynamic-import errors are allowed; uncaught exceptions always fail.
  const q=await p.context().newPage();
  q.setDefaultTimeout(6500);
  const errors=[],blocked=new Set();
  let offline=true;
  q.on('pageerror',e=>errors.push(e.message));
  q.on('console',m=>{
    if(m.type()==='error' && !/Failed to load resource|Failed to fetch dynamically imported module/.test(m.text()))errors.push(m.text());
  });
  await q.route('**/*',route=>{
    const url=route.request().url();
    if(!url.startsWith(base+'/'))return route.abort();
    if(/\/(LectureRoom|CaseDetail)-[^/]+\.js$/.test(url) && offline){
      blocked.add(url);
      return route.fulfill({status:404,body:''});
    }
    return route.continue();
  });
  await q.goto(base+'/#overview');
  await login(q,owner.username,owner.password);
  await q.getByRole('heading',{name:'工作概览'}).waitFor();
  await selectIdentity(q,'teacher');
  await button(q,'课堂讲解').click();
  await button(q,'返回原页面').click();
  await q.getByRole('heading',{name:'工作概览'}).waitFor();
  await selectIdentity(q,'lead');
  await button(q,'工作概览').click();
  await q.locator('[data-open-case="'+item.id+'"]').first().click();
  await q.getByRole('alert').filter({hasText:'页面暂时无法显示'}).waitFor();
  await button(q,'返回案件列表').click();
  await q.getByRole('heading',{name:'工作概览'}).waitFor();
  await q.goForward();
  offline=false;
  await button(q,'重新加载').click();
  await q.getByRole('region',{name:'标注原文'}).waitFor();
  assert.equal(new URL(q.url()).hash,'#cases/'+item.id);
  assert.equal(blocked.size,2);
  assert.deepEqual(errors,[]);
  console.log('PASS  缺少 randomUUID 时进入建案与批量导入、课堂与案件模块 404 后恢复');
});

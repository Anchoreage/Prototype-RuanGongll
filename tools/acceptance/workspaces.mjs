import assert from 'node:assert/strict';
import {button,captureEvidence,field,runBrowserCheck} from './session.mjs';

await runBrowserCheck(async({account,api,pageFor,base})=>{
  const owner=await account('管理员林'),member=await account('研究员陈');
  const admin=await pageFor(owner,'users');
  const table=admin.getByRole('table',{name:'用户与身份管理'});
  const row=person=>table.getByRole('row').filter({hasText:person.username});
  const picker=p=>field(p,'切换身份');
  const ids=p=>picker(p).locator('option').evaluateAll(options=>options.map(o=>o.value));
  async function change(person,label,result){
    await button(row(person),'调整身份').click();
    const dialog=admin.getByRole('dialog',{name:'调整身份'});
    await button(dialog,label).click();
    await button(dialog,'确认调整').click();
    await dialog.waitFor({state:'hidden'});
    await row(person).getByText(result,{exact:true}).waitFor();
  }
  await table.waitFor();
  assert.deepEqual(await ids(admin),['student','researcher','admin']);
  await change(owner,'改为研究负责人','研究负责人');
  assert.deepEqual(await ids(admin),['student','lead','admin']);
  const p=await pageFor(member,'overview');
  await button(p,'我的作业').waitFor();
  assert.deepEqual(await ids(p),['student','researcher']);
  const nav=p.getByRole('navigation',{name:'主导航'});
  await picker(p).selectOption('researcher');
  await button(nav,'我的案件').waitFor();
  assert.equal(await button(nav,'我的作业').count(),0);
  await p.goBack();
  await button(nav,'我的作业').waitFor();
  await p.goForward();
  await button(nav,'我的案件').waitFor();
  await p.reload();
  assert.equal(await picker(p).inputValue(),'researcher');
  await p.goto(base+'/#adjudication');
  await button(p,'我裁定的').waitFor();
  assert.equal(await button(p,'我裁定的').getAttribute('aria-pressed'),'true');
  for(const route of ['users','manage','guides','teaching/manage','lecture','publications']){
    await p.goto(base+'/#'+route);
    await p.getByRole('heading',{name:'当前账号没有此入口'}).waitFor();
    assert.equal(await button(p,'创建案件').count(),0);
    assert.equal(await p.locator('dialog.lesson').count(),0);
  }
  await button(p,'返回工作空间').click();
  await change(member,'改为教师','教师');
  await p.reload();
  assert.deepEqual(await ids(p),['teacher','researcher']);
  await picker(p).selectOption('teacher');
  await button(nav,'教学案例').waitFor();
  assert.equal(await button(nav,'自主练习').count(),0);
  await button(nav,'教学案例').click();
  await p.getByRole('heading',{name:'教学案例'}).waitFor();
  await change(member,'改为学生','学生');
  await p.reload();
  await p.getByRole('heading',{name:'当前账号没有此入口'}).waitFor();
  assert.equal(await button(nav,'教学案例').count(),0);
  await change(member,'授予管理员','管理员');
  await admin.setViewportSize({width:390,height:844});
  await button(row(member),'调整身份').click();
  const dialog=admin.getByRole('dialog',{name:'调整身份'});
  await button(dialog,'撤销管理员').waitFor();
  assert.equal(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
  await captureEvidence(admin,'身份授权-手机');
  await button(dialog,'取消').click();
  await button(row(member),'调整身份').click();
  await button(dialog,'撤销管理员').click();
  await button(dialog,'确认调整').click();
  await dialog.waitFor({state:'hidden'});
  assert.equal((await api('/me',member)).user.isAdmin,false);
  await admin.setViewportSize({width:1365,height:850});
  await picker(admin).selectOption('lead');
  await button(admin,'案件管理').click();
  await button(admin,'创建案件').click();
  await button(admin,'使用课程真实案例').click();
  await button(admin,'下一步，分派人员').click();
  await field(admin,'标注员 A').selectOption(member.id);
  for(const fieldName of ['标注员 B','裁定者']){
    assert.ok(await field(admin,fieldName).locator('option[value="'+member.id+'"]').evaluate(option=>option.disabled));
  }
  console.log('PASS  身份授予、继承、同地址前进后退、刷新、撤权、旧裁定链接、手机授权和逐案职责排重');
});

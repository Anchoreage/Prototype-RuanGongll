import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {button,field,login,openLogin,root,runBrowserCheck,selectIdentity,identityOptions} from './session.mjs';

const secret=()=>randomBytes(16).toString('base64url');
async function check(page,name) {
  const overflow=await page.evaluate(()=>{
    const dialog=document.querySelector('dialog[open]');
    return Math.max(document.documentElement.scrollWidth-innerWidth,dialog?dialog.scrollWidth-dialog.clientWidth:0);
  });
  assert.ok(overflow<=1,name+' 横向溢出 '+overflow);
  if(process.env.QA_EVIDENCE_DIR)await page.screenshot({path:join(process.env.QA_EVIDENCE_DIR,name+'.png'),animations:'disabled'});
}
async function selectTheme(page,name) {
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.getByRole('button',{name:/切换展示主题/}).click();
  await page.getByRole('menuitemradio',{name:new RegExp(name)}).click();
  await button(page,'切换展示主题，当前为'+name).waitFor();
}
async function confirmPassword(p,currentField,oldPassword,newPassword) {
  await field(p,currentField).fill(oldPassword);
  await field(p,'新密码').fill(newPassword);
  await field(p,'确认新密码').fill(newPassword);
  await button(p,'确认修改').click();
}
await runBrowserCheck(async({pageFor,data,account,api})=>{
  execFileSync(process.execPath,['tools/demo-account.mjs'],{cwd:root,env:{...process.env,CASE_DATA_DIR:data}});
  assert.equal((await api('/status')).demo,true);
  const admin=await pageFor(null,'overview');
  const adminLogin=await openLogin(admin);
  await button(admin,'填入演示账号').waitFor();
  await check(admin,'演示账号登录');
  await button(admin,'填入演示账号').click();
  await button(adminLogin,'登录').click();
  await selectIdentity(admin,'admin');
  await admin.getByText('受保护',{exact:true}).waitFor();
  for(const [index,theme] of ['经典原版','现代法科','法理蓝图','先锋法理'].entries()){
    const person=await account('learner'+index);
    const p=await pageFor(person,'overview');
    const nav=p.getByRole('navigation',{name:'主导航'});
    await button(nav,'我的作业').waitFor();
    assert.equal(await button(nav,'我的待办').count(),0);
    for(const name of ['我创建的','裁定中心','一致性分析','用户与身份管理']){
      assert.equal(await button(nav,name).count(),0,'纯学生不应看到'+name);
    }
    await p.setViewportSize({width:[1280,390,320,1024][index],height:[860,844,700,920][index]});
    await selectTheme(p,theme);
    await button(p,person.username).click();
    const dialog=p.getByRole('dialog',{name:'账号信息'});
    const display='研习学员 '+(index+1);
    await field(dialog,'显示名称').fill(display);
    await field(dialog,'班级或单位').fill('软件工程二班');
    await field(dialog,'个人简介').fill('练习从裁判理由中识别命题和推理关系。');
    await check(p,theme+'个人资料');
    await button(dialog,'保存资料').click();
    await button(p,display).waitFor();
    await p.reload();
    await button(p,display).click();
    assert.equal(await field(dialog,'班级或单位').inputValue(),'软件工程二班');
    await dialog.getByRole('tab',{name:'修改密码'}).click();
    await check(p,theme+'修改密码');
    const passwordRequests=[];
    const trackPassword=r=>{if(r.url().endsWith('/api/me/password'))passwordRequests.push(r.method());};
    p.on('request',trackPassword);
    await confirmPassword(dialog,'当前密码',person.password,'short');
    await dialog.getByRole('alert').filter({hasText:'新密码至少需要 8 个字符'}).waitFor();
    assert.deepEqual(passwordRequests,[],'短密码应在表单内拦截');
    const next=secret();
    await confirmPassword(dialog,'当前密码',person.password,next);
    await dialog.waitFor({state:'hidden'});
    p.off('request',trackPassword);
    assert.deepEqual(passwordRequests,['POST']);
    await p.reload();
    await button(p,display).waitFor();

    await selectTheme(admin,theme);
    await button(admin,'刷新列表').click();
    const row=admin.getByRole('row').filter({hasText:person.username});
    await row.getByText(display,{exact:true}).waitFor();
    await button(row,'重置密码').click();
    const resets=[];
    const trackReset=r=>{if(r.url().endsWith('/api/users/'+person.id+'/reset-password'))resets.push(r.method());};
    admin.on('request',trackReset);
    // Both clicks in one task, before the network response can replace the dialog.
    await button(admin,'确认重置').evaluate(el=>{el.click();el.click();});
    const temporary=await field(admin,'临时密码').inputValue();
    admin.off('request',trackReset);
    assert.deepEqual(resets,['POST'],'双击确认只能生成一份有效的临时密码');
    assert.ok(temporary.length>=8);
    await button(admin,'完成').click();
    await row.getByText('待改密',{exact:true}).waitFor();
    await p.reload();
    await login(p,person.username,temporary);
    await p.getByRole('heading',{name:'设置新密码'}).waitFor();
    await p.reload();
    await field(p,'临时密码').waitFor();
    assert.equal(await button(p,'用户与身份管理').count(),0);
    await check(p,theme+'重置后换密');
    const final=secret();
    await confirmPassword(p,'临时密码',temporary,final);
    await button(p,display).waitFor();
    await button(admin,'刷新列表').click();
    await row.getByText('正常',{exact:true}).waitFor();
    await button(row,'停用账号').click();
    await button(admin,'确认停用').click();
    await row.getByText('已停用',{exact:true}).waitFor();
    assert.equal(await button(row,'重置密码').count(),0);
    await check(admin,theme+'用户与身份管理');
    await admin.setViewportSize({width:390,height:844});
    await check(admin,theme+'手机账号管理');
    await button(row,'恢复账号').click();
    await p.reload();
    await login(p,person.username,final);
    await p.getByRole('alert').filter({hasText:'已停用'}).waitFor();
    await button(admin,'确认恢复').click();
    await row.getByText('正常',{exact:true}).waitFor();
    await login(p,person.username,final);
    await button(p,display).waitFor();
    if(index===0){
      await p.route('**/api/me',route=>route.fulfill({status:503,json:{error:'暂时无法读取个人资料'}}),{times:1});
      await p.reload();
      const error=p.getByRole('alert').filter({hasText:'暂时无法读取个人资料'});
      await button(error,'重试').waitFor();
      await button(error,'切换账号').click();
      await field(p.locator('dialog.login-dialog'),'用户名').waitFor();
      await p.reload();
      await openLogin(p);
      await button(p,'填入演示账号').click();
      await button(p.locator('dialog.login-dialog'),'登录').click();
      assert.deepEqual(await identityOptions(p),['student','teacher','researcher','lead','admin']);
      assert.equal(new URL(p.url()).hash,'#overview');
    }
    await admin.setViewportSize({width:1365,height:920});
    await p.close();
  }
  console.log('PASS  学生导航与读取失败换号，四主题资料、改密校验、双击重置防重、强制换密、停用与恢复');
});

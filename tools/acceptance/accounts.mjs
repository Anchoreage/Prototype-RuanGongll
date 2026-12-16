import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {button,field,root,runBrowserCheck} from './session.mjs';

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
async function login(p,user,password) {
  await field(p,'用户名').fill(user);
  await field(p,'密码').fill(password);
  await button(p,'登录').click();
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
  await button(admin,'登录演示账号').waitFor();
  await check(admin,'演示账号登录');
  await button(admin,'登录演示账号').click();
  await button(admin,'人员与权限').click();
  await admin.getByText('受保护',{exact:true}).waitFor();
  for(const [index,theme] of ['经典原版','现代法科','先锋法理'].entries()){
    const person=await account('learner'+index);
    const p=await pageFor(person,'overview');
    await p.setViewportSize({width:[1280,390,320][index],height:[860,844,700][index]});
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
    await button(dialog,'修改密码').click();
    await check(p,theme+'修改密码');
    const next=secret();
    await confirmPassword(dialog,'当前密码',person.password,next);
    await dialog.waitFor({state:'hidden'});
    await p.reload();
    await button(p,display).waitFor();

    await selectTheme(admin,theme);
    await button(admin,'刷新列表').click();
    const row=admin.getByRole('row').filter({hasText:person.username});
    await row.getByText(display,{exact:true}).waitFor();
    await button(row,'重置密码').click();
    await button(admin,'确认重置').click();
    const temporary=await field(admin,'临时密码').inputValue();
    assert.ok(temporary.length>=8);
    await button(admin,'完成').click();
    await row.getByText('待改密',{exact:true}).waitFor();
    await p.reload();
    await login(p,person.username,temporary);
    await p.getByRole('heading',{name:'设置新密码'}).waitFor();
    await p.reload();
    await field(p,'临时密码').waitFor();
    assert.equal(await button(p,'人员与权限').count(),0);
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
    await check(admin,theme+'人员与权限');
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
    await admin.setViewportSize({width:1365,height:920});
    await p.close();
  }
  console.log('PASS  演示管理员、三主题资料编辑与改密、重置后强制换密、停用与恢复、窄屏操作');
});

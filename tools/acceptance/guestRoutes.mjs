import assert from 'node:assert/strict';
import {button,checkEntry,closeLogin,currentIdentity,field,login,promoteLead,runBrowserCheck} from './session.mjs';
import {checkLayout,controls,screenshot} from './support/layout.mjs';

await runBrowserCheck(async({account,api,base,pageFor})=>{
  const lead=await account('案件负责人'),member=await account('普通成员');
  await promoteLead(api,lead);
  const hash=p=>new URL(p.url()).hash;
  for(const [route,width,height,name,role,heading,identity] of [
    ['cases',1280,720,'案件工作台','研究员或研究负责人','案件工作台','researcher'],
    ['manage',320,640,'我创建的案件','研究负责人','当前账号没有此入口','student'],
    ['teaching',390,844,'教学作业','学生或教师','我的作业','student']
  ]){
    const p=await pageFor(null,route,{viewport:{width,height},mobile:width<900});
    await p.emulateMedia({reducedMotion:'reduce'});
    const label=route+'-'+width;
    const hint=p.locator('.lt-hero-sub');
    const message=new RegExp('登录后.*'+name+'.*'+role,'s');
    await hint.waitFor();
    assert.match(await hint.innerText(),message);
    assert.equal(await p.locator('dialog[open],.studio-rail').count(),0);
    await checkLayout(p,label);
    await controls(p.locator('.lt-hero-sub,.lt-hero-actions button'));
    await screenshot(p,label);
    await checkEntry(p);
    const dialog=p.locator('dialog.login-dialog');
    assert.match(await dialog.innerText(),message);
    assert.equal(await dialog.getAttribute('aria-describedby'),'login-target');
    await screenshot(p,label+'-login');
    await closeLogin(p,true);
    assert.equal(hash(p),'#'+route);
    await p.reload();
    assert.match(await hint.textContent(),message);
    await login(p,member.username,member.password);
    await p.getByRole('heading',{name:heading,exact:true}).waitFor();
    await p.locator('.login-notice').waitFor({state:'detached'});
    assert.equal(hash(p),'#'+route);
    assert.equal(await currentIdentity(p),identity);
    if(route==='cases')assert.equal(await button(p,'我参与的').getAttribute('aria-pressed'),'true');
    await checkLayout(p,label+' 登录后');
    await screenshot(p,label+(route==='manage'?'-denied':'-allowed'));
    if(route==='manage'){
      assert.match(await p.locator('main').innerText(),/我创建的案件.*研究负责人/);
      assert.equal(await button(p,'创建案件').count(),0);
      await button(p,'返回工作空间').click();
      await p.getByRole('heading',{name:'工作概览'}).waitFor();
      assert.equal(hash(p),'#overview');
    }
    await p.context().close();
  }
  const owner=await pageFor(lead,'manage');
  await button(owner,'创建案件').waitFor();
  await owner.locator('.login-welcome').waitFor({state:'detached'});
  assert.equal(hash(owner),'#manage');
  assert.equal(await button(owner,'我创建的').getAttribute('aria-pressed'),'true');
  await checkLayout(owner,'manage 负责人');
  await screenshot(owner,'manage-allowed');
  await owner.context().close();

  const visitor=await pageFor(null,'overview');
  const subtitle=visitor.locator('.lt-hero-sub');
  const original=await subtitle.textContent();
  assert.match(original,/面向裁判文书/);
  for(const [route,expected] of [
    ['cases/private-id',/案件详情.*研究员/],['teaching/progress-private-id',/分派与进度.*教师/],
    ['teaching/submitted',/已提交的作业.*学生/],['users',/用户与身份管理.*管理员/],
    ['work',/自主练习.*学生/],['lecture',/课堂讲解.*教师/]
  ]){
    await visitor.goto(base+'/#'+route);
    await subtitle.filter({hasText:expected}).waitFor();
    assert.doesNotMatch(await subtitle.textContent(),/private-id/);
    assert.equal(await visitor.locator('dialog[open],.studio-rail').count(),0);
  }
  for(const [route,lesson] of [['overview/course','course'],['overview/lecture','printing']]){
    await visitor.goto(base+'/#'+route);
    assert.equal(await field(visitor,'讲解案例').inputValue(),lesson);
    assert.equal(await subtitle.textContent(),original);
    await button(visitor,'退出讲解').click();
    await visitor.waitForURL('**/#overview');
    assert.equal(await subtitle.textContent(),original);
  }
  console.log('PASS  访客受限链接提示、取消与刷新、登录回跳、身份不足返回及公开讲解');
});

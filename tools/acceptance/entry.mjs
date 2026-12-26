import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {button,currentIdentity,explore,field,identityOptions,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot} from './support/layout.mjs';

await runBrowserCheck(async({pageFor})=>{
  const p=await pageFor(null,'overview',{viewport:{width:1280,height:720}});
  await p.emulateMedia({reducedMotion:'reduce'});
  const trial=p.getByRole('group',{name:'裁判理由试标'});
  const json=p.locator('.lt-sandbox-json pre');
  const form=p.getByRole('form',{name:'注册账号'});
  await explore(p);
  const initial=await json.textContent();
  async function tryLabel(){
    await trial.locator('mark').nth(1).click();
    await p.keyboard.press('2');
    const draft=await json.textContent();
    assert.notEqual(draft,initial);
    assert.equal(JSON.parse(draft).props[1].label,'SM');
    return draft;
  }
  const draft=await tryLabel();
  await checkLayout(p,'访客试标与注册');
  await screenshot(p,'试标说明与注册');
  assert.match(await trial.locator('.lt-json-sync').innerText(),/原文标注与示例 JSON 已同步/);
  const message=await form.innerText();
  assert.match(message,/切换示例.*保留试标/);
  assert.match(message,/刷新.*登录.*清空.*不会带入账号/);
  await button(p,'下一张').click();
  await p.getByRole('heading',{name:'四类命题示例'}).waitFor();
  await button(p,'上一张').click();
  await trial.waitFor();
  assert.equal(await json.textContent(),draft,'切换示例保留访客试标');
  await p.reload();
  await explore(p);
  assert.equal(await json.textContent(),initial,'刷新后恢复示例');
  await tryLabel();
  await field(form,'用户名').fill('试标体验');
  await field(form,'密码').fill(randomBytes(14).toString('hex'));
  await button(form,'注册账号').click();
  const dialog=p.getByRole('dialog',{name:'注册成功，请登录'});
  await dialog.waitFor();
  assert.equal(await json.textContent(),draft,'注册成功等待登录时仍保留试标');
  await button(dialog,'登录').click();
  await button(p,'开始练习').click();
  await p.getByRole('region',{name:'标注原文'}).waitFor();
  assert.equal(await p.locator('.aw-list .aw-entry').count(),0,'新账号从空白自主练习开始');
  await button(p,'练习选项').click();
  await button(p,'练习记录').click();
  await p.getByText('暂无符合条件的记录。').waitFor();
  console.log('PASS  试标同步对象、切卡保留、刷新恢复示例，注册后登录不带入自主练习');
});

await runBrowserCheck(async({account,pageFor})=>{
  const person=await account('已注册用户');
  const p=await pageFor(null,'overview');
  const main=p.locator('.studio-body>main'),hero=p.locator('.lt-hero');
  const form=p.getByRole('form',{name:'注册账号'});
  const register=button(hero,'注册'),name=field(form,'用户名'),pass=field(form,'密码');
  const waitForPage=page=>p.waitForFunction(async n=>{
    const main=document.querySelector('.studio-body>main');
    const top=main.scrollTop;
    if(Math.abs(top-n*main.querySelector('.lt-hero').offsetHeight)>1)return false;
    // Pixel rounding can reach the target just before the animation's final write.
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    return main.scrollTop===top;
  },page);
  const atForm=()=>p.waitForFunction(()=>document.activeElement===document.querySelector('.entry-registration input'));
  await register.waitFor();
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.mouse.move(240,300);
  await p.mouse.wheel(0,72);
  await p.waitForFunction(()=>{
    const y=document.querySelector('.studio-body>main').scrollTop;
    return y>0 && y<innerHeight*.85;
  });
  await waitForPage(1);
  await p.mouse.wheel(0,-64);
  await waitForPage(0);
  // Interruption and trackpad release must not strand two half-visible screens.
  await main.evaluate(el=>el.scrollTop=el.clientHeight*.64);
  await waitForPage(1);
  await main.evaluate(el=>el.scrollTop=el.clientHeight*.35);
  await waitForPage(0);
  await p.keyboard.press('PageDown');
  await waitForPage(1);
  await p.keyboard.press('PageUp');
  await waitForPage(0);
  // Do not override an explicit focus choice during the last part of a turn.
  await register.click();
  await p.waitForFunction(()=>{
    const main=document.querySelector('.studio-body>main');
    if(main.scrollTop<main.clientHeight*.8)return false;
    document.querySelector('.entry-registration input[name=password]').focus({preventScroll:true});
    return true;
  });
  await waitForPage(1);
  assert.ok(await pass.evaluate(el=>document.activeElement===el),'翻页结束应保留手动选择的密码框');
  await p.mouse.wheel(0,-80);
  await waitForPage(0);
  await p.waitForFunction(()=>!document.activeElement.closest('.entry-registration'));
  await p.keyboard.type('abc');
  assert.equal(await pass.inputValue(),'','回到首页后打字不能进入屏外表单');
  await register.click();
  await atForm();
  await waitForPage(1);
  const layout=await p.locator('.lt-trial-grid').evaluate(grid=>{
    const rect=q=>grid.querySelector(q).getBoundingClientRect();
    const strip=rect('.lt-metrics-card'),example=rect('.lt-slide:not([inert])'),form=rect('form');
    return strip.bottom<example.top && strip.left===example.left && strip.right<form.left &&
      example.right<form.left && form.bottom<=innerHeight && form.top>=grid.getBoundingClientRect().top;
  });
  assert.ok(layout,'桌面课程样例横条在展示上方，注册独立位于右侧');
  await name.fill('新成员');
  await field(form,'显示名称').fill('同学甲');
  await pass.fill('short');
  await button(form,'注册账号').click();
  await form.getByText(/至少需要 8 个字符/).waitFor();
  await button(form,'立即登录').click();
  const login=p.locator('dialog.login-dialog');
  await login.waitFor();
  assert.equal(await login.getAttribute('data-origin'),'right');
  assert.equal(await field(login,'密码').inputValue(),'','注册密码不能带入登录');
  await button(login,'注册新账号').click();
  await login.waitFor({state:'hidden'});
  await atForm();
  assert.equal(await name.inputValue(),'新成员');
  assert.equal(await field(form,'显示名称').inputValue(),'同学甲');
  await name.fill(person.username);
  const password=randomBytes(14).toString('hex');
  await pass.fill(password);
  await button(form,'注册账号').click();
  await form.getByText(/用户名已被使用/).waitFor();
  await name.fill('新成员');
  let signIns=0;
  p.on('request',r=>{if(r.url().endsWith('/api/login'))signIns++;});
  const [created]=await Promise.all([
    p.waitForResponse(r=>r.url().endsWith('/api/register') && r.request().method()==='POST'),
    button(form,'注册账号').click()
  ]);
  assert.equal('token' in await created.json(),false,'注册响应不能建立会话');
  await login.getByRole('heading',{name:'注册成功，请登录'}).waitFor();
  assert.equal(await login.getAttribute('data-origin'),'right');
  assert.equal(await field(login,'用户名').inputValue(),'新成员');
  assert.ok(await field(login,'密码').inputValue()===password);
  assert.equal(await field(login,'密码').getAttribute('type'),'password');
  assert.equal(await p.locator('.entry-registration input[name=password]').inputValue(),'');
  assert.equal(await p.locator('.login-arriving,.studio-rail').count(),0);
  assert.equal(signIns,0,'用户确认前不能发送登录请求');
  await button(login,'登录').click();
  const welcome=p.locator('.login-welcome');
  await welcome.waitFor();
  assert.equal(signIns,1);
  assert.equal(await welcome.textContent(),'你好，新成员','注册问候使用登录用户名');
  assert.equal(await login.count(),0,'登录成功后应关闭登录框');
  await welcome.waitFor({state:'detached'});
  await button(p,'同学甲').waitFor();
  assert.equal(await currentIdentity(p),'student');
  assert.deepEqual(await identityOptions(p),['student','researcher']);
  const phone=await pageFor(null,'overview');
  await phone.emulateMedia({reducedMotion:'reduce'});
  await phone.setViewportSize({width:844,height:390});
  await button(phone,'体验标注').click();
  const atSecond=()=>phone.waitForFunction(()=>{
    const main=document.querySelector('.studio-body>main');
    return Math.abs(main.scrollTop-main.querySelector('.lt-hero').offsetHeight)<=1;
  });
  await atSecond();
  await phone.setViewportSize({width:390,height:844});
  await atSecond();
  await phone.locator('.studio-body>main').evaluate(m=>m.scrollTop=0);
  await phone.setViewportSize({width:320,height:640});
  await button(phone,'注册').click();
  const controls=phone.locator('.entry-registration input,.entry-registration button,.entry-registration #trial-retention');
  await phone.waitForFunction(()=>document.activeElement===document.querySelector('.entry-registration input'));
  assert.ok(await controls.evaluateAll(items=>items.length>=6 && items.every(el=>{
    const rect=el.getBoundingClientRect();
    return rect.top>=document.querySelector('.studio-bar').getBoundingClientRect().bottom &&
      rect.bottom<=innerHeight && rect.left>=0 && rect.right<=innerWidth;
  })),'手机点击注册直接看见完整表单');
  await screenshot(phone,'窄屏注册前告知');
  const mobileForm=phone.getByRole('form',{name:'注册账号'});
  await field(mobileForm,'用户名').fill('phoneUser');
  await field(mobileForm,'密码').fill(randomBytes(14).toString('hex'));
  await button(mobileForm,'注册账号').click();
  const mobileLogin=phone.locator('dialog.login-dialog');
  await mobileLogin.waitFor();
  assert.equal(await field(mobileLogin,'用户名').inputValue(),'phoneuser');
  await button(mobileLogin,'取消登录').click();
  await mobileLogin.waitFor({state:'hidden'});
  assert.equal(await field(mobileForm,'密码').inputValue(),'');
  await button(mobileForm,'立即登录').click();
  assert.equal(await field(mobileLogin,'密码').inputValue(),'','关闭登录框即丢弃自动填充内容');
  assert.equal(await field(mobileLogin,'用户名').inputValue(),'');
  console.log('PASS  双屏停靠、手动确认登录、注册后单次预填、取消清空与新账号问候');
});

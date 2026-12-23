import assert from 'node:assert/strict';
import {button,checkEntrySizes,closeLogin,login,openLogin,runBrowserCheck,selectTheme} from '../session.mjs';
import {checkLayout,screenshot,settled} from './layout.mjs';

await runBrowserCheck(async({pageFor,account})=>{
  const actor=await account('登录验收');
  async function check(width,height){
    const mobile=width<900;
    const p=await pageFor(null,'overview',{mobile,viewport:{width,height}});
    const name='登录-'+width;
    const bar=p.locator('.studio-rail'),body=p.locator('.studio-body');
    await openLogin(p);
    await button(p,'取消登录').waitFor();
    await login(p,actor.username,actor.password);
    // Keep the canvas full width until the split panel departs. The rail
    // must continue its original animation while the greeting appears.
    await p.locator('.login-arriving .login-split').waitFor();
    assert.equal((await body.boundingBox()).width,width);
    if(!mobile){
      await bar.waitFor({state:'attached'});
      assert.ok(await bar.evaluate(el=>el.getAnimations().some(a=>a.animationName==='login-rail')));
      await p.waitForTimeout(560);
      await screenshot(p,name+'-转场');
    }
    const greeting=p.locator('.login-welcome');
    await greeting.waitFor();
    assert.equal(await greeting.textContent(),'欢迎回来，'+actor.username);
    const box=await body.boundingBox();
    assert.equal(box.x,mobile?0:await bar.evaluate(el=>el.offsetWidth));
    assert.equal(box.x+box.width,width);
    await screenshot(p,name+'-欢迎');
    await greeting.waitFor({state:'detached'});
    await button(p,'切换身份').waitFor();
    await p.waitForLoadState('networkidle');
    assert.deepEqual(await body.boundingBox(),box);
    await screenshot(p,name+'-概览');
    await checkLayout(p,name);

    const slow=async route=>{await p.waitForTimeout(850);await route.continue();};
    await p.route('**/api/logout',slow);
    await button(p,actor.username).click();
    await button(p,'退出登录').click();
    await p.locator('.studio.is-entry .lt-hero').waitFor();
    assert.equal((await body.boundingBox()).x,0);
    await checkLayout(p,'延迟退出-'+width);

    await p.route('**/api/me',slow);
    await p.evaluate(()=>sessionStorage.setItem('case-account-session','expired'));
    await p.reload();
    await p.getByText('正在读取账号…',{exact:true}).waitFor();
    assert.equal(await bar.count(),0);
    await p.locator('.studio.is-entry .lt-hero').waitFor();
    await p.waitForLoadState('networkidle');
    await screenshot(p,name+'-会话失效');
    await checkLayout(p,'会话失效-'+width);
    await p.emulateMedia({reducedMotion:'reduce'});
    await login(p,actor.username,actor.password);
    await p.locator('.login-notice').waitFor();
    assert.deepEqual(await body.boundingBox(),box);
    await button(p,'切换身份').waitFor();
    assert.equal(await p.locator('.login-arriving').count(),0);
    assert.deepEqual(await body.boundingBox(),box);
    await checkLayout(p,'减弱动效-'+width);
    await p.context().close();
  }
  // The same account can have multiple simultaneous sessions.
  await Promise.all([check(1024,768),check(390,844)]);
  await Promise.all([check(1365,920),check(320,640)]);
  const entry=await pageFor(null,'overview',{viewport:{width:320,height:700}});
  await checkEntrySizes(entry,'login',[[320,700]]);
  await selectTheme(entry,'blueprint','法理蓝图');
  await checkEntrySizes(entry,'login',[[1440,900],[1280,720],[320,700]]);
  const main=entry.locator('.studio-body>main');
  for(const origin of ['hero','right']){
    if(origin==='right')await button(entry.getByRole('form',{name:'注册账号'}),'立即登录').scrollIntoViewIfNeeded();
    const top=await main.evaluate(el=>el.scrollTop);
    assert.ok(origin==='hero'?top===0:top>0);
    await openLogin(entry,origin);
    // Reproduce a focus-driven background scroll while the modal is active.
    await main.evaluate(el=>el.scrollTop=el.clientHeight/2);
    await settled(entry);
    assert.equal(await main.evaluate(el=>el.scrollTop),top,'登录期间背景应停留在打开位置');
    await closeLogin(entry,true);
    await settled(entry);
    assert.equal(await main.evaluate(el=>el.scrollTop),top,'关闭时不能触发背景翻页');
  }
  await checkLayout(entry,'关闭登录与窗口切换');
  await entry.context().close();
},{deviceScaleFactor:1});

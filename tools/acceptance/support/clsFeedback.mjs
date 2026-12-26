import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {GUIDE_EXAMPLE,REVIEW_CHECKS} from '../../../src/data.js';
import {button,field,login,openLogin,root,runBrowserCheck} from '../session.mjs';
import {checkLayout,controls,screenshot,settled} from './layout.mjs';
import {glyph,practiceEditor} from './practice.mjs';

const demo={username:'admin',password:'123456'};
const slow=async r=>{await new Promise(resolve=>setTimeout(resolve,850));await r.continue();};
const options=(width,height)=>({viewport:{width,height},mobile:width<900});
async function readBox(locator){
  await locator.waitFor();
  await settled(locator.page());
  const box=await locator.boundingBox();
  return Object.values(box).map(Math.round);
}

async function notice(p,practice,width){
  const name=(practice?'裁定草稿':'学习反馈')+'-'+width;
  await p.locator('.login-welcome').waitFor({state:'detached'});
  if(practice)await button(p,'保存裁定草稿').click();
  else{
    const {studio,prose,mode,marks,choose,review}=practiceEditor(p);
    await mode('cut').click();
    await choose('cut');
    const top=(await readBox(prose))[1];
    const list=studio.locator('.aw-nav > header');
    const listBox=width>900?await readBox(list):null;
    const {start,end}=GUIDE_EXAMPLE.props[1];
    await p.mouse.move(...await glyph(prose,start,.2));
    await p.mouse.down();
    await p.mouse.move(...await glyph(prose,end-1,.8),{steps:12});
    await p.mouse.up();
    assert.equal(await marks.textContent(),GUIDE_EXAMPLE.text.slice(start,end));
    assert.equal((await readBox(prose))[1],top,'拖选后原文首行位置保持不变');
    await mode('label').click();
    if(listBox)assert.deepEqual(await readBox(list),listBox,'激活标签板不应移动要素列表');
    await screenshot(p,name+'-原文选区');
    await choose('GM');
    await marks.click();
    assert.equal(await marks.getAttribute('data-label'),'GM');
    if(listBox)assert.deepEqual(await readBox(list),listBox,'增加要素后列表标题应保持原位');
    await button(p,'进入复核修订').click();
    await review.waitFor();
    const checks=review.getByRole('checkbox');
    assert.equal(await checks.count(),REVIEW_CHECKS.length);
    for(const check of await checks.all())await check.check();
    await button(review,'提交练习').click();
    await button(p,'确认提交').click();
  }
  const toast=p.locator('.page-notice');
  await toast.waitFor();
  await p.locator('.studio-body>main').evaluate(el=>el.scrollTop=0);
  const content=p.locator(practice?'.review-layout':'.feedback-summary');
  // Leaving #work expands the navigation rail. Compare the feedback page
  // with and without the notice after the route transition has finished.
  if(!practice){
    await content.waitFor();
    await p.locator('.studio-rail').evaluate(rail=>Promise.all(rail.getAnimations()
      .filter(a=>a.transitionProperty==='width').map(a=>a.finished)));
  }
  const before=await readBox(content);
  assert.ok(await toast.isVisible(),name+' 计量前提示应仍然显示');
  await screenshot(p,name+'-显示');
  await toast.waitFor({state:'detached',timeout:6000});
  assert.deepEqual(await readBox(content),before,name+' 提示消失时正文不应移动');
  await screenshot(p,name+'-消失');
  await checkLayout(p,name);
  await p.context().close();
}

async function refresh(p,study,width){
  const name=(study?'教学任务':'一致性分析')+'-'+width;
  const control=button(p,study?'刷新教学任务':'刷新统计');
  const content=p.locator(study?'.case-detail .case-box':'.quality-overview').first();
  await p.locator('.login-welcome').waitFor({state:'detached'});
  await p.waitForLoadState('networkidle');
  const endpoint=study?'**/api/standards':'**/api/quality';
  await p.route(endpoint,slow);
  const before=await readBox(content),rect=await readBox(control);
  // The refresh control is already on screen. Playwright's automatic
  // scrolling on a second click can move main by 11px at 320px in Chromium 151.
  const clickRefresh=async()=>{
    assert.equal((await controls(control)).length,1);
    await control.click({scroll:'none'});
    assert.deepEqual(await readBox(content),before,name+' 点击刷新不能移动正文');
  };
  await clickRefresh();
  await control.getByRole('status').waitFor();
  assert.deepEqual(await readBox(content),before);
  assert.deepEqual(await readBox(control),rect);
  await screenshot(p,name+'-刷新中');
  await control.getByRole('status').waitFor({state:'detached'});
  assert.deepEqual(await readBox(content),before);
  await p.route(endpoint,async r=>{
    await p.waitForTimeout(650);
    await r.fulfill({status:503,json:{error:'服务暂不可用'}});
  },{times:1});
  await clickRefresh();
  await p.getByRole('alert').filter({hasText:'服务暂不可用'}).waitFor();
  assert.deepEqual(await readBox(content),before);
  await button(p,'关闭刷新提示').click();
  assert.deepEqual(await readBox(content),before);
  await checkLayout(p,name);
  await p.context().close();
}

async function failure(p,width){
  const name='登录反馈-legaltech-'+width;
  const gate=Promise.withResolvers();
  await p.route('**/api/status',async r=>{await gate.promise;await r.continue();});
  await p.route('**/api/login',slow);
  const dialog=await openLogin(p);
  await p.waitForTimeout(950);
  const positions=()=>Promise.all([field(dialog,'用户名'),field(dialog,'密码'),button(dialog,'登录')].map(readBox));
  const before=await positions();
  gate.resolve();
  await button(dialog,'填入演示账号').waitFor();
  assert.deepEqual(await positions(),before,'演示账号提示不应推动表单');
  await login(p,demo.username,'incorrect');
  await p.mouse.move(1,1); // Compare the same resting state, outside the button hover effect.
  await dialog.getByRole('alert').waitFor();
  assert.deepEqual(await positions(),before,'验证错误不应推动表单');
  await screenshot(p,name);
  await checkLayout(p,name);
  await p.context().close();
}

await runBrowserCheck(async({pageFor,data})=>{
  execFileSync(process.execPath,['tools/demo-data.mjs'],{cwd:root,env:{...process.env,CASE_DATA_DIR:data}});
  for(const [width,height] of [[1365,920],[390,844],[320,568]]){
    const open=route=>pageFor(demo,route,options(width,height));
    await Promise.all([
      open('review').then(p=>notice(p,true,width)),open('work').then(p=>notice(p,false,width)),
      open('quality').then(p=>refresh(p,false,width)),open('teaching').then(p=>refresh(p,true,width))
    ]);
    await failure(await pageFor(null,'overview',options(width,height)),width);
  }
},{deviceScaleFactor:1});

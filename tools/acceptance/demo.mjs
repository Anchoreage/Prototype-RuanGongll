import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {button,captureEvidence,checkEntry,checkEntrySizes,field,root,runBrowserCheck,selectIdentity,currentIdentity,identityMenu} from './session.mjs';
import {practiceEditor} from './support/practice.mjs';

async function checkIdentityMenu(page){
  const toggle=button(page,'切换身份'),menu=identityMenu(page);
  await toggle.click();
  await menu.waitFor();
  assert.equal(await menu.getByRole('menuitemradio').count(),5);
  assert.equal(await menu.getByRole('menuitemradio',{checked:true}).textContent(),'教师');
  for(const [width,height] of [[1280,720],[390,844],[320,220]]){
    await page.setViewportSize({width,height});
    const layout=await toggle.evaluate(el=>{
      const [icon,label,arrow]=[...el.children].map(child=>child.getBoundingClientRect());
      const rect=el.parentElement.querySelector('[role=menu]').getBoundingClientRect();
      return {
        separated:icon.right<=label.left && label.right<=arrow.left,
        inside:rect.left>=0 && rect.right<=innerWidth && rect.top>=el.getBoundingClientRect().bottom && rect.bottom<=innerHeight
      };
    });
    assert.deepEqual(layout,{separated:true,inside:true},'身份按钮和菜单 '+width+'×'+height);
  }
  await page.keyboard.press('End');
  const last=menu.getByRole('menuitemradio',{name:'管理员'});
  assert.ok(await last.evaluate(el=>{
    const box=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
  }),'短窗口可滚动到最后一个身份');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1280,height:720});
}

await runBrowserCheck(async({data,pageFor})=>{
  execFileSync(process.execPath,['tools/demo-data.mjs'],{cwd:root,env:{...process.env,CASE_DATA_DIR:data}});
  const page=await pageFor(null,'overview');
  await page.emulateMedia({reducedMotion:'reduce'});
  await checkEntrySizes(page,'demo');
  await page.setViewportSize({width:1280,height:720});
  await checkEntry(page,'demo');
  await captureEvidence(page,'课程演示登录');
  const card=page.locator('.case-auth');
  const username=field(card,'用户名'),password=field(card,'密码');
  const requests=[];
  const trackLogin=r=>{if(r.url().endsWith('/api/login'))requests.push(r.method());};
  page.on('request',trackLogin);
  await button(card,'填入演示账号').click();
  assert.equal(await username.inputValue(),'admin');
  assert.equal(await password.inputValue(),'123456');
  assert.equal(await password.getAttribute('type'),'password');
  await username.fill('试填账号');
  await password.fill('可编辑密码');
  assert.deepEqual(requests,[],'演示按钮只应填充可编辑的凭据');
  await button(card,'填入演示账号').click();
  assert.deepEqual(requests,[],'再次填入演示账号也不能自动登录');
  await button(card,'登录').click();
  await page.getByRole('status').filter({hasText:'欢迎回来，admin'}).waitFor();
  assert.equal(await page.locator('.login-arriving').count(),0,'减少动态效果时仅显示静态问候');

  const metrics=page.locator('.overview-numbers');
  await metrics.waitFor();
  page.off('request',trackLogin);
  assert.deepEqual(requests,['POST'],'点击登录才应提交一次登录请求');
  assert.equal(await currentIdentity(page),'student');
  assert.deepEqual(await metrics.locator('strong').allTextContents(),['1','1','1','0']);
  assert.equal(await page.locator('[data-open-case]').count(),0);
  await button(page,'进入任务').click();
  const {studio,mode,node,tool}=practiceEditor(page);
  await mode('graph').click();
  await node('r3').waitFor();
  await page.setViewportSize({width:390,height:844});
  await tool('S',true).click();
  const target=node('p5'),submitReview=button(studio,'复核并提交');
  assert.ok((await target.boundingBox()).width>65,'手机上应能读清帆船案节点');
  await button(studio,'放大').click();
  const zoom=button(studio,'恢复原始大小');
  const scale=await zoom.innerText();
  assert.equal(scale,'110%');
  // The second click now commits the link. Keep only its start selected.
  await node('r3').click();await target.hover();
  const width=(await target.boundingBox()).width;
  assert.ok(await submitReview.isDisabled(),'连线中不可复核提交');
  await mode('label').click();
  await studio.getByText('请先完成或取消正在编辑的关系。').waitFor();
  assert.equal(await mode('graph').getAttribute('aria-pressed'),'true');
  assert.equal(await node('r3').getAttribute('aria-pressed'),'true');
  await page.keyboard.press('Escape');
  assert.ok(await submitReview.isEnabled(),'取消连线后可复核');
  assert.equal(await zoom.innerText(),scale,'校验不应改变编辑区缩放');
  assert.ok(Math.abs((await target.boundingBox()).width-width)<1,'节点尺寸变化应小于一个像素');
  await page.setViewportSize({width:1280,height:720});
  await button(page,'工作概览').click();
  await metrics.waitFor();
  await selectIdentity(page,'researcher');
  await button(page,'案件工作台').waitFor();
  await page.locator('[data-open-case]').first().waitFor();
  assert.deepEqual(await metrics.locator('strong').allTextContents(),['3','1','4','1']);
  assert.equal(await page.locator('[data-open-case]').count(),3);
  await captureEvidence(page.locator('body'),'课程演示工作概览');

  await selectIdentity(page,'teacher');
  await metrics.getByText('待核校').waitFor();
  await checkIdentityMenu(page);
  await button(page,'教学管理').click();
  const heading=page.getByRole('heading',{name:'教学管理',exact:true});
  await heading.waitFor();
  await page.reload();
  await heading.waitFor();
  assert.equal(await currentIdentity(page),'teacher');
  await button(page,'工作概览').click();
  await metrics.getByText('待核校').waitFor();
  await button(page,'课堂讲解').click();
  const choice=page.getByRole('combobox',{name:'讲解案例'});
  const final=choice.locator('optgroup[label="我的定稿"] option');
  await final.waitFor({state:'attached'});
  assert.equal(await final.count(),1);
  assert.match(await final.textContent(),/余某、徐某/);
  await choice.selectOption(await final.getAttribute('value'));
  await page.locator('.lesson-leaves').getByText('原告已依约提供劳务，',{exact:true}).waitFor();
  await button(page,'第 7 步').click();
  await button(page,'揭晓结论').click();
  await page.locator('.lesson-output').getByText(/11000元/).waitFor();
  await captureEvidence(page.locator('dialog.lesson'),'课程演示定稿推演');
  await button(page,'退出讲解').click();
  await selectIdentity(page,'student');
  await metrics.getByText('已提交').click();
  await button(page,'查看作业反馈').click();
  const feedback=page.locator('.teach-feedback');
  await feedback.getByRole('button',{name:/只看差异/}).click();
  await feedback.getByRole('rowheader',{name:'标签差异'}).waitFor();
  await feedback.getByRole('rowheader',{name:'漏标'}).waitFor();
  await captureEvidence(feedback,'课程演示作业反馈');

  await selectIdentity(page,'lead');
  await metrics.getByText('其中待裁定').click();
  await button(page,'裁定标注').click();
  await button(page,'两稿细查').click();
  const comparison=page.getByRole('table',{name:'独立提交对照'});
  await page.getByRole('checkbox',{name:'只看差异'}).check();
  assert.ok(await comparison.locator('tbody tr').count()>1);
  assert.equal(await comparison.locator('tbody tr[data-kind=same]').count(),0);
  assert.ok(await button(page,'下一处差异').isEnabled());
  const review=page.locator('.rv-review');
  await review.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await captureEvidence(review,'课程演示裁定分歧');

  await button(page,'返回案件列表').click();
  await button(page,'工作概览').click();
  await metrics.getByText('已定稿').click();
  await button(page,'查看定稿').click();
  const exportButton=button(page,'下载定稿成果包');
  await exportButton.waitFor();
  assert.ok(await exportButton.isEnabled());
  await page.getByRole('heading',{name:/余某、徐某/}).waitFor();
  await captureEvidence(page.locator('section').filter({has:exportButton}),'课程演示定稿与导出');

  await button(page,'返回案件列表').click();
  await button(page,'一致性与分歧').click();
  await page.locator('.quality-case summary').click();
  assert.deepEqual(await page.locator('.quality-metric-score strong').allTextContents(),['96.0%','100.0%','94.7%']);
  await captureEvidence(page.locator('.quality-report'),'课程演示一致性分析');
  // An administrator's remembered home resolves from #overview to #users.
  await selectIdentity(page,'admin');
  await page.waitForURL('**/#users');
  await button(page,'演示管理员').click();
  await button(page.getByRole('dialog'),'退出登录').click();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await button(page.locator('.lt-hero'),'登录').click();
  await button(card,'填入演示账号').click();
  await button(card,'登录').click();
  await page.waitForURL('**/#users');
  const welcome=page.locator('.login-welcome');
  await welcome.waitFor();
  assert.equal(await welcome.textContent(),'欢迎回来，admin','恢复管理员首页时仍应显示用户名');
  await welcome.waitFor({state:'detached'});
  assert.equal(await currentIdentity(page),'admin');
  console.log('PASS  课程演示登录、非空概览、作业反馈、裁定分歧、定稿导出入口与一致性分析');
});

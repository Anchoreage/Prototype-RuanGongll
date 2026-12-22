import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {button,captureEvidence,checkEntry,closeLogin,entrySizes,field,root,runBrowserCheck,selectTheme,themes} from './session.mjs';

await runBrowserCheck(async({data,pageFor})=>{
  execFileSync(process.execPath,['tools/demo-data.mjs'],{cwd:root,env:{...process.env,CASE_DATA_DIR:data}});
  const page=await pageFor(null,'overview');
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const [key,name] of themes){
    await selectTheme(page,key,name);
    for(const [width,height] of entrySizes){
      await page.setViewportSize({width,height});
      await checkEntry(page,'demo');
      await closeLogin(page);
    }
  }
  await page.setViewportSize({width:1280,height:720});
  await selectTheme(page,'legaltech','现代法科');
  await checkEntry(page,'demo');
  await captureEvidence(page,'课程演示登录');
  const card=page.locator('.case-auth');
  const username=field(card,'用户名'),password=field(card,'密码');
  const requests=[];
  const trackLogin=r=>{if(r.url().endsWith('/api/login'))requests.push(r.method());};
  page.on('request',trackLogin);
  await button(card,'登录演示账号').click();
  assert.equal(await username.inputValue(),'admin');
  assert.equal(await password.inputValue(),'123456');
  assert.equal(await password.getAttribute('type'),'password');
  await username.fill('试填账号');
  await password.fill('可编辑密码');
  assert.deepEqual(requests,[],'演示按钮只应填充可编辑的凭据');
  await button(card,'登录演示账号').click();
  assert.deepEqual(requests,[],'再次填入演示账号也不能自动登录');
  await button(card,'登录').click();

  const metrics=page.locator('.overview-numbers');
  await metrics.waitFor();
  page.off('request',trackLogin);
  assert.deepEqual(requests,['POST'],'点击登录才应提交一次登录请求');
  const picker=field(page,'切换身份');
  assert.equal(await picker.inputValue(),'student');
  assert.deepEqual(await metrics.locator('strong').allTextContents(),['1','1','1','2']);
  assert.equal(await page.locator('[data-open-case]').count(),0);
  await picker.selectOption('researcher');
  await button(page,'我的案件').waitFor();
  await page.locator('[data-open-case]').first().waitFor();
  assert.deepEqual(await metrics.locator('strong').allTextContents(),['3','1','4','1']);
  assert.equal(await page.locator('[data-open-case]').count(),3);
  await captureEvidence(page.locator('body'),'课程演示工作概览');

  await picker.selectOption('teacher');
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
  await picker.selectOption('student');
  await button(page,'查看反馈').click();
  const feedback=page.locator('.teach-feedback');
  await feedback.getByRole('button',{name:/只看差异/}).click();
  await feedback.getByRole('rowheader',{name:'标签差异'}).waitFor();
  await feedback.getByRole('rowheader',{name:'漏标'}).waitFor();
  await captureEvidence(feedback,'课程演示作业反馈');

  await picker.selectOption('lead');
  await metrics.getByText('其中待裁定').click();
  await button(page,'裁定标注').click();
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
  console.log('PASS  课程演示登录、非空概览、作业反馈、裁定分歧、定稿导出入口与一致性分析');
});

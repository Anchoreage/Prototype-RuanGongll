import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {button,captureEvidence,checkEntry,closeLogin,entrySizes,root,runBrowserCheck,selectTheme,themes} from './session.mjs';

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
  await button(page,'登录演示账号').click();

  const metrics=page.locator('.overview-numbers');
  await metrics.waitFor();
  assert.deepEqual(await metrics.locator('strong').allTextContents(),['3','1','1','1']);
  assert.equal(await page.locator('[data-open-case]').count(),3);
  await captureEvidence(page.locator('body'),'课程演示工作概览');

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
  await button(page,'查看反馈').click();
  const feedback=page.locator('.teach-feedback');
  await feedback.getByRole('button',{name:/只看差异/}).click();
  await feedback.getByRole('rowheader',{name:'标签差异'}).waitFor();
  await feedback.getByRole('rowheader',{name:'漏标'}).waitFor();
  await captureEvidence(feedback,'课程演示作业反馈');

  await button(page,'工作概览').click();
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

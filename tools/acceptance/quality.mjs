import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {button,field,runBrowserCheck,captureEvidence,finalizeExample} from './session.mjs';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const teacher=await account('质量教师'), annotators=[await account('质检甲'),await account('质检乙')];
  await finalizeExample({api,teacher,annotators,example});
  const p=await pageFor(teacher,'cases');
  await button(p,'一致性与分歧').click();
  await p.locator('.quality-case').first().waitFor();
  await field(p,'分歧类型').selectOption('relations');
  await p.getByText('没有符合筛选条件的案件。').waitFor();
  await button(p,'清空筛选').click();
  await p.locator('.quality-case summary').click();
  await captureEvidence(p.locator('.quality-report'),'跨案质控');
  const downloading=p.waitForEvent('download');
  await button(p,'导出筛选结果（JSON）').click();
  const data=JSON.parse(await readFile(await (await downloading).path(),'utf8'));
  assert.equal(data.summary.pairs,1);
  assert.equal(data.summary.metrics.relations.matched,10);
  const student=await pageFor(annotators[0],'cases');
  await button(student,'一致性与分歧').click();
  await student.locator('.quality-case').first().waitFor();
  assert.equal(await button(student,'标注员之间').count(),0);
  console.log('PASS  质控统计可筛选、导出，标注员只见个人对照');
});

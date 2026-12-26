import assert from 'node:assert/strict';
import {button,field,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot} from './support/layout.mjs';

await runBrowserCheck(async({account,pageFor})=>{
  const p=await pageFor(await account('练习概览'),'overview',{viewport:{width:1280,height:720}});
  await p.locator('main:not([inert]) .account-overview').waitFor();
  const numbers=p.locator('.overview-numbers strong');
  assert.deepEqual(await numbers.allTextContents(),['0','0','0','0']);
  await screenshot(p,'尚无作业');
  await button(p,'开始练习').click();
  const titles=['欠款案第一遍','欠款案第二遍'];
  for(const name of titles){
    await button(p,'练习选项').click();
    await button(p,'开始新的独立练习').click();
    await field(p,'练习名称（选填）').fill(name);
    await button(p,'确认开始').click();
    await p.getByRole('dialog').waitFor({state:'hidden'});
  }
  await button(p,'工作概览').click();
  await button(p,'继续标注').waitFor();
  await screenshot(p,'同案两份练习');
  const local=p.getByRole('region',{name:'自主练习'});
  assert.ok(await local.isVisible(),'自主练习与教师作业分区展示');
  await p.getByRole('heading',{name:'教师发布的作业'}).waitFor();
  assert.deepEqual(await numbers.allTextContents(),['0','0','0','0']);
  assert.match(await local.innerText(),/欠款案第二遍/);
  assert.match(await local.innerText(),/劳务合同纠纷/);
  assert.ok(await local.locator('time').getAttribute('datetime'));
  for(const width of [390,320]){
    await p.setViewportSize({width,height:800});
    await checkLayout(p,'自主练习概览 '+width);
    await screenshot(p,'练习概览-'+width);
  }
  await button(local,'练习记录').click();
  const rows=p.locator('.practice-records li');
  assert.equal(await rows.count(),2);
  await button(rows.filter({hasText:titles[0]}),'继续练习').click();
  await p.waitForURL('**/#work');
  await p.reload();
  await button(p,'练习选项').click();
  const title=p.locator('.aw-record');
  await title.getByText(titles[0],{exact:true}).waitFor();
  assert.match(await title.innerText(),/劳务合同纠纷/);
  assert.ok(await title.locator('time').getAttribute('datetime'));
  await button(p,'练习选项').click();
  for(const width of [320,390,1280]){
    await p.setViewportSize({width,height:width===1280?720:844});
    await checkLayout(p,'当前练习 '+width);
    await screenshot(p,'当前练习-'+width);
  }
  console.log('PASS  作业统计和自主练习分区、同案多份记录按名称续做、编辑页和概览显示最近保存时间');
});

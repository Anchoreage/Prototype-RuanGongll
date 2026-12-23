import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {button,field,runBrowserCheck,captureEvidence} from './session.mjs';

await runBrowserCheck(async({account,pageFor})=>{
  const user=await account('练习甲');
  const p=await pageFor(user,'review');
  const exportButton=button(p,'导出裁定记录与历史');
  assert.match(await p.title(),/论证/);
  assert.equal(await field(p,'裁定人').inputValue(),'练习甲（本机练习）');
  assert.ok(await exportButton.isDisabled());
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await field(p,'裁定人').fill('自定署名');
  assert.equal(await field(p,'裁定人').inputValue(),'自定署名');
  await button(p,'保存裁定草稿').click();
  await p.locator('.page-notice').waitFor();
  assert.match(await p.evaluate(()=>localStorage.getItem('argument-review-v2')),/自定署名/);
  await p.reload();
  assert.equal(await field(p,'裁定人').inputValue(),'自定署名');
  for(const i of [0,1]){
    await p.locator('.review-index button').nth(i).click();
    await button(p,'采用版本 A').click();
    await field(p,'裁定理由').fill('核对方向及来源');
    await button(p,'确认裁定并定稿').click();
    assert.ok((await p.locator('#review-progress').innerText()).includes((i+1)+'/2'));
    assert.equal(await exportButton.isDisabled(),i===0);
  }
  await button(p,'申请修改').click();
  assert.equal(await field(p,'修改人').inputValue(),'练习甲（本机练习）');
  await p.getByText(/仅导出定稿历史/).waitFor();
  const download=p.waitForEvent('download');
  await exportButton.click();
  const json=JSON.parse(await readFile(await (await download).path(),'utf8'));
  assert.equal(json.schemaVersion,2);
  assert.ok(Object.values(json.decisions).every(d=>d.versions.length===1 && !('draft' in d)));
  assert.ok(Object.values(json.decisions).some(d=>d.versions[0].actor==='自定署名'));
  await captureEvidence(p.locator('body'),'review-practice');
  console.log('PASS  本机练习署名、续写、定稿数量和仅导出锁定历史');
});

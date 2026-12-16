import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,field,runBrowserCheck} from './session.mjs';

// Select the actual DOM text. Saved highlights split the next selection
// across text nodes, so translate the case offsets each time.
async function markFact(p,span) {
  const content=p.locator('.workbench .case-content');
  const sentence=example.text.slice(span.start,span.end);
  const selected=await content.evaluate((el,{start,end})=>{
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    const range=document.createRange();
    let offset=0;
    for (let node=walker.nextNode();node;node=walker.nextNode()) {
      const next=offset+node.length;
      if (offset<=start && start<next) range.setStart(node,start-offset);
      if (offset<end && end<=next) {range.setEnd(node,end-offset);break;}
      offset=next;
    }
    const selection=window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return selection.toString();
  },span);
  assert.equal(selected,sentence);
  await content.dispatchEvent('mouseup');
  await content.locator('mark[data-selection-preview]').waitFor();
  assert.equal(await p.locator('.assistant-panel .selected-text').textContent(),sentence);
  await p.locator('.assistant-panel .radio-option').filter({hasText:'(SF)'}).getByRole('radio').check();
  await button(p,'保存要素').click();
  await p.locator('.proposition-list').getByText(sentence,{exact:true}).waitFor();
}

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('学习练习验收'),'cases');
  await p.getByRole('heading',{name:'案件管理'}).waitFor();
  await button(p,'独立练习').click();
  await p.getByRole('heading',{name:'先认识命题，再理解关系'}).waitFor();
  const start=button(p,'开始试标');
  assert.ok(await start.isDisabled());
  await p.getByRole('checkbox',{name:/我已阅读并理解当前指南/}).check();
  await start.click();

  const formal=button(p,'完成试标，开始正式标注');
  assert.ok(await formal.isDisabled());
  await markFact(p,example.props[4]);
  await formal.click();
  await p.getByText(/已保留试标：1 个命题、0 个关系/).waitFor();
  assert.equal(await p.locator('.proposition-list .prop-main').count(),0);
  const revise=button(p,'进入复核修订');
  assert.ok(await revise.isDisabled());
  await markFact(p,example.props[6]);
  await markFact(p,example.props[7]);
  await revise.click();

  const checks=p.locator('.review-checks').getByRole('checkbox');
  const submit=button(p,'提交练习');
  async function confirmReview() {
    await submit.waitFor();
    assert.equal(await checks.count(),3);
    assert.equal(await p.locator('.review-checks input:checked').count(),0);
    for (let i=0;i<3;i++) {
      assert.ok(await submit.isDisabled());
      await checks.nth(i).check();
    }
    assert.ok(await submit.isEnabled());
  }
  await confirmReview();

  // A semantic edit invalidates all three checks, even when both labels
  // stay unchanged. The two selected sentences form S(p7, p8) in the key.
  assert.equal(await button(p,'命题标注').getAttribute('aria-pressed'),'true');
  await button(p,'关系构建').click();
  assert.equal(await button(p,'命题标注').getAttribute('aria-pressed'),'false');
  assert.equal(await button(p,'关系构建').getAttribute('aria-pressed'),'true');
  const assistant=p.locator('.assistant-panel');
  await field(assistant,'关系类型').selectOption('S');
  await assistant.getByRole('radio',{name:/^p1 ·/}).check();
  await field(assistant,'终点').selectOption({index:1});
  await button(assistant,'建立关系').click();
  const formula=p.locator('.graph-panel .relation-list').getByText('S(p1, p2)',{exact:true});
  await formula.waitFor();
  assert.ok(await submit.isDisabled());
  assert.equal(await p.locator('.review-checks input:checked').count(),0);
  await button(p,'保存标注草稿').click();
  await p.reload();
  await p.getByText(/已恢复上次保存的练习，当前为“复核修订”/).waitFor();
  await formula.waitFor();
  await confirmReview();
  await submit.click();
  await button(p.getByRole('dialog'),'确认提交').click();

  const summary=p.locator('.feedback-summary');
  await summary.waitFor();
  assert.deepEqual((await summary.locator('strong').allTextContents()).slice(0,2).map(t=>t.replace(/\s/g,'')),['2/13','1/10']);
  assert.equal(await p.locator('.feedback-table tbody .result-ok').count(),2);
  assert.equal(await p.locator('.relation-feedback .result-ok').count(),1);
  assert.match(await p.locator('.relation-feedback .result-ok').locator('..').textContent(),/S\(p7, p8\)/);
  await captureEvidence(summary,'个人学习反馈');
  await button(p,'回看原始标注').click();
  await p.getByRole('heading',{name:'复核完成 · 已提交'}).waitFor();
  assert.ok(await button(p,'保存要素').isDisabled());
  assert.ok(await button(p,'删除关系 r1').isDisabled());
  const pending=p.waitForEvent('download');
  await button(p,'导出标注').click();
  const download=await pending;
  const result=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.ok(result.submitted && result.trainingConfirmedAt && result.reviewConfirmedAt);
  assert.deepEqual(result.trialResult.props.map(x=>x.start),[example.props[4].start]);
  assert.deepEqual(result.props.map(x=>x.start),[example.props[6].start,example.props[7].start]);
  assert.equal(result.rels.length,1);
  console.log('PASS  学习工作台指南确认、独立试标、正式选区、关系修改重置复核、草稿恢复、提交反馈与锁定');
});

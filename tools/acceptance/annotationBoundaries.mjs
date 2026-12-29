import assert from 'node:assert/strict';
import {glyph,practiceEditor} from './support/practice.mjs';
import {button,captureEvidence,caseAction,promoteLead,runBrowserCheck} from './session.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const teacher=await account('边界裁定者'),student=await account('独立切割员');
  await promoteLead(api,teacher);
  const text='甲已付款。乙已收款。';
  const {case:c}=await api('/cases',teacher,{title:'检查切割边界',type:'普通裁判文书',text,
    annotatorIds:[student.id],reviewerId:teacher.id});
  const open=actor=>pageFor(actor,'cases/'+c.id);
  const a=await open(student);
  const {studio,marks,prose,choose}=practiceEditor(a);
  const texts=()=>marks.allTextContents();
  const cut=async (start,end)=>{
    for(const offset of [start,end])await a.mouse.click(...await glyph(prose,offset));
  };
  await prose.waitFor();
  await a.locator('.login-welcome').waitFor({state:'hidden'});
  assert.equal(await studio.locator('[data-mode=label],[data-mode=graph]').count(),0);
  await cut(0,3);await cut(5,8);
  assert.deepEqual(await texts(),['甲已付款。','乙已收款。']);
  await choose('adjust');
  const boundary=marks.first().locator('[data-edge=end]');
  await boundary.dblclick();
  await a.keyboard.press('ArrowLeft');
  assert.deepEqual(await texts(),['甲已付款','。乙已收款。']);
  await button(studio,'撤销').click();
  await choose('cut');await cut(0,1);
  assert.deepEqual(await texts(),['甲已','付款。','乙已收款。']);
  await button(studio,'撤销').click();
  await choose('adjust');await boundary.click();
  await a.keyboard.press('ArrowLeft');
  assert.deepEqual(await texts(),['甲已付款','乙已收款。']);
  await button(studio,'提交独立切割').click();
  const dialog=a.getByRole('dialog',{name:'确认提交独立切割'});
  await dialog.getByText(/1 处非空白原文未切割/).waitFor();
  await button(dialog,'确认提交').click();
  await a.getByRole('heading',{name:'等待边界裁定'}).waitFor();
  assert.equal(await studio.count(),0);

  const r=await open(teacher);
  const review=practiceEditor(r);
  const option=async name=>{
    await button(review.studio,'边界选项').click();
    await button(review.studio,name).click();
  };
  await button(r,'采用标注员 A 的切割').click();
  assert.deepEqual(await review.marks.allTextContents(),['甲已付款','乙已收款。']);
  assert.equal(await review.studio.locator('[data-mode=label],[data-mode=graph]').count(),0);
  const confirm=button(r,'确认统一边界');
  assert.ok(await confirm.isDisabled());
  await option('定位未切原文');
  await r.waitForFunction(()=>CSS.highlights.has('reading-gap'));
  assert.equal(await r.evaluate(()=>[...CSS.highlights.get('reading-gap')][0].toString()),'。');
  await captureEvidence(review.studio,'句号遗漏提示');
  await option('并入前段');
  assert.deepEqual(await review.marks.allTextContents(),['甲已付款。','乙已收款。']);
  assert.ok(await confirm.isEnabled());
  const unified=r.waitForResponse(res=>res.url().endsWith('/cases/'+c.id+'/unify') && res.ok());
  await caseAction(r,'确认统一边界');
  const response=await unified;
  assert.deepEqual(response.request().postDataJSON().spans,[{start:0,end:5},{start:5,end:10}]);
  assert.equal((await response.json()).case.stage,'elements');
  console.log('PASS  切割边界单独与联动调整、拆分与撤销、审查定位漏切标点并补齐');
});

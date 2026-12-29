import {glyph,practiceEditor} from './support/practice.mjs';
import assert from 'node:assert/strict';
import {button,captureEvidence,field,promoteLead,runBrowserCheck} from './session.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const owner=await account('原文核对员'),a=await account('原文标注甲'),b=await account('原文标注乙');
  await promoteLead(api,owner);
  const text='甲方已签字。乙方同意。',revised='双方订立合同。\n'+text;
  const {case:c}=await api('/cases',owner,{title:'原文修订验收',text,type:'普通裁判文书',
    annotatorIds:[a.id,b.id],reviewerId:owner.id});
  const path='/cases/'+c.id;
  const author=await pageFor(a,'cases');
  await author.locator('[data-open-case="'+c.id+'"]').click();
  const {studio,prose,marks}=practiceEditor(author);
  const options=button(studio,'案件选项');
  async function option(name){
    await options.click();
    await button(studio,name).click();
  }
  await prose.waitFor();
  for(const i of [0,4])await author.mouse.click(...await glyph(prose,i));
  const local=marks.filter({hasText:text.slice(0,6)});
  await local.waitFor();
  const feedback=author.getByRole('dialog',{name:'反馈原文范围'});
  await option('反馈原文范围');
  const source=field(feedback,'选取原文范围');
  await source.focus();
  await source.press('Shift+ArrowRight');
  await source.press('Shift+ArrowRight');
  await feedback.locator('mark').filter({hasText:'甲方'}).waitFor();
  await field(feedback,'问题说明').fill('请核实甲方的称谓。');
  await button(feedback,'提交原文反馈').click();
  await feedback.waitFor({state:'hidden'});
  await local.waitFor();
  assert.deepEqual((await api(path,a)).case.cuts,{});
  assert.deepEqual((await api(path,b)).case.sourceReports,[]);

  const lead=await pageFor(owner,'manage');
  await lead.locator('[data-open-case="'+c.id+'"]').filter({hasText:'核对原文'}).click();
  const review=lead.getByRole('dialog',{name:'核对原文'});
  async function openReport(){
    await button(lead,'核对原文（1）').click();
    await button(review,'核对并处理').click();
    await field(review,'处理方式').waitFor();
  }
  await openReport();
  assert.equal(await review.locator('mark').innerText(),'甲方');
  await field(review,'核对依据与结论').fill('与原文称谓一致。');
  await button(review,'记录结论').click();
  await lead.getByText('核对结论已记录。',{exact:true}).waitFor();
  assert.equal((await api(path,a)).case.sourceReports[0].resolution.decision,'dismiss');

  await author.setViewportSize({width:390,height:844});
  await option('反馈原文范围');
  await field(feedback,'问题位置').selectOption('start');
  await field(feedback,'问题说明').fill('文首漏掉订立合同的事实。');
  assert.equal(await feedback.locator('span').filter({hasText:'文首遗漏'}).count(),0);
  assert.ok(await feedback.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await captureEvidence(feedback,'原文反馈-窄屏');
  await button(feedback,'提交原文反馈').click();
  await feedback.waitFor({state:'hidden'});
  await button(lead,'刷新案件').click();
  await openReport();
  await review.getByText('重新打开源文书核对',{exact:true}).click();
  await field(review,'选择核对文书').setInputFiles({name:'核对文书.txt',mimeType:'text/plain',buffer:Buffer.from(revised)});
  assert.equal(await field(review,'核对文书.txt').inputValue(),revised);
  await field(review,'处理方式').selectOption('revise');
  await review.getByRole('heading',{name:'原案 · 独立切割',exact:true}).waitFor();
  await review.getByRole('heading',{name:'修正版 v2 · 正式标注',exact:true}).waitFor();
  assert.equal(await field(review,'修正后原文').inputValue(),text);
  await field(review,'修正后原文').fill(revised);
  await field(review,'核对依据与结论').fill('核对文书第 2 页后补齐文首。');
  const consent='已核对来源和修订影响，确认另建案件重新标注';
  const confirm=field(review,consent);
  const revise=button(review,'创建修正版');
  assert.ok(await revise.isDisabled());
  await confirm.check();
  // Another author saves before confirmation. Refresh must keep the local
  // correction, show the latest assignment and require a new confirmation.
  await api(path+'/cuts',b,{revision:c.revision,spans:[{start:6,end:text.length}]});
  await revise.click();
  await button(review,'保留输入并刷新核对信息').click();
  // The error disappears as soon as refresh starts. Wait for its response
  // to clear the old consent before checking the box a second time.
  await review.getByRole('checkbox',{name:consent,checked:false,disabled:false}).waitFor();
  assert.equal(await field(review,'修正后原文').inputValue(),revised);
  assert.ok(await revise.isDisabled());
  await confirm.check();
  assert.ok(await revise.isEnabled());
  await captureEvidence(review,'原文修订-影响确认');
  await revise.click();
  await lead.getByRole('link',{name:'打开修正版 v2'}).waitFor();

  await author.setViewportSize({width:1365,height:920});
  await option('保存切割草稿');
  await author.getByRole('alert').filter({hasText:'草稿版本冲突'}).waitFor();
  await button(author,'下载本地副本').waitFor();
  await button(author,'载入服务器版本').click();
  await author.getByRole('heading',{name:'原案留档 · 独立切割'}).waitFor();
  assert.equal(await studio.count(),0);
  await author.getByRole('link',{name:'打开修正版 v2'}).click();
  assert.equal(await prose.textContent(),revised);
  assert.equal(await marks.count(),0);
  assert.ok(await button(author,'提交独立切割').isDisabled());
  const archived=(await api(path,b)).case;
  assert.deepEqual(archived.cuts[b.id].spans,[{start:6,end:text.length}]);
  assert.equal(archived.text,text);
  const child=(await api('/cases/'+archived.supersededBy,b)).case;
  assert.deepEqual(child.sourceOrigin,{caseId:c.id,version:1});
  assert.deepEqual(child.cuts,{});
  assert.equal((await api('/cases',owner)).cases.length,2);
  await options.click();
  await author.getByRole('link',{name:'查看上一版 v1'}).click();
  await author.getByRole('link',{name:'打开修正版 v2'}).waitFor();
  const replacement=await account('原文替补');
  await api('/cases/'+child.id+'/members',owner,{revision:child.revision,annotatorIds:[b.id,replacement.id],reason:'修正版换人'});
  await button(author,'刷新案件').click();
  await author.getByText('原案只读 · 修正版 v2',{exact:true}).waitFor();
  assert.equal(await author.getByRole('link',{name:'打开修正版 v2'}).count(),0);
  const added=await pageFor(replacement,'cases');
  await added.locator('[data-open-case="'+child.id+'"]').click();
  await button(practiceEditor(added).studio,'案件选项').click();
  await added.getByText('原文 v2 · 上一版 v1',{exact:true}).waitFor();
  assert.equal(await added.getByRole('link',{name:'查看上一版 v1'}).count(),0);
  console.log('PASS  原文反馈、核对源文件、并发确认、只读归档、关联重标及换人后的版本入口');
});

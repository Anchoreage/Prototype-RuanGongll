import assert from 'node:assert/strict';
import {runBrowserCheck,caseAction,button,field,captureEvidence,promoteLead} from './session.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const owner=await account('队列创建者'),a=await account('队列甲'),b=await account('队列乙'),r=await account('队列复核');
  await promoteLead(api,owner);
  const creator=await pageFor(owner,'manage');
  for(const name of ['刷新列表','一致性与分歧','管理案件指南']){
    assert.ok(await button(creator,name).evaluate(el=>getComputedStyle(el).borderStyle==='solid'),
      name+' 应与案件管理底栏其他操作保持一致');
  }
  await button(creator,'批量导入与分派').click();
  const files=['普通首案','普通次案','参考甲案'].map((title,i)=>({
    name:title+'.txt',mimeType:'text/plain',
    buffer:Buffer.from((i===2?'【裁判要旨】\n双方合意。\n【裁判理由】\n':'本院认为，')+'双方已签字。')
  }));
  await field(creator,'选择多份文书').setInputFiles(files);
  await button(creator,'下一步，分派人员').click();
  await field(creator,'按案例类型分派').check();
  for (const [name,id] of [['普通裁判文书标注员 A',a.id],['普通裁判文书标注员 B',b.id],['普通裁判文书裁定者',owner.id]]) {
    await field(creator,name).selectOption(id);
  }
  await button(creator.getByRole('group',{name:'普通裁判文书 · 2 份'}),'添加裁定候选').click();
  await field(creator,'普通裁判文书裁定候选 2').selectOption(r.id);
  await field(creator,'参考案例标注模式').selectOption('one');
  await field(creator,'参考案例标注员 A').selectOption(a.id);
  await field(creator,'参考案例裁定者').selectOption('later');
  await button(creator,'下一步，核对分派').click();
  await button(creator,'分派全部 3 份文书').click();
  await creator.getByText('已分派 3 份文书。').waitFor();
  const list=async user=>(await api('/cases',user)).cases;
  assert.equal((await list(owner)).find(c=>c.type==='参考案例').todo,'补派裁定者');
  assert.equal((await list(b)).length,2);
  assert.equal((await list(r)).length,2);
  assert.ok((await list(r)).every(c=>!c.todo && c.reviewerIds.includes(r.id)));
  assert.ok((await list(a)).every(c=>c.todo==='独立切割' && !c.cuts && !c.text));
  const p=await pageFor(a,'cases');
  await field(p,'按案例类型筛选').selectOption('普通裁判文书');
  await field(p,'仅看我的待办').check();
  await p.getByText('待办 2 件').waitFor();
  await captureEvidence(p.locator('.case-box'),'案件待办队列');
  for (const title of ['普通首案','普通次案']) {
    await button(p,'下一条').click();
    await p.getByRole('heading',{name:title,exact:true}).waitFor();
    await button(p,'案件选项').click();
    await button(p,'按标点预分句').click();
    assert.equal(await p.locator('.aw-prose mark').count(),1);
    await caseAction(p,'提交独立切割');
    await p.getByText('独立切割已提交。',{exact:true}).waitFor();
  }
  await button(p,'下一条').click();
  await p.getByText('当前筛选范围暂无其他待办。').waitFor();
  await field(p,'按案例类型筛选').selectOption('');
  await p.getByText('待办 1 件').waitFor();
  await button(p,'下一条').click();
  await p.getByRole('heading',{name:'参考甲案'}).waitFor();
  const first=(await list(b)).find(c=>c.title==='普通首案');
  await api('/cases/'+first.id+'/cuts',b,{revision:first.revision,spans:[{start:0,end:'双方已签字。'.length}],submit:true});
  assert.equal((await list(r)).find(c=>c.id===first.id).todo,'边界裁定');
  // The lead also annotates one case, reviews two others, and only manages the fourth.
  await api('/cases',owner,{title:'亲自标注',type:'普通裁判文书',text:'已付款。',annotatorIds:[owner.id],reviewerId:r.id});
  await button(creator,'刷新列表').click();
  await creator.getByRole('row').filter({hasText:'亲自标注'}).waitFor();
  assert.equal(await creator.locator('[data-open-case]').count(),4);
  const nav=creator.getByRole('navigation',{name:'主导航'});
  await button(nav,'案件工作台').click();
  await button(creator,'我参与的').click();
  await button(creator,'我标注的').click();
  assert.deepEqual(await creator.locator('.table-title').allTextContents(),['亲自标注']);
  await button(creator,'我裁定的').click();
  assert.equal(await creator.locator('[data-open-case]').count(),2);
  await button(creator,'全部').click();
  assert.equal(await creator.locator('[data-open-case]').count(),3);
  await button(nav,'工作概览').click();
  await creator.locator('.overview-numbers').getByText('其中待裁定').click();
  assert.equal(await button(creator,'我裁定的').getAttribute('aria-pressed'),'true');
  assert.ok(await field(creator,'仅看我的待办').isChecked());
  assert.deepEqual(await creator.locator('.table-title').allTextContents(),['普通首案']);
  await field(creator,'仅看我的待办').uncheck();
  assert.equal(new URL(creator.url()).hash,'#cases');
  assert.equal(await creator.locator('[data-open-case]').count(),2);
  console.log('PASS  按类型分派、多名候选和暂缓裁定、队列筛选、同一负责人跨案标注与裁定、待裁定捷径');
});

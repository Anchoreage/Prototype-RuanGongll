import {assignLabel,propMark} from './support/labels.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {strFromU8,unzipSync} from 'fflate';
import {runBrowserCheck,button,field,captureEvidence,promoteLead} from './session.mjs';
import {validateCaseReference} from '../../src/caseReference.js';
import {DEFAULT_GUIDE} from '../../src/data.js';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const t=await account('规则维护者'),a=await account('规则标注者');
  await promoteLead(api,t);
  const p=await pageFor(t,'manage');
  await button(p,'管理案件指南').click();
  await field(p,'新版本号').fill('v2.0');
  const guideURL=p.url();
  const warning=p.waitForEvent('dialog').then(async d=>{await d.dismiss();return d.message();});
  await button(p,'返回案件列表').click();
  assert.match(await warning,/未保存/);
  assert.equal(p.url(),guideURL);
  assert.equal(await field(p,'新版本号').inputValue(),'v2.0');

  const editor=p.locator('.teaching-editor');
  const error=editor.getByRole('alert');
  for(const [code,name,parent] of [['FACT','履约事实','SF'],['PAID','已付款','FACT'],['E','证据支持','S']]){
    if(code==='E')await field(p,'扩展类别').selectOption('relation');
    await field(p,'继承规则').selectOption(parent);
    if(code==='PAID'){
      await field(p,'新增代码').fill('FACT');await field(p,'新增名称').fill('重复标签');
      await button(p,'加入新版本').click();
      await error.filter({hasText:'代码重复'}).waitFor();
      await p.waitForFunction(()=>{
        const alert=document.activeElement;
        const rect=alert.getBoundingClientRect();
        return alert.getAttribute('role')==='alert' && rect.top>=0 && rect.bottom<=innerHeight;
      });
    }
    await field(p,'新增代码').fill(code);await field(p,'新增名称').fill(name);
    await button(p,'加入新版本').click();
    await p.getByText('已加入 '+code+' · '+name+'。发布后可用于新任务。',{exact:true}).waitFor();
    assert.equal(await error.count(),0);
    if(code==='PAID'){
      const group=editor.locator('.guide-group').filter({hasText:'二级与三级标签'});
      const summary=group.locator(':scope > summary');
      await summary.click();
      await summary.getByText('收起编辑').waitFor();
      const fact=group.locator('details').filter({hasText:'从新版本移除 FACT'});
      await fact.locator('summary').click();
      const parentOptions=await fact.getByRole('combobox').evaluate(el=>Array.from(el.options,o=>o.value));
      assert.deepEqual(parentOptions,DEFAULT_GUIDE.tags.map(t=>t.code),'已有下级的标签只能挂在一级标签下');
      assert.equal(await field(p,'继承规则').locator('option[value="PAID"]').count(),0);
      await button(fact,'从新版本移除 FACT').click();
      await error.filter({hasText:'请先调整此标签的下级标签'}).waitFor();
      await summary.click();
      await summary.getByText('展开编辑').waitFor();
    }
  }
  await captureEvidence(editor,'自定义指南');
  await button(p,'发布新版本').click();
  await p.getByText(/已发布 v2.0/).waitFor();
  await button(p,'返回案件列表').click();await button(p,'创建案件').click();
  await field(p,'案件名称').fill('版本冻结验证');await field(p,'裁判理由').fill('甲已付款。债务已清偿。');
  async function create(version){
    await button(p,'下一步，分派人员').click();
    await field(p,'指南版本').selectOption(version);
    await field(p,'标注模式').selectOption('one');
    await field(p,'标注员 A').selectOption(a.id);await field(p,'裁定者').selectOption(t.id);
    await button(p,'下一步，核对分派').click();
    const created=p.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/api/cases'));
    await button(p,'创建并分配').click();
    const response=await created;
    assert.ok(response.ok());
    return response;
  }
  const item=(await (await create('v2.0')).json()).case;
  assert.equal(item.guide.version,'v2.0');
  const path='/cases/'+item.id;
  const g=item.guide;
  await api('/guides',t,{...g,basedOn:g.version,version:'v2.1',subtypes:g.subtypes.filter(x=>x.code!=='PAID')});
  assert.deepEqual((await api(path,t)).case.guide,g);
  let revision=item.revision;
  async function act(actor,action,body){
    const updated=(await api(path+'/'+action,actor,{...body,revision})).case;
    revision=updated.revision;
  }
  const spans=[{start:0,end:5},{start:5,end:item.text.length}];
  await act(a,'cuts',{spans,submit:true});await act(t,'unify',{spans});
  const q=await pageFor(a,'cases');await q.locator('[data-open-case]').click();
  await assignLabel(q,1,'PAID');await assignLabel(q,2,'SM');
  await button(q,'提交要素标注').click();
  await propMark(q,1).waitFor({state:'detached'});
  revision=(await api(path,t)).case.revision;
  await act(t,'approve-elements',{});
  await button(q,'刷新案件').click();
  await field(q,'图上关系类型').selectOption('E');
  await button(q,'图节点 p1').click();await button(q,'图节点 p2').click();
  await button(q,'确认建立图上关系').click();
  await q.locator('.case-list code').filter({hasText:'E(p1, p2)'}).waitFor();
  await button(q,'提交独立标注').click();await q.getByText(/独立标注已提交/).first().waitFor();
  revision=(await api(path,t)).case.revision;
  await act(t,'finalize',{sourceUserId:a.id,reason:'冻结版本检查'});
  const detailURL=p.url();
  await p.reload();
  await button(p,'返回案件列表').waitFor();
  assert.equal(p.url(),detailURL);
  const dl=p.waitForEvent('download');await button(p,'下载定稿成果包').click();
  const zip=unzipSync(await readFile(await(await dl).path()));
  const record=JSON.parse(strFromU8(zip['result.json']));
  assert.equal(validateCaseReference(record),null);
  assert.equal(record.final.guideVersion,'v2.0');
  assert.match(strFromU8(zip['指南/本案标注指南.txt']),/已付款/);
  assert.deepEqual(record.argumentRoles.map(r=>r.role),['前提','结论']);
  const excel=unzipSync(zip['案件标注.xlsx']);
  assert.match(strFromU8(excel['xl/worksheets/sheet2.xml']),/>SF<.*>FACT<.*>PAID</);
  assert.ok(zip['图示/论证-1.png']);
  const legacy=structuredClone(record);
  for(const label of legacy.guide.subtypes)if(label.parent)delete label.base;
  assert.equal(legacy.guide.subtypes.find(x=>x.code==='PAID').parent,'FACT');
  assert.equal(validateCaseReference(legacy),null);
  await button(p,'返回案件列表').click();await button(p,'创建案件').click();
  await field(p,'从文书导入').setInputFiles({name:'旧版定稿.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
  await p.waitForFunction(title=>document.querySelector('[aria-label="案件名称"]')?.value===title,legacy.title);
  const imported=await create('v2.1');
  assert.equal(imported.request().postDataJSON().reference.caseId,legacy.caseId);
  assert.equal((await imported.json()).case.guide.version,'v2.1');
  console.log('PASS  指南未保存保护、错误定位及三级上限，定稿与 Excel 保留旧版，缺少 base 的历史指南可回导');
});

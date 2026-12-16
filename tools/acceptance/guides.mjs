import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {strFromU8,unzipSync} from 'fflate';
import {runBrowserCheck,button,field,captureEvidence} from './session.mjs';
import {validateCaseReference} from '../../src/caseReference.js';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const t=await account('规则维护者'),a=await account('规则标注者');
  const p=await pageFor(t,'cases');
  await button(p,'管理案件指南').click();
  await field(p,'新版本号').fill('v2.0');
  for(const [code,name,parent] of [['FACT','履约事实','SF'],['PAID','已付款','FACT'],['E','证据支持','S']]){
    if(code==='E')await field(p,'扩展类别').selectOption('relation');
    await field(p,'继承规则').selectOption(parent);
    await field(p,'新增代码').fill(code);await field(p,'新增名称').fill(name);
    await button(p,'加入新版本').click();
    await p.getByText('已加入 '+code+' · '+name+'。发布后可用于新任务。',{exact:true}).waitFor();
  }
  await captureEvidence(p.locator('.teaching-editor'),'自定义指南');
  await button(p,'发布新版本').click();
  await p.getByText(/已发布 v2.0/).waitFor();
  await button(p,'返回案件列表').click();await button(p,'创建案件').click();
  await field(p,'案件名称').fill('版本冻结验证');await field(p,'裁判理由').fill('甲已付款。债务已清偿。');
  await button(p,'下一步，分派人员').click();
  await field(p,'指南版本').selectOption('v2.0');
  await field(p,'标注模式').selectOption('one');
  await field(p,'标注员 A').selectOption(a.id);await field(p,'裁定者').selectOption(t.id);
  await button(p,'下一步，核对分派').click();
  const created=p.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/api/cases'));
  await button(p,'创建并分配').click();
  const item=(await (await created).json()).case;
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
  await field(q,'p1 标签').selectOption('PAID');await field(q,'p2 标签').selectOption('SM');
  await button(q,'提交要素标注').click();
  await field(q,'p1 标签').waitFor({state:'detached'});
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
  const imported=(await api('/cases',t,{title:'回导',type:item.type,reference:record,text:item.text,
    annotatorIds:[a.id],reviewerId:t.id,guideVersion:'v2.1'})).case;
  assert.equal(imported.guide.version,'v2.1');
  console.log('PASS  三级标签与扩展关系从发布、建案、独立标注到定稿、Excel、指南和回导，旧版保持冻结');
});

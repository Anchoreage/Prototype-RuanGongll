import assert from 'node:assert/strict';
import {runBrowserCheck,button,field,captureEvidence} from './session.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const reviewer=await account('要素裁定人'), a=await account('要素甲'), b=await account('要素乙');
  const t=await pageFor(reviewer,'cases');
  const first='双方已签字。', second='综上，合同有效。', text=first+'\n'+second;
  const source='课堂案例\r\n本院认为，'+first+'\r\n'+second+'\r\n依照有关规定，判决如下：\r\n一、准许。';
  async function select(p,label,start,end) {
    await field(p,label).evaluate((el,[left,right])=>{
      el.focus();el.setSelectionRange(left,right);
    },[start,end]);
  }
  async function post(p,name,route) {
    const [response]=await Promise.all([
      p.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname==='/api'+route),
      button(p,name).click()
    ]);
    const result=await response.json();
    assert.ok(response.ok(),name+' '+(result.error||response.status()));
    return result.case;
  }
  await button(t,'创建案件').click();
  await field(t,'从文书导入').setInputFiles({name:'要素复核验收.txt',mimeType:'text/plain',buffer:Buffer.from(source)});
  await t.getByText('查看文书全文并调整范围',{exact:true}).click();
  assert.equal(await field(t,'裁判理由').inputValue(),text);
  const original=await field(t,'文书全文').inputValue();
  const from=original.indexOf(second);
  await select(t,'文书全文',from,from+second.length);
  await button(t,'使用所选文字').click();
  assert.equal(await field(t,'裁判理由').inputValue(),second);
  await button(t,'恢复初始范围').click();
  await button(t,'下一步，分派人员').click();
  for(const [name,actor] of [['标注员 A',a],['标注员 B',b],['裁定者',reviewer]]) {
    await field(t,name).selectOption(actor.id);
  }
  await button(t,'下一步，核对分派').click();
  const created=await post(t,'创建并分配','/cases');
  assert.equal(created.text,text);
  assert.ok(!created.original);
  const path='/cases/'+created.id;
  const read=async actor=>(await api(path,actor)).case;
  async function open(p) {
    await p.locator('[data-open-case]').click();
    await p.getByRole('heading',{name:created.title,exact:true}).waitFor();
  }
  async function cut(actor) {
    const p=await pageFor(actor,'cases');
    await open(p);
    const ranges=[[0,first.length],[first.length+1,text.length]];
    async function add() {
      for (const [start,end] of ranges) {
        await select(p,'裁判理由原文',start,end);
        await button(p,'加入所选片段').click();
      }
    }
    await add();
    const marks=p.locator('.marked-mirror mark');
    assert.deepEqual(await marks.allTextContents(),[first,second]);
    assert.equal(await marks.nth(1).getAttribute('data-number'),'p2');
    await button(p,'定位片段 2').click();
    assert.deepEqual(await field(p,'裁判理由原文').evaluate(el=>[el.selectionStart,el.selectionEnd]),ranges[1]);
    if (actor===a) {
      const separator=p.getByRole('separator',{name:'调整原文栏宽度'});
      const width=async()=>Number(await separator.getAttribute('aria-valuenow'));
      const initial=await width();
      await separator.press('ArrowLeft');
      assert.equal(await width(),initial-1);
      await captureEvidence(p.locator('.panes-cut'),'原文高亮与定位');
      await button(p,'合并片段 1 与 2').click();
      assert.deepEqual(await marks.allTextContents(),[text]);
      await button(p,'移除片段 1').click();
      assert.equal(await marks.count(),0);
      await p.reload();
      await open(p);
      assert.equal(await width(),initial-1);
      await separator.press('Enter');
      assert.equal(await width(),initial);
      await add();
    }
    await post(p,'提交独立切割',path+'/cuts');
    return p;
  }
  const x=await cut(a),y=await cut(b);
  await button(t,'刷新案件').click();
  await button(t,'采用标注员 A的切割').click();
  assert.equal((await post(t,'确认统一边界',path+'/unify')).stage,'elements');

  await button(x,'刷新案件').click();
  await field(x,'p1 标签').selectOption('GF');
  assert.equal(await field(x,'关系类型').count(),0);
  const draft=await post(x,'保存要素草稿',path+'/elements');
  assert.equal(draft.elements[a.id].submitted,false);
  assert.ok(!(await read(reviewer)).elements[a.id]);
  await x.reload();
  await open(x);
  assert.equal(await field(x,'p1 标签').inputValue(),'GF');
  await field(x,'p2 标签').selectOption('SM');
  await post(x,'提交要素标注',path+'/elements');
  await button(y,'刷新案件').click();
  await field(y,'p1 标签').selectOption('SF');
  await field(y,'p2 标签').selectOption('SM');
  const submitted=await post(y,'提交要素标注',path+'/elements');
  assert.equal(submitted.stage,'elementReview');
  assert.ok(!submitted.elements[a.id]);

  await button(t,'刷新案件').click();
  await t.getByText('共 2 个要素，1 处标签不同',{exact:true}).waitFor();
  await field(t,'只看差异').check();
  const table=t.getByRole('table',{name:'要素标签对照'});
  assert.equal(await table.locator('tbody tr').count(),1);
  assert.match(await table.innerText(),/GF[\s\S]*SF/);
  await field(t,'退回标注员 A').check();
  assert.ok(await button(t,'退回要素并反馈').isDisabled());
  const reason='p1 描述的是本案的签字事实，请核对。';
  await field(t,'要素复核意见').fill(reason);
  await captureEvidence(table.locator('xpath=ancestor::section[1]'),'要素复核与定向退回');
  const returned=await post(t,'退回要素并反馈',path+'/return-elements');
  assert.equal(returned.stage,'elements');
  assert.equal(returned.elements[b.id].version,submitted.elements[b.id].version);
  assert.equal((await read(b)).elements[b.id].submitted,true);
  await button(x,'刷新案件').click();
  await x.locator('.case-warning').filter({hasText:reason}).waitFor();
  assert.equal(await field(x,'p1 标签').inputValue(),'GF');
  await x.getByText('要素退回记录（1）',{exact:true}).click();
  await x.locator('summary').filter({hasText:'第 1 轮 · 要素裁定人'}).click();
  const history=(await read(a)).elementHistory[0];
  assert.deepEqual(Object.keys(history.elements),[a.id]);
  assert.equal(history.elements[a.id].props[0].label,'GF');
  await field(x,'p1 标签').selectOption('SF');
  assert.equal((await post(x,'提交要素标注',path+'/elements')).stage,'elementReview');
  await button(t,'刷新案件').click();
  await t.getByText('共 2 个要素，0 处标签不同',{exact:true}).waitFor();
  const approved=await post(t,'确认要素，进入关系标注',path+'/approve-elements');
  assert.equal(approved.stage,'annotate');

  for(const [p,reverse] of [[x,true],[y,false]]) {
    await button(p,'刷新案件').click();
    await p.getByText('表单建关系',{exact:true}).click();
  await field(p,'关系类型').selectOption('S');
    if (reverse) {
      const pane=p.locator('.panes-graph');
      assert.deepEqual(await pane.locator('.marked-prose mark').allTextContents(),[first,second]);
      const handle=pane.getByRole('separator',{name:'调整论证图栏宽度'});
      await handle.scrollIntoViewIfNeeded();
      const before=Number(await handle.getAttribute('aria-valuenow'));
      const rect=await handle.boundingBox(),left=rect.x+rect.width/2,top=rect.y+rect.height/2;
      await p.mouse.move(left,top);
      await p.mouse.down();
      await p.mouse.move(left-40,top,{steps:5});
      await p.mouse.up();
      assert.ok(Number(await handle.getAttribute('aria-valuenow'))<before);
      await handle.press('Enter');
      await p.setViewportSize({width:390,height:840});
      assert.ok(await handle.isHidden());
      assert.equal(await pane.evaluate(el=>getComputedStyle(el).flexDirection),'column');
      await p.setViewportSize({width:1365,height:920});
      await handle.waitFor();
    }
    await field(p,'起点').selectOption({index:reverse?2:1});
    await field(p,'终点').selectOption({index:reverse?1:2});
    await button(p,'加入关系').click();
    await p.locator('.case-list code').filter({hasText:reverse?'S(p2, p1)':'S(p1, p2)'}).waitFor();
    await post(p,'提交独立标注',path+'/annotations');
  }
  await button(t,'刷新案件').click();
  await button(t,'采用版本 B').click();
  await field(t,'裁定理由').fill('签字事实支持合同有效，选择乙的关系方向。');
  const final=await post(t,'确认定稿并锁定',path+'/finalize');
  assert.equal(final.final.sourceUserId,b.id);
  await button(x,'刷新案件').click();
  await x.getByText('我的提交与定稿对照',{exact:true}).waitFor();
  assert.match(await x.locator('main').innerText(),/S\(p1, p2\)/);
  assert.match(await x.locator('main').innerText(),/S\(p2, p1\)/);
  await captureEvidence(x.getByRole('table',{name:'我的提交与定稿对照'}).locator('../..'),'我的提交与定稿对照');
  console.log('PASS  文书范围重选、两人切割、要素草稿与定向退回、关系提交、定稿和个人对照');
});

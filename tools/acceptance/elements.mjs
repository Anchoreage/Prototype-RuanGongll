import {glyph,practiceEditor} from './support/practice.mjs';
import {checkLayout,controls,settled} from './support/layout.mjs';
import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {runBrowserCheck,caseAction,button,field,captureEvidence,promoteLead} from './session.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const reviewer=await account('要素裁定人'), a=await account('要素甲'), b=await account('要素乙');
  await promoteLead(api,reviewer);
  const t=await pageFor(reviewer,'manage');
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
      caseAction(p,name)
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
  const propMark=(p,index)=>practiceEditor(p).marks.nth(index-1);
  async function assignLabel(p,index,label){
    await practiceEditor(p).choose(label);
    await propMark(p,index).click();
  }
  async function compactLayout(p,name){
    const {studio}=practiceEditor(p);
    await studio.locator('.aw-quick').waitFor();
    await checkLayout(p,name);
    for(const panel of ['.aw-toolbar','.aw-quick']){
      const bar=studio.locator(panel);
      assert.ok(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+' 按钮不应溢出');
      await controls(bar.locator('button'));
    }
    await captureEvidence(studio,name);
  }
  async function open(p) {
    await p.locator('[data-open-case]').click();
    await p.getByRole('heading',{name:created.title,exact:true}).waitFor();
  }
  async function cut(actor) {
    const p=await pageFor(actor,'cases');
    await open(p);
    const {studio,prose:paper,marks,row,choose}=practiceEditor(p);
    const ranges=[[0,first.length],[first.length+1,text.length]];
    async function add() {
      await paper.scrollIntoViewIfNeeded();
      assert.equal(await paper.textContent(),text);
      for (const [start,end] of ranges) {
        await p.mouse.click(...await glyph(paper,start));
        await p.mouse.click(...await glyph(paper,end-1));
      }
    }
    await add();
    assert.deepEqual(await marks.allTextContents(),[first,second]);
    assert.equal(await marks.nth(1).getAttribute('data-number'),'p2');
    await row(1).click();
    assert.equal(await paper.locator('mark[aria-current=true]').textContent(),first);
    await row(2).click();
    assert.equal(await paper.locator('mark[aria-current=true]').textContent(),second);
    assert.equal(await marks.nth(1).getAttribute('data-start'),String(ranges[1][0]));
    if (actor===a) {
      const separator=studio.getByRole('separator',{name:'命题栏宽度'});
      const width=async()=>Number(await separator.getAttribute('aria-valuenow'));
      const initial=await width();
      await separator.press('ArrowLeft');
      await settled(p);
      assert.equal(await width(),initial-8);
      await captureEvidence(studio,'原文高亮与定位');
      await separator.press('End');
      await settled(p);
      assert.equal(await width(),initial);
      // A newline is uncovered text. Only a pair with a shared boundary merges.
      await choose('cancel');
      assert.equal(await button(studio,'合并 p1 和 p2').count(),0);
      await choose('cut');
      await p.mouse.click(...await glyph(paper,0));
      await p.mouse.click(...await glyph(paper,1));
      assert.deepEqual(await marks.allTextContents(),['双方','已签字。',second]);
      await choose('cancel');
      await button(studio,'合并 p1 和 p2').click();
      assert.deepEqual(await marks.allTextContents(),[first,second]);
      await marks.first().click();
      await marks.first().click();
      assert.equal(await marks.count(),0);
      await p.reload();
      await p.getByRole('heading',{name:created.title,exact:true}).waitFor();
      await settled(p);
      assert.equal(await width(),initial);
      await add();
    }
    await post(p,'提交独立切割',path+'/cuts');
    return p;
  }
  const x=await cut(a),y=await cut(b);
  await button(t,'刷新案件').click();
  await button(t,'采用标注员 A 的切割').click();
  assert.equal((await post(t,'确认统一边界',path+'/unify')).stage,'elements');

  await button(x,'刷新案件').click();
  const labels=practiceEditor(x);
  await labels.marks.first().waitFor();
  for (const [key,label] of [['1','SF'],['2','SM'],['4','GM'],['3','GF']]){
    await x.keyboard.press(key);
    assert.equal(await labels.tool(label).getAttribute('aria-pressed'),'true');
    await propMark(x,1).click();
    assert.equal(await propMark(x,1).getAttribute('data-label'),label);
  }
  await x.keyboard.press('1');
  assert.equal(await propMark(x,1).getAttribute('data-label'),'GF','仅选择工具不能改写上一次标注');
  await propMark(x,1).click();
  await propMark(x,2).click();
  assert.equal(await propMark(x,1).getAttribute('data-label'),'SF');
  assert.equal(await propMark(x,2).getAttribute('data-label'),'SF');
  await labels.choose('erase');
  await propMark(x,2).click();
  await propMark(x,1).click();
  await x.keyboard.press('3');
  await propMark(x,1).click();
  await x.keyboard.press('Escape');
  assert.equal(await labels.tool('select').getAttribute('aria-pressed'),'true');
  await x.keyboard.press('1');
  assert.equal(await propMark(x,2).getAttribute('data-label'),'');
  assert.equal(await labels.mode('graph').count(),0);
  assert.equal(await labels.mode('cut').count(),0);
  const [saved]=await Promise.all([
    x.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname==='/api'+path+'/elements'),
    x.keyboard.press('Control+s')
  ]);
  assert.ok(saved.ok());
  const draft=(await saved.json()).case;
  assert.equal(draft.elements[a.id].submitted,false);
  assert.ok(!(await read(reviewer)).elements[a.id]);
  await x.reload();
  await x.getByRole('heading',{name:created.title,exact:true}).waitFor();
  assert.equal(await propMark(x,1).getAttribute('data-label'),'GF');
  await x.setViewportSize({width:390,height:840});
  await compactLayout(x,'窄屏要素草稿');
  await x.setViewportSize({width:1365,height:920});
  await labels.tool('SM').waitFor();
  await assignLabel(x,2,'SM');
  await post(x,'提交要素标注',path+'/elements');
  await button(y,'刷新案件').click();
  await assignLabel(y,1,'SF');
  await assignLabel(y,2,'SM');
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
  await button(x,'案件选项').click();
  await x.locator('.case-warning').filter({hasText:reason}).waitFor();
  assert.equal(await propMark(x,1).getAttribute('data-label'),'GF');
  await button(x,'案件信息').click();
  await x.getByText('要素退回记录（1）',{exact:true}).click();
  await x.locator('summary').filter({hasText:'第 1 轮 · 要素裁定人'}).click();
  await button(x,'收起信息').click();
  const history=(await read(a)).elementHistory[0];
  assert.deepEqual(Object.keys(history.elements),[a.id]);
  assert.equal(history.elements[a.id].props[0].label,'GF');
  await assignLabel(x,1,'SF');
  assert.equal((await post(x,'提交要素标注',path+'/elements')).stage,'elementReview');
  await button(t,'刷新案件').click();
  await t.getByRole('table',{name:'返工前后对照'}).waitFor();
  await button(t,'全部对照').click();
  await t.getByText('共 2 个要素，0 处标签不同',{exact:true}).waitFor();
  const approved=await post(t,'确认要素，进入关系标注',path+'/approve-elements');
  assert.equal(approved.stage,'annotate');

  for(const [p,reverse] of [[x,true],[y,false]]) {
    await button(p,'刷新案件').click();
    const {studio,row,node,choose}=practiceEditor(p);
    await node('p1').waitFor();
    if (reverse) {
      assert.deepEqual(await studio.locator('.aw-summary').allTextContents(),[first,second]);
      const handle=studio.getByRole('separator',{name:'命题栏宽度'});
      await handle.scrollIntoViewIfNeeded();
      const before=Number(await handle.getAttribute('aria-valuenow'));
      const rect=await handle.boundingBox(),left=rect.x+rect.width/2,top=rect.y+rect.height/2;
      await p.mouse.move(left,top);
      await p.mouse.down();
      await p.mouse.move(left-40,top,{steps:5});
      await p.mouse.up();
      await settled(p);
      assert.ok(Number(await handle.getAttribute('aria-valuenow'))<before);
      await handle.dblclick();
      await settled(p);
      assert.equal(Number(await handle.getAttribute('aria-valuenow')),before);
      await p.setViewportSize({width:390,height:840});
      await compactLayout(p,'窄屏关系标注');
      assert.ok(await handle.isHidden());
      await button(p,'浏览命题').click();
      await row(1).click();
      assert.equal(await node('p1').getAttribute('aria-current'),'true');
      assert.equal(await node('p1').getAttribute('aria-pressed'),'false','浏览命题不应开始连线');
      assert.ok(await row(1).isHidden());
      await button(p,'完整工具板').click();
      await button(p,'显示命题文字').click();
      await studio.locator('.aw-node-excerpt').first().waitFor();
      assert.ok(await studio.locator('.aw-tool-panel').isHidden());
      await p.setViewportSize({width:1365,height:920});
      await handle.waitFor();
    }
    const [from,to]=reverse?['p2','p1']:['p1','p2'];
    await choose('S');
    await node(from).click();
    await node(to).click();
    assert.equal(await node('r1').getAttribute('aria-description'),'S('+from+', '+to+')');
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
  // The selectable paper draws each mark inline, including across soft wraps.
  const sample=(await api('/cases',reviewer,{title:example.title,type:'普通裁判文书',
    text:example.text,annotatorIds:[a.id],reviewerId:reviewer.id})).case;
  const spans=example.props.slice(0,5).map(({start,end})=>({start,end}));
  await api('/cases/'+sample.id+'/cuts',a,{revision:sample.revision,spans,submit:false});
  const cutPage=await pageFor(a,'cases/'+sample.id);
  const {studio,prose:sourceField,row}=practiceEditor(cutPage);
  await sourceField.waitFor();
  const name='现代法科';
  assert.equal(await cutPage.locator('html').getAttribute('data-theme'),'legaltech');
  for(const [width,height] of [[1440,900],[390,844]]){
    await cutPage.setViewportSize({width,height});
    if(width===1440){
      await checkLayout(cutPage,'桌面原文切割');
      const complete=await studio.locator('.aw-list').evaluate(list=>{
        const last=list.lastElementChild.getBoundingClientRect();
        return list.scrollTop===0 && last.bottom<=list.getBoundingClientRect().bottom+1;
      });
      assert.ok(complete,name+' 首次展示五段切割结果时应完整显示末段');
    }else await compactLayout(cutPage,'窄屏原文切割');
    for(const i of [1,5]){
      if(width===390)await button(studio,'浏览命题').click();
      await row(i).click();
    }
    const active=sourceField.locator('mark[aria-current=true]');
    assert.equal(await active.getAttribute('data-number'),'p5');
    assert.equal(await sourceField.textContent(),example.text);
    assert.deepEqual(await sourceField.locator('mark[data-number]').allTextContents(),spans.map(s=>example.text.slice(s.start,s.end)));
    const displayed=await sourceField.evaluate(el=>{
      const box=el.closest('.aw-paper-view').getBoundingClientRect();
      const rect=el.querySelector('mark[aria-current=true]').getClientRects()[0];
      return el.scrollWidth<=el.clientWidth+1 && rect.top>=box.top && rect.bottom<=box.bottom &&
        [...el.querySelectorAll('mark')].some(mark=>mark.getClientRects().length>1);
    });
    assert.ok(displayed,name+' '+width+'px 原文应可换行且定位片段在可见区域内');
    await captureEvidence(studio,name+'原文切割-'+width);
  }
  console.log('PASS  原文高亮、窄屏与桌面换行及片段定位');
  console.log('PASS  文书范围重选、两人切割、要素草稿与定向退回、关系提交、定稿和个人对照');
});

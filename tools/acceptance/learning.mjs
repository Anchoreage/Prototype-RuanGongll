import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,field,runBrowserCheck,selectTheme,themes,checkRelationDraft} from './session.mjs';

// Select the actual DOM text. Saved highlights split the next selection
// across text nodes, so translate the case offsets each time.
async function markFact(p,span,keyboard=false,selectionMode='mouse',label='SF') {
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
  if(selectionMode==='tablet'){
    // A native selection can be completed after touchend, just before tapping a label.
    await p.locator('.practice-keys button').first().dispatchEvent('pointerdown',{pointerType:'touch'});
    await p.locator('.practice-keys button').first().click();
    await p.locator('.practice-props').getByText(sentence,{exact:true}).waitFor();
    return;
  }
  await content.dispatchEvent(selectionMode==='touch'?'touchend':'mouseup');
  if(selectionMode==='touch'){
    await button(p,'标注所选文字').click();
    assert.equal(await p.getByRole('tab',{name:'要素'}).getAttribute('aria-selected'),'true');
  }
  await content.locator('mark[data-selection-preview]').waitFor({state:'attached'});
  assert.equal(await p.locator('.practice-fields .selected-text').textContent(),sentence);
  assert.ok(await field(p,'要素标签').isEnabled());
  assert.ok(await p.locator('.practice-meaning').isVisible());
  if(keyboard){
    await content.focus();
    for(const [key,label] of [['4','GM'],['3','GF'],['2','SM'],['1','SF']]){
      await p.keyboard.press(key);
      await p.locator('.practice-props .unit-label').filter({hasText:new RegExp('^'+label+'$')}).waitFor();
      assert.equal(await field(p,'要素标签').inputValue(),label);
    }
  }else{
    await field(p,'要素标签').selectOption(label);
    await button(p,'保存要素').click();
  }
  await p.locator('.practice-props').getByText(sentence,{exact:true}).waitFor();
}

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('学习练习验收'),'overview');
  await p.getByRole('heading',{name:'工作概览'}).waitFor();
  await p.setViewportSize({width:1280,height:720});
  await button(p,'自主练习').click();
  await p.getByRole('heading',{name:'先认识命题，再理解关系'}).waitFor();
  await p.setViewportSize({width:375,height:812});
  const main=p.locator('.studio-body>main');
  for(const [key,name] of themes){
    await selectTheme(p,key,name);
    const gap=await main.evaluate(async el=>{
      await document.fonts.ready;
      el.scrollTop=420;
      await new Promise(requestAnimationFrame);
      return el.querySelector('.practice-progress').getBoundingClientRect().top
        -document.querySelector('.studio-bar').getBoundingClientRect().bottom;
    });
    assert.ok(Math.abs(gap)<=1,name+' 手机指南吸顶应贴合顶栏，实际间隙 '+gap+'px');
    await captureEvidence(p.locator('body'),name+'手机指南吸顶');
  }
  await main.evaluate(el=>{el.scrollTop=0;});
  await selectTheme(p,'classic','经典原版');
  await p.setViewportSize({width:1280,height:720});
  const start=button(p,'开始试标');
  assert.ok(await start.isDisabled());
  assert.ok(await start.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),'训练页首屏可见开始试标');
  assert.equal(await field(p,'演示角色').count(),0);
  await p.getByRole('checkbox',{name:/我已阅读并理解当前指南/}).check();
  await start.click();

  const formal=button(p,'完成试标，开始正式标注');
  assert.ok(await formal.isDisabled());
  await p.locator('.workbench .graph-editor').waitFor();
  assert.equal(await p.locator('.workbench .graph-editor').count(),1);
  assert.equal(await p.locator('.graph-panel').count(),0);
  assert.ok(await p.locator('.workbench').evaluate(el=>el.getBoundingClientRect().top<230),'投影首屏为标注留出空间');
  assert.ok(await button(p,'保存要素').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),'保存要素可见');
  assert.ok(await field(p,'要素标签').isDisabled());
  assert.ok(await button(p,'保存要素').isDisabled());
  assert.equal(await p.locator('.practice-keys button:disabled').count(),4);
  assert.ok(await button(p,'导出标注').isDisabled());
  await markFact(p,example.props[4],true);
  await p.setViewportSize({width:390,height:844});
  const original=p.getByRole('tab',{name:'原文'});
  await original.waitFor();
  assert.equal(await original.getAttribute('aria-selected'),'true');
  await markFact(p,example.props[5],false,'touch');
  await field(p,'要素标签').waitFor();
  assert.ok(await p.locator('.workbench').evaluate(el=>
    el.querySelector('.practice-props').getBoundingClientRect().bottom<=
    el.querySelector('.version-summary').getBoundingClientRect().top+1
  ),'手机要素列表应止于底部状态栏上方');
  await p.getByRole('tab',{name:'论证图'}).click();
  await button(p,'图节点 p1').waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.setViewportSize({width:1280,height:720});
  await original.waitFor({state:'detached'});
  await markFact(p,example.props[6],false,'tablet');
  for(const span of example.props.slice(7,9))await markFact(p,span);
  await button(p.locator('.practice-list-head'),'新建').click();
  assert.ok(await field(p,'要素标签').isDisabled());
  assert.equal(await p.locator('.practice-meaning').count(),0);
  for(const [key,name] of themes){
    await selectTheme(p,key,name);
    const visible=await p.locator('.practice-props').evaluate(list=>{
      const bounds=list.getBoundingClientRect();
      return [...list.children].filter(item=>{
        const row=item.getBoundingClientRect();
        return row.height>0 && row.top>=bounds.top-1 && row.bottom<=Math.min(innerHeight,bounds.bottom)+1;
      }).length;
    });
    assert.ok(visible>=4,name+' 投影首屏至少完整显示 4 个要素，实际 '+visible);
  }
  await selectTheme(p,'legaltech','现代法科');
  await captureEvidence(p.locator('body'),'独立练习要素列表');
  await formal.click();
  await p.getByText(/已保留试标：5 要素 · 0 关系/).waitFor();
  assert.equal(await p.locator('.practice-props .unit-locate').count(),0);
  const revise=button(p,'进入复核修订');
  assert.ok(await revise.isDisabled());
  await markFact(p,example.props[6]);
  await markFact(p,example.props[7]);
  await captureEvidence(p.locator('body'),'独立练习投影');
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
  const assistant=p.locator('.practice-assistant');
  await field(assistant,'关系类型').selectOption('S');
  await field(assistant,'起点').selectOption({index:1});
  await field(assistant,'终点').selectOption({index:1});
  await button(assistant,'建立关系').click();
  const formula=p.locator('.practice-relations').getByText('S(p1, p2)',{exact:true});
  await formula.waitFor();
  assert.ok(await field(assistant,'起点').evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{
    key:'z',ctrlKey:true,bubbles:true,cancelable:true
  }))),'表单控件应保留浏览器原生撤销');
  const firstNode=button(p,'图节点 p1');
  for(const [undo,redo] of [['Control+z','Control+y'],['Meta+z','Meta+Shift+z'],['Control+z','Control+Shift+z']]){
    await firstNode.press(undo);
    await formula.waitFor({state:'detached'});
    await firstNode.press(redo);
    await formula.waitFor();
  }
  await p.setViewportSize({width:390,height:844});
  await p.getByRole('tab',{name:'论证图'}).click();
  await button(p,'撤销').click();
  await formula.waitFor({state:'detached'});
  await button(p,'重做').click();
  await formula.waitFor();
  assert.equal(await p.getByRole('tab',{name:'论证图'}).getAttribute('aria-selected'),'true');
  await captureEvidence(p.locator('body'),'手机论证图撤销重做');
  await p.setViewportSize({width:320,height:640});
  const chart=p.locator('.graph-editor-scroll');
  await chart.waitFor();
  await button(p,'图上操作说明').click();
  await button(p.getByRole('region',{name:'图上操作说明'}),'导航').click();
  assert.ok(await chart.evaluate(el=>el.clientHeight>=140),'窄屏已有关联时打开说明也应保留可用画布');
  assert.ok(await p.locator('.ge-edit').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
  assert.ok(await p.locator('.practice-relations').evaluate(el=>el.clientHeight>=32));
  await captureEvidence(p.locator('.practice-graph'),'窄屏保留帮助与画布');
  await button(p,'关闭操作说明').click();
  await p.setViewportSize({width:1280,height:720});
  assert.ok(await submit.isDisabled());
  assert.equal(await p.locator('.review-checks input:checked').count(),0);
  await p.keyboard.press('Control+s');
  await p.getByText('草稿已保存到当前浏览器。',{exact:true}).waitFor();
  assert.ok(await p.evaluate(()=>!document.body.dispatchEvent(new KeyboardEvent('keydown',{
    key:'s',metaKey:true,bubbles:true,cancelable:true
  }))),'⌘ S 由编辑器接管');
  await button(p,'保存标注草稿').click();
  await p.reload();
  await p.locator('.workflow-steps li[aria-current=step]').getByText('复核修订',{exact:true}).waitFor();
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
  await p.setViewportSize({width:375,height:812});
  for(const [key,name] of themes){
    await selectTheme(p,key,name);
    const table=p.locator('.feedback-table');
    assert.ok(await table.evaluate(el=>[el,...el.querySelectorAll('tbody tr,td,.table-scroll')].every(n=>{
      const box=n.getBoundingClientRect();
      return box.width>0 && box.left>=0 && box.right<=innerWidth+1 && n.scrollWidth<=n.clientWidth+1;
    })),name+' 手机反馈每一行及其单元格完整可读');
    assert.equal(await p.locator('.toast').count(),0);
    await captureEvidence(p.locator('body'),name+'手机练习反馈');
  }
  await p.setViewportSize({width:1280,height:720});
  await button(p,'回看原始标注').click();
  await p.getByRole('heading',{name:'复核完成 · 已提交'}).waitFor();
  assert.ok(await button(p,'保存要素').isDisabled());
  assert.ok(await button(p,'删除关系 r1').isDisabled());
  await button(p,'图节点 p1').press('Control+z');
  assert.equal(await button(p,'撤销').count(),0);
  assert.ok(await button(p,'删除关系 r1').isDisabled(),'撤销不能解锁已提交的练习');
  const pending=p.waitForEvent('download');
  await button(p,'导出标注').click();
  const download=await pending;
  const result=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.ok(result.submitted && result.trainingConfirmedAt && result.reviewConfirmedAt);
  assert.deepEqual(result.trialResult.props.map(x=>x.start),example.props.slice(4,9).map(x=>x.start));
  assert.deepEqual(result.props.map(x=>x.start),[example.props[6].start,example.props[7].start]);
  assert.equal(result.rels.length,1);
  const records=p.getByRole('dialog',{name:'练习记录'});
  for(const span of example.props.slice(0,2)){
    await button(p,'开始新的独立练习').click();
    await field(p,'练习名称（选填）').fill(span.id==='P1'?'合同效力练习':'履行义务练习');
    await button(p,'确认开始').click();
    await p.getByRole('checkbox',{name:/我已阅读并理解当前指南/}).check();
    await button(p,'开始试标').click();
    await markFact(p,span);
  }
  await p.reload();
  await button(p,'练习记录').click();
  assert.equal(await records.getByRole('listitem').count(),3,'切换阶段不应创建额外记录');
  await button(records,'草稿').click();
  assert.equal(await records.getByRole('listitem').count(),2);
  await button(records.locator('li:not([aria-current])').filter({hasText:'合同效力练习'}),'继续练习').click();
  const earlier=example.props[0];
  await p.locator('.practice-props').getByText(example.text.slice(earlier.start,earlier.end),{exact:true}).waitFor();
  assert.ok(await button(p,'撤销').isDisabled(),'不可跨练习撤销');
  await p.reload();
  await p.locator('.practice-props').getByText(example.text.slice(earlier.start,earlier.end),{exact:true}).waitFor();
  await p.setViewportSize({width:375,height:812});
  await button(p,'练习记录').click();
  await captureEvidence(records,'多份草稿与提交记录');
  assert.ok(await records.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await button(records,'已提交').click();
  await button(records,'查看反馈').click();
  await summary.waitFor();
  assert.equal(await p.locator('.relation-feedback .result-ok').count(),1);
  await button(p,'本机练习记录').click();
  await button(records,'草稿').click();
  assert.equal(await records.getByRole('listitem').count(),2);
  console.log('PASS  多草稿独立恢复、切换后撤销隔离、手机打开已提交反馈');
  console.log('PASS  投影首屏、独立试标、1–4 赋标签、窄屏页签、关系修改重置复核、Ctrl / ⌘ S 保存、提交反馈与锁定');
});

// Fractional DPR and non-overlay scrollbars used to change the available
// height on every frame while the pointer stayed still.
await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('画布稳定性验收'),'overview');
  await p.setViewportSize({width:1366,height:768});
  await button(p,'自主练习').click();
  await p.getByRole('checkbox',{name:/我已阅读并理解当前指南/}).check();
  await button(p,'开始试标').click();
  await markFact(p,{start:41,end:43});
  await markFact(p,{start:43,end:47},false,'mouse','SM');
  const node=button(p,'图节点 p1');
  await node.hover();
  // Wait for the one-off tooltip entrance before measuring idle frames.
  await p.locator('.ge-preview').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
  const samples=await p.locator('.graph-editor-scroll').evaluate(async box=>{
    const frames=new Set();
    for(let i=0;i<180;i++){
      await new Promise(requestAnimationFrame);
      const tip=document.querySelector('.ge-preview').getBoundingClientRect();
      frames.add([box.clientWidth,box.clientHeight,tip.x,tip.y].join(','));
    }
    return frames.size;
  });
  assert.equal(samples,1,'静止时画布和提示框应保持稳定');
  await button(p,'图上操作说明').click();
  const help=p.getByRole('region',{name:'图上操作说明'});
  const tops=[];
  for(const name of ['连线','布局','导航','缩放']){
    await button(help,name).click();
    assert.equal(await help.locator('p:visible').count(),1);
    assert.ok(await help.evaluate(el=>el.scrollHeight<=el.clientHeight+1),'短屏无需在帮助内滚动');
    tops.push((await p.locator('.graph-editor-scroll').boundingBox()).y);
  }
  assert.equal(new Set(tops).size,1);
  await captureEvidence(help,'图上操作分类');
  await p.keyboard.press('Escape');
  await help.waitFor({state:'detached'});
  assert.ok(await button(p,'图上操作说明').evaluate(el=>el===document.activeElement));
  for(const shortcut of [false,true]){
    const box=await node.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+8,y,{steps:3});await p.mouse.up();
    await p.locator('.ge-selection [role=alert]').waitFor();
    if(shortcut)await node.press('l');
    else await button(p,'调整布局').click();
    await button(p,'返回连线').waitFor();
    assert.equal(await p.locator('.graph-editor-error').count(),0);
    await button(p,'返回连线').click();
  }
  await checkRelationDraft(p);
  await field(p,'图上关系类型').selectOption('M');
  await button(p,'用表单建立').click();
  await field(p,'起点').waitFor();
  assert.equal(await field(p,'终点').locator('option').count(),1);
  assert.ok(await button(p,'建立关系').isDisabled());
  await button(p,'命题标注').click();
  for(const span of example.props.slice(3,11))await markFact(p,span);
  await button(p,'关系构建').click();
  await field(p,'关系类型').selectOption('J');
  const list=p.locator('.practice-endpoints');
  const heights=[];
  for(const [width,height] of [[1280,720],[1440,900],[390,844]]) {
    await p.setViewportSize({width,height});
    if(width===390)await p.getByRole('tab',{name:'要素'}).click();
    await list.waitFor();
    const visible=await list.evaluate(el=>{
      el.scrollTop=0;
      const bounds=el.getBoundingClientRect();
      return [...el.children].filter(row=>row.getBoundingClientRect().bottom<=bounds.bottom+1).length;
    });
    assert.ok(visible>=3,width+' 应完整显示至少三个成员');
    heights.push(await list.evaluate(el=>el.clientHeight));
    const create=button(p,'建立关系'),pos=await create.boundingBox();
    assert.ok(pos.y+pos.height<=height+1,'建立按钮应在首屏');
    await list.locator('input').last().click();
    assert.ok(Math.abs((await create.boundingBox()).y-pos.y)<1,'选择末项不应推移建立按钮');
    await captureEvidence(p.locator('body'),'组合成员列表-'+width);
  }
  assert.ok(heights[1]>heights[0]+100,'成员列表应使用剩余高度');
  console.log('PASS  分数像素下画布与悬浮框稳定、切换工具清除旧错误、关系表单筛选与组合成员列表自适应');
},{deviceScaleFactor:1.25});

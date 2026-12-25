import {chooseLabel,labelKey} from './support/labels.mjs';
import {checkLayout,screenshot} from './support/layout.mjs';
import {linkNodes} from './session.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,field,login,runBrowserCheck,selectTheme,themes,checkRelationDraft} from './session.mjs';

// Select the actual DOM text. Saved highlights split the next selection
// across text nodes, so translate the case offsets each time.
async function selectText(p,span) {
  // The sign-in transition can mount the editor before it is interactive.
  const content=p.locator('main:not([inert]) .workbench .case-content');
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
  return {content,sentence};
}
async function markFact(p,span,keyboard=false,selectionMode='mouse',label='SF') {
  const {content,sentence}=await selectText(p,span);
  if(selectionMode==='tablet'){
    // A native selection can be completed after touchend, just before tapping a label.
    await p.locator('.label-group button').first().dispatchEvent('pointerdown',{pointerType:'touch'});
    await p.locator('.label-group button').first().click();
    await p.locator('.practice-props').getByText(sentence,{exact:true}).waitFor();
    return;
  }
  await content.dispatchEvent(selectionMode==='touch'?'touchend':'mouseup');
  if(selectionMode==='touch'){
    await button(p,'标注所选文字').click();
    assert.equal(await p.getByRole('tab',{name:'要素'}).getAttribute('aria-selected'),'true');
  }
  await content.locator('mark[data-selection-preview]').waitFor({state:'attached'});
  assert.equal(await content.locator('mark[data-selection-preview]').textContent(),sentence);
  assert.ok(await labelKey(p,label).isEnabled());
  if(keyboard){
    await content.focus();
    for(const [key,label] of [['4','GM'],['3','GF'],['2','SM'],['1','SF']]){
      await p.keyboard.press(key);
      await p.locator('.practice-props .unit-label').filter({hasText:new RegExp('^'+label+'$')}).waitFor();
      assert.equal(await labelKey(p,label).getAttribute('aria-pressed'),'true');
    }
  }else{
    await labelKey(p,label).click();
  }
  await p.locator('.practice-props').getByText(sentence,{exact:true}).waitFor();
}

await runBrowserCheck(async ({account,pageFor})=>{
  const actor=await account('续做定位');
  const p=await pageFor(actor,'work',{mobile:true,viewport:{width:1280,height:720}});
  const graph=p.getByRole('tab',{name:'论证图'});
  const selected=p.locator('.practice-relation-panel .version-relations [aria-current] code');
  const source=p.getByRole('region',{name:'标注原文'});
  const relation=button(p,'图节点 r1');
  await markFact(p,example.props[7]);
  await markFact(p,example.props[8],false,'mouse','SM');
  await button(p,'显示论证图').click();
  await linkNodes(p,'p1','p2');
  await selected.waitFor();
  await button(p,'保存标注草稿').click();
  const saved=await p.locator('.practice-title time').getAttribute('datetime');
  const scroll=await source.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop;});
  assert.ok(scroll>0);
  await p.reload();
  await p.locator('main:not([inert]) .practice-assistant').waitFor();
  await screenshot(p,'重开关系构建');
  assert.equal(await button(p,'关系构建').getAttribute('aria-pressed'),'true','重开保留上次的编辑页签');
  assert.equal(await selected.textContent(),'S(p1, p2)');
  assert.equal(await relation.getAttribute('aria-current'),'true');
  assert.ok(await button(p,'撤销').isDisabled());
  assert.equal(await source.evaluate(el=>el.scrollTop+el.clientHeight>=el.scrollHeight-2),true);
  await p.setViewportSize({width:390,height:844});
  await graph.tap();
  await p.reload();
  await graph.waitFor();
  assert.equal(await graph.getAttribute('aria-selected'),'true');
  assert.equal(await relation.getAttribute('aria-current'),'true');
  await checkLayout(p,'手机续做关系');
  await screenshot(p,'手机续做关系');
  await p.setViewportSize({width:1280,height:720});
  await button(p,'练习记录').click();
  const records=p.getByRole('dialog',{name:'练习记录'});
  assert.match(await records.innerText(),/刷新.*切换练习.*退出登录.*撤销/);
  await button(records,'另存副本').click();
  await records.waitFor({state:'hidden'});
  assert.equal(await button(p,'命题标注').getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('.practice-item[aria-current]').count(),0);
  await p.locator('.practice-item .unit-locate').last().click();
  await button(p,'练习记录').click();
  await button(records.locator('li:not([aria-current])'),'继续练习').click();
  await selected.waitFor();
  assert.equal(await p.locator('.practice-title time').getAttribute('datetime'),saved,'浏览位置不改变内容保存时间');
  await p.locator('.studio-person').click();
  await button(p,'退出登录').click();
  await login(p,actor.username,actor.password);
  await button(p,'继续标注').click();
  await selected.waitFor();
  await button(p,'练习记录').click();
  await button(records.locator('li:not([aria-current])'),'继续练习').click();
  assert.equal(await p.locator('.practice-item[aria-current] b').textContent(),'p2');
  assert.equal(await labelKey(p,'SM').getAttribute('aria-pressed'),'true');
  const excerpt=p.locator('.practice-selection');
  assert.equal(await excerpt.locator('strong').textContent(),example.text.slice(example.props[8].start,example.props[8].end));
  assert.match(await excerpt.innerText(),/已含“。”/);
  await screenshot(p,'续做核对选区');
  await labelKey(p,'GM').click();
  assert.equal(await p.locator('.practice-item[aria-current] .unit-label').textContent(),'GM');
  console.log('PASS  按练习恢复编辑页签、原文位置和选中对象，刷新与重登不跨稿恢复撤销历史');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('补标编号'),'work',{mobile:true,viewport:{width:1280,height:720}});
  const node=number=>button(p,'图节点 '+number);
  const sentence=span=>example.text.slice(span.start,span.end);
  const [fact,claim]=example.props.slice(7,9);
  await markFact(p,fact);
  await markFact(p,claim,false,'mouse','SM');
  await button(p,'显示论证图').click();
  assert.doesNotMatch(await p.locator('.practice-notice').innerText(),/重新编号/);
  await linkNodes(p,'p1','p2');
  const ids=keys=>Promise.all(keys.map(key=>node(key).getAttribute('data-graph-node')));
  const original=await ids(['p1','p2','r1']);
  assert.equal(await node('r1').getAttribute('aria-description'),'S(p1, p2)');
  await button(p,'命题标注').click();
  await markFact(p,example.props[0],false,'mouse','GM');
  assert.deepEqual(await ids(['p2','p3','r1']),original);
  assert.equal(await node('r1').getAttribute('aria-description'),'S(p2, p3)');
  await screenshot(p,'补标后重新编号');
  assert.match(await p.locator('.practice-notice').innerText(),/重新编号.*原有关系已保留/);
  const excerpts=p.locator('.practice-graph .practice-excerpts');
  async function endpoints(){
    await excerpts.waitFor();
    assert.deepEqual(await excerpts.locator('p').allTextContents(),['p2'+sentence(fact),'→ p3'+sentence(claim)]);
    assert.ok(await excerpts.evaluate(el=>el.scrollHeight<=el.clientHeight+1 && el.getBoundingClientRect().bottom<=innerHeight),
      '短句的起点和终点应同时可见');
  }
  await node('r1').press('Enter');
  await endpoints();
  assert.equal(await p.locator('.version-relations [aria-current] code').innerText(),'S(p2, p3)');
  await screenshot(p,'键盘核对关系原句');
  await p.keyboard.press('Escape');
  await node('p2').press('Enter');
  assert.ok((await excerpts.innerText()).includes(sentence(fact)));
  assert.equal(await p.locator('.practice-props [aria-current] .unit-text').innerText(),sentence(fact));
  assert.equal(await p.locator('.practice-original mark[aria-current]').textContent(),sentence(fact));
  await p.keyboard.press('Escape');
  await p.setViewportSize({width:390,height:844});
  await p.getByRole('tab',{name:'论证图'}).tap();
  await node('r1').tap();
  await endpoints();
  await checkLayout(p,'触控核对关系原句');
  await screenshot(p,'触控核对关系原句');
  await p.setViewportSize({width:320,height:640});
  await checkLayout(p,'小屏核对关系原句');
  await endpoints();
  await screenshot(p,'小屏核对关系原句');
  await button(p,'取消图上操作').tap();
  await node('p3').tap();
  assert.ok((await excerpts.innerText()).includes(sentence(claim)));
  console.log('PASS  文首补标后编号顺延，关系和原句对应不变，支持键盘、触控核对与原文定位');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('复核往返'),'work',{viewport:{width:1280,height:720}});
  await markFact(p,example.props[0],false,'mouse','GM');
  await button(p,'进入复核修订').click();
  const checks=p.locator('.review-checks input');
  await checks.first().check();
  await button(p,'返回标注').click();
  await p.locator('.practice-props .unit-locate').first().click();
  await button(p,'进入复核修订').click();
  assert.ok(await checks.first().isChecked(),'只返回核对原文应保留复核勾选');
  assert.equal(await p.locator('.review-checks input:checked').count(),1);
  await button(p,'返回标注').click();
  await p.reload();
  await button(p,'进入复核修订').click();
  assert.ok(await checks.first().isChecked(),'返回标注后刷新也应保留勾选');
  await screenshot(p,'复核往返-1280');
  await button(p,'返回标注').click();
  await p.locator('.practice-props .unit-locate').first().click();
  await labelKey(p,'GF').click();
  await button(p,'进入复核修订').click();
  assert.equal(await p.locator('.review-checks input:checked').count(),0,'返回后真正改标应重新复核');
  await checks.nth(1).check();
  await p.setViewportSize({width:390,height:844});
  await button(p,'返回标注').click();
  await button(p,'进入复核修订').click();
  assert.ok(await checks.nth(1).isChecked());
  await screenshot(p,'复核往返-390');
  console.log('PASS  返回核对原文及刷新保留复核勾选，真正改标后重新复核');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const a=await account('同机甲'),b=await account('同机乙');
  // Keep a single tab and browser profile throughout the account switches.
  const p=await pageFor(a,'work',{viewport:{width:1280,height:720}});
  await p.getByText('仅存当前浏览器 · 按账号区分').waitFor();
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await screenshot(p,'首次练习保存范围');
  const records=p.getByRole('dialog',{name:'练习记录'});
  async function switchAccount(actor){
    await p.locator('.studio-person').click();
    await button(p,'退出登录').click();
    await login(p,actor.username,actor.password);
    await p.getByRole('heading',{name:'工作概览',exact:true}).waitFor();
  }
  await button(p,'开始新的独立练习').click();
  await p.getByRole('dialog').getByText(/仅保存在当前浏览器，按账号分别显示/).waitFor();
  await field(p,'练习名称（选填）').fill('甲的命题练习');
  await button(p,'确认开始').click();
  await markFact(p,example.props[0]);
  await button(p,'保存标注草稿').click();
  await switchAccount(b);
  assert.equal(await p.getByRole('heading',{name:'最近练习'}).count(),0,'切换账号后概览不能显示上一人的练习');
  await button(p,'自主练习').click();
  await button(p,'进入复核修订').waitFor();
  assert.equal(await p.locator('.practice-props .unit-locate').count(),0);
  assert.ok(await button(p,'撤销').isDisabled());
  await button(p,'练习记录').click();
  await records.getByText('暂无符合条件的记录。').waitFor();
  await screenshot(p,'换号后记录为空');
  await p.keyboard.press('Escape');
  await markFact(p,example.props[1]);
  await p.keyboard.press('Control+s');
  await p.getByText(/草稿已保存在当前浏览器/).waitFor();
  await button(p,'练习记录').click();
  assert.equal(await records.getByRole('listitem').count(),1,'自动保存后立即手动保存不能重复建稿');
  await p.keyboard.press('Escape');
  await p.reload();
  await p.locator('.practice-props').getByText(example.text.slice(example.props[1].start,example.props[1].end),{exact:true}).waitFor();
  await p.evaluate(()=>localStorage.setItem('argument-learning-v2:attempt:old',JSON.stringify({name:'未归属旧稿'})));
  await switchAccount(a);
  await button(p,'继续标注').click();
  await p.locator('.practice-props').getByText(example.text.slice(example.props[0].start,example.props[0].end),{exact:true}).waitFor();
  await button(p,'练习记录').click();
  await records.getByText('甲的命题练习').waitFor();
  await records.getByText(/旧版练习没有账号归属/).waitFor();
  assert.doesNotMatch(await records.innerText(),/未归属旧稿/);
  assert.equal(await records.getByRole('listitem').count(),1);
  await screenshot(p,'原账号重登');
  await p.keyboard.press('Escape');
  // If the local write fails, signing out discards the only in-memory copy.
  await p.evaluate(()=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key.startsWith('argument-learning-'))throw new DOMException('full','QuotaExceededError');
      return write.call(this,key,value);
    };
  });
  await markFact(p,example.props[1]);
  await p.getByText(/本机存储不可用/).waitFor();
  await p.locator('.studio-person').click();
  let warning;
  p.once('dialog',async dialog=>{warning=dialog.message();await dialog.dismiss();});
  await button(p,'退出登录').click();
  assert.match(warning,/自主练习尚未保存/);
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.practice-props .unit-locate').count(),2);
  console.log('PASS  同浏览器双账号练习隔离、旧稿保护、快速保存及存储异常时取消退出');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('复核画布'),'work',{viewport:{width:1280,height:720}});
  await markFact(p,example.props[0],false,'mouse','GM');
  for(const span of example.props.slice(6,8))await markFact(p,span);
  await button(p,'显示论证图').click();
  await linkNodes(p,'p2','p3');
  await button(p,'进入复核修订').click();
  const graph=p.locator('.practice-graph');
  async function checkGraph(name){
    await button(graph,'图节点 r1').waitFor();
    await checkLayout(p,name);
    await screenshot(p,name);
    const nodes=await graph.locator('.graph-editor-scroll').evaluate(box=>{
      const {left,top}=box.getBoundingClientRect();
      return [...box.querySelectorAll('[data-graph-node]')].map(node=>{
        const r=node.getBoundingClientRect();
        return [node.getAttribute('aria-label'),Math.min(r.left-left,r.top-top,
          left+box.clientWidth-r.right,top+box.clientHeight-r.bottom)];
      });
    });
    assert.equal(nodes.length,4);
    assert.ok(nodes.every(([,gap])=>gap>=0),name+' 节点裁切 '+JSON.stringify(nodes));
  }
  await checkGraph('进入复核-1280x720');
  await p.setViewportSize({width:1280,height:680});
  await checkGraph('缩短画布-1280x680');
  await p.setViewportSize({width:390,height:844});
  const graphTab=p.getByRole('tab',{name:'论证图'});
  await graphTab.click();
  await checkGraph('切到图页-390x844');
  await p.setViewportSize({width:375,height:667});
  await checkGraph('小屏复核-375x667');
  await p.reload();
  await graphTab.click();
  await checkGraph('刷新复核-375x667');
  const level=graph.locator('.ge-zoom button').nth(1);
  const fit=parseInt(await level.innerText());
  await button(graph,'放大').click();
  assert.ok(parseInt(await level.innerText())>fit,'仍可放大阅读');
  await button(graph,'适应画布').click();
  await checkGraph('手动适配-375x667');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('学习练习验收'),'overview');
  await p.getByRole('heading',{name:'工作概览'}).waitFor();
  await p.setViewportSize({width:1280,height:720});
  await button(p,'自主练习').click();
  const revise=button(p,'进入复核修订');
  await p.getByRole('region',{name:'标注原文'}).waitFor();
  assert.ok(await revise.isDisabled());
  assert.equal(await p.locator('.practice-props .unit-locate').count(),0);
  assert.equal(await p.locator('.practice-progress input').count(),0);
  assert.equal(await p.locator('.workflow-steps li').count(),2);
  await p.setViewportSize({width:375,height:812});
  for(const [key,name] of themes){
    await selectTheme(p,key,name);
    await button(p,'查看指南').click();
    const guide=p.getByRole('dialog',{name:/标注指南/});
    await guide.getByText(/GM 一般规范判断 → GM-L 法律条文.*按 4/).waitFor();
    assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+' 手机指南抽屉应完整可读');
    await guide.locator('.example-hint').scrollIntoViewIfNeeded();
    await captureEvidence(guide,name+'手机练习指南');
    await button(guide,'继续练习').click();
    await p.getByRole('region',{name:'标注原文'}).waitFor();
  }
  await selectTheme(p,'classic','经典原版');
  await p.setViewportSize({width:1280,height:720});
  assert.equal(await field(p,'演示角色').count(),0);
  await p.locator('.workbench .graph-editor').waitFor();
  assert.equal(await p.locator('.workbench .graph-editor').count(),1);
  assert.equal(await p.locator('.graph-panel').count(),0);
  assert.ok(await p.locator('.workbench').evaluate(el=>el.getBoundingClientRect().top<230),'投影首屏为标注留出空间');
  assert.ok(await labelKey(p,'SF').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),'常用标签可见');
  assert.ok(await labelKey(p,'SF').isDisabled());
  assert.equal(await p.locator('.label-group button:disabled').count(),16);
  assert.ok(await button(p,'导出标注').isDisabled());
  await markFact(p,example.props[4],true);
  await p.setViewportSize({width:390,height:844});
  const original=p.getByRole('tab',{name:'原文'});
  await original.waitFor();
  assert.equal(await original.getAttribute('aria-selected'),'true');
  await markFact(p,example.props[5],false,'touch');
  await labelKey(p,'SF').waitFor();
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
  assert.ok(await labelKey(p,'SF').isDisabled());
  assert.equal(await p.locator('.label-description').count(),0);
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
  await revise.click();
  assert.equal(await p.locator('.practice-props .unit-locate').count(),5);
  const checks=p.locator('.review-checks').getByRole('checkbox');
  const submit=button(p,'提交练习');
  await confirmReview();
  for(let i=5;i>0;i--)await button(p,'删除命题 p'+i).click();
  assert.equal(await p.locator('.practice-props .unit-locate').count(),0);
  for(let i=0;i<3;i++)await checks.nth(i).check();
  assert.ok(await submit.isDisabled(),'复核勾选不能代替真实作答');
  await button(p,'保存标注草稿').click();
  await p.reload();
  await submit.waitFor();
  assert.ok(await submit.isDisabled());
  await button(p,'返回标注').click();
  assert.ok(await revise.isDisabled());
  await markFact(p,example.props[6]);
  await markFact(p,example.props[7]);
  await captureEvidence(p.locator('body'),'独立练习投影');
  await revise.click();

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
  await linkNodes(p,'p1','p2');
  const formula=button(p,'图节点 r1');
  await formula.waitFor();
  assert.equal(await formula.getAttribute('aria-description'),'S(p1, p2)');
  await assistant.locator('.version-form summary').click();
  assert.ok(await field(assistant,'筛选端点').evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{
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
  await formula.waitFor();
  await captureEvidence(p.locator('.practice-graph'),'窄屏保留帮助与画布');
  await button(p,'关闭操作说明').click();
  await p.setViewportSize({width:1280,height:720});
  assert.ok(await submit.isDisabled());
  assert.equal(await p.locator('.review-checks input:checked').count(),0);
  await p.keyboard.press('Control+s');
  await p.getByText('草稿已保存在当前浏览器，请用此账号续做。',{exact:true}).waitFor();
  assert.ok(await p.evaluate(()=>!document.body.dispatchEvent(new KeyboardEvent('keydown',{
    key:'s',metaKey:true,bubbles:true,cancelable:true
  }))),'⌘ S 由编辑器接管');
  await button(p,'保存标注草稿').click();
  await p.reload();
  await p.locator('.workflow-steps li[aria-current=step]').getByText('复核修订',{exact:true}).waitFor();
  await formula.waitFor();
  await confirmReview();
  await button(p,'命题标注').click();
  const firstItem=p.locator('.practice-props .unit-text').first();
  const originalText=await firstItem.textContent();
  await firstItem.click();
  await button(p,'调整边界').click();
  await p.locator('.boundary-diff').filter({hasText:/保留引用.*r1/}).waitFor();
  await button(p,'终点右移一字').click();
  assert.ok(await button(p,'确认调整').isDisabled(),'越界进入相邻片段必须阻止保存');
  await button(p,'终点左移一字').click();
  await button(p,'终点左移一字').click();
  await button(p,'确认调整').click();
  assert.equal(await firstItem.textContent(),originalText.slice(0,-1));
  assert.equal(await p.locator('.review-checks input:checked').count(),0);
  await formula.waitFor();
  await button(p,'撤销').click();
  assert.equal(await firstItem.textContent(),originalText);
  await formula.waitFor();
  await confirmReview();
  await submit.click();
  await button(p.getByRole('dialog'),'确认提交').click();

  const summary=p.locator('.feedback-summary');
  await summary.waitFor();
  assert.deepEqual((await summary.locator('strong').allTextContents()).slice(0,2).map(t=>t.replace(/\s/g,'')),['2/13','1/10']);
  const elements=p.getByRole('table',{name:'要素逐项对照'});
  const relations=p.getByRole('table',{name:'关系逐项对照'});
  assert.equal(await elements.locator('.teaching-status.correct').count(),2);
  const correct=relations.locator('tr').filter({has: p.locator('.teaching-status.correct')});
  assert.deepEqual(await correct.locator('code').allTextContents(),['S(p7, p8)','S(p1, p2)']);
  await button(correct,'定位标准 r4').click();
  const location=p.getByRole('dialog',{name:'关系端点定位'});
  await button(location,'p8').click();
  await button(location,'p2').click();
  const sentence=example.text.slice(example.props[7].start,example.props[7].end);
  assert.deepEqual(await location.locator('mark').allTextContents(),[sentence,sentence]);
  await button(location,'关闭详情').click();
  await captureEvidence(summary,'个人学习反馈');
  await p.setViewportSize({width:375,height:812});
  for(const [key,name] of themes){
    await selectTheme(p,key,name);
    const table=p.locator('.practice-feedback');
    assert.ok(await table.evaluate(el=>[el,...el.querySelectorAll('tbody tr,td,.teaching-table')].every(n=>{
      const box=n.getBoundingClientRect();
      return box.width>0 && box.left>=0 && box.right<=innerWidth+1 && n.scrollWidth<=n.clientWidth+1;
    })),name+' 手机反馈每一行及其单元格完整可读');
    assert.equal(await p.locator('.toast').count(),0);
    await captureEvidence(p.locator('body'),name+'手机练习反馈');
  }
  await p.setViewportSize({width:1280,height:720});
  await button(p,'回看原始标注').click();
  await p.getByRole('heading',{name:'复核完成 · 已提交'}).waitFor();
  assert.equal(await p.locator('.label-board').count(),0);
  assert.equal(await button(p,'选择图中关系修改').count(),0);
  await button(p,'图节点 p1').press('Control+z');
  assert.equal(await button(p,'撤销').count(),0);
  assert.equal(await button(p,'选择图中关系修改').count(),0,'撤销不能解锁已提交的练习');
  const pending=p.waitForEvent('download');
  await button(p,'导出标注').click();
  const download=await pending;
  const result=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.ok(result.submitted && result.reviewConfirmedAt);
  assert.equal(result.trialResult,null);
  assert.deepEqual(result.props.map(x=>x.start),[example.props[6].start,example.props[7].start]);
  assert.equal(result.rels.length,1);
  const records=p.getByRole('dialog',{name:'练习记录'});
  for(const span of example.props.slice(0,2)){
    await button(p,'开始新的独立练习').click();
    await field(p,'练习名称（选填）').fill(span.id==='P1'?'合同效力练习':'履行义务练习');
    await button(p,'确认开始').click();
    await revise.waitFor();
    assert.ok(await revise.isDisabled());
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
  assert.equal(await relations.locator('.teaching-status.correct').count(),1);
  await button(p,'本机练习记录').click();
  await button(records,'草稿').click();
  assert.equal(await records.getByRole('listitem').count(),2);
  await p.keyboard.press('Escape');
  await p.setViewportSize({width:1280,height:800});
  await button(p.locator('nav'),'工作概览').click();
  await button(p,'查看练习反馈').waitFor();
  await button(p,'开始练习').click();
  await p.getByRole('dialog',{name:'开始独立练习'}).waitFor();
  console.log('PASS  多草稿独立恢复、切换后撤销隔离、手机打开已提交反馈');
  console.log('PASS  直接标注、可选指南、1–4 键、空稿拦截、改界保留引用、修改重置复核、保存、双侧反馈与锁定');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('父子标签验收'),'work');
  await p.setViewportSize({width:1280,height:720});
  const sentence=example.props[1];
  const {content}=await selectText(p,{start:sentence.end-1,end:sentence.end});
  await content.dispatchEvent('mouseup');
  await p.locator('.practice-assistant [role=alert]').filter({hasText:/标点/}).waitFor();
  assert.ok(await labelKey(p,'SF').isDisabled());
  await selectText(p,sentence);
  await content.dispatchEvent('mouseup');
  await content.focus();
  await p.keyboard.press('4');
  const tag=p.locator('.practice-props .unit-label');
  assert.equal(await tag.textContent(),'GM');
  await p.locator('.label-description summary').click();
  await p.locator('.label-description').filter({hasText:/父类.*子类/}).waitFor();
  await button(p,'查看指南').click();
  await p.getByRole('dialog').locator('.example-hint').filter({hasText:/GM 一般规范判断 → GM-L 法律条文/}).waitFor();
  await button(p,'继续练习').click();
  assert.equal(await tag.textContent(),'GM','查看指南应保留已保存的选区');
  await chooseLabel(p,'GM-L');
  assert.equal(await tag.textContent(),'GM-L');
  await labelKey(p,'GM').click();
  assert.equal(await tag.textContent(),'GM','按钮和快捷键保存同一父类');

  await button(p,'调整边界').click();
  await button(p,'终点左移一字').click();
  await button(p,'确认调整').click();
  await button(p,'进入复核修订').click();
  for(const check of await p.locator('.review-checks input').all())await check.check();
  await button(p,'提交练习').click();
  await button(p,'确认提交').click();
  const row=p.getByRole('row').filter({hasText:'父类正确，缺少子类 GM-L 法律条文'});
  assert.equal(await row.locator('.feedback-difference').textContent(),'末尾少选「。」');
  await button(row,'定位标准 p2').click();
  const dialog=p.getByRole('dialog',{name:'要素原文定位'});
  const expected=example.text.slice(sentence.start,sentence.end);
  assert.deepEqual(await dialog.locator('mark').allTextContents(),[expected,expected.slice(0,-1)]);
  await captureEvidence(dialog,'漏选标点原文对照');
  console.log('PASS  快捷键和按钮保存 GM、手动细分 GM-L、点选原文核对标点及子类差异');
});

// Fractional DPR and non-overlay scrollbars used to change the available
// height on every frame while the pointer stayed still.
await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('画布稳定性验收'),'overview');
  await p.setViewportSize({width:1366,height:768});
  await button(p,'自主练习').click();
  await p.getByRole('region',{name:'标注原文'}).waitFor();
  await markFact(p,{start:41,end:43});
  await markFact(p,{start:43,end:47},false,'mouse','SM');
  await button(p,'显示论证图').click();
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
    assert.equal(await p.locator('.graph-editor-drag').count(),0);
    if(shortcut)await node.press('l');
    else await button(p,'调整布局').click();
    await button(p,'返回连线').waitFor();
    assert.equal(await p.locator('.graph-editor-error').count(),0);
    await button(p,'返回连线').click();
  }
  await checkRelationDraft(p);
  await node.click();await button(p,'图节点 p2').click();
  assert.equal(await p.locator('.graph-editor [data-relation-type=M]').getAttribute('aria-disabled'),'true');
  await button(p.locator('.graph-editor'),'取消图上操作').click();
  await button(p,'命题标注').click();
  for(const span of example.props.slice(3,11))await markFact(p,span);
  await button(p,'关系构建').click();
  await button(p.locator('.graph-editor'),'从列表连线').click();
  const list=p.locator('.relation-endpoints');
  for(const [width,height] of [[1280,720],[1440,900],[390,844]]) {
    await p.setViewportSize({width,height});
    if(width===390)await p.getByRole('tab',{name:'要素'}).click();
    await list.waitFor();
    assert.ok(await list.locator('button').count()>=3);
    await list.locator('button').last().click();
    assert.ok(await list.locator('button').last().getAttribute('aria-pressed')==='true');
    assert.ok(await list.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await list.locator('button').last().click();
    await captureEvidence(p.locator('body'),'组合成员列表-'+width);
  }
  console.log('PASS  分数像素下画布与悬浮框稳定、切换工具清除旧错误、关系表单筛选与组合成员列表自适应');
},{deviceScaleFactor:1.25});

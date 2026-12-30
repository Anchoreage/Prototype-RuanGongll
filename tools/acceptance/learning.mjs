import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,field,login,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

const desktop={width:1280,height:720};
const phone={width:390,height:844};
const sentence=span=>example.text.slice(span.start,span.end);

async function option(p,name){
  const {studio}=practiceEditor(p);
  await button(studio,'练习选项').click();
  if(name)await button(studio,name).click();
}

// Cut just the requested sentence, leaving gaps in this partial exercise.
// Recompute glyph positions after every edit as line breaks can change.
async function cut(p,{start,end}){
  const {prose}=practiceEditor(p);
  await prose.evaluate((el,offset)=>{
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      if(offset>=node.length){offset-=node.length;continue;}
      const range=document.createRange();
      range.setStart(node,offset);
      range.setEnd(node,offset+1);
      const box=el.closest('.aw-paper-view');
      box.scrollTop+=range.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientHeight/2;
      return;
    }
  },start);
  await p.mouse.click(...await glyph(prose,start,.2));
  await p.mouse.click(...await glyph(prose,end-1,.8));
}
async function markFact(p,span,label='SF'){
  const {studio,marks,mode,choose}=practiceEditor(p);
  await studio.waitFor();
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await mode('cut').click();
  await choose('cut');
  await cut(p,span);
  const mark=marks.and(p.locator('[data-start="'+span.start+'"]'));
  assert.equal(await mark.textContent(),sentence(span));
  await mode('label').click();
  await choose(label);
  await mark.press('Enter');
  assert.equal(await mark.getAttribute('data-label'),label);
}

async function pair(p){
  await markFact(p,example.props[7]);
  await markFact(p,example.props[8],'SM');
  const {mode,choose,node}=practiceEditor(p);
  await mode('graph').click();
  await choose('S');
  await node('p1').click();
  await node('p2').click();
  await mode('graph').hover();
  assert.equal(await node('r1').getAttribute('aria-description'),'S(p1, p2)');
}

// With fractional DPR and desktop scrollbars, previewing a sentence should
// not resize the canvas or move the current row on subsequent frames.
await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('画布稳定性验收'),'work',{viewport:{width:1366,height:768},mobile:true});
  const {studio,mode,choose,node,row,tool}=practiceEditor(p);
  for(const item of example.props.slice(3,7))await markFact(p,item,item.label);
  await mode('graph').click();
  const canvas=studio.locator('.graph-editor-scroll');
  await node('p1').hover();
  await row(1).locator('.aw-summary').waitFor();
  await row(1).evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
  await settled(p);
  const samples=await canvas.evaluate(async box=>{
    const frames=new Set();
    for(let i=0;i<180;i++){
      await new Promise(requestAnimationFrame);
      const tip=document.querySelector('.aw-list [aria-current]').getBoundingClientRect();
      frames.add([box.clientWidth,box.clientHeight,tip.x,tip.y,tip.height].join(','));
    }
    return frames.size;
  });
  assert.equal(samples,1,'静止时画布和左栏全文应保持稳定');
  await choose('M');
  await node('p1').click();await node('p2').click();
  assert.match(await studio.getByRole('alert').innerText(),/匹配的终点/);
  assert.equal(await node('r1').count(),0);
  await choose('J');
  assert.equal(await studio.getByRole('alert').count(),0,'切换工具应清除旧错误');
  await node('p1').click();
  await p.keyboard.press('Escape');
  assert.equal(await node('p1').getAttribute('aria-pressed'),'false');
  assert.equal(await tool('J').getAttribute('aria-pressed'),'true');
  await node('p1').click();await node('p2').click();
  const expression=id=>node(id).getAttribute('aria-description');
  assert.equal(await expression('r1'),'J(p1, p2)');
  await choose('select');
  await node('r1').click();
  await button(studio,'编辑成员').click();
  await node('p3').click();
  await button(studio,'完成').click();
  assert.equal(await expression('r1'),'J(p1, p2, p3)');
  await choose('S');
  await node('r1').click();await node('p4').click();
  assert.equal(await expression('r2'),'S(J(p1, p2, p3), p4)');
  await choose('erase');
  await node('r1').click();
  const remove=button(studio,'连同引用删除 2 条');
  await remove.waitFor();
  await button(studio,'取消图上操作').click();
  assert.equal(await studio.locator('.aw-links button').count(),2,'取消删除保留所有引用');
  await choose('erase');
  await node('r1').click();
  await remove.click();
  assert.equal(await studio.locator('.aw-links button').count(),0);
  await button(studio,'撤销').click();
  assert.equal(await expression('r2'),'S(J(p1, p2, p3), p4)');
  await choose('select');
  await node('r2').click();
  await button(studio,'换起点').click();
  await node('p2').click();
  assert.equal(await expression('r2'),'S(p2, p4)');
  await button(studio,'交换方向').click();
  assert.equal(await expression('r2'),'S(p4, p2)');
  await button(studio,'改类型').click();
  await studio.locator('[data-relation-type=A]').click();
  assert.equal(await expression('r2'),'A(p4, p2)');
  for(const [width,height] of [[1280,720],[1440,900],[390,844]]){
    await p.setViewportSize({width,height});
    if(width===390)await node('r1').tap();
    else await node('r1').click();
    await button(studio,'编辑成员').waitFor();
    assert.ok(await studio.locator('.aw-tools').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await screenshot(p,'组合成员列表-'+width);
    if(width!==390)await choose('select');else{
      await button(studio,'编辑成员').tap();
      await studio.locator('.aw-shade').waitFor({state:'hidden'});
      await node('p3').tap();
      await button(studio,'完整工具板').tap();
      await button(studio,'完成').tap();
      assert.equal(await expression('r1'),'J(p1, p2)');
    }
  }
  console.log('PASS  分数像素下画布和悬停定位稳定、取消及非法关系、组合成员、级联撤销、端点与类型编辑');
},{deviceScaleFactor:1.25});

await runBrowserCheck(async ({account,pageFor})=>{
  const actor=await account('续做定位');
  const p=await pageFor(actor,'work',{mobile:true,viewport:desktop});
  const {studio,marks,mode,choose,row,node}=practiceEditor(p);
  const selected=studio.locator('.aw-links [aria-current]');
  const source=studio.locator('.aw-paper-view');
  await pair(p);
  await option(p,'保存标注草稿');
  await option(p);
  const saved=await studio.locator('.aw-record time').getAttribute('datetime');
  await p.keyboard.press('Escape');
  await p.reload();
  await selected.waitFor();
  await screenshot(p,'重开关系构建');
  assert.equal(await mode('graph').getAttribute('aria-pressed'),'true','重开保留上次的编辑页签');
  assert.equal(await selected.getAttribute('title'),'S(p1, p2)');
  assert.equal(await node('r1').getAttribute('aria-current'),'true');
  assert.ok(await button(p,'撤销').isDisabled());
  await p.setViewportSize(phone);
  await p.reload();
  await node('r1').waitFor();
  assert.equal(await mode('graph').getAttribute('aria-pressed'),'true');
  assert.equal(await node('r1').getAttribute('aria-current'),'true');
  await checkLayout(p,'手机续做关系');
  await screenshot(p,'手机续做关系');
  await p.setViewportSize(desktop);
  await option(p,'练习记录');
  const records=p.getByRole('dialog',{name:'练习记录'});
  assert.match(await records.innerText(),/刷新.*切换练习.*退出登录.*撤销/);
  await button(records,'另存副本').click();
  await records.waitFor({state:'hidden'});
  assert.equal(await mode('label').getAttribute('aria-pressed'),'true');
  assert.equal(await studio.locator('.aw-entry[aria-current]').count(),0);
  await row(2).click();
  await p.setViewportSize({width:1280,height:520});
  await settled(p);
  const scroll=await source.evaluate(el=>{el.scrollTop=72;return el.scrollTop;});
  assert.ok(scroll>0);
  await settled(p);
  await option(p,'练习记录');
  await button(records.locator('li:not([aria-current])'),'继续练习').click();
  await selected.waitFor();
  await option(p);
  assert.equal(await studio.locator('.aw-record time').getAttribute('datetime'),saved,'浏览位置不改变内容保存时间');
  await p.keyboard.press('Escape');
  await p.locator('.studio-person').click();
  await button(p,'退出登录').click();
  await login(p,actor.username,actor.password);
  await button(p,'继续标注').click();
  await selected.waitFor();
  await option(p,'练习记录');
  await button(records.locator('li:not([aria-current])'),'继续练习').click();
  await row(2).waitFor();
  assert.equal(await row(2).getAttribute('aria-current'),'true');
  assert.ok(Math.abs(await source.evaluate(el=>el.scrollTop)-scroll)<2,'重开副本还原原文滚动位置');
  assert.equal(await row(2).locator('strong').textContent(),'SM');
  assert.equal(await row(2).locator('.aw-summary').textContent(),sentence(example.props[8]));
  assert.ok(await button(p,'撤销').isDisabled());
  await screenshot(p,'续做核对选区');
  await choose('GM');
  assert.equal(await row(2).locator('strong').textContent(),'SM','选工具不改内容');
  await marks.last().click();
  assert.equal(await row(2).locator('strong').textContent(),'GM');
  console.log('PASS  按练习恢复编辑页签、原文位置和选中对象，刷新与重登不跨稿恢复撤销历史');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('补标编号'),'work',{mobile:true,viewport:desktop});
  const {studio,mode,choose,node,row}=practiceEditor(p);
  await pair(p);
  const ids=keys=>Promise.all(keys.map(key=>node(key).getAttribute('data-graph-node')));
  const original=await ids(['p1','p2','r1']);
  await markFact(p,example.props[0],'GM');
  await mode('graph').click();
  assert.deepEqual(await ids(['p2','p3','r1']),original);
  assert.equal(await node('r1').getAttribute('aria-description'),'S(p2, p3)');
  await screenshot(p,'补标后重新编号');
  await choose('select');
  await node('r1').press('Enter');
  assert.equal(await studio.locator('.aw-links [aria-current]').getAttribute('title'),'S(p2, p3)');
  await node('p2').press('Enter');
  assert.equal(await row(2).getAttribute('aria-current'),'true');
  assert.equal(await row(2).locator('.aw-summary').innerText(),sentence(example.props[7]));
  await screenshot(p,'键盘核对关系原句');
  for(const [width,height] of [[390,844],[320,640]]){
    await p.setViewportSize({width,height});
    await node('p3').tap();
    await button(studio,'浏览命题').tap();
    assert.equal(await row(3).getAttribute('aria-current'),'true');
    assert.equal(await row(3).locator('.aw-summary').innerText(),sentence(example.props[8]));
    await checkLayout(p,'触控核对关系原句 '+width);
    await screenshot(p,'触控核对关系原句-'+width);
    await row(2).tap();
    assert.equal(await node('p2').getAttribute('aria-current'),'true');
  }
  console.log('PASS  文首补标后编号顺延，关系和原句对应不变，支持键盘、触控核对与原文定位');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const actor=await account('旧稿续做');
  const p=await pageFor(actor,'work',{viewport:desktop});
  const {studio,marks,mode,choose}=practiceEditor(p);
  const submit=button(studio,'提交并对照');
  await markFact(p,example.props[0],'GM');
  // Simulate a previous build closing halfway through its checklist. Keep
  // the same test account, draft ID, content and revision counter.
  await p.evaluate(owner=>{
    const prefix='argument-learning-v3:'+encodeURIComponent(owner)+':';
    const key=prefix+'attempt:'+localStorage.getItem(prefix+'current');
    const saved=JSON.parse(localStorage.getItem(key));
    saved.attempt.stage='revision';
    saved.attempt.reviewChecks={boundaries:true,labels:false,relations:false};
    saved.attempt.reviewConfirmedAt=null;
    localStorage.setItem(key,JSON.stringify(saved));
  },actor.id);
  await p.reload();
  await submit.waitFor();
  assert.ok(await submit.isEnabled(),'旧稿未勾完复核也能直接提交');
  assert.equal(await studio.locator('.aw-review,.review-checks').count(),0);
  await mode('label').click();
  assert.equal(await marks.first().textContent(),sentence(example.props[0]));
  assert.equal(await marks.first().getAttribute('data-label'),'GM');
  await screenshot(p,'旧稿续做-1280');
  await choose('GF');
  await marks.first().click();
  assert.equal(await marks.first().getAttribute('data-label'),'GF');
  await p.setViewportSize(phone);
  await screenshot(p,'旧稿直接提交-390');
  await submit.click();
  await p.locator('.feedback-summary').waitFor();
  await button(p,'回看原始标注').click();
  await button(studio,'返回学习反馈').waitFor();
  assert.equal(await submit.count(),0);
  await mode('label').click();
  assert.equal(await marks.first().getAttribute('data-label'),'GF','对照和回看使用本次修改后的内容');
  console.log('PASS  旧复核草稿可接续修改，手机直接提交、对照并回看');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const a=await account('同机甲'),b=await account('同机乙');
  // Keep a single tab and browser profile throughout the account switches.
  const p=await pageFor(a,'work',{viewport:desktop});
  const {studio,marks}=practiceEditor(p);
  await studio.waitFor();
  await option(p);
  await studio.locator('.aw-record').getByText('仅存当前浏览器 · 按账号区分').waitFor();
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
  await option(p,'保存标注草稿');
  await switchAccount(b);
  assert.equal(await p.getByRole('heading',{name:'最近练习'}).count(),0,'切换账号后概览不能显示上一人的练习');
  await button(p,'自主练习').click();
  await button(p,'提交并对照').waitFor();
  assert.equal(await marks.count(),0);
  assert.ok(await button(p,'撤销').isDisabled());
  await option(p,'练习记录');
  await records.getByText('暂无符合条件的记录。').waitFor();
  await screenshot(p,'换号后记录为空');
  await p.keyboard.press('Escape');
  await markFact(p,example.props[1]);
  await p.keyboard.press('Control+s');
  await p.getByText(/草稿已保存在当前浏览器/).waitFor();
  await option(p,'练习记录');
  assert.equal(await records.getByRole('listitem').count(),1,'自动保存后立即手动保存不能重复建稿');
  await p.keyboard.press('Escape');
  await p.reload();
  await studio.locator('.aw-list').getByText(example.text.slice(example.props[1].start,example.props[1].end),{exact:true}).waitFor();
  await p.evaluate(()=>localStorage.setItem('argument-learning-v2:attempt:old',JSON.stringify({name:'未归属旧稿'})));
  await switchAccount(a);
  await button(p,'继续标注').click();
  await studio.locator('.aw-list').getByText(example.text.slice(example.props[0].start,example.props[0].end),{exact:true}).waitFor();
  await option(p,'练习记录');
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
  await button(studio,'提交并对照').click();
  await studio.getByRole('alert').filter({hasText:/本机存储不可用/}).waitFor();
  assert.equal(await p.locator('.feedback-summary').count(),0,'提交保存失败应留在可编辑草稿');
  await markFact(p,example.props[1]);
  await studio.getByRole('alert').filter({hasText:/本机存储不可用/}).waitFor();
  await p.locator('.studio-person').click();
  let warning;
  p.once('dialog',async dialog=>{warning=dialog.message();await dialog.dismiss();});
  await button(p,'退出登录').click();
  assert.match(warning,/自主练习尚未保存/);
  await p.keyboard.press('Escape');
  assert.equal(await marks.count(),2);
  console.log('PASS  同浏览器双账号练习隔离、旧稿保护、快速保存、提交失败继续编辑及存储异常时取消退出');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('提交前画布'),'work',{viewport:desktop});
  const {studio,mode,node}=practiceEditor(p);
  await markFact(p,example.props[0],'GM');
  for(const span of example.props.slice(6,8))await markFact(p,span);
  await mode('graph').click();
  await node('p2').click();await node('p3').click();
  const graph=studio.locator('.aw-graph');
  async function checkGraph(name){
    await button(graph,'图节点 r1').waitFor();
    assert.ok(await button(studio,'提交并对照').isEnabled(),name+' 完整标注可直接提交');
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
  await checkGraph('完成连线-1280x720');
  await p.setViewportSize({width:1280,height:680});
  await checkGraph('缩短画布-1280x680');
  await p.setViewportSize({width:390,height:844});
  assert.equal(await mode('graph').getAttribute('aria-pressed'),'true');
  await checkGraph('切到图页-390x844');
  await p.setViewportSize({width:375,height:667});
  await checkGraph('小屏提交前-375x667');
  await p.reload();
  await checkGraph('刷新图页-375x667');
  const level=button(studio,'恢复原始大小');
  const fit=parseInt(await level.innerText());
  await button(studio,'放大').click();
  assert.ok(parseInt(await level.innerText())>fit,'仍可放大阅读');
  await level.click();
  assert.equal(await level.innerText(),'100%');
  await checkGraph('恢复原始缩放-375x667');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('学习练习验收'),'overview');
  await p.getByRole('heading',{name:'工作概览'}).waitFor();
  await p.setViewportSize({width:1280,height:720});
  await button(p,'自主练习').click();
  const {studio,mode,marks,choose,tool,row,node,setCaptions}=practiceEditor(p);
  const submit=button(studio,'提交并对照');
  await p.getByRole('region',{name:'标注原文'}).waitFor();
  assert.ok(await submit.isDisabled(),'新建练习不能空稿提交');
  assert.equal(await studio.getByRole('button',{name:/复核/}).count(),0);
  assert.equal(await marks.count(),0);
  await option(p);
  assert.ok(await button(studio,'导出标注').isDisabled());
  await p.keyboard.press('Escape');
  await p.setViewportSize({width:375,height:812});
  {
    const name='现代法科';
    await option(p,'查看指南');
    const guide=p.getByRole('dialog',{name:/标注指南/});
    await guide.getByText('一般规范判断',{exact:true}).waitFor();
    assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+' 手机指南抽屉应完整可读');
    await guide.getByText('法律条文',{exact:true}).scrollIntoViewIfNeeded();
    await captureEvidence(guide,name+'手机练习指南');
    await button(guide,'继续练习').click();
    await p.getByRole('region',{name:'标注原文'}).waitFor();
  }
  await p.setViewportSize({width:1280,height:720});
  assert.equal(await field(p,'演示角色').count(),0);
  assert.ok(await studio.evaluate(el=>el.getBoundingClientRect().top<230),'投影首屏为标注留出空间');
  await mode('graph').click();
  await studio.locator('.ge-empty').waitFor();
  await markFact(p,example.props[4]);
  assert.ok(await tool('SF').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  await marks.first().focus();
  for(const [key,label] of [['4','GM'],['3','GF'],['2','SM'],['1','SF']]){
    const old=await marks.first().getAttribute('data-label');
    await p.keyboard.press(key);
    assert.equal(await tool(label).getAttribute('aria-pressed'),'true');
    assert.equal(await marks.first().getAttribute('data-label'),old,'快捷键只换工具');
    await marks.first().press('Enter');
    assert.equal(await marks.first().getAttribute('data-label'),label);
  }
  await p.setViewportSize(phone);
  await button(studio,'浏览命题').click();
  assert.ok(await studio.evaluate(el=>
    el.querySelector('.aw-list').getBoundingClientRect().bottom<=el.querySelector('.aw-status').getBoundingClientRect().top+1
  ),'手机要素列表应止于底部状态栏上方');
  await row(1).click();
  await mode('graph').click();
  await node('p1').waitFor();
  await checkLayout(p,'手机论证图');
  await p.setViewportSize(desktop);
  for(const span of example.props.slice(5,9))await markFact(p,span);
  const visible=await studio.locator('.aw-list').evaluate(list=>{
    const bounds=list.getBoundingClientRect();
    return [...list.children].filter(item=>{
      const box=item.getBoundingClientRect();
      return box.height>0 && box.top>=bounds.top-1 && box.bottom<=Math.min(innerHeight,bounds.bottom)+1;
    }).length;
  });
  assert.ok(visible>=4,'投影首屏至少完整显示 4 个要素，实际 '+visible);
  await screenshot(p,'独立练习要素列表');
  assert.ok(await submit.isEnabled(),'标注完成后允许无关系练习提交');
  await mode('cut').click();
  await choose('select');
  for(let i=5;i>0;i--){
    await row(i).click();
    await button(studio,'移除片段 p'+i).click();
  }
  assert.equal(await marks.count(),0);
  assert.ok(await submit.isDisabled(),'删除最后一个片段后不能提交');
  await option(p,'保存标注草稿');
  await p.reload();
  assert.ok(await submit.isDisabled(),'重开空稿后仍不能提交');
  await markFact(p,example.props[6]);
  await markFact(p,example.props[7]);
  await screenshot(p,'独立练习投影');
  assert.ok(await submit.isEnabled());

  // S(p1,p2) in this partial exercise is S(p7,p8) in the reference.
  await mode('graph').click();
  await choose('S');
  const firstNode=node('p1'),formula=node('r1');
  assert.equal(await studio.locator('.aw-node-excerpt').count(),0,'关系构建默认不显示原文');
  await setCaptions(true);
  await firstNode.locator('.aw-node-excerpt').waitFor();
  await firstNode.click();
  assert.ok(await submit.isDisabled(),'尚在连线时不能提交');
  assert.equal(await firstNode.getAttribute('aria-pressed'),'true');
  await node('p2').click();
  assert.equal(await formula.getAttribute('aria-description'),'S(p1, p2)');
  assert.ok(await submit.isEnabled(),'完成连线后可以提交');
  for(const [undo,redo] of [['Control+z','Control+y'],['Meta+z','Meta+Shift+z'],['Control+z','Control+Shift+z']]){
    await firstNode.press(undo);
    await formula.waitFor({state:'detached'});
    await firstNode.press(redo);
    await formula.waitFor();
  }
  await p.setViewportSize(phone);
  await button(studio,'撤销').click();
  await formula.waitFor({state:'detached'});
  await button(studio,'重做').click();
  await formula.waitFor();
  assert.equal(await mode('graph').getAttribute('aria-pressed'),'true');
  await screenshot(p,'手机论证图撤销重做');
  await p.setViewportSize({width:320,height:640});
  const chart=studio.locator('.graph-editor-scroll');
  await button(studio,'完整工具板').click();
  await setCaptions(false);
  await studio.locator('.aw-shade').waitFor({state:'hidden'});
  assert.ok(await chart.evaluate(el=>el.clientHeight>=140),'窄屏应保留可用画布');
  assert.equal(await studio.locator('.aw-node-excerpt').count(),0);
  await formula.waitFor();
  await screenshot(p,'窄屏精简画布');
  await p.setViewportSize(desktop);
  assert.ok(await submit.isEnabled(),'撤销重做后可以直接提交');
  await p.keyboard.press('Control+s');
  await studio.getByText('草稿已保存在当前浏览器，请用此账号续做。',{exact:true}).waitFor();
  assert.ok(await p.evaluate(()=>!document.body.dispatchEvent(new KeyboardEvent('keydown',{
    key:'s',metaKey:true,bubbles:true,cancelable:true
  }))),'⌘ S 由编辑器接管');
  await option(p,'保存标注草稿');
  await p.reload();
  await formula.waitFor();
  assert.ok(await submit.isEnabled(),'重开草稿后可以直接提交');
  await mode('cut').click();
  await choose('adjust');
  const firstItem=marks.first();
  const originalText=await firstItem.textContent();
  const firstId=await firstItem.getAttribute('data-proposition-id');
  const endLine=firstItem.getByRole('button',{name:'调整 p1 终点',exact:true});
  await endLine.press('Enter');
  assert.equal(await endLine.getAttribute('aria-pressed'),'true');
  await endLine.press('End');
  await endLine.press('Enter');
  await studio.getByText(/界线不能越过相邻片段/).waitFor();
  assert.equal(await firstItem.textContent(),originalText);
  await choose('adjust');
  await endLine.press('Enter');
  await endLine.press('ArrowLeft');
  await endLine.press('Enter');
  assert.equal(await firstItem.textContent(),originalText.slice(0,-1));
  assert.equal(await firstItem.getAttribute('data-proposition-id'),firstId);
  await mode('graph').click();
  assert.equal(await formula.getAttribute('aria-description'),'S(p1, p2)');
  assert.ok(await submit.isEnabled(),'合法改界仍可提交');
  await button(studio,'撤销').click();
  await mode('label').click();
  assert.equal(await firstItem.textContent(),originalText);
  await mode('graph').click();
  await formula.waitFor();
  await submit.click();
  assert.equal(await p.getByRole('dialog').count(),0,'提交直接查看对照，无需二次确认');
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
  const original=example.text.slice(example.props[7].start,example.props[7].end);
  assert.deepEqual(await location.locator('mark').allTextContents(),[original,original]);
  await button(location,'关闭详情').click();
  await captureEvidence(summary,'个人学习反馈');
  await p.setViewportSize({width:375,height:812});
  {
    const name='现代法科';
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
  await button(studio,'返回学习反馈').waitFor();
  await mode('graph').click();
  await node('p1').press('Control+z');
  assert.equal(await button(studio,'撤销').count(),0);
  assert.equal(await tool('S').count(),0,'撤销不能解锁已提交的练习');
  const pending=p.waitForEvent('download');
  await option(p,'导出标注');
  const download=await pending;
  const result=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.ok(result.submitted && result.submittedAt);
  assert.equal(result.stage,'annotation');
  assert.ok(!result.reviewConfirmedAt,'直接提交不能生成不存在的复核确认时间');
  assert.equal(result.trialResult,null);
  assert.deepEqual(result.props.map(x=>x.start),[example.props[6].start,example.props[7].start]);
  assert.equal(result.rels.length,1);
  const records=p.getByRole('dialog',{name:'练习记录'});
  for(const span of example.props.slice(0,2)){
    await option(p,'开始新的独立练习');
    await field(p,'练习名称（选填）').fill(span.id==='P1'?'合同效力练习':'履行义务练习');
    await button(p,'确认开始').click();
    await submit.waitFor();
    assert.ok(await submit.isDisabled(),'新稿不沿用已提交练习的状态');
    assert.equal(await marks.count(),0);
    await markFact(p,span);
  }
  await p.reload();
  await option(p,'练习记录');
  assert.equal(await records.getByRole('listitem').count(),3,'提交、对照和回看不应创建额外记录');
  await button(records,'草稿').click();
  assert.equal(await records.getByRole('listitem').count(),2);
  await button(records.locator('li:not([aria-current])').filter({hasText:'合同效力练习'}),'继续练习').click();
  const earlier=example.props[0];
  await studio.locator('.aw-list').getByText(example.text.slice(earlier.start,earlier.end),{exact:true}).waitFor();
  assert.ok(await button(p,'撤销').isDisabled(),'不可跨练习撤销');
  await p.reload();
  await studio.locator('.aw-list').getByText(example.text.slice(earlier.start,earlier.end),{exact:true}).waitFor();
  await p.setViewportSize({width:375,height:812});
  await option(p,'练习记录');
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
  console.log('PASS  直接标注、可选指南、1–4 键、空稿和未完成连线拦截、改界保留引用、保存、直接提交并对照与锁定');
});

await runBrowserCheck(async ({account,pageFor})=>{
  const p=await pageFor(await account('父子标签验收'),'work',{viewport:desktop});
  const {studio,mode,prose,marks,choose}=practiceEditor(p);
  const submit=button(studio,'提交并对照');
  const span=example.props[1];
  await studio.waitFor();
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await cut(p,{start:span.end-1,end:span.end});
  await studio.getByText(/标点或空白/).waitFor();
  assert.equal(await marks.count(),0);
  await cut(p,span);
  assert.ok(await submit.isDisabled(),'存在未标注片段时禁止提交');
  await mode('label').click();
  const mark=marks.first();
  await mark.press('4');
  await mark.press('Enter');
  assert.equal(await mark.getAttribute('data-label'),'GM');
  await option(p,'查看指南');
  await p.getByRole('dialog').getByText('GM-L',{exact:true}).waitFor();
  await button(p,'继续练习').click();
  assert.equal(await mark.getAttribute('data-label'),'GM','查看指南应保留已保存的选区');
  await choose('GM-L');await mark.click();
  assert.equal(await mark.getAttribute('data-label'),'GM-L');
  await choose('GM');await mark.click();
  assert.equal(await mark.getAttribute('data-label'),'GM','按钮和快捷键保存同一父类');

  await mode('cut').click();
  await choose('adjust');
  await mark.locator('[data-edge=end]').click();
  await p.mouse.click(...await glyph(prose,span.end-2));
  assert.equal(await mark.textContent(),sentence(span).slice(0,-1));
  await submit.click();
  const row=p.getByRole('row').filter({hasText:'父类正确，缺少子类 GM-L 法律条文'});
  assert.equal(await row.locator('.feedback-difference').textContent(),'末尾少选「。」');
  await button(row,'定位标准 p2').click();
  const dialog=p.getByRole('dialog',{name:'要素原文定位'});
  const expected=sentence(span);
  assert.deepEqual(await dialog.locator('mark').allTextContents(),[expected,expected.slice(0,-1)]);
  await captureEvidence(dialog,'漏选标点原文对照');
  console.log('PASS  快捷键和按钮保存 GM、手动细分 GM-L、点选原文核对标点及子类差异');
});

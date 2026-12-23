import assert from 'node:assert/strict';
import {button,field,captureEvidence,linkNodes,runBrowserCheck} from './session.mjs';
import {assignLabel} from './support/labels.mjs';
import {checkLayout,controls,screenshot,settled} from './support/layout.mjs';
import {lesson} from '../../src/lessonProgress.js';

async function cutExample(p){
  const add=button(p,'加入所选片段');
  // Compare layout positions independently of focus scrolling and the theme's hover lift.
  const offset=()=>add.evaluate(el=>{
    let top=0;
    for(let node=el;node;node=node.offsetParent)top+=node.offsetTop;
    return top;
  });
  await add.waitFor();
  await p.locator('.login-welcome').waitFor({state:'detached'});
  await settled(p);
  const top=await offset();
  const source=field(p,'裁判理由原文');
  for(const {start,end} of lesson.final.props){
    // Chromium 151 leaves Shift+Right at [0,0] in the read-only field.
    // Set the native range and notify React via a key that preserves it.
    await source.evaluate((el,{start,end})=>{
      el.focus();
      el.setSelectionRange(start,end,'forward');
    },{start,end});
    await source.press('Shift');
    assert.deepEqual(await source.evaluate(el=>[el.selectionStart,el.selectionEnd]),[start,end]);
    await p.getByText('将加入「'+lesson.text.slice(start,end)+'」',{exact:true}).waitFor();
    assert.equal(await offset(),top,'选中文字不能推移加入按钮');
    await add.click();
  }
  await settled(p);
  assert.equal(await offset(),top,'完成切割不能推移加入按钮');
}

async function checkCuts(p,width){
  const list=p.locator('.tutorial .case-spans');
  const name='教程切割-'+width;
  const positions=async()=>{
    await settled(p);
    return list.evaluate(el=>[...el.children].map(row=>{
      const top=el.getBoundingClientRect().top;
      return [...row.querySelectorAll(':scope > div > button')].map(button=>{
        const r=button.getBoundingClientRect();
        return [r.x,r.y-top,r.width,r.height];
      });
    }));
  };
  const initial=await positions();
  assert.equal(initial.length,3);
  for(const row of initial){
    assert.equal(row.length,3);
    assert.deepEqual(row.map(([x,,w])=>[x,w]),initial[0].map(([x,,w])=>[x,w]),name+' 各列对齐');
    assert.ok(row.every(([,y,,h])=>y===row[0][1] && h===row[0][3]),name+' 操作不折行');
  }
  await button(p,'定位片段 2').click();
  assert.equal(await list.locator('li[aria-current]>span').textContent(),'乙尚未支付印刷费。');
  assert.deepEqual(await positions(),initial,name+' 改选片段不能移动按钮');
  await list.scrollIntoViewIfNeeded();
  await screenshot(p,name);
  assert.equal((await controls(list.locator('li > div > button'))).length,9);
  const more=button(p,'片段 2 的更多操作');
  const popup=p.getByRole('group',{name:'片段 2 的更多操作'});
  await more.click();
  await popup.waitFor();
  await screenshot(p,name+'-更多');
  assert.equal((await controls(popup.locator('button'))).length,4);
  assert.deepEqual(await positions(),initial,name+' 打开更多不能推移列表');
  await p.keyboard.press('Escape');
  await popup.waitFor({state:'hidden'});
  assert.ok(await more.evaluate(el=>document.activeElement===el));
  await more.click();
  await button(popup,'移动共享分界').click();
  await p.getByRole('dialog',{name:'移动共享分界'}).waitFor();
  await button(p,'取消').click();
  await button(p,'调整片段 2 的边界').click();
  await button(p,'取消调整').click();
  await button(p,'片段 3 的更多操作').click();
  await button(p,'拆分片段').click();
  await button(p,'确认拆分').click();
  assert.equal(await list.locator('li').count(),4);
  await button(p,'撤销').click();
  assert.equal(await list.locator('li').count(),3);
  await button(p,'片段 1 的更多操作').click();
  await button(p,'合并片段 1 与 2').click();
  assert.equal(await list.locator('li').count(),2);
  await button(p,'撤销').click();
  await more.click();
  await button(p,'移除片段 2').click();
  assert.equal(await list.locator('li').count(),2);
  await button(p,'撤销').click();
  assert.deepEqual(await positions(),initial);
  if(width===1365){
    await p.setViewportSize({width:970,height:920});
    const separator=p.getByRole('separator',{name:'调整原文栏宽度'});
    await separator.press('End');
    await settled(p);
    assert.ok(await list.evaluate(el=>el.clientWidth<270 && el.scrollWidth<=el.clientWidth));
    assert.equal((await controls(list.locator('li > div > button'))).length,9);
    await screenshot(p,name+'-窄栏');
    await separator.press('Enter');
    await p.setViewportSize({width,height:920});
    assert.deepEqual(await positions(),initial);
  }
  await checkLayout(p,name);
}

await runBrowserCheck(async({account,pageFor})=>{
  const student=await account('教程测试');
  const p=await pageFor(student,'guide');
  const click=name=>button(p,name).click();
  const requests=[];
  p.on('request',request=>{if(request.url().includes('/api/standards')||request.method()==='POST')requests.push(request.url());});
  await click('互动教程');
  await click('跳过');
  await p.reload();
  await p.locator('.label-board').waitFor();
  assert.equal(await p.locator('.lesson-chapters [aria-current]').textContent(),'2贴标签');
  await p.locator('.lesson-chapters button').first().click();
  await cutExample(p);
  await checkCuts(p,1365);
  await click('下一步');
  for(const [i,prop] of lesson.final.props.entries())await assignLabel(p,i+1,prop.label);
  await click('下一步');
  await button(p,'图节点 p1').waitFor();
  await captureEvidence(p,'教程组合');
  await linkNodes(p,'p1','p2','J');
  await click('下一步');
  await linkNodes(p,'r1','p3','S');
  await click('下一步');
  await click('选择图中关系修改');await click('图节点 r2');
  await click('移除选中的关系');await click('撤销');await click('下一步');
  await click('模拟提交');
  await p.getByRole('heading',{name:'教程已完成'}).waitFor();
  await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
  await click('重新练习');
  assert.equal(await p.locator('.lesson-chapters .case-sr').count(),0);
  await p.setViewportSize({width:390,height:844});
  await p.locator('.lesson-chapters button').nth(2).click();
  await button(p,'图节点 p1').waitFor();
  await captureEvidence(p,'教程手机');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await click('退出教程');
  await p.locator('.guide-grid').first().waitFor();
  assert.deepEqual(requests,[]);
  for(const [width,height] of [[390,844],[320,640]]){
    const phone=await pageFor(student,'tutorial',{mobile:true,viewport:{width,height}});
    await cutExample(phone);
    await checkCuts(phone,width);
    await phone.context().close();
  }
  console.log('PASS  跳章与续学、逐项达标、编辑与撤销、模拟反馈，教程不读取真实作业');
});

import assert from 'node:assert/strict';
import {button,field,captureEvidence,linkNodes,runBrowserCheck} from './session.mjs';
import {assignLabel} from './support/labels.mjs';
import {lesson} from '../../src/lessonProgress.js';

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
  for(const span of lesson.final.props){
    await field(p,'裁判理由原文').evaluate((el,{start,end})=>{el.focus();el.setSelectionRange(start,end);},span);
    await click('加入所选片段');
  }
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
  console.log('PASS  跳章与续学、逐项达标、编辑与撤销、模拟反馈，教程不读取真实作业');
});

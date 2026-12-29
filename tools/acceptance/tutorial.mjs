import assert from 'node:assert/strict';
import {button,runBrowserCheck} from './session.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';
import {checkLayout,controls,screenshot,settled} from './support/layout.mjs';
import {chapters,lesson} from '../../src/lessonProgress.js';

const sentences=lesson.final.props.map(p=>lesson.text.slice(p.start,p.end));
const modes=['cut','label','graph','graph','graph','graph'];

async function lessonRun(p,width){
  const mobile=width<600;
  const {studio,prose,marks,tool,choose,node,row}=practiceEditor(p);
  const press=locator=>mobile?locator.tap():locator.click();
  const action=name=>press(button(p,name));
  const menu=button(studio,'教程选项');
  const chaptersMenu=p.locator('.lesson-chapters button');
  const completed=p.getByRole('group',{name:'教程章节'}).getByRole('button',{name:/已完成$/});
  const next=studio.locator('.aw-primary');
  const point=async offset=>{
    const pos=await glyph(prose,offset);
    return mobile?p.touchscreen.tap(...pos):p.mouse.click(...pos);
  };
  const option=async name=>{await press(menu);await action(name);};
  const stage=async i=>{
    await studio.locator('.aw-stage').filter({hasText:chapters[i]}).waitFor();
    assert.equal(await studio.getAttribute('data-mode'),modes[i]);
    assert.equal(await studio.locator('button[data-mode]').count(),0,'教程只开放当前章节的视图');
    assert.ok((await studio.locator('.aw-message').innerText()).trim());
    assert.equal(await next.isDisabled(),i!==5,'新章节应按实际任务进度解锁');
    await settled(p);
    await controls(studio.locator('.aw-toolbar button,.aw-quick button'));
    assert.ok(await studio.locator('.aw-message span').evaluate(el=>
      el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1),'章节提示应能完整阅读');
  };
  const advance=async i=>{await press(next);await stage(i);};
  const requests=[];
  p.on('request',r=>{if(r.url().includes('/api/standards') || r.method()==='POST')requests.push(r.url());});
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  if(!mobile){
    await action('互动教程');
    await option('跳过');
    await stage(1);
    await p.reload();
    await stage(1);
    await press(menu);
    assert.equal(await chaptersMenu.count(),chapters.length);
    assert.equal(await chaptersMenu.nth(1).getAttribute('aria-current'),'step');
    assert.equal(await completed.count(),0,'跳过不能算作完成');
    await screenshot(p,'教程章节');
    await p.keyboard.press('Escape');
    assert.ok(await menu.evaluate(el=>el===document.activeElement));
    await press(menu);await press(chaptersMenu.last());
    await stage(5);
    await action('模拟提交');
    await p.getByRole('heading',{name:'模拟提交成功'}).waitFor();
    await action('补做跳过的章节');
  }
  await stage(0);
  assert.equal(await prose.textContent(),lesson.text);
  await choose('cut');
  await point(0);await point(2);
  await option('重试');
  await stage(0);
  assert.equal(await marks.count(),0);
  assert.ok(await button(studio,'撤销').isDisabled(),'重试不能恢复上一轮编辑');
  // Both the glyph positions and the controls must stay put when a pending
  // boundary, an instruction, or a completed selection changes.
  const positions=()=>Promise.all([glyph(prose,0),glyph(prose,lesson.text.length-1),
    tool('cut',mobile).boundingBox(),next.boundingBox()]);
  const initial=await positions();
  async function unmoved(reason){
    const after=await positions();
    // Splitting a text run may change its subpixel rounding in Chromium.
    for(const i of [0,1])assert.ok(Math.abs(initial[i][0]-after[i][0])<.25 && initial[i][1]===after[i][1],reason);
    assert.deepEqual(after.slice(2),initial.slice(2),reason);
  }
  for(const [i,{start,end}] of lesson.final.props.entries()){
    await point(start);
    assert.equal(await marks.count(),i);
    await unmoved('选起点不能推移原文或工具');
    await point(end-1);
    assert.deepEqual(await marks.allTextContents(),sentences.slice(0,i+1));
    await unmoved('切割不能推移原文或工具');
  }
  await action('撤销');
  assert.equal(await marks.count(),2);
  assert.ok(await next.isDisabled());
  await action('重做');
  assert.deepEqual(await marks.allTextContents(),sentences);
  await unmoved('撤销重做不能推移原文或工具');
  if(mobile)await action('浏览命题');
  await press(row(2));
  assert.equal(await marks.nth(1).getAttribute('aria-current'),'true');
  assert.equal(await tool('cut',mobile).getAttribute('aria-pressed'),'true');
  await screenshot(p,'教程切割-'+width);
  if(!mobile){
    const divider=studio.getByRole('separator',{name:'命题栏宽度'});
    await divider.press('Home');await settled(p);
    assert.equal(await divider.getAttribute('aria-valuenow'),'104');
    assert.equal((await controls(studio.locator('.aw-list button'))).length,3);
    await screenshot(p,'教程切割-窄栏');
    await divider.press('End');await settled(p);
    await choose('adjust');
    await marks.first().locator('[data-edge=end]').dblclick();
    await p.keyboard.press('ArrowLeft');
    assert.equal(await marks.nth(1).textContent(),'。'+sentences[1]);
    await p.keyboard.press('Control+z');
    assert.deepEqual(await marks.allTextContents(),sentences);
  }
  await choose('cancel');
  await press(button(studio,'合并 p1 和 p2'));
  assert.deepEqual(await marks.allTextContents(),[sentences[0]+sentences[1],sentences[2]]);
  await action('撤销');
  await point(lesson.final.props[1].start+2);
  assert.deepEqual(await marks.allTextContents(),[sentences[0],sentences[2]]);
  await action('撤销');
  await choose('cut');await point(0);await point(2);
  assert.equal(await marks.count(),4);
  await action('撤销');
  assert.deepEqual(await marks.allTextContents(),sentences);
  await checkLayout(p,'教程切割-'+width);

  await advance(1);
  await press(menu);
  const achieved=await completed.evaluateAll(rows=>rows.map(el=>el.getAttribute('aria-label')));
  assert.deepEqual(achieved,mobile?['1 切割 已完成']:['1 切割 已完成','6 反馈 已完成'],'补做时保留此前完成的反馈章');
  assert.equal(await completed.first().innerText(),'切割','完成状态只显示勾号，保留读屏文字');
  await press(menu);
  await choose('SF');
  for(const {start} of lesson.final.props)await point(start+1);
  assert.ok(await next.isDisabled(),'选错结论标签不能进入组合章节');
  await choose('SM');await point(lesson.final.props[2].start+1);
  assert.deepEqual(await marks.evaluateAll(els=>els.map(m=>m.dataset.label)),['SF','SF','SM']);
  await screenshot(p,'教程贴标签-'+width);
  await advance(2);
  await choose('J');
  await press(node('p1'));await press(node('p2'));
  assert.equal(await node('r1').getAttribute('aria-description'),'J(p1, p2)');
  await studio.locator('[data-joint-motion]').waitFor({state:'detached'});
  await screenshot(p,'教程组合-'+width);
  await advance(3);
  await choose('S');await press(node('r1'));await press(node('p3'));
  assert.equal(await node('r2').getAttribute('aria-description'),'S(J(p1, p2), p3)');
  await advance(4);
  await choose('erase');await press(node('r2'));
  assert.equal(await node('r2').count(),0);
  assert.ok(await next.isDisabled());
  if(!mobile){
    await choose('S');await press(node('r1'));await press(node('p3'));
    assert.equal(await node('r2').getAttribute('aria-description'),'S(J(p1, p2), p3)');
    assert.ok(await next.isDisabled(),'手动重画同一条支持关系不能替代撤销练习');
    await action('撤销');
    assert.equal(await node('r2').count(),0);
    assert.ok(await next.isDisabled());
  }
  await action('撤销');
  assert.equal(await node('r2').getAttribute('aria-description'),'S(J(p1, p2), p3)');
  await advance(5);
  await choose('S');await press(node('p1'));
  assert.ok(await next.isDisabled(),'未完成连线时不能模拟提交');
  await press(node('p1'));
  await screenshot(p,'教程提交-'+width);
  await checkLayout(p,'教程关系-'+width);
  await action('模拟提交');
  await p.getByRole('heading',{name:'教程已完成'}).waitFor();
  await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
  assert.deepEqual(await p.locator('.teach-summary strong').allTextContents(),['3 / 3 个','3 / 3 个','2 / 2 条']);
  assert.equal(await completed.count(),chapters.length);
  await screenshot(p,'教程反馈-'+width);
  await action('重新练习');
  await stage(0);
  await press(menu);
  assert.equal(await completed.count(),0);
  await action('退出教程');
  await p.locator('.guide-grid').first().waitFor();
  assert.deepEqual(requests,[],'模拟提交不读写真实作业');
}

await runBrowserCheck(async({account,pageFor})=>{
  const student=await account('教程测试');
  for(const [width,height] of [[1365,920],[390,844],[320,640]]){
    const mobile=width<600;
    const p=await pageFor(student,mobile?'tutorial':'guide',{mobile,viewport:{width,height}});
    try{await lessonRun(p,width);}finally{await p.context().close();}
  }
  console.log('PASS  教程桌面与触屏点切、刷标、组合、支持、擦除撤销及模拟反馈，跳章可续学、补做，练习不访问正式作业');
});

import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

// Sample what was actually drawn in the viewport, independently of the
// animation clock, path implementation, and screenshot capture speed.
async function observeMotion(studio){
  const log=await studio.evaluateHandle(root=>{
    const samples=[];
    let frame;
    function sample(){
      const motion=root.querySelector('svg [data-identity-motion]');
      if(motion)samples.push({boxes:Array.from(motion.querySelectorAll('[data-merge-source]'),el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return [x+width/2,y+height/2];
      }),wires:Array.from(root.querySelectorAll('.ge-edge'),el=>el.getAttribute('d')).join('|')});
      frame=requestAnimationFrame(sample);
    }
    sample();
    return ()=>{cancelAnimationFrame(frame);return samples;};
  });
  return async()=>{
    const samples=await log.evaluate(stop=>stop());
    await log.dispose();
    return samples;
  };
}

await runBrowserCheck(async({account,pageFor})=>{
  const p=await pageFor(await account('同一关系合并'),'work',{viewport:{width:1440,height:900}});
  await p.emulateMedia({reducedMotion:'no-preference'});
  const {studio,prose,mode,marks,choose,node,row}=practiceEditor(p);
  const motion=studio.locator('svg [data-identity-motion]');
  const pair=node('p1/p2');
  const position=id=>node(id).getAttribute('transform');
  const expression=id=>node(id).getAttribute('aria-description');
  async function finished(){
    await settled(p);
    await motion.waitFor({state:'detached'});
  }
  await prose.waitFor();
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await choose('cut');
  for(const {start,end} of example.props.slice(0,5)){
    await p.mouse.click(...await glyph(prose,start));
    await p.mouse.click(...await glyph(prose,end-1));
  }
  await mode('label').click();await choose('SF');
  for(const mark of await marks.all())await mark.click();
  await mode('graph').click();await choose('I');
  await settled(p);
  const before=await Promise.all(['p1','p2','p5'].map(position));
  const stop=await observeMotion(studio);
  await node('p1').dragTo(node('p2'));
  await motion.waitFor({state:'attached'});
  await screenshot(p,'同一关系-合并中');
  await finished();
  const frames=(await stop()).map(sample=>sample.boxes).filter(boxes=>boxes.length===2);
  assert.ok(frames.length>=3,'至少三帧能看到两个原节点靠拢');
  const distance=([x,y],[u,v])=>Math.hypot(x-u,y-v);
  const [a,b]=frames[0];
  assert.ok(frames.some(([c,d])=>distance(a,c)>5 && distance(b,d)>5 &&
    distance(c,d)<distance(a,b)*.75),'两个矩形都应向合并位置移动');
  await pair.waitFor();
  assert.equal(await studio.locator('[data-graph-node]').count(),4,'两命题合为一个矩形，不另画 I 节点');
  assert.equal(await studio.locator('.ge-edge').count(),0,'同一关系不留独立连线');
  assert.equal(await position('p5'),before[2],'其余命题保持原位');
  assert.equal(await studio.locator('.aw-entry').count(),5,'原文命题仍分别可查');
  assert.equal(await row(2).getAttribute('aria-current'),'true','合并后定位代表命题');
  assert.equal(await pair.evaluate(el=>getComputedStyle(el).opacity),'1','合并完成后只留下可交互的正式节点');
  await screenshot(p,'同一关系-合并后');
  for(const i of [1,2]){
    await row(i).click();
    assert.equal(await row(i).getAttribute('aria-current'),'true');
    assert.equal(await pair.getAttribute('aria-current'),'true','两个成员都能定位同一框');
  }
  await button(studio,'撤销').click();await finished();
  assert.deepEqual(await Promise.all(['p1','p2','p5'].map(position)),before,'一次撤销恢复两端原位');
  await button(studio,'重做').click();await finished();
  await choose('S');
  await pair.click();await node('p5').click();
  assert.equal(await expression('r2'),'S(p2, p5)','从合并框继续标注，引用最大序号命题');
  await choose('I');
  await pair.dragTo(node('p5'));
  await studio.getByRole('alert').waitFor();
  assert.equal(await motion.count(),0,'不通过校验的同一关系不能播放合并');
  assert.equal(await pair.count(),1);
  assert.equal(await node('p5').count(),1);
  await choose('select');
  await studio.locator('.aw-links [data-number=r1]').click();
  const stopSplit=await observeMotion(studio);
  await button(studio,'解散关系').click();
  await studio.locator('[data-identity-motion="split"]').waitFor({state:'attached'});
  await screenshot(p,'同一关系-解散中');
  await finished();
  const split=(await stopSplit()).filter(({boxes})=>boxes.length===2);
  assert.ok(split.length>=3,'至少三帧能看到合并框分开');
  const [left,right]=split[0].boxes;
  assert.ok(distance(left,right)<3,'解散的两个矩形应从同一位置出发');
  assert.ok(split.some(({boxes:[c,d]})=>distance(left,c)>5 && distance(right,d)>5 &&
    distance(c,d)>20),'两个矩形都应向外移动');
  assert.ok(new Set(split.map(sample=>sample.wires)).size>=3,'解散时已有连线应跟随节点移动');
  const paths=(selector='.ge-edge')=>studio.locator(selector).evaluateAll(els=>els.map(el=>el.getAttribute('d')));
  assert.deepEqual(await paths(),await paths('.ge-edge-hit'),'解散完成后连线应与交互区域重合');
  assert.deepEqual(await Promise.all(['p1','p2','p5'].map(position)),before,'解散完成后两端回到原位，其他命题不动');
  for(const id of ['p1','p2'])assert.equal(await node(id).evaluate(el=>getComputedStyle(el).opacity),'1');
  assert.equal(await pair.count(),0);
  assert.equal(await studio.locator('.graph-object.prop').count(),5);
  assert.equal(await expression('r1'),'S(p2, p5)','解散后保留原有支持关系');
  await button(studio,'撤销').click();await finished();
  console.log('PASS  拖线后双矩形合拢、单框定位、撤销重做、继续连线与解散');

  await choose('A');
  await node('p5').click();await node('p3').click();
  assert.equal(await expression('r3'),'A(p5, p3)');
  const originalWires=await paths();
  await choose('I');
  await node('p4').click();await node('p3').click();
  await motion.waitFor({state:'attached'});
  await p.keyboard.press('Control+z');
  await finished();
  assert.equal(await node('p3/p4').count(),0);
  assert.equal(await expression('r3'),'A(p5, p3)');
  assert.deepEqual(await paths(),originalWires,'合并期间撤销应恢复原来的实际路径');
  await p.emulateMedia({reducedMotion:'reduce'});
  const reduced=await observeMotion(studio);
  await choose('I');
  await node('p3').click();await node('p4').click();
  await node('p3/p4').waitFor();
  assert.equal(await expression('r3'),'A(p5, p4)','既有引用切换到合并框');
  await pair.dragTo(node('p3/p4'));
  const group='p1/p2/p3/p4';
  await node(group).waitFor();
  await finished();
  await button(studio,'撤销').click();await finished();
  await pair.waitFor();await node('p3/p4').waitFor();
  await button(studio,'重做').click();await finished();
  await node(group).waitFor();
  assert.equal((await reduced()).length,0,'减少动态效果下直接合并与拆分');
  assert.equal(await studio.locator('.graph-object.prop').count(),2);
  assert.equal(await expression('r2'),'S(p4, p5)');
  assert.equal(await expression('r3'),'A(p5, p4)');
  assert.equal(await studio.locator('.ge-edge').count(),4,'两条有向关系均保留两段连线');
  await screenshot(p,'同一关系-跨组合并及既有引用');
  const saved=await position(group);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.reload();
  await node(group).waitFor();await settled(p);
  assert.equal(await motion.count(),0,'重新打开既有分组不重播合并');
  assert.equal(await position(group),saved);
  assert.equal(await expression('r2'),'S(p4, p5)');
  await choose('select');
  const merged=node(group);
  await merged.click();
  await button(studio,'解散关系').waitFor();
  await button(studio,'显示命题文字').click();
  assert.equal(await merged.locator('.aw-node-excerpt').count(),1);
  await merged.press('ArrowRight');
  assert.notEqual(await position(group),saved,'合并节点仍是可移动的完整对象');
  const moved=await position(group);
  const cancelSplit=await observeMotion(studio);
  await button(studio,'解散关系').click();
  await button(studio,'确认解散').waitFor();
  await button(studio,'取消图上操作').click();
  assert.equal((await cancelSplit()).length,0,'取消解散时不应播放动画');
  assert.equal(await position(group),moved);
  await button(studio,'解散关系').click();
  await button(studio,'确认解散').click();
  await studio.locator('[data-identity-motion="split"] .aw-node-excerpt').first().waitFor({state:'attached'});
  await finished();
  await pair.waitFor();await node('p3/p4').waitFor();
  assert.equal(await expression('r2'),'S(p2, p5)','解散跨组关系后恢复对原分组的引用');
  await button(studio,'撤销').click();await finished();
  assert.equal(await position(group),moved,'撤销解散后恢复移动过的合并框');
  await button(studio,'隐藏命题文字').click();
  assert.equal(await position(group),moved);
  await button(studio,'提交并对照').click();
  await button(p,'回看原始标注').click();
  await merged.waitFor();await settled(p);
  assert.equal(await position(group),moved,'只读回看保留分组和位置');
  assert.equal(await motion.count(),0);
  assert.equal(await studio.locator('[data-graph-node]').count(),4);
  await checkLayout(p,'同一关系合并与重开');
  console.log('PASS  减少动态效果、同一组传递合并、已有引用归一及重新加载');
});

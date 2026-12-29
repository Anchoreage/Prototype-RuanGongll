import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// Observe the actual cards, including their rendered transforms. A moving
// marker or a single jump to the final layout must not satisfy the check.
async function observe(studio){
  const log=await studio.evaluateHandle(root=>{
    const positions=()=>Object.fromEntries(Array.from(root.querySelectorAll('svg [data-graph-node]'),el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return [el.dataset.number,{x:x+width/2,y:y+height/2,height}];
    }));
    const frames=[];
    let frame;
    function sample(){
      const motion=root.querySelector('svg [data-joint-motion]');
      if(motion)frames.push({kind:motion.dataset.jointMotion,...positions()});
      frame=requestAnimationFrame(sample);
    }
    sample();
    return {positions,stop(){cancelAnimationFrame(frame);return frames;}};
  });
  return {
    positions:()=>log.evaluate(rec=>rec.positions()),
    async stop(){
      const frames=await log.evaluate(rec=>rec.stop());
      await log.dispose();
      return frames;
    }
  };
}

await runBrowserCheck(async({account,pageFor})=>{
  const p=await pageFor(await account('组合聚拢'),'work',{viewport:{width:1440,height:900}});
  await p.emulateMedia({reducedMotion:'no-preference'});
  const {studio,prose,mode,marks,choose,node}=practiceEditor(p);
  await prose.waitFor();
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await choose('cut');
  for(const {start,end} of example.props.slice(0,3)){
    await p.mouse.click(...await glyph(prose,start));
    await p.mouse.click(...await glyph(prose,end-1));
  }
  await mode('label').click();await choose('SF');
  for(const mark of await marks.all())await mark.click();
  await mode('graph').click();await choose('J');await settled(p);

  async function transition(kind,action){
    const rec=await observe(studio);
    const start=await rec.positions();
    await action();
    const motion=studio.locator('svg [data-joint-motion="'+kind+'"]');
    await motion.waitFor({state:'attached'});
    await motion.waitFor({state:'detached'});
    await settled(p);
    const end=await rec.positions();
    const frames=await rec.stop();
    assert.ok([...frames,end].every(f=>distance(f.p3,start.p3)<2),'无关命题应保持原位');
    for(const id of ['p1','p2']){
      const midway=frames.filter(f=>f.kind===kind && distance(f[id],start[id])>3 && distance(f[id],end[id])>3);
      assert.ok(new Set(midway.map(f=>Math.round(distance(f[id],start[id])))).size>=3,
        kind+' 时 '+id+' 应实际经过多个中间位置');
    }
    return {start,end};
  }

  const {start:original,end:joined}=await transition('join',()=>node('p1').dragTo(node('p2')));
  assert.equal(await node('r1').getAttribute('aria-description'),'J(p1, p2)');
  assert.equal(await studio.locator('.graph-object.prop').count(),3,'组合保留独立命题框');
  assert.equal(await studio.locator('.ge-edge').count(),2,'两个成员均连接到组合节点');
  const {p1,p2,r1}=joined;
  const [top,bottom]=[p1,p2].sort((a,b)=>a.y-b.y);
  assert.ok(top.y+top.height/2<r1.y-r1.height/2 && bottom.y-bottom.height/2>r1.y+r1.height/2,
    '两个矩形分列组合节点上下且互不重叠');
  for(const id of ['p1','p2']){
    assert.ok(Math.abs(joined[id].x-r1.x)<2,'组合成员与组合节点纵向对齐');
    assert.ok(distance(joined[id],r1)<distance(original[id],r1),'两个成员均向组合节点靠近');
  }
  await screenshot(p,'组合-上下聚拢');
  await choose('select');await node('r1').click();
  const {end:restored}=await transition('split',()=>button(studio,'解散关系').click());
  assert.equal(await studio.locator('.ge-edge').count(),0);
  assert.equal(restored.r1,undefined);
  for(const id of ['p1','p2','p3'])assert.ok(distance(restored[id],original[id])<2,id+' 应回到原位');
  await screenshot(p,'组合-解散归位');

  await p.emulateMedia({reducedMotion:'reduce'});
  const rec=await observe(studio);
  await button(studio,'撤销').click();await node('r1').waitFor();await settled(p);
  const undone=await rec.positions();
  for(const id of ['p1','p2','r1'])assert.ok(distance(undone[id],joined[id])<2,'撤销恢复组合位置');
  await button(studio,'重做').click();await node('r1').waitFor({state:'detached'});await settled(p);
  assert.equal((await rec.stop()).length,0,'减少动态效果下聚拢与解散均应立即就位');
  await checkLayout(p,'组合聚拢与解散');
  console.log('PASS  组合成员上下聚拢、独立显示、解散归位和减少动态效果');
});

import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

// Watch the rendered row across selection changes, including the frames
// before the click returns. Do not assume the implementation uses CSS.
async function sampleRow(row,action){
  const log=await row.evaluateHandle(el=>{
    const heights=[];
    let frame;
    function sample(){
      heights.push(el.getBoundingClientRect().height);
      frame=requestAnimationFrame(sample);
    }
    sample();
    return async()=>{
      const start=performance.now();
      while(performance.now()-start<750 && (heights.length<10 ||
        new Set(heights.slice(-8)).size>1 || heights.at(-1)===heights[0])){
        await new Promise(requestAnimationFrame);
      }
      cancelAnimationFrame(frame);
      return heights;
    };
  });
  await action();
  const frames=await log.evaluate(stop=>stop());
  await log.dispose();
  return frames;
}

await runBrowserCheck(async({account,pageFor})=>{
  const p=await pageFor(await account('练习工具栏'),'work',{viewport:{width:1440,height:900}});
  const {studio,prose,mode,marks,choose,row}=practiceEditor(p);
  const bar=studio.locator('.aw-toolbar');
  const header=studio.locator('.aw-tool-panel > header');
  async function historyOrder(){
    const [more,undo,redo]=await Promise.all(['练习选项','撤销','重做'].map(name=>button(bar,name).boundingBox()));
    assert.ok(more.x+more.width<=undo.x && undo.x+undo.width<=redo.x &&
      Math.abs(more.y-redo.y)<2,'三点、撤销、重做应在同一行依次排列');
  }
  await prose.waitFor();
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await historyOrder();
  await choose('cut');
  for(const {start,end} of example.props.slice(0,3)){
    await p.mouse.click(...await glyph(prose,start));
    await p.mouse.click(...await glyph(prose,end-1));
  }
  await mode('label').click();await choose('SF');
  for(const mark of await marks.all())await mark.click();
  await mode('graph').click();await choose('select');
  await historyOrder();
  assert.equal(await bar.getByRole('button',{name:/命题文字/}).count(),0);
  assert.equal(await header.locator('h2').innerText(),'关系工具');
  const show=button(header,'显示命题文字'),hide=button(header,'隐藏命题文字');
  const iconOnly=async control=>{
    assert.equal((await control.innerText()).trim(),'');
    assert.equal(await control.locator('svg').count(),1);
    const area=await header.boundingBox(),icon=await control.boundingBox();
    assert.ok(area.x+area.width-icon.x-icon.width<30,'眼睛按钮靠关系工具标题行右端');
  };
  const captions=studio.locator('.aw-node-excerpt');
  assert.equal(await captions.count(),0);
  await iconOnly(show);
  assert.ok(await show.locator('svg path').evaluateAll(paths=>paths.some(path=>{
    const a=path.getPointAtLength(0),b=path.getPointAtLength(24);
    return Math.abs(a.x-b.x)>15 && Math.abs(a.y-b.y)>15;
  })),'隐藏时眼睛应有斜杠');
  await show.click();
  await iconOnly(hide);
  assert.equal(await hide.locator('svg circle').count(),1,'显示时使用睁眼图标');
  assert.equal(await captions.count(),3);
  await screenshot(p,'关系工具-显示文字');
  await hide.click();
  assert.equal(await captions.count(),0);

  await p.emulateMedia({reducedMotion:'reduce'});
  await row(1).click();await settled(p);
  const long=row(3);
  for(const reduced of [false,true]){
    await p.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
    for(const expand of [true,false]){
      const frames=await sampleRow(long,()=>row(expand?3:1).click());
      const a=frames[0],b=frames.at(-1);
      assert.ok((expand?b-a:a-b)>10,'长命题应随选中状态展开和收回');
      const mid=frames.filter(h=>h>Math.min(a,b)+1 && h<Math.max(a,b)-1);
      if(reduced)assert.equal(mid.length,0,'减少动态效果时直接就位');
      else assert.ok(new Set(mid.map(Math.round)).size>=3,'展开和收回应经过多个可见高度');
      if(expand){
        assert.equal(await long.getAttribute('aria-current'),'true');
        assert.ok(await long.locator('.aw-summary').evaluate(el=>
          el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1),'选中行应显示完整原文');
        if(!reduced)await screenshot(p,'关系工具-隐藏文字与展开命题');
      }
    }
  }
  await checkLayout(p,'命题展开和工具栏');
  console.log('PASS  三点右侧撤销重做、右栏眼睛图标、命题展开与收回、减少动态效果');
});

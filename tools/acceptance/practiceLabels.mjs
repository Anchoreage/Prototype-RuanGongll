import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,controls,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

await runBrowserCheck(async ({account,pageFor})=>{
  const student=await account('练习标签');
  for(const [width,height] of [[1280,720],[390,844],[375,667]]){
    const mobile=width<900;
    const p=await pageFor(student,'work',{mobile,viewport:{width,height}});
    const {studio,prose,mode,marks,tool,choose,row,review}=practiceEditor(p);
    const press=target=>mobile?target.tap():target.click();
    const label='现代法科-'+width+'x'+height;
    await studio.waitFor();
    await p.locator('.login-welcome').waitFor({state:'hidden'});
    await press(mode('cut'));
    await choose('cut');
    for(const {start,end} of example.props.slice(0,2)){
      for(const offset of [start,end-1]){
        const point=await glyph(prose,offset);
        if(mobile)await p.touchscreen.tap(...point);
        else await p.mouse.click(...point);
      }
    }
    assert.equal(await marks.count(),2);
    await press(mode('label'));
    for(const [i,code] of ['GM-L','SF'].entries()){
      await choose(code);
      await press(marks.nth(i));
      assert.equal(await marks.nth(i).getAttribute('data-label'),code);
    }
    await press(button(studio,'进入复核修订'));
    await press(button(review,'返回标注'));
    await review.waitFor({state:'hidden'});
    await checkLayout(p,label);
    await screenshot(p,'练习主标签-'+label);

    // Check visibility before clicking, so Playwright cannot scroll a hidden
    // tool into the viewport and mask overlap with the footer or panel header.
    const primary=studio.locator((mobile?'.aw-quick':'.aw-grid')+' button[data-tool]');
    assert.deepEqual(await primary.evaluateAll(els=>els.map(el=>el.dataset.tool)),['SF','SM','GF','GM']);
    assert.equal((await controls(primary)).length,4);
    if(mobile)await press(button(studio,'完整工具板'));
    await settled(p);
    assert.equal((await controls(tool('GM-L'))).length,1);
    await press(tool('GM-L'));
    assert.equal(await tool('GM-L').getAttribute('aria-pressed'),'true');
    if(mobile)await press(button(studio,'浏览命题'));
    await press(row(1));
    if(mobile)await press(button(studio,'浏览命题'));
    await settled(p);
    assert.equal(await row(1).getAttribute('aria-current'),'true');
    assert.equal(await row(1).locator('strong').innerText(),'GM-L');
    assert.equal(await tool('GM-L').getAttribute('aria-pressed'),'true','浏览时保留所选工具');
    const [item]=await controls(row(1));
    const list=await studio.locator('.aw-list').boundingBox();
    assert.ok(item.y>=list.y-1 && item.y+item.height<=list.y+list.height+1,label+' p1 被遮挡');
    await screenshot(p,'练习复核选中p1-'+label);
    await p.context().close();
  }
  console.log('PASS  复核主标签、选中细分与要素列表可见性');
});

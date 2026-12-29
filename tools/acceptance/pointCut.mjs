import assert from 'node:assert/strict';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';
import {lesson} from '../../src/lessonProgress.js';

const spans=lesson.final.props;
const sentences=spans.map(({start,end})=>lesson.text.slice(start,end));

await runBrowserCheck(async({account,pageFor})=>{
  for(const width of [1365,390]){
    const mobile=width<600;
    const p=await pageFor(await account('两点切割'+width),'tutorial',{mobile,viewport:{width,height:mobile?844:920}});
    const {studio,prose,marks,tool}=practiceEditor(p);
    const next=button(studio,'下一步'),undo=button(studio,'撤销');
    const press=loc=>mobile?loc.tap():loc.click();
    const point=async(i,fraction)=>{
      const xy=await glyph(prose,i,fraction);
      if(mobile)await p.touchscreen.tap(...xy);
      else await p.mouse.click(...xy);
    };
    const cut=async({start,end},fraction)=>{
      await point(start);
      assert.ok(await prose.locator('.aw-cut-anchor').isVisible());
      assert.ok(await next.isDisabled(),'切割尚未落定时不能进入下一章');
      await point(end-2,fraction);
    };
    await prose.waitFor();
    await p.locator('.login-welcome').waitFor({state:'hidden'});
    await settled(p);
    assert.equal(await tool('cut',mobile).getAttribute('aria-pressed'),'true');
    await point(0);await press(studio.locator('.aw-page h2'));
    assert.ok(await undo.isDisabled(),'点原文外取消，不产生历史记录');
    assert.equal(await marks.count(),0);

    // Cut the middle sentence last. Its period touches a pre-existing cut.
    await cut(spans[2]);await cut(spans[0]);
    assert.deepEqual(await marks.allTextContents(),[sentences[0],sentences[2]]);
    await cut(spans[1],.94);
    assert.deepEqual(await marks.allTextContents(),[sentences[0],sentences[1].slice(0,-1),sentences[2]]);
    assert.equal(await prose.textContent(),lesson.text);
    assert.ok(await next.isDisabled(),'三段数量正确但漏了句号仍未达标');
    assert.ok((await studio.locator('.aw-message').textContent()).includes(sentences[1]),'引导应指向漏切的原句');
    await screenshot(p,'教程漏切句号-'+width);
    await press(undo);await cut(spans[1]);
    assert.deepEqual(await marks.allTextContents(),sentences);
    assert.ok(await next.isEnabled());

    await point(0);
    assert.ok(await next.isDisabled(),'已达标时开始拆分也要等到落定');
    await point(2);
    assert.deepEqual(await marks.allTextContents(),['甲按约','交付了样书。',...sentences.slice(1)]);
    assert.ok(await next.isDisabled());
    await press(undo);
    assert.deepEqual(await marks.allTextContents(),sentences);
    await checkLayout(p,'教程点选切割-'+width);
    await press(next);
    await p.locator('.aw-studio[data-mode=label]').waitFor();
    assert.deepEqual(await marks.allTextContents(),sentences);
    assert.ok(await undo.isDisabled(),'新章节不能撤销上一章的切割');
    await p.context().close();
  }
  console.log('PASS  教程桌面和触屏逆序点选、漏切标点与补切、拆分撤销及章节历史隔离');
});

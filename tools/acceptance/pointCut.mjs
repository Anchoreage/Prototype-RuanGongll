import assert from 'node:assert/strict';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph} from './support/practice.mjs';
import {lesson} from '../../src/lessonProgress.js';

const spans=lesson.final.props;
const sentences=spans.map(({start,end})=>lesson.text.slice(start,end));

await runBrowserCheck(async({account,pageFor})=>{
  for(const width of [1365,390]){
    const mobile=width<600;
    const p=await pageFor(await account('两点切割'+width),'tutorial',{mobile,viewport:{width,height:mobile?844:920}});
    const source=p.getByRole('region',{name:'标注原文'});
    const list=p.getByRole('region',{name:'已切命题列表'});
    const marks=source.locator('mark[data-number]');
    const next=button(p,'下一步');
    const press=name=>mobile?button(p,name).tap():button(p,name).click();
    const point=async(i,fraction)=>{
      await source.scrollIntoViewIfNeeded();
      const xy=await glyph(source,i,fraction);
      if(mobile)await p.touchscreen.tap(...xy);
      else await p.mouse.click(...xy);
    };
    const cut=async({start,end})=>{
      await point(start);
      assert.deepEqual(await highlight('cut-point'),[lesson.text[start]],'首字中点不能吸附到前一条命题');
      await point(end-2);
    };
    // PracticePaper draws previews and uncut ranges without editing the DOM.
    const highlight=name=>source.evaluate((el,key)=>Array.from(CSS.highlights.get(key)??[],
      range=>el.contains(range.startContainer)?range.toString():null),name);

    await source.waitFor();await p.locator('.login-welcome').waitFor({state:'detached'});await settled(p);
    await point(0);await press('取消');
    assert.equal(await marks.count(),0);
    assert.ok(await button(p,'撤销').isDisabled());
    await point(0);await point(2);
    assert.deepEqual(await marks.allTextContents(),['甲按约'],'句中切割不补标点');
    await press('撤销');
    assert.equal(await marks.count(),0);
    await point(0,.8);
    if(!mobile){
      await p.mouse.move(...await glyph(source,spans[0].end-2));
      await p.getByText(/将补「。」/).waitFor();
      assert.deepEqual(await highlight('cut-preview'),[sentences[0]]);
      assert.deepEqual(await highlight('cut-stop'),['。']);
      await screenshot(p,'点选预览');
    }
    await point(spans[0].end-2,.2);
    await cut(spans[1]);
    assert.deepEqual(await marks.allTextContents(),sentences.slice(0,2));
    await press('展开命题');
    assert.deepEqual(await list.locator('.line-paint').allTextContents(),sentences.slice(0,2));
    assert.ok(await source.isHidden());
    assert.equal(await button(p,'标注已切命题').count(),0,'教程不能绕过达标检查');
    assert.ok(await next.isDisabled());
    await screenshot(p,'切割中展开-'+width);
    await press('收回命题');await cut(spans[2]);
    assert.deepEqual(await marks.allTextContents(),sentences);
    assert.ok(await next.isEnabled());

    await point(2);await press('拆分');await point(2);
    assert.deepEqual(await marks.allTextContents(),['甲按约','交付了样书。',...sentences.slice(1)]);
    assert.ok(await next.isDisabled());
    await press('撤销');
    assert.deepEqual(await marks.allTextContents(),sentences);
    await point(4);await press('重切');await point(3);await point(spans[0].end-2);
    assert.equal(await marks.first().textContent(),'交付了样书。');
    await press('展开命题');await press('定位未切原文');
    assert.deepEqual(await highlight('reading-gap'),['甲按约']);
    await press('撤销');
    assert.deepEqual(await marks.allTextContents(),sentences);
    await checkLayout(p,'教程点选切割-'+width);
    await press('下一步');await p.locator('.label-board').waitFor();
    await p.context().close();
  }
  console.log('PASS  教程桌面与触摸两点切割、自动标点、展开与续切、拆分重切、定位未切原文及撤销');
});

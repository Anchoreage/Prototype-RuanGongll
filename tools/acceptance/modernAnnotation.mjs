import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

const colors={SF:'rgb(23, 62, 130)',SM:'rgb(173, 41, 55)',GF:'rgb(146, 97, 14)',GM:'rgb(85, 37, 139)'};
async function color(mark,code){
  const actual=await mark.evaluate(el=>{
    const css=getComputedStyle(el);
    return [el.dataset.label,css.backgroundColor,css.color];
  });
  assert.deepEqual(actual,[code,colors[code],'rgb(255, 255, 255)']);
}

await runBrowserCheck(async({account,pageFor})=>{
  const actor=await account('切割刷标');
  for(const [width,height] of [[1365,920],[390,844]]){
    const mobile=width<600;
    const p=await pageFor(actor,'work',{mobile,viewport:{width,height}});
    const {studio,prose,mode,marks,tool,row,choose}=practiceEditor(p);
    const paper=studio.locator('.aw-paper-view');
    const press=loc=>mobile?loc.tap():loc.click();
    const click=name=>press(button(studio,name));
    const point=(x,y)=>mobile?p.touchscreen.tap(x,y):p.mouse.click(x,y);
    const at=async index=>point(...await glyph(prose,index));
    const mark=n=>marks.nth(n-1);
    const progress=()=>studio.locator('.aw-progress').textContent();
    const segment=p=>sample.text.slice(p.start,p.end);
    try{
      await prose.waitFor();
      await p.locator('.login-welcome').waitFor({state:'hidden'});
      assert.equal(await prose.textContent(),sample.text);
      assert.equal(await mode('cut').getAttribute('aria-pressed'),'true');
      const [first,second,third,fourth,fifth]=sample.props;
      await choose('cut');
      for(const item of [first,second]){
        await at(item.start);await at(item.end-2);
      }
      assert.deepEqual(await marks.allTextContents(),[segment(first),segment(second)]);
      assert.equal(await progress(),'已切 2 段');
      assert.equal(await mark(1).evaluate(el=>getComputedStyle(el).borderBottomStyle),'solid');
      await press(mode('label'));
      assert.equal(await progress(),'已标 0 / 2');
      assert.deepEqual(await marks.evaluateAll(items=>items.map(m=>getComputedStyle(m).backgroundColor)),
        Array(2).fill('rgb(238, 240, 242)'),'未标注片段保留切割时的淡灰底');
      await choose('SF');
      await press(mark(1));await press(mark(2));
      await color(mark(1),'SF');await color(mark(2),'SF');
      assert.equal(await progress(),'已标 2 / 2');
      await checkLayout(p,'连续刷标 '+width);
      await screenshot(p,'连续刷标-'+width);
      await choose('SM');
      if(mobile)await click('浏览命题');
      await press(row(1));
      assert.equal(await tool('SM',mobile).getAttribute('aria-pressed'),'true');
      assert.equal(await mark(1).getAttribute('aria-current'),'true');
      await color(mark(1),'SF');
      if(!mobile){
        await mark(2).hover();
        for(const n of [1,2])assert.equal(await mark(n).evaluate(el=>getComputedStyle(el).outlineStyle),'dashed');
        assert.equal(await mark(1).getAttribute('aria-current'),'true');
      }
      await press(mode('cut'));
      await at(third.start);await at(third.end-2);
      assert.equal(await mark(3).textContent(),segment(third),'切回正文后可以继续切割');
      const edges=prose.locator('.aw-boundary:visible');
      const shared=prose.locator('.aw-boundary[data-shared=true]:visible');
      const ids=()=>marks.evaluateAll(els=>els.map(el=>el.dataset.propositionId));
      const before=await ids();
      assert.equal(await edges.count(),4,'切割完成后首尾和两处分界仍可见');
      await choose('cancel');
      assert.equal(await tool('cancel',mobile).getAttribute('aria-label'),'取消');
      assert.equal(await tool('merge',mobile).count(),0);
      assert.equal(await shared.count(),2);
      const line=await shared.first().boundingBox();
      const [,lastY]=await glyph(prose,first.end-1);
      assert.ok(line.y<lastY && lastY<line.y+line.height,'分割线与前一段末字同一行');
      await screenshot(p,'取消切割-'+width);
      await at(second.start+2);
      assert.deepEqual(await ids(),[before[0],before[2]],'只撤掉点中的片段');
      assert.equal(await prose.textContent(),sample.text);
      assert.equal(await shared.count(),0);
      assert.equal(await edges.count(),4,'空档两侧各自保留边界');
      const end=await mark(1).locator('[data-edge=end]').boundingBox();
      await point(end.x+end.width/2,end.y+end.height/2);
      assert.deepEqual(await ids(),[before[0],before[2]],'非共享端点不能跨空档合并或取消相邻段');
      await click('撤销');
      assert.deepEqual(await ids(),before,'一次撤销恢复原命题');
      await press(shared.first());
      assert.deepEqual(await marks.allTextContents(),[segment(first)+segment(second),segment(third)],'点共享线仅合并前后命题');
      assert.equal(await prose.textContent(),sample.text);
      assert.equal(await shared.count(),1);
      await click('撤销');
      assert.deepEqual(await ids(),before,'一次撤销恢复合并前的两段');
      await choose('cut');
      const comma=sample.text.indexOf('，');
      await at(first.start);
      assert.equal(await marks.count(),3,'已有片段上点起点不应立刻拆分');
      await at(comma-1);
      assert.equal(await mark(1).textContent(),sample.text.slice(0,comma+1));
      assert.equal(await mark(2).textContent(),sample.text.slice(comma+1,first.end));
      assert.equal(await progress(),'已切 4 段');
      await press(mode('label'));
      assert.equal(await progress(),'已标 1 / 4');
      await click('撤销');
      await color(mark(1),'SF');
      assert.equal(await progress(),'已标 2 / 3');
      await choose('SM');
      await at(2);
      await color(mark(1),'SM');
      await click('撤销');
      await color(mark(1),'SF');
      await click('重做');
      await color(mark(1),'SM');
      await choose('GF');await press(mark(2));
      await choose('GM');await press(mark(3));
      await press(mode('cut'));
      await at(fourth.start);await at(fourth.end-2);
      assert.deepEqual(await marks.evaluateAll(items=>items.map(m=>getComputedStyle(m).backgroundColor)),
        Array(4).fill('rgb(238, 240, 242)'),'切割底色统一为淡灰，不受已有要素类型影响');
      const id=await mark(4).getAttribute('data-proposition-id');
      await press(mode('label'));
      await choose('SF');await press(mark(4));
      await press(mode('cut'));
      await choose('adjust');
      await press(mark(4).locator('[data-edge=end]'));
      await at(fourth.end-4);
      assert.equal(await mark(4).textContent(),sample.text.slice(fourth.start,fourth.end-3));
      assert.equal(await mark(4).getAttribute('data-proposition-id'),id);
      await press(mode('label'));
      await color(mark(4),'SF');
      await click('撤销');
      assert.equal(await mark(4).textContent(),segment(fourth));
      await choose('erase');await press(mark(4));
      assert.equal(await progress(),'已标 3 / 4');
      assert.deepEqual(await mark(4).evaluate(el=>{
        const css=getComputedStyle(el);
        return [css.backgroundColor,css.color,css.outlineStyle];
      }),['rgb(238, 240, 242)','rgb(17, 17, 17)','dashed'],'擦除后回到待标灰底');
      await click('撤销');
      const labels=['SM','GF','GM','SF'];
      for(const [i,label] of labels.entries())await color(mark(i+1),label);
      await screenshot(p,'四色标注-'+width);
      const top=await paper.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop;});
      await settled(p);
      await press(mode('graph'));
      await press(mode('label'));
      assert.equal(await paper.evaluate(el=>el.scrollTop),top,'从关系图返回应保留阅读位置');
      await click('练习选项');
      await click('保存标注草稿');
      await p.reload();
      await mark(4).waitFor();
      const end4=await mark(4).locator('[data-edge=end]').boundingBox();
      const [,y4]=await glyph(prose,fourth.end-1);
      assert.ok(end4.y<y4 && y4<end4.y+end4.height,'窄屏换行也应保留末字和分割线');
      for(const [i,label] of labels.entries())await color(mark(i+1),label);
      assert.equal(await prose.textContent(),sample.text);
      assert.equal(await progress(),'已标 4 / 4');
      await checkLayout(p,'切割、拆分、撤销重做与保存 '+width);
      await screenshot(p,'点击切割-'+width);
      if(!mobile){
        await press(mode('cut'));
        await at(fifth.start);await at(fifth.end-2);
        await prose.press('Home');
        await p.keyboard.press('Enter');
        assert.equal(await marks.count(),5,'键盘选起点不应误切单字');
        assert.ok(await prose.locator('.aw-cut-anchor').isVisible());
        await p.keyboard.press('Escape');
        assert.ok(await prose.locator('.aw-cut-anchor').isHidden());
        assert.equal(await tool('cut').getAttribute('aria-pressed'),'true','取消起点后继续使用剪刀');
        await p.keyboard.press('Escape');
        await mark(2).press('Enter');
        assert.equal(await mark(2).getAttribute('aria-current'),'true');
        await choose('cut');
        await at(fifth.end);
        await prose.focus();
        await p.keyboard.press('End');
        await p.keyboard.press('ArrowLeft');
        await p.keyboard.press('Enter');
        assert.equal((await marks.allTextContents()).slice(5).join(''),sample.text.slice(fifth.end));
        await press(mode('label'));
        for(const [i,code] of ['SF','SM','GF','GM'].entries()){
          await p.keyboard.press(String(i+1));
          assert.equal(await tool(code).getAttribute('aria-pressed'),'true');
          await mark(6).press('Enter');
          await color(mark(6),code);
        }
      }
    }catch(error){
      await screenshot(p,'切割复验失败-'+width);
      throw error;
    }finally{await p.context().close();}
  }
});

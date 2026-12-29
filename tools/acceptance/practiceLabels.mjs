import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,controls,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

async function selectedRow(row){
  assert.equal(await row.getAttribute('aria-current'),'true');
  const [background,outline]=await row.evaluate(el=>{
    const css=getComputedStyle(el);
    return [css.backgroundColor,css.outlineStyle];
  });
  const rgb=background.match(/\d+/g).slice(0,3).map(Number);
  assert.ok(Math.min(...rgb)>=220 && Math.max(...rgb)<255 && Math.max(...rgb)-Math.min(...rgb)<=10,
    '当前命题应为浅灰底，实际为 '+background);
  assert.notEqual(outline,'dashed','命题选中态不画虚线框');
}

await runBrowserCheck(async ({account,pageFor})=>{
  const student=await account('练习标签');
  for(const [width,height] of [[1280,720],[390,844],[375,667]]){
    const mobile=width<900;
    const p=await pageFor(student,'work',{mobile,viewport:{width,height}});
    const {studio,prose,mode,marks,tool,choose,row,node}=practiceEditor(p);
    const submit=button(studio,'提交并对照');
    const press=target=>mobile?target.tap():target.click();
    const label='现代法科-'+width+'x'+height;
    const gm=['GM-L','GM-I','GM-U','GM-M','GM-O'];
    const non=['IS','AS','SS','JG','JD','Non-O'];
    async function checkTools(step,children=[]){
      if(mobile && !await tool('SF').isVisible())await press(button(studio,'完整工具板'));
      const codes=await studio.locator('.aw-tools button[data-ink]:visible').evaluateAll(els=>els.map(el=>el.dataset.tool));
      assert.deepEqual(codes,['SF','SM','GF','GM',...children,...non],label+' '+step+' 只显示当前类别的子类，非命题保持原序');
    }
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
    await checkTools('默认');
    await screenshot(p,'默认非命题-'+label);
    await press(tool('SM'));
    assert.ok(await tool('SM-C').isVisible(),'在完整工具板点主类后可以直接选择子类');
    await checkTools('SM',['SM-C']);
    await press(tool('SM-C'));
    if(mobile)assert.ok(await tool('SM-C').isHidden(),'点子类后收起工具板，回到正文');
    await checkTools('SM-C',['SM-C']);
    await press(tool('GF'));
    await checkTools('GF');
    if(mobile)await press(button(studio,'关闭工具'));
    for(const [i,code] of ['GM-L','SF'].entries()){
      await choose(code);
      await press(marks.nth(i));
      assert.equal(await marks.nth(i).getAttribute('data-label'),code);
      assert.equal(await submit.isEnabled(),i===1,'所有片段补齐标签后可直接提交，无需先建关系');
    }
    assert.equal((await controls(submit)).length,1,'桌面与触屏均可从要素页提交');
    await checkLayout(p,label);
    await screenshot(p,'练习主标签-'+label);

    // Check visibility before clicking, so Playwright cannot scroll a hidden
    // tool into the viewport and mask overlap with the footer or panel header.
    const primary=studio.locator((mobile?'.aw-quick':'.aw-grid')+' button[data-tool]');
    assert.deepEqual(await primary.evaluateAll(els=>els.map(el=>el.dataset.tool)),['SF','SM','GF','GM']);
    assert.equal((await controls(primary)).length,4);
    await checkTools('SF');
    if(mobile)await press(button(studio,'关闭工具'));
    await choose('GM');
    if(mobile)assert.ok(await tool('GM').isHidden(),'快捷栏选择主类不强制展开工具板');
    await checkTools('GM',gm);
    await settled(p);
    assert.equal((await controls(tool('GM-L'))).length,1);
    await screenshot(p,'一般规范子类优先-'+label);
    await press(tool('GM-L'));
    await checkTools('GM-L',gm);
    assert.equal(await tool('GM-L').getAttribute('aria-pressed'),'true');
    if(mobile)await press(button(studio,'关闭工具'));
    if(mobile)await press(button(studio,'浏览命题'));
    await press(row(1));
    if(mobile)await press(button(studio,'浏览命题'));
    await settled(p);
    await selectedRow(row(1));
    assert.equal(await row(1).locator('strong').innerText(),'GM-L');
    assert.ok(await row(1).locator('.aw-subtype').isHidden(),'宽栏保留命题摘要，不重复显示子类名称');
    assert.equal(await tool('GM-L').getAttribute('aria-pressed'),'true','浏览时保留所选工具');
    const [item]=await controls(row(1));
    const list=await studio.locator('.aw-list').boundingBox();
    assert.ok(item.y>=list.y-1 && item.y+item.height<=list.y+list.height+1,label+' p1 被遮挡');
    await screenshot(p,'练习侧栏选中p1-'+label);

    if(mobile)await press(button(studio,'关闭浏览'));
    await press(mode('cut'));
    if(mobile)await press(button(studio,'浏览命题'));
    else{
      const divider=studio.getByRole('separator',{name:'命题栏宽度'});
      await divider.press('Home');
      await settled(p);
      assert.equal(await divider.getAttribute('aria-valuenow'),await divider.getAttribute('aria-valuemin'));
      assert.equal((await studio.locator('.aw-nav').boundingBox()).width,104,'最窄命题栏宽度');
      await press(row(1));
      await selectedRow(row(1));
      assert.ok(await row(1).locator('.aw-num').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=14),
        '最窄侧栏应放大命题编号');
    }
    assert.deepEqual(await studio.locator('.aw-entry strong').allInnerTexts(),['GM-L','SF'],'切回切割仍显示细分和主类型');
    const fields=studio.locator('.aw-entry .aw-num,.aw-entry strong');
    assert.equal((await controls(fields)).length,4,'编号和类型应全部可见且互不重叠');
    assert.ok(await fields.evaluateAll(els=>els.every(el=>el.scrollWidth<=el.clientWidth+1)),'编号和类型不截断');
    await screenshot(p,'切割侧栏类型-'+label);
    if(!mobile){
      assert.ok(await row(1).locator('.aw-subtype').isVisible(),'切割时最窄栏显示完整子类名称');
      assert.equal(await row(1).locator('.aw-subtype').innerText(),'法律条文');
      await press(mode('label'));
      await choose('GM');
      await press(marks.nth(1));
      assert.equal(await row(2).locator('strong').innerText(),'GM');
      assert.equal(await row(2).locator('.aw-subtype').count(),0,'只标主类时不推断子类');
      await choose('GM-U');
      await press(marks.nth(1));
      await settled(p);
      assert.equal(await row(2).locator('strong').innerText(),'GM-U');
      assert.equal(await row(2).locator('.aw-subtype').innerText(),'习惯与行业惯例');
      const details=studio.locator('.aw-entry .aw-num,.aw-entry strong,.aw-entry .aw-subtype');
      assert.equal((await controls(details)).length,6,'最窄栏中两行编号、代码和子类名称均可见且不重叠');
      assert.ok(await details.evaluateAll(els=>els.every(el=>
        el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1 &&
        el.parentElement.scrollWidth<=el.parentElement.clientWidth+1)),'长子类名与代码不截断也不撑宽命题栏');
      await screenshot(p,'最窄命题栏子类-'+label);
      await press(mode('graph'));
      await node('p1').hover();
      await row(1).locator('.aw-summary').waitFor();
      await row(1).evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
      await selectedRow(row(1));
      assert.equal((await controls(row(1).locator('.aw-subtype,.aw-summary'))).length,2,'图上定位后子类与展开的全文均可见');
    }
    await p.context().close();
  }
  console.log('PASS  默认非命题、按主类切换子类、无关系可交、侧栏浅灰选中、最窄侧栏编号与完整子类、图上定位展开全文');
});

import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {tintColor} from '../../src/markPalette.js';
import {button,runBrowserCheck} from './session.mjs';
import {labelKey} from './support/labels.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';

// Exercise actual pointer/touch hit testing. The original text can span a
// mixture of raw text, painted marks, a pending anchor and wrapped lines.
async function pointLetter(source,index,mobile,hover=false){
  const p=source.page();
  await source.scrollIntoViewIfNeeded();
  await settled(p);
  const [x,y]=await source.evaluate((el,pos)=>{
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      if(pos>=node.length){pos-=node.length;continue;}
      const range=document.createRange();
      range.setStart(node,pos);
      range.setEnd(node,pos+1);
      const box=el.getBoundingClientRect();
      const first=range.getBoundingClientRect();
      if(first.y<box.top || first.bottom>box.bottom)el.scrollTop+=first.y-box.top-el.clientHeight/2;
      const rect=range.getClientRects()[0];
      const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
      if(!el.contains(document.elementFromPoint(x,y)))throw Error('原文被遮挡');
      return [x,y];
    }
    throw Error('未找到待点击的原文');
  },index);
  if(hover)await p.mouse.move(x,y);
  else if(mobile)await p.touchscreen.tap(x,y);
  else await p.mouse.click(x,y);
}

const colors={SF:'#2b5ec3',SM:'#c43340',GF:'#9a6900',GM:'#783cb9'};
async function color(mark,code){
  const actual=await mark.evaluate(el=>{
    const css=getComputedStyle(el);
    return [el.dataset.label,css.backgroundColor,css.color];
  });
  assert.deepEqual(actual,[code,tintColor(colors[code],100).fill,'rgb(255, 255, 255)']);
}

await runBrowserCheck(async({account,pageFor})=>{
  const actor=await account('切割刷标');
  for(const [width,height] of [[1365,920],[390,844]]){
    const mobile=width<600;
    const p=await pageFor(actor,'work',{mobile,viewport:{width,height}});
    const source=p.locator('.practice-original .case-content');
    const press=loc=>mobile?loc.tap():loc.click();
    const click=name=>press(button(p,name));
    const at=(index,hover=false)=>pointLetter(source,index,mobile,hover);
    const mark=n=>source.locator('mark[data-number="p'+n+'"]');
    const row=n=>source.locator('button[data-number="p'+n+'"]');
    const toggle=name=>p.getByRole('switch',{name,exact:true});
    const progress=async()=> (await p.locator('.reading-progress').textContent()).replace(/\s/g,'');
    async function choose(code){
      const pane=name=>press(p.getByRole('tab',{name,exact:true}));
      if(mobile)await pane('要素');
      await press(labelKey(p,code));
      if(mobile)await pane('原文');
    }
    try{
      await source.waitFor();
      assert.equal(await source.textContent(),sample.text);
      assert.equal(await toggle('智能标点').getAttribute('aria-checked'),'true');
      await press(toggle('连续切割'));
      const [first,second,third,fourth]=sample.props;
      await at(first.start);
      await at(first.end-2);
      assert.equal(await mark(1).textContent(),sample.text.slice(first.start,first.end));
      await at(second.end-2);
      assert.equal(await mark(2).textContent(),sample.text.slice(second.start,second.end));
      assert.match(await progress(),/已切2.*已标0\/2/);
      assert.equal(await mark(1).evaluate(el=>getComputedStyle(el).borderBottomStyle),'dashed');
      if(!mobile){
        await click('更多标签');
        assert.ok(await labelKey(p,'GM-L').isVisible());
        assert.equal(await p.getByRole('dialog').count(),0);
        await click('收起标签');
      }
      await click('展开命题');
      assert.equal(await source.locator('button[data-number]').count(),2);
      if(mobile)await press(button(p.locator('.paper-shortcuts'),'SF'));
      else await choose('SF');
      await press(row(1));
      await press(row(2));
      assert.equal(await row(1).getAttribute('data-label'),'SF');
      assert.equal(await row(2).getAttribute('data-label'),'SF');
      assert.match(await progress(),/已标2\/2.*1处未切/);
      await checkLayout(p,'部分展开连续刷标 '+width);
      await screenshot(p,'连续刷标-'+width);
      await click('收回命题');
      assert.equal(await labelKey(p,'SF').getAttribute('aria-pressed'),'true');
      await choose('SF');
      assert.equal(await labelKey(p,'SF').getAttribute('aria-pressed'),'false');
      await click('展开命题');
      await press(row(1));
      await choose('SF');
      await click('收回命题');
      assert.equal(await mark(1).getAttribute('aria-current'),'true');
      await click('继续切割');
      await at(third.end-2);
      assert.equal(await mark(3).textContent(),sample.text.slice(third.start,third.end),'收回后应保留下一段起点');
      await press(toggle('连续切割'));
      await color(mark(1),'SF');

      await at(2);
      if(!mobile){
        await at(second.start+1,true);
        assert.equal(await mark(1).getAttribute('aria-current'),'true');
        assert.equal(await mark(1).evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
        assert.equal(await mark(2).evaluate(el=>getComputedStyle(el).outlineStyle),'dashed');
      }
      await click('拆分');
      const comma=sample.text.indexOf('，');
      await at(comma-1);
      assert.equal(await mark(1).textContent(),sample.text.slice(0,comma+1));
      assert.equal(await mark(2).textContent(),sample.text.slice(comma+1,first.end));
      assert.match(await progress(),/已切4.*已标1\/4/);
      await click('撤销');
      await color(mark(1),'SF');
      assert.match(await progress(),/已切3.*已标2\/3/);
      await choose('SM');
      await at(2);
      assert.equal(await mark(1).getAttribute('data-label'),'SM');
      await click('撤销');
      await color(mark(1),'SF');
      await click('重做');
      await color(mark(1),'SM');
      await p.keyboard.press('Escape');
      await choose('GF');
      await at(second.start+1);
      await choose('GM');
      await at(third.start+1);
      await p.keyboard.press('Escape');
      // Reverse pick without snapping. A direct re-cut should close the
      // punctuation gap and keep the original label and identity.
      await press(toggle('智能标点'));
      await at(fourth.end-2);
      await at(fourth.start);
      assert.equal(await mark(4).textContent(),sample.text.slice(fourth.start,fourth.end-1));
      await press(toggle('智能标点'));
      await choose('SF');
      await at(fourth.start+1);
      await click('格式刷');
      const id=await mark(4).getAttribute('data-proposition-id');
      await at(fourth.start+1);
      await click('重切');
      await at(fourth.start);
      await at(fourth.end-2);
      assert.equal(await mark(4).textContent(),sample.text.slice(fourth.start,fourth.end));
      assert.equal(await mark(4).getAttribute('data-proposition-id'),id);
      await color(mark(4),'SF');
      await click('调节色块浓度');
      await click('渐淡');
      const firstMark=await mark(1).elementHandle();
      const tint=async level=>p.waitForFunction(([el,fill])=>getComputedStyle(el).backgroundColor===fill,
        [firstMark,tintColor(colors.SM,level).fill]);
      await tint(12);
      assert.equal(await mark(1).evaluate(el=>getComputedStyle(el).color),'rgb(0, 0, 0)');
      await click('调节色块浓度');
      await source.evaluate(el=>el.scrollTop=0);
      await screenshot(p,'四色渐淡-'+width);
      await click('调节色块浓度');
      await click('全色块');
      await tint(100);
      await color(mark(1),'SM');
      await p.keyboard.press('Escape');
      await source.evaluate(el=>el.scrollTop=0);
      await screenshot(p,'四色全色块-'+width);
      const top=await source.evaluate(el=>{
        el.scrollTop=el.scrollHeight;
        return el.scrollTop;
      });
      await click('展开命题');
      await click('收回命题');
      assert.equal(await source.evaluate(el=>el.scrollTop),top,'收回后应恢复原文阅读位置');
      await click('展开命题');
      await click('定位未切原文');
      await mark(4).waitFor();
      assert.match(await progress(),/已标4\/4.*1处未切/);
      await click('保存标注草稿');
      await p.reload();
      await mark(4).waitFor();
      for(const [i,label] of ['SM','GF','GM','SF'].entries())await color(mark(i+1),label);
      assert.equal(await source.textContent(),sample.text);
      await checkLayout(p,'切割、拆分、撤销重做与保存 '+width);
      await screenshot(p,'点击切割-'+width);
      if(!mobile){
        // A keyboard activation on a focused mark takes precedence over
        // the pending next start. It must never commit a one-letter cut.
        const fifth=sample.props[4];
        await press(toggle('连续切割'));
        await at(fifth.start);
        await at(fifth.end-2);
        await mark(2).press('Enter');
        assert.equal(await mark(2).getAttribute('aria-current'),'true');
        assert.equal(await source.locator('mark[data-number]').count(),5);
        await p.keyboard.press('Escape');
        await press(toggle('连续切割'));
        await source.focus();
        await p.keyboard.press('End');
        await p.keyboard.press('ArrowLeft');
        await p.keyboard.press('Enter');
        await p.keyboard.press('ArrowLeft');
        await p.keyboard.press('Enter');
        assert.equal(await mark(6).textContent(),sample.text.slice(-3));
      }
    }catch(error){
      await screenshot(p,'切割复验失败-'+width);
      throw error;
    }finally{await p.context().close();}
  }
});

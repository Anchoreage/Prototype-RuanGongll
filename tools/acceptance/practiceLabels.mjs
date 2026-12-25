import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,runBrowserCheck,selectTheme,themes} from './session.mjs';
import {chooseLabel,labelKey} from './support/labels.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';

await runBrowserCheck(async ({account,pageFor})=>{
  const student=await account('练习标签');
  const failures=[];
  for(const [width,height] of [[1280,720],[390,844],[375,667]]){
    const mobile=width<900;
    const p=await pageFor(student,'work',{mobile,viewport:{width,height}});
    const original=p.locator('main:not([inert]) .practice-original .case-content');
    const elements=p.getByRole('tab',{name:'要素'});
    const first=p.locator('.practice-item .unit-locate').first();
    const board=p.locator('.practice-assistant .label-board');
    await original.waitFor();
    // The two spans occur in order in the unmarked tail of the source.
    for(const [i,code] of ['GM-L','SF'].entries()){
      if(i && mobile)await p.getByRole('tab',{name:'原文'}).tap();
      const {start,end}=example.props[i];
      await original.evaluate((el,text)=>{
        const node=el.lastChild,offset=node.textContent.indexOf(text);
        getSelection().setBaseAndExtent(node,offset,node,offset+text.length);
      },example.text.slice(start,end));
      await original.dispatchEvent(mobile?'touchend':'mouseup');
      if(mobile)await button(p,'标注所选文字').tap();
      await chooseLabel(p,code);
    }
    await button(p,'进入复核修订').click();
    await button(p,'返回标注').waitFor();
    for(const [key,name] of themes){
      const label=name+'-'+width+'x'+height;
      await selectTheme(p,key,name);
      await button(p.locator('.practice-list-head'),'新建').click();
      await checkLayout(p,label);
      if(key==='legaltech')await screenshot(p,'练习主标签-'+label);
      async function visible(codes){
        // Checking positions before clicking avoids Playwright scrolling to the label.
        const clipped=await board.evaluate((el,codes)=>{
          const top=el.querySelector('.label-board-head').getBoundingClientRect().bottom;
          const bottom=el.getBoundingClientRect().bottom;
          return codes.filter(code=>{
            const control=el.querySelector('[data-label="'+code+'"]');
            const r=control.getBoundingClientRect();
            return r.top<top-1 || r.bottom>bottom+1 || !control.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          });
        },codes);
        if(clipped.length)failures.push(label+' 标签被遮挡 '+clipped.join('、'));
      }
      await visible(['SF','SM','GF','GM']);
      if(mobile){
        await p.getByRole('tab',{name:'原文'}).tap();
        await original.locator('mark').first().tap();
        await elements.tap();
      }else await first.click();
      await settled(p);
      assert.equal(await labelKey(p,'GM-L').getAttribute('aria-pressed'),'true');
      await visible(['GM-L']);
      if(key==='legaltech')await screenshot(p,'练习复核选中p1-'+label);
      const item=await p.locator('.practice-item').first().boundingBox();
      const list=await p.locator('.practice-props').boundingBox();
      const footer=await p.locator('.version-summary').boundingBox();
      if(item.y<list.y-1 || item.y+item.height>Math.min(height,footer.y,list.y+list.height)+1)failures.push(label+' p1 被遮挡');
    }
    await p.context().close();
  }
  assert.deepEqual(failures,[]);
  console.log('PASS  复核主标签、选中细分与要素列表可见性');
});

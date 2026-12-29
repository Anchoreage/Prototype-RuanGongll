import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

// Sample before the click returns. Measure the SVG rim itself so the text
// inside a shrinking node cannot inflate the reported size.
async function sampleSizes(target,action){
  const log=await target.evaluateHandle(el=>{
    const sizes=[];
    let frame;
    function sample(){
      const {width,height}=(el.querySelector(':scope > rect')??el).getBoundingClientRect();
      sizes.push({width,height,caption:!!el.querySelector('.aw-node-excerpt')});
      frame=requestAnimationFrame(sample);
    }
    sample();
    return async()=>{
      const start=performance.now();
      while(performance.now()-start<750 && (sizes.length<10 ||
        new Set(sizes.slice(-8).map(s=>s.height)).size>1 || sizes.at(-1).height===sizes[0].height)){
        await new Promise(requestAnimationFrame);
      }
      cancelAnimationFrame(frame);
      return sizes;
    };
  });
  await action();
  const frames=await log.evaluate(stop=>stop());
  await log.dispose();
  return frames;
}

function checkMotion(frames,axis,expand,reduced,label){
  const a=frames[0][axis],b=frames.at(-1)[axis];
  assert.ok((expand?b-a:a-b)>10,label+'应随展开增大、收回减小');
  const mid=frames.filter(s=>s[axis]>Math.min(a,b)+1 && s[axis]<Math.max(a,b)-1);
  if(reduced)assert.equal(mid.length,0,label+'应在减少动态效果时直接就位');
  else assert.ok(new Set(mid.map(s=>Math.round(s[axis]))).size>=3,label+'应经过多个可见的中间尺寸');
  return mid;
}

await runBrowserCheck(async({account,pageFor})=>{
  const p=await pageFor(await account('练习工具栏'),'work',{viewport:{width:1440,height:900}});
  const {studio,prose,mode,marks,choose,row,node,setCaptions}=practiceEditor(p);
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
  const pieces=[example.props[2],example.props[4]];
  for(const {start,end} of pieces){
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
  await p.emulateMedia({reducedMotion:'reduce'});
  await row(2).click();await settled(p);
  const long=row(1);
  for(const reduced of [false,true]){
    await p.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
    for(const expand of [true,false]){
      const frames=await sampleSizes(node('p1'),()=>setCaptions(expand));
      const mid=checkMotion(frames,'width',expand,reduced,'命题节点宽度');
      checkMotion(frames,'height',expand,reduced,'命题节点高度');
      assert.equal(await captions.count(),expand?pieces.length:0);
      if(!expand){
        assert.ok(mid.every(s=>s.caption),'节点收回途中应保留正文');
        continue;
      }
      await iconOnly(hide);
      assert.equal(await hide.locator('svg circle').count(),1,'显示时使用睁眼图标');
      const cards=await Promise.all(['p1','p2'].map(id=>node(id).evaluate(el=>{
        const rim=el.querySelector(':scope > rect'),text=el.querySelector('text.aw-node-excerpt');
        const {width,height}=rim.getBBox();
        const b=rim.getBoundingClientRect(),t=text.getBoundingClientRect();
        return {width,height,lines:text.querySelectorAll('tspan').length,content:text.textContent,
          font:getComputedStyle(text).fontSize,inside:b.left<t.left && t.right<b.right && b.top<t.top && t.bottom<b.bottom};
      })));
      const [wide,short]=cards;
      assert.deepEqual(cards.map(c=>c.content),pieces.map(({start,end})=>example.text.slice(start,end)));
      assert.ok(cards.every(c=>c.inside && c.font==='11px'),'正文保持原字号且不越出节点');
      assert.ok(wide.width>94*1.6 && wide.width<94*2.4 && wide.lines>1,'长句换行，宽度接近原来两倍');
      assert.ok(short.width<wide.width*.85 && short.height<wide.height && short.lines===1,'短句只占一行并收回留白');
      if(!reduced)await screenshot(p,'关系工具-显示文字');
    }
    for(const expand of [true,false]){
      const frames=await sampleSizes(long,()=>row(expand?1:2).click());
      checkMotion(frames,'height',expand,reduced,'左栏长命题高度');
      if(expand){
        assert.equal(await long.getAttribute('aria-current'),'true');
        assert.ok(await long.locator('.aw-summary').evaluate(el=>
          el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1),'选中行应显示完整原文');
        if(!reduced)await screenshot(p,'关系工具-隐藏文字与展开命题');
      }
    }
  }
  await checkLayout(p,'命题展开和工具栏');
  console.log('PASS  三点右侧撤销重做、右栏眼睛图标、长短句排版、节点与左栏展开收回、减少动态效果');
});

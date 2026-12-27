import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

// Measure glyphs in page coordinates, independently of scroll and of how
// annotated runs are divided into text nodes. CLS ignores user-driven shifts.
function layout(prose){
  return prose.evaluate(root=>{
    const page=root.closest('.aw-page').getBoundingClientRect();
    const paragraphs=[],positions=[],range=document.createRange();
    for(const paragraph of root.querySelectorAll('p')){
      paragraphs.push(paragraph.textContent);
      const walk=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);
      for(let node=walk.nextNode();node;node=walk.nextNode()){
        for(let i=0;i<node.length;i++){
          range.setStart(node,i);range.setEnd(node,i+1);
          const r=range.getBoundingClientRect();
          positions.push([r.left-page.left,r.top-page.top]);
        }
      }
    }
    return {paragraphs,positions};
  });
}

await runBrowserCheck(async({account,pageFor})=>{
  const actor=await account('原文排版');
  const {text}=sample;
  const a=text.indexOf('时生效'),b=text.indexOf('本案中'),c=text.indexOf('劳务合同关系'),d=text.indexOf('根据原告');
  const stop=text.indexOf('。');
  for(const [width,height] of [[1440,920],[390,844]]){
    const mobile=width<600;
    const p=await pageFor(actor,'work',{mobile,viewport:{width,height}});
    const {studio,prose,marks,choose,mode}=practiceEditor(p);
    const press=loc=>mobile?loc.tap():loc.click();
    const at=async(i,fraction)=>{
      const point=await glyph(prose,i,fraction);
      if(mobile)await p.touchscreen.tap(...point);else await p.mouse.click(...point);
    };
    const undo=()=>press(button(studio,'撤销'));
    await prose.waitFor();
    await p.locator('.login-welcome').waitFor({state:'hidden'});
    await settled(p);
    const initial=await layout(prose);
    assert.equal(initial.paragraphs.join(''),text);
    assert.equal(initial.paragraphs.length,4);
    const shared=prose.locator('.aw-boundary[data-shared]');
    const starts=prose.locator('.aw-boundary[data-edge=start]');
    const ends=prose.locator('.aw-boundary[data-edge=end]');
    const active=prose.locator('.aw-boundary[data-current]');
    async function checkWrappedEdge(offset){
      const end=shared.first(),start=starts.nth(1);
      assert.equal(await end.getAttribute('data-double'),null,'跨行边界不在行末重复画线');
      for(const [marker,i,side] of [[end,offset-1,1],[start,offset,0]]){
        // Stay inside the glyph even when the last character is justified
        // exactly against the right side of the document.
        const [x,y]=await glyph(prose,i,side ? .99 : .01);
        const box=await marker.boundingBox();
        assert.ok(box && Math.abs(box.x+box.width/2-x)<1.5 && Math.abs(box.y+box.height/2-y)<1.5,
          width+' 跨行边界应贴住'+(side?'上一行末字':'下一行首字'));
      }
    }
    const textColor=await prose.evaluate(el=>getComputedStyle(el).color);
    async function checkBoundaries(step){
      const lines=await prose.locator('.aw-boundary:visible').evaluateAll(items=>items.map(el=>{
        const line=getComputedStyle(el,'::before');
        return [line.backgroundImage,parseFloat(line.width),parseFloat(line.height)];
      }));
      assert.equal(lines.length,4,step+' 两个独立片段的首尾切割线均可见');
      for(const [gradient,w,h] of lines){
        assert.ok(w>0 && h>0,step+' 切割线有可见尺寸');
        assert.match(gradient,/linear-gradient\(/,step+' 切割线渐变');
        assert.ok(gradient.includes('rgb(182, 83, 13)'),step+' 橙褐色切割线');
        assert.ok(gradient.includes('rgb(255, 255, 255)'),step+' 纯白高光');
      }
    }
    async function unchanged(step,count){
      const after=await layout(prose);
      assert.deepEqual(after.paragraphs,initial.paragraphs,step+' 原文和自然段');
      if(count!=null)assert.equal(await studio.locator('.aw-progress').textContent(),'已切 '+count+' 段',step);
      for(const [i,[x,y]] of after.positions.entries()){
        const [left,top]=initial.positions[i];
        assert.ok(Math.abs(x-left)<.5 && Math.abs(y-top)<.5,
          width+' '+step+' 第 '+i+' 字「'+text[i]+'」由 '+[left,top]+' 移至 '+[x,y]);
      }
      if(count!=null){
        const actual=await marks.evaluateAll(items=>items.map(el=>{
          const css=getComputedStyle(el);
          return [el.dataset.propositionId,css.backgroundColor,css.color,css.outlineStyle];
        }));
        assert.equal(new Set(actual.map(([id])=>id)).size,count);
        for(const [,bg,fg,outline] of actual){
          assert.notEqual(outline,'dashed',step+' 切割时不围片段画虚线');
          assert.deepEqual([bg,fg],['rgb(238, 240, 242)',textColor],step+' 统一淡灰底并保留原文字色');
        }
      }
    }
    await choose('cut');
    await at(a);await at(b-1);await unchanged('段中起切',1);
    await at(c);await at(d-1);await unchanged('第二处切割',2);
    await choose('cancel');
    if(!mobile)await p.mouse.move(...await glyph(prose,a+1));
    await unchanged('取消工具悬停',2);
    await screenshot(p,'切割原文排版-'+width);
    await at(c+2);await unchanged('取消片段',1);
    await undo();await unchanged('撤销取消',2);
    await checkBoundaries('切割');
    await press(mode('label'));await unchanged('要素标注');
    await choose('SF');await at(a+1);
    assert.equal(await marks.first().getAttribute('data-label'),'SF');
    await checkBoundaries('要素标注');
    await undo();
    await press(mode('cut'));await unchanged('切回切割',2);
    await at(b);await at(c-1);await unchanged('补切空档',3);
    await checkWrappedEdge(b);
    const left=ends.nth(1),right=starts.nth(2);
    for(const side of [left,right]){
      assert.ok(await side.evaluate(el=>el.hasAttribute('data-double')),'相邻片段各自有一侧切割线');
      const gradient=await side.evaluate(el=>getComputedStyle(el,'::before').backgroundImage);
      assert.ok(gradient.includes('rgb(182, 83, 13)') && gradient.includes('rgb(255, 255, 255)'),'双线保留橙褐色与白色高光');
    }
    if(!mobile)await mode('cut').hover();
    await screenshot(p,'相邻命题双切割线-'+width);
    await press(mode('label'));await unchanged('双线切到要素标注');
    await checkWrappedEdge(b);
    assert.equal(await prose.locator('.aw-boundary[data-double]').count(),2,'标注页保留同行双线');
    await press(mode('cut'));
    await choose('adjust');
    const original=await marks.allTextContents();
    if(!mobile){
      await left.evaluate(el=>{
        el.addEventListener('transitionrun',event=>{
          if(event.pseudoElement==='::before' && event.propertyName==='top')el.dataset.animated='true';
        });
      });
      // Wait for the strokes, including their pseudo-elements, to finish
      // animating before comparing the resting, hover and selected heights.
      const heights=()=>prose.locator('.aw-boundary[data-double]').evaluateAll(async lines=>{
        await Promise.all(lines.flatMap(el=>el.getAnimations({subtree:true})).map(a=>a.finished));
        return lines.map(el=>parseFloat(getComputedStyle(el,'::before').height));
      });
      const [normal]=await heights();
      await right.hover();
      const [idle,hover]=await heights();
      assert.ok(idle===normal && hover>normal,'悬浮只加长右线');
      await left.hover();
      assert.deepEqual(await heights(),[hover,normal],'移到左线后右线恢复');
      assert.equal(await left.getAttribute('data-animated'),'true','悬浮通过过渡动画加长');
      await screenshot(p,'调界悬浮');
      await left.click();
      const [selected,other]=await heights();
      assert.ok(selected>hover && other===normal,'选中后仅左线进一步加长');
      await screenshot(p,'调界选中');
      await p.keyboard.press('Escape');
      await right.dblclick();
      assert.deepEqual(await heights(),[selected,selected],'双击同时加长两条界线');
      await p.keyboard.press('Escape');
      await p.emulateMedia({reducedMotion:'reduce'});
      await left.hover();
      assert.equal(await left.evaluate(el=>el.getAnimations({subtree:true}).length),0,'减少动态效果时不播放过渡');
      assert.deepEqual(await heights(),[hover,normal],'减少动态效果时仍区分悬浮');
      await p.emulateMedia({reducedMotion:'no-preference'});
      console.log('PASS  双线常态、悬浮、选中高度（px）',normal,hover,selected);
      await unchanged('悬浮、选中与双击不改变原文排版',3);
      assert.deepEqual(await marks.allTextContents(),original);
    }
    for(const side of [left,right]){
      await press(side);
      assert.equal(await active.count(),1,'单击只选中一条界线');
      assert.ok(await side.evaluate(el=>el.hasAttribute('data-current')));
      if(side===left)await p.keyboard.press('ArrowLeft');
      else await at(c+2);
      const end=side===left?c-1:c,start=side===right?c+2:c;
      assert.deepEqual(await marks.allTextContents(),[text.slice(a,b),text.slice(b,end),text.slice(start,d)],
        '另一侧应留在原位，中间的原文不属于任何命题');
      await unchanged('分开调整相邻命题',3);
      if(side===left){
        await p.keyboard.press('ArrowRight');
        assert.deepEqual(await marks.allTextContents(),original,'单线调回后重新贴合');
        assert.equal(await active.count(),1,'贴合后仍只选中原来的一侧');
        await p.keyboard.press('ArrowLeft');
        assert.equal(await marks.nth(2).textContent(),original[2],'再次分开不牵动另一侧');
        await undo();await undo();
      }
      if(side===right)await screenshot(p,'单侧调界保留未切原文-'+width);
      await undo();
      assert.deepEqual(await marks.allTextContents(),original,'撤销一次恢复相邻双线');
    }
    const paragraphStart=starts.nth(1);
    if(mobile){await paragraphStart.tap();await paragraphStart.tap();}
    else await paragraphStart.dblclick();
    assert.equal(await active.count(),2,'双击段首同时选中行末和段首');
    await p.keyboard.press('ArrowRight');
    assert.ok(await shared.first().evaluate(el=>el.hasAttribute('data-double')),'调入同行后自动变为双线');
    assert.deepEqual(await marks.allTextContents(),[text.slice(a,b),text.slice(b,b+1),text.slice(b+1,c),text.slice(c,d)]);
    await unchanged('跨段键盘调界',3);
    await p.keyboard.press('Escape');
    await undo();
    await checkWrappedEdge(b);
    await choose('cancel');
    await press(paragraphStart);
    await unchanged('跨段合并',2);
    assert.equal(await shared.count(),1,'点段首只合并该边界两侧的命题');
    assert.equal((await marks.allTextContents()).join(''),text.slice(a,d),'跨段合并保留选区原文');
    await undo();await unchanged('撤销合并',3);
    await checkWrappedEdge(b);
    await undo();await undo();await undo();await unchanged('回到空稿',0);
    await choose('cut');
    const wrap=initial.positions.findIndex(([,y],i)=>i>0 && y>initial.positions[i-1][1]+5);
    assert.ok(wrap>1 && wrap<b-1,'首段有自然换行');
    await at(0);await at(wrap-1);await at(wrap);await at(b-1);
    await unchanged('自然换行处分割',2);
    await checkWrappedEdge(wrap);
    await undo();await undo();
    await at(0);
    if(!mobile){
      await p.mouse.move(...await glyph(prose,stop-1));
      const line=await studio.locator('.aw-cut-line').boundingBox();
      assert.ok(line && Math.abs(line.x-(await glyph(prose,stop,0))[0])<1,'末字预览应停在句号前');
    }
    await at(stop-1);
    assert.equal(await marks.textContent(),text.slice(0,stop+1),'点末字中央后自动带上句号');
    await undo();await at(0);await at(stop,0);
    assert.equal(await marks.textContent(),text.slice(0,stop),'明确点句号前的间隙应保留精确终点');
    await unchanged('标点前精确切割',1);
    await undo();await at(stop-1,.96);await at(0);
    assert.equal(await marks.textContent(),text.slice(0,stop),'反向切割也保留首次点选的句号前间隙');
    await unchanged('反向切割',1);
    await checkLayout(p,'原文逐字定位 '+width);
    await p.context().close();
  }
});

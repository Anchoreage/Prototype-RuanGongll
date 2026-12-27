import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,controls,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

// Recreate the two amounts in the student exercise. Keep the entire request
// and the court's negative conclusion in one proposition, beyond its excerpt.
const spans=example.props;
const pieces=[spans[2],spans[7],spans[8],spans[10],{...spans[11],end:spans[12].end}];
const sentences=pieces.map(({start,end})=>example.text.slice(start,end));

await runBrowserCheck(async({account,pageFor})=>{
  const p=await pageFor(await account('关系复核'),'work',{viewport:{width:1440,height:900}});
  const {studio,prose,mode,marks,choose,node,review}=practiceEditor(p);
  const canvas=studio.locator('.graph-editor-scroll');
  const detail=studio.locator('.aw-relation-detail');
  const center=async id=>{
    const r=await node(id).boundingBox();
    return [r.x+r.width/2,r.y+r.height/2];
  };
  async function add(start,end){
    await mode('cut').click();
    await choose('cut');
    for(const item of pieces.slice(start,end)){
      await p.mouse.click(...await glyph(prose,item.start));
      await p.mouse.click(...await glyph(prose,item.end-1));
    }
    assert.deepEqual(await marks.allTextContents(),sentences.slice(0,end));
    await mode('label').click();
    for(let i=start;i<end;i++){
      await choose(pieces[i].label);
      await marks.nth(i).click();
      assert.equal(await marks.nth(i).getAttribute('data-label'),pieces[i].label);
    }
    await mode('graph').click();
    await choose('S');
    await settled(p);
  }
  async function checkNodes(count){
    await settled(p);
    const boxes=await controls(canvas.locator('[data-graph-node]'));
    assert.equal(boxes.length,count,'每张卡片都应可见、可点且互不重叠');
  }
  async function endpoints(number,from,to){
    await settled(p);
    assert.equal(await node(number).getAttribute('aria-description'),'S(p'+from+', p'+to+')');
    // Check screen-space ports, including curved and detoured paths. The
    // expression alone cannot catch a stale or reversed SVG arrow.
    const arrows=await canvas.evaluate(el=>{
      const cards=Array.from(el.querySelectorAll('[data-graph-node]'),n=>({
        name:n.dataset.number,box:n.querySelector(':scope > rect').getBoundingClientRect()
      }));
      return Array.from(el.querySelectorAll('.ge-edge[marker-end]'),path=>{
        function port(length){
          const {x,y}=path.getPointAtLength(length).matrixTransform(path.getScreenCTM());
          return cards.find(({box:b})=>x>=b.left-4 && x<=b.right+4 && y>=b.top-4 && y<=b.bottom+4)?.name;
        }
        return port(0)+' → '+port(path.getTotalLength());
      });
    });
    for(const edge of ['p'+from+' → '+number,number+' → p'+to]){
      assert.ok(arrows.includes(edge),'应画出 '+edge+'，实际为 '+arrows.join('、'));
    }
    await detail.waitFor();
    const text=(await detail.innerText()).replace(/\s/g,'');
    const a=text.indexOf(sentences[from-1]),b=text.indexOf(sentences[to-1]);
    assert.ok(a>=0 && b>a,number+' 应按箭头方向显示两端完整原句，实际为 '+text);
  }

  await prose.waitFor();
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  assert.equal(await prose.textContent(),example.text);
  await add(0,3);
  const [x,y]=await center('p1');
  await node('p2').click();
  await node('p3').click();
  await checkNodes(4);
  const [nextX,nextY]=await center('p1');
  assert.ok(Math.hypot(x-nextX,y-nextY)<2,'连 p2 → p3 时 p1 留在原位');
  // Use the original coordinates, so locator auto-scrolling cannot hide a jump.
  await p.mouse.click(x,y);
  assert.equal(await node('p1').getAttribute('aria-pressed'),'true');
  await node('p3').click();
  await checkNodes(5);
  // Inspect by pointing at the wire itself without changing the active brush.
  const [edgeX,edgeY]=await canvas.evaluate(box=>{
    const r=box.querySelector('[data-number=p2] > rect').getBoundingClientRect();
    const el=Array.from(box.querySelectorAll('.ge-edge-hit')).find(path=>{
      const start=path.getPointAtLength(0).matrixTransform(path.getScreenCTM());
      return start.x>=r.left-1 && start.x<=r.right+1 && start.y>=r.top-1 && start.y<=r.bottom+1;
    });
    const pt=el.getPointAtLength(el.getTotalLength()/2).matrixTransform(el.getScreenCTM());
    return [pt.x,pt.y];
  });
  await p.mouse.move(edgeX,edgeY);
  assert.equal(await node('r1').getAttribute('data-preview'),'true');
  await p.mouse.click(edgeX,edgeY);
  await endpoints('r1',2,3);
  assert.equal(await studio.locator('.aw-relations [data-tool=S]').getAttribute('aria-pressed'),'true');
  await choose('select');
  const box=await canvas.boundingBox();
  const [startX,startY]=await center('p2');
  await p.mouse.move(startX,startY);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width/3,box.y+box.height*.77,{steps:12});
  await p.mouse.up();
  await settled(p);
  const [movedX,movedY]=await center('p2');
  assert.ok(Math.hypot(startX-movedX,startY-movedY)>20,'已拖动 p2');
  const divider=studio.getByRole('separator',{name:'命题栏宽度'});
  const relative=async()=>{const [x,y]=await center('p2'),[a,b]=await center('p1');return [x-a,y-b];};
  const positions=await relative();
  for(const key of ['Home','End']){
    await divider.press(key);
    await settled(p);
    const [x,y]=await relative();
    assert.ok(Math.hypot(x-positions[0],y-positions[1])<2,'缩放命题栏不能挪动手工排布的节点');
  }
  await node('r2').click();
  await endpoints('r2',1,3);
  await screenshot(p,'关系构建-移动后的两条支持与原句');
  await button(studio,'交换方向').click();
  await endpoints('r2',3,1);
  await checkNodes(5);
  await screenshot(p,'关系构建-交换方向后节点互不遮挡');
  await p.keyboard.press('Control+z');
  assert.equal(await node('r2').getAttribute('aria-description'),'S(p1, p3)');
  await add(3,5);
  await checkNodes(7);
  await screenshot(p,'关系构建-补切后保留手动整理的节点');
  await node('p4').dragTo(node('p5'));
  await checkNodes(8);

  assert.equal(await canvas.locator('.aw-node-excerpt').count(),0);
  await button(studio,'显示命题文字').click();
  await checkNodes(8);
  assert.match(await node('p5').textContent(),/不予支持/);
  assert.match(await node('p2').textContent(),/11000元/);
  await button(studio,'进入复核修订').click();
  await review.waitFor();
  assert.equal(await p.getByRole('dialog').count(),0,'复核不应打开遮住画布的弹窗');
  const source=studio.locator('.aw-review-source');
  await source.waitFor();
  const original=(await source.innerText()).replace(/\s/g,'');
  // The document may show labels and numbers between annotated ranges.
  let cursor=0,offset=0;
  for(const end of [...pieces.flatMap(item=>[item.start,item.end]),example.text.length]){
    const text=example.text.slice(offset,end);
    const index=original.indexOf(text,cursor);
    assert.ok(index>=0,'复核中应能对照原文 '+text);
    cursor=index+text.length;
    offset=end;
  }
  const checks=review.getByRole('checkbox');
  await checks.first().check();
  await mode('label').click();
  assert.ok(await checks.first().isChecked());
  await mode('graph').click();
  assert.ok(await checks.first().isChecked(),'只切换视图不清空复核');
  assert.equal(await node('r3').getAttribute('aria-current'),'true','回图时继续核对原选关系');
  await endpoints('r3',4,5);
  await source.locator('[data-number=p2]').click();
  assert.equal(await detail.count(),0,'选择无关原句时不显示旧关系的操作');
  await choose('select');
  await node('r3').click();
  await endpoints('r3',4,5);
  await checkNodes(8);
  for(const check of await checks.all())await check.check();
  const submit=button(review,'提交练习');
  assert.ok(await submit.isEnabled());
  await screenshot(p,'复核-同屏核对原文与不予支持的完整结论');
  await button(studio,'交换方向').click();
  await endpoints('r3',5,4);
  assert.equal(await review.getByRole('checkbox',{checked:true}).count(),0,'修改关系后需重新复核');
  assert.ok(await submit.isDisabled());
  await checkNodes(8);
  await checkLayout(p,'复核中修正关系');
  await screenshot(p,'复核-换向后检查项清空');
  await p.keyboard.press('Control+z');
  await endpoints('r3',4,5);
  assert.equal(await checks.count(),3);
  assert.equal(await review.getByRole('checkbox',{checked:true}).count(),0,'撤销不恢复过期检查');
  for(const check of await checks.all())await check.check();
  await choose('S');
  await node('p1').click();
  assert.ok(await submit.isDisabled(),'连线未完成时不能提交');
  await source.locator('[data-number=p2]').click();
  assert.equal(await node('p1').getAttribute('aria-pressed'),'true','原文定位不能打断连线');
  assert.equal(await node('p2').getAttribute('aria-current'),'true');
  await p.keyboard.press('Escape');
  assert.ok(await submit.isEnabled(),'取消连线后留在复核中，仍可提交');
  await button(studio,'返回标注').click();
  for(const width of [375,320]){
    await p.setViewportSize({width,height:667});
    await settled(p);
    await button(studio,'进入复核修订').click();
    await review.waitFor();
    await settled(p);
    assert.equal(await studio.locator('.aw-shade').count(),0,'窄屏复核不自动打开遮挡画布的工具面板');
    assert.equal(await checks.count(),3);
    assert.ok(await submit.isEnabled());
    await checkLayout(p,'窄屏同屏复核-'+width);
    await screenshot(p,'窄屏同屏复核-'+width);
    await button(studio,'返回标注').click();
  }
  console.log('PASS  补切、移动、换向、缩放侧栏及相互避让，复核原文、跨页定位、修改重置、撤销和取消连线');
});

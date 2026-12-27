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
  const p=await pageFor(await account('关系对照'),'work',{viewport:{width:1440,height:900}});
  const {studio,prose,mode,marks,choose,node,row}=practiceEditor(p);
  const submit=button(studio,'提交并对照');
  const canvas=studio.locator('.graph-editor-scroll');
  const detail=studio.locator('.aw-relation-detail');
  const center=async id=>{
    const r=await node(id).boundingBox();
    return [r.x+r.width/2,r.y+r.height/2];
  };
  async function add(start,end){
    await mode('cut').click();
    await choose('cut');
    if(start){
      assert.ok(await submit.isEnabled(),'完整片段在切割页也能提交');
      await p.mouse.click(...await glyph(prose,pieces[start].start));
      assert.ok(await submit.isDisabled(),'切割只点起点时不能提交');
      await p.keyboard.press('Escape');
      assert.ok(await submit.isEnabled(),'取消切割恢复提交');
    }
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
  await mode('label').click();
  assert.equal(await prose.textContent(),example.text,'标注后保留整份原文');
  assert.ok(await submit.isEnabled());
  await mode('graph').click();
  await choose('select');
  await node('r3').click();
  await endpoints('r3',4,5);
  await row(2).click();
  assert.equal(await detail.count(),0,'选择无关原句时不显示旧关系的操作');
  await node('r3').click();
  await endpoints('r3',4,5);
  await checkNodes(8);
  assert.ok(await submit.isEnabled(),'查看一条已完成的关系不影响提交');
  await screenshot(p,'关系构建-原句与不予支持的完整结论');
  await button(studio,'交换方向').click();
  await endpoints('r3',5,4);
  assert.ok(await submit.isEnabled(),'合法的换向完成后可直接提交');
  await checkNodes(8);
  await checkLayout(p,'提交前修正关系');
  await p.keyboard.press('Control+z');
  await endpoints('r3',4,5);
  assert.ok(await submit.isEnabled(),'撤销换向后仍可提交');
  await choose('S');
  await node('p1').click();
  assert.ok(await submit.isDisabled(),'连线未完成时不能提交');
  await row(2).click();
  assert.equal(await node('p1').getAttribute('aria-pressed'),'true','侧栏定位不能打断连线');
  assert.equal(await node('p2').getAttribute('aria-current'),'true');
  assert.ok(await submit.isDisabled(),'侧栏定位不结束连线');
  await p.keyboard.press('Escape');
  assert.ok(await submit.isEnabled(),'取消连线后仍可提交');
  for(const width of [751,641,571,375,320]){
    await p.setViewportSize({width,height:667});
    await settled(p);
    assert.equal(await studio.locator('.aw-shade').count(),0,'窄屏不自动打开遮挡画布的工具面板');
    assert.equal((await controls(submit)).length,1,'窄屏可直接看到并点击提交按钮');
    assert.ok(await studio.locator('.aw-toolbar').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'顶栏按钮完整显示');
    assert.ok(await submit.isEnabled());
    await checkLayout(p,'窄屏直接提交-'+width);
    if(width<=375)await screenshot(p,'窄屏直接提交-'+width);
  }
  await submit.click();
  await p.waitForURL('**/#feedback');
  for(const name of ['要素逐项对照','关系逐项对照']){
    const table=p.getByRole('table',{name});
    await table.waitFor();
    assert.ok(await table.locator('.teaching-status:not(.correct)').count()>0,'局部练习应显示'+name+'差异');
  }
  await checkLayout(p,'窄屏对照结果');
  await screenshot(p,'窄屏对照结果');
  console.log('PASS  补切、移动、换向、撤销及侧栏定位，未完成操作阻止提交，窄屏一次点击进入要素与关系对照');
});

import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,runBrowserCheck} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

await runBrowserCheck(async({account,pageFor})=>{
  const p=await pageFor(await account('画布拖动'),'work',{viewport:{width:1440,height:900}});
  const {studio,prose,mode,marks,choose,node,row}=practiceEditor(p);
  const canvas=studio.locator('.graph-editor-scroll');
  const first=node('p1'),second=node('p2');
  const center=async el=>{
    const r=await el.boundingBox();
    return [r.x+r.width/2,r.y+r.height/2];
  };
  async function drag([x,y],tx,ty){
    await p.mouse.move(x,y);await p.mouse.down();
    await p.mouse.move(tx,ty,{steps:12});await p.mouse.up();
    await settled(p);
  }
  async function near(el,[x,y],step){
    const [a,b]=await center(el);
    assert.ok(Math.hypot(a-x,b-y)<2,step+' '+[a,b]+' ≈ '+[x,y]);
  }
  await prose.waitFor();
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await choose('cut');
  for(const {start,end} of example.props.slice(0,3)){
    await p.mouse.click(...await glyph(prose,start));
    await p.mouse.click(...await glyph(prose,end-1));
  }
  await mode('label').click();await choose('SF');
  for(const mark of await marks.all())await mark.click();
  await mode('graph').click();await choose('select');
  await settled(p);
  const box=await canvas.boundingBox();
  await first.click();await second.hover();
  const compact=await first.boundingBox(),position=await center(first);
  assert.equal(await canvas.locator('.aw-node-excerpt').count(),0,'默认只显示编号和类型');
  assert.ok(compact.width<110 && compact.height<43 && compact.height>=36,'精简节点收窄且保留可点高度');
  const fonts=()=>first.locator('.aw-node-label text').evaluateAll(els=>els.map(el=>parseFloat(getComputedStyle(el).fontSize)));
  const [number,code]=await fonts();
  assert.ok(number>=14 && code>=13,'精简节点放大编号和类型字号');
  await screenshot(p,'仅编号-选中p1预览p2');
  await button(studio,'显示命题文字').click();
  await near(first,position,'展开文字保持中心');
  const original=await first.boundingBox();
  assert.ok(original.width>=115 && original.height>=45,'带文字节点留足两行空间');
  assert.ok((await first.locator('.aw-node-excerpt').boundingBox()).height>=14);
  await second.hover();
  await screenshot(p,'带文字-选中p1预览p2');
  await button(studio,'隐藏命题文字').click();
  assert.deepEqual(await first.boundingBox(),compact,'再次隐藏恢复原大小和位置');
  await button(studio,'显示命题文字').click();
  const [x,y]=await center(second),top=box.y+46;
  await drag(await center(first),box.x+80,top);
  await near(first,[box.x+80,top],'可以拖进上方留白');
  await near(second,[x,y],'上移时其他节点不跳动');
  await drag([box.x+180,box.y+100],box.x+355,box.y+230);
  await near(second,[x+175,y+130],'小图可双向平移');
  await drag(await center(first),box.x+90,top);
  await near(first,[box.x+90,top],'平移后能拖出原布局左上界');
  await near(second,[x+175,y+130],'扩展左上边界不带走其他节点');
  await button(studio,'放大').click();
  await button(studio,'恢复原始大小').click();
  await near(first,[box.x+90,top],'缩放后回到相同位置');
  await drag([box.x+300,box.y+200],box.x+125,box.y+70);
  const relative=async()=>{
    const a=await center(first),b=await center(second);
    return a.map((v,i)=>Math.round(v-b[i]));
  };
  const saved=await relative();
  await p.reload();await first.waitFor();await settled(p);
  assert.equal(await canvas.locator('.aw-node-excerpt').count(),0,'重新进入默认精简');
  assert.deepEqual(await relative(),saved,'重开保留负坐标，不把节点挤回原图');
  await row(1).click();await choose('select');
  const [left,up]=await center(first);
  assert.ok(left>box.x && up>box.y,'可以从左栏找回移出视口的节点');
  await p.mouse.move(left,up);await p.mouse.down();
  await p.mouse.move(left,box.y+14,{steps:4});
  const before=await center(second);
  await p.waitForFunction(y=>document.querySelector('.aw-graph [data-number=p2]').getBoundingClientRect().top>y+60,before[1]);
  await near(first,[left,box.y+14],'贴边拖动时节点跟随指针');
  await p.mouse.up();
  await first.press('Shift+ArrowUp');await settled(p);
  assert.ok((await first.boundingBox()).y>=box.y,'键盘上移时保留节点可见');
  await checkLayout(p,'关系图放大、自由移动与重开');
});

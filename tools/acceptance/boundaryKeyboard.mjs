import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {runBrowserCheck} from './session.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';
import {settled,screenshot} from './support/layout.mjs';

await runBrowserCheck(async({account,pageFor})=>{
  const p=await pageFor(await account('键盘调界'),'work',{viewport:{width:1440,height:920}});
  await p.emulateMedia({reducedMotion:'reduce'});
  const {studio,prose,marks,choose}=practiceEditor(p);
  await prose.waitFor();
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await settled(p);
  const {text}=sample;
  // The first seam spans paragraphs. The second has adjacent strokes on one line.
  const a=text.indexOf('时生效'),b=text.indexOf('本案中'),c=text.indexOf('劳务合同关系'),d=text.indexOf('根据原告');
  for(const i of [a,b-1,b,c-1,c,d-1])await p.mouse.click(...await glyph(prose,i));
  const original=await marks.allTextContents();
  assert.deepEqual(original,[text.slice(a,b),text.slice(b,c),text.slice(c,d)]);
  await choose('adjust');
  const lines=prose.getByRole('button');
  const selected=prose.locator('.aw-boundary[data-current]');
  const key=value=>p.keyboard.press(value);
  const height=line=>line.evaluate(el=>parseFloat(getComputedStyle(el,'::before').height));
  const focused=async line=>assert.ok(await line.evaluate(el=>document.activeElement===el &&
    getComputedStyle(el).outlineStyle==='none'),'键盘焦点在目标界线上且没有蓝框');
  assert.equal(await lines.count(),6);
  const normal=await height(lines.first());
  async function tab(index,name){
    await key('Tab');
    const line=lines.nth(index);
    assert.equal(await line.getAttribute('aria-label'),'调整 '+name);
    await focused(line);
    assert.ok(await height(line)>normal,'仅焦点就应加长界线');
    assert.equal(await selected.count(),0,'Tab 不应带走上一次选择');
    return line;
  }
  await studio.getByRole('separator',{name:'命题栏宽度'}).focus();
  const start=await tab(0,'p1 起点');
  const resting=await height(start);
  await key('Enter');
  assert.ok(await height(start)>resting,'选中后应比焦点态更长');
  await key('ArrowRight');
  assert.equal(await marks.first().textContent(),text.slice(a+1,b));
  await key('ArrowLeft');

  const end=await tab(1,'p1 终点');
  await key('Shift+Enter');
  assert.equal(await selected.count(),2);
  await key('ArrowRight');
  await focused(end);
  assert.deepEqual(await marks.allTextContents(),[original[0],text[b],text.slice(b+1,c),original[2]]);
  await key('ArrowLeft');
  await focused(end);
  const right=await tab(2,'p2 起点');
  await key('Shift+Space');
  await key('ArrowLeft');
  await focused(right);
  assert.deepEqual(await marks.allTextContents(),[text.slice(a,b-1),text[b-1],original[1],original[2]]);
  await key('ArrowRight');
  await key('Enter');
  assert.equal(await selected.count(),1);
  await key('ArrowRight');
  assert.deepEqual(await marks.allTextContents(),[original[0],text.slice(b+1,c),original[2]]);
  await key('ArrowLeft');

  const left=await tab(3,'p2 终点');
  await key('Space');
  await key('ArrowLeft');
  assert.deepEqual(await marks.allTextContents(),[original[0],text.slice(b,c-1),original[2]]);
  await key('ArrowRight');
  await tab(4,'p3 起点');
  await key('Shift+Enter');
  assert.equal(await selected.count(),2);
  await screenshot(p,'键盘联动双线');
  await tab(5,'p3 终点');
  await key('Enter');
  await key('ArrowLeft');
  assert.equal(await marks.last().textContent(),text.slice(c,d-1));
  await key('ArrowRight');
  await key('Escape');
  assert.deepEqual(await marks.allTextContents(),original);

  const before=await left.boundingBox();
  await left.click();
  await p.mouse.move(...await glyph(prose,c-4));
  assert.equal(await left.getAttribute('data-offset'),String(c-4));
  await p.mouse.move(10,10);
  assert.deepEqual(await left.boundingBox(),before,'离开正文应恢复已落定的界线');
  assert.equal(await left.getAttribute('aria-pressed'),'true');
  await key('ArrowLeft');
  await p.mouse.move(...await glyph(prose,c-5));
  assert.equal(await left.getAttribute('data-offset'),null);
  assert.equal(await marks.nth(1).textContent(),text.slice(b,c-1));
  await key('ArrowRight');
  await key('Escape');

  // A captured drag, unlike a hover, can leave the paper and return.
  await left.hover();
  await p.mouse.down();
  await p.mouse.move(10,10,{steps:5});
  await p.mouse.move(...await glyph(prose,c-3),{steps:5});
  await p.mouse.up();
  assert.deepEqual(await marks.allTextContents(),[original[0],text.slice(b,c-2),original[2]]);
  assert.equal(await prose.textContent(),text);
  console.log('PASS  键盘逐侧和成对调界、跨段焦点、切换界线及鼠标离开恢复预览');
});

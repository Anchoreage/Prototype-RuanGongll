import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GUIDE_EXAMPLE as example,REVIEW_CHECKS,numbering} from '../../src/data.js';
import {runBrowserCheck,button} from './session.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';
import {settled,checkLayout,screenshot} from './support/layout.mjs';

// Only inspect the current registered student's saved attempt. All mutations
// (including the first one that creates the record) go through the UI.
function readRecord(p,owner){
  const scope='argument-learning-v3:'+encodeURIComponent(owner)+':';
  return p.evaluate(prefix=>{
    const id=localStorage.getItem(prefix+'current');
    return id && JSON.parse(localStorage.getItem(prefix+'attempt:'+id));
  },scope);
}
function projection({props,rels}){
  const names=numbering(props,rels);
  return rels.map(({type,sources,target})=>({type,sources:sources.map(id=>names[id]),target:target?names[target]:null}));
}

await runBrowserCheck(async ({pageFor,account})=>{
  const user=await account('自主练习验收');
  const p=await pageFor(user,'work',{viewport:{width:1440,height:900}});
  const record=()=>readRecord(p,user.id);
  const {studio,mode,tool,row,node,prose,marks,choose,review}=practiceEditor(p);
  const options=()=>button(studio,'练习选项').click();
  const shot=async name=>screenshot(p,name);
  try{
    await studio.waitFor();
    await p.locator('.login-welcome').waitFor({state:'hidden'});
    await checkLayout(p,'进入自主练习');
    assert.equal(await record(),null);
    assert.equal(await marks.count(),0);
    assert.equal(await prose.textContent(),example.text);
    await shot('01-空稿');
    await mode('cut').click();await choose('cut');
    for(const [i,item] of example.props.entries()){
      const before=await record();
      await p.mouse.click(...await glyph(prose,item.start));
      assert.deepEqual(await record(),before,'仅选起点不创建或保存草稿');
      // A character immediately before punctuation should include the stop.
      await p.mouse.click(...await glyph(prose,item.end-(i%2?1:2)));
      const {props}=(await record()).attempt;
      assert.equal(props.length,i+1,'切割 '+item.id);
      assert.deepEqual([props[i].start,props[i].end,props[i].label],[item.start,item.end,''],item.id);
    }
    assert.deepEqual(await marks.allTextContents(),example.props.map(x=>example.text.slice(x.start,x.end)));
    console.log('PASS  空稿逐段两点切割、首点不保存、自动带入标点与 13 项 UTF-16 位置');
    const checkBoundaries=async()=>{
      assert.equal(await prose.locator('.aw-boundary[data-edge=start]:visible').count(),13);
      assert.equal(await prose.locator('.aw-boundary[data-edge=end]:visible').count(),13);
      assert.equal(await prose.locator('.aw-boundary[data-shared=true]:visible').count(),12);
    };
    for(const code of ['cut','select','cancel','adjust']){
      await choose(code);
      await checkBoundaries();
    }
    await shot('02-切割');
    await mode('label').click();
    await checkBoundaries();
    for(const [i,item] of example.props.entries()){
      if(i===0 || example.props[i-1].label!==item.label)await choose(item.label);
      await marks.nth(i).click();
      assert.equal((await record()).attempt.props[i].label,item.label,'标注 '+item.id);
    }
    const labeled=(await record()).attempt.props;
    await choose('erase');
    await marks.nth(4).click();
    assert.equal((await record()).attempt.props[4].label,'');
    assert.deepEqual(await marks.nth(4).evaluate(el=>{
      const style=getComputedStyle(el);
      return [style.backgroundColor,style.color];
    }),['rgb(238, 240, 242)','rgb(17, 17, 17)']);
    await button(studio,'撤销').click();
    assert.deepEqual((await record()).attempt.props,labeled);
    await choose('SF');
    await shot('03-标注');
    console.log('PASS  选择工具后标注、连续标注、擦除和撤销');
    await mode('graph').click();
    await node('p1').waitFor();
    assert.equal(await studio.locator('.aw-node-excerpt').count(),0);
    await button(studio,'显示命题文字').click();
    assert.equal(await studio.locator('.aw-node-excerpt').count(),example.props.length);
    const reference=projection(example);
    for(const [i,relation] of example.rels.entries()){
      const [start,end]=[...relation.sources,relation.target];
      if(relation.id==='R4')await button(studio,'隐藏命题文字').click();
      await choose(relation.type);
      if(relation.id==='R1'){
        await node(start).dragTo(node(end));
        assert.deepEqual(projection((await record()).attempt),reference.slice(0,1),'拖动建立组合');
        continue;
      }
      await node(start).click();
      if(relation.id==='R4'){
        const before=await record();
        assert.equal(await node('p7').getAttribute('aria-pressed'),'true');
        const normalHeight=(await row(3).boundingBox()).height;
        await node('p3').hover();
        await settled(p);
        assert.ok((await row(3).boundingBox()).height>normalHeight,'查看长命题展开全文');
        assert.equal(await row(3).getAttribute('aria-current'),'true');
        assert.equal(await node('p3').getAttribute('data-preview'),'true');
        assert.notEqual(await node('p3').getAttribute('aria-current'),'true','悬浮预览不固定选择');
        assert.equal(await node('p7').getAttribute('aria-pressed'),'true');
        await shot('04-连线中查看p3');
        await row(4).click();
        await settled(p);
        assert.equal(await row(4).getAttribute('aria-current'),'true','选择时不能把 p4 挤走');
        assert.equal(await node('p4').getAttribute('aria-current'),'true','左侧反向定位');
        await shot('05-左栏定位p4');
        const dash=id=>node(id).evaluate(el=>getComputedStyle(el.querySelector(':scope > rect')).strokeDasharray);
        for(const [target,id] of [[row(5),'p5'],[node('p3'),'p3']]){
          await target.hover();
          await settled(p);
          assert.equal(await node(id).getAttribute('data-preview'),'true',id+' 悬浮预览');
          assert.notEqual(await node(id).getAttribute('aria-current'),'true');
          assert.notEqual(await dash(id),'none','预览节点使用虚线');
          assert.equal(await node('p4').getAttribute('aria-current'),'true','预览不替换固定选择');
          assert.equal(await dash('p4'),'none','固定选中保留实线');
          assert.equal(await node('p7').getAttribute('aria-pressed'),'true','起点不随预览改变');
        }
        await shot('05a-固定p4同时预览p3');
        assert.equal(await tool('S').getAttribute('aria-pressed'),'true','保持支持工具');
        assert.deepEqual(await record(),before,'查看不能保存或替换标注');
      }
      await node(end).click();
      const {attempt}=await record();
      assert.deepEqual(projection(attempt),reference.slice(0,i+1),'新建 '+relation.id);
      if(relation.id==='R4'){
        await button(studio,'撤销').click();
        assert.deepEqual(projection((await record()).attempt),reference.slice(0,i));
        await button(studio,'重做').click();
        assert.deepEqual(projection((await record()).attempt),reference.slice(0,i+1));
        await button(studio,'显示命题文字').click();
        console.log('PASS  p7 起点 → 固定 p4 → 左栏和图中悬浮预览 → 仍正确连接 p8，撤销一次仅删除 r4');
      }
    }
    await checkLayout(p,'完整论证图');
    await shot('06-十条关系');
    const centers=()=>studio.locator('[data-graph-node]').evaluateAll(cards=>cards.map(n=>n.getAttribute('transform')));
    const expanded=await centers();
    await button(studio,'隐藏命题文字').click();
    assert.deepEqual(await centers(),expanded,'切换文字时不重排节点');
    assert.ok(await studio.locator('[data-graph-node]').evaluateAll(cards=>cards.every(card=>{
      const [number,code]=card.querySelectorAll('text');
      const rect=card.querySelector('rect').getBoundingClientRect();
      const badge=card.querySelector('.aw-node-label rect').getBoundingClientRect();
      const a=number.getBoundingClientRect(),b=code.getBoundingClientRect();
      return rect.left<a.left && a.right<badge.left && badge.left<b.left && b.right<badge.right && badge.right<rect.right;
    })),'多位编号和子类型在精简节点内不挤压、不截断');
    await shot('06-精简节点');
    const divider=studio.getByRole('separator',{name:'命题栏宽度'});
    await divider.press('Home');
    await settled(p);
    assert.deepEqual(await centers(),expanded,'收窄命题栏不改变已排好的关系图');
    assert.equal(await row(1).locator('.aw-subtype').innerText(),'法律条文');
    await studio.locator('.graph-editor-scroll').click({position:{x:25,y:25}});
    await shot('06-窄栏与精简节点');
    await divider.press('End');
    await settled(p);
    await studio.locator('.aw-links [data-number=r3]').click();
    const nested=studio.locator('.aw-nested');
    assert.deepEqual(await nested.locator('b').allTextContents(),['p4','p5','p2']);
    for(const i of [3,4,1]){
      const {start,end}=example.props[i];
      assert.ok((await nested.allTextContents()).some(line=>line.includes(example.text.slice(start,end))));
    }
    await mode('cut').click();await choose('adjust');
    const boundary=marks.nth(4).locator('[data-edge=end]');
    await boundary.scrollIntoViewIfNeeded();
    await boundary.hover();await p.mouse.down();
    await p.mouse.move(...await glyph(prose,99),{steps:10});
    await p.mouse.up();
    const separated=(await record()).attempt;
    assert.deepEqual(separated.props,labeled.map((x,i)=>i===4?{...x,end:100}:x),'单独拖动前句末线，保留后句起点');
    assert.deepEqual(projection(separated),reference,'分开界线保留关系');
    await button(studio,'撤销').click();
    await boundary.dblclick();
    assert.equal(await prose.locator('.aw-boundary[data-current]').count(),2);
    await p.mouse.down();
    await p.mouse.move(...await glyph(prose,99),{steps:10});
    await p.mouse.up();
    const adjusted=(await record()).attempt;
    assert.deepEqual(adjusted.props,labeled.map((x,i)=>i===4?{...x,end:100}:i===5?{...x,start:100}:x));
    assert.deepEqual(projection(adjusted),reference,'移界应保留引用');
    await button(studio,'撤销').click();
    const complete=await record();
    assert.deepEqual(complete.attempt.props,labeled);
    assert.deepEqual(projection(complete.attempt),reference);
    await choose('cancel');
    await p.mouse.click(...await glyph(prose,99));
    assert.deepEqual(await record(),complete,'不可取消被引用的 p5');
    await boundary.click();
    assert.deepEqual(await record(),complete,'不可合并被引用的 p5 和 p6');
    await mode('label').click();await choose('erase');await marks.nth(4).click();
    assert.deepEqual(await record(),complete,'依赖已建立时不可直接擦除 p5');
    assert.match(await studio.getByRole('alert').innerText(),/r1/);
    await shot('07-保护关系引用');
    await mode('graph').click();
    await options();await button(studio,'保存标注草稿').click();
    await p.reload();await studio.waitFor();
    assert.equal(await mode('graph').getAttribute('aria-pressed'),'true','刷新应恢复图视图');
    await node('r10').waitFor();
    assert.deepEqual(await record(),complete,'刷新时不得覆盖保存的标注及记录号');
    await options();
    const downloading=p.waitForEvent('download');
    await button(studio,'导出标注').click();
    const exported=JSON.parse(await readFile(await (await downloading).path(),'utf8'));
    assert.equal(exported.caseText,example.text);
    assert.equal(exported.offsetEncoding,'UTF-16');
    assert.deepEqual(exported.props,labeled);
    assert.deepEqual(exported.numbering,{...numbering(labeled,complete.attempt.rels)});
    assert.deepEqual(exported.rels,complete.attempt.rels);
    console.log('PASS  嵌套关系、依赖保护、保存重开、导出及所有编号和引用');
    await button(studio,'进入复核修订').click();
    const checks=review.getByRole('checkbox');
    await checks.first().waitFor();
    assert.equal(await checks.count(),REVIEW_CHECKS.length);
    assert.ok(await button(review,'提交练习').isDisabled());
    for(const check of await checks.all())await check.check();
    await shot('08-复核');
    await button(review,'提交练习').click();
    const confirmation=p.getByRole('dialog',{name:'提交并查看学习反馈'});
    await confirmation.waitFor();
    assert.match(await confirmation.innerText(),/13 个命题.*10 条关系/);
    await button(confirmation,'确认提交').click();
    await p.waitForURL('**/#feedback');
    const scores=p.locator('.feedback-summary strong');
    await scores.first().waitFor();
    assert.deepEqual((await scores.allTextContents()).slice(0,2).map(t=>t.replace(/\s/g,'')),['13/13','10/10']);
    await shot('09-满分反馈');
    const submitted=await record();
    assert.ok(submitted.attempt.submitted);
    await button(p,'回看原始标注').click();await studio.waitFor();
    assert.equal(await button(studio,'撤销').count(),0);
    await mode('cut').click();
    await checkBoundaries();
    assert.equal(await tool('cancel').count(),0);
    await mode('label').click();await marks.first().click();
    await mode('graph').click();await node('r1').click();
    assert.deepEqual(await record(),submitted,'回看已提交记录必须只读');
    await shot('10-只读');
    await checkLayout(p,'回看已提交练习');
    console.log('PASS  三项复核、确认提交、13/13 要素、10/10 关系及回看只读');
  }catch(e){
    await shot('错误现场').catch(()=>{});
    console.error('页面',p.url());
    throw e;
  }
});

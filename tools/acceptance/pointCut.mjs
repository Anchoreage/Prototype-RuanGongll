import assert from 'node:assert/strict';
import {button,field,promoteTeacher,runBrowserCheck,assertStudioTheme} from './session.mjs';
import {chooseLabel} from './support/labels.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';

// Measure a glyph under the native selection layer, then send a real pointer
// event. Account for wraps, the first/last character and both halves of a cell.
function reader(page,mobile=false,answer=false){
  const source=answer?page.locator('.practice-original .case-content'):field(page,'裁判理由原文');
  const point=async(index,fraction=.5)=>{
    await source.scrollIntoViewIfNeeded();
    return source.evaluate((field,{index,fraction})=>{
      const walk=document.createTreeWalker(field.tagName==='TEXTAREA'?field.previousElementSibling:field,NodeFilter.SHOW_TEXT);
      for(let n=walk.nextNode();n;n=walk.nextNode()){
        if(n.length<=index){index-=n.length;continue;}
        const range=document.createRange();
        range.setStart(n,index);range.setEnd(n,index+1);
        const r=range.getBoundingClientRect(),x=r.x+r.width*fraction,y=r.y+r.height/2;
        if(!field.contains(document.elementFromPoint(x,y)))throw Error('未命中原文输入层 '+document.elementFromPoint(x,y)?.className);
        return [x,y];
      }
      throw Error('原文位置超出范围');
    },{index,fraction});
  };
  const click=target=>mobile?target.tap():target.click();
  return {source,point,marks:answer?source.locator('mark[data-number]'):page.locator('.marked-mirror mark'),
    glyph:async(i,fraction)=>mobile?page.touchscreen.tap(...await point(i,fraction)):page.mouse.click(...await point(i,fraction)),
    press:name=>click(button(page,name)),
    toggle:name=>click(page.getByRole('switch',{name,exact:true}))};
}

await runBrowserCheck(async({account,pageFor,api})=>{
  const teacher=await account('点选教师');
  for(const width of [1365,390]){
    const mobile=width<600;
    const p=await pageFor(await account('两点切割'+width),'tutorial',{mobile,viewport:{width,height:mobile?844:920}});
    const {source,point,marks,glyph,press,toggle}=reader(p,mobile);
    await source.waitFor();await p.locator('.login-welcome').waitFor({state:'detached'});await settled(p);
    await glyph(0);await press('取消');
    await toggle('智能标点');await glyph(0);await glyph(7);
    assert.deepEqual(await marks.allTextContents(),['甲按约交付了样书']);
    await press('撤销');await toggle('智能标点');await toggle('连续切割');
    await glyph(0,.8);
    if(!mobile){
      await p.mouse.move(...await point(7));
      await p.locator('.cut-auto').waitFor();
      assert.equal(await p.locator('.cut-shade').textContent(),'甲按约交付了样书。');
      await screenshot(p,'点选预览');
    }
    await glyph(7,.2);await glyph(16);
    assert.deepEqual(await marks.allTextContents(),['甲按约交付了样书。','乙尚未支付印刷费。']);
    await press('展开命题');
    assert.deepEqual(await p.locator('.cut-rows .line-paint').allTextContents(),await marks.allTextContents());
    assert.ok(await source.isHidden());
    assert.equal(await button(p,'标注已切命题').count(),0,'教程不能绕过达标检查');
    await screenshot(p,'切割中展开-'+width);
    await press('收回命题');await glyph(24);
    assert.deepEqual(await marks.allTextContents(),['甲按约交付了样书。','乙尚未支付印刷费。','乙应支付印刷费。']);
    await glyph(2);await press('拆分');await glyph(2);
    assert.deepEqual((await marks.allTextContents()).slice(0,2),['甲按约','交付了样书。']);
    await press('撤销');await glyph(4);await press('重切');await glyph(3);await glyph(7);
    assert.equal(await marks.first().textContent(),'交付了样书。');
    await press('展开命题');await press('定位未切原文');
    assert.deepEqual(await source.evaluate(f=>[f.selectionStart,f.selectionEnd]),[0,3]);
    await press('撤销');await checkLayout(p,'点选切割-'+width);
    await press('下一步');await p.locator('.label-board').waitFor();
    await p.context().close();
  }

  const student=await account('点选学生');
  await promoteTeacher(api,teacher);
  const record={title:'点选课堂练习',type:'合同',source:'测试样例',text:sample.text,props:sample.props,rels:sample.rels};
  const {candidates:[c]}=await api('/teaching/import',teacher,{records:[record]});
  const {standard:s}=await api('/teaching/candidates/'+c.id+'/publish',teacher,{revision:c.revision,access:'open',confirmed:true});
  await api('/standards/'+s.id+'/claim',student,{});
  const p=await pageFor(student,'teaching/'+s.id);
  const {source,point,marks,glyph,press,toggle}=reader(p,false,true);
  await source.waitFor();await settled(p);
  await toggle('连续切割');await glyph(0);await glyph(13);
  await press('展开命题');await source.locator('button[data-number=p1]').click();
  await chooseLabel(p,'SF');
  await press('收回命题');await press('继续切割');await settled(p);
  await glyph(32);
  assert.deepEqual(await marks.allTextContents(),sample.props.slice(0,2).map(r=>sample.text.slice(r.start,r.end)));
  assert.deepEqual(await marks.first().evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).color]),
    ['rgb(43, 94, 195)','rgb(255, 255, 255)']);
  await p.keyboard.press('Escape');
  await screenshot(p,'已标注命题续切');
  await p.mouse.move(...await point(34,.2));await p.mouse.down();
  await p.mouse.move(...await point(75,.8),{steps:8});await p.mouse.up();
  await source.locator('[data-selection-preview]').waitFor();
  await chooseLabel(p,'SF');
  assert.equal(await marks.nth(2).textContent(),sample.text.slice(34,77));
  await press('调节色块浓度');await press('渐淡');
  await p.waitForFunction(()=>getComputedStyle(document.querySelector('.case-content mark')).color==='rgb(0, 0, 0)');
  await p.keyboard.press('Escape');
  await press('展开命题');
  await p.locator('.label-board').waitFor();
  assert.equal(await button(p,'调节色块浓度').textContent(),'12%');
  await press('收回命题');await source.waitFor();
  assert.equal(await button(p,'调节色块浓度').textContent(),'12%');
  await assertStudioTheme(p);
  assert.equal(await marks.count(),3);
  await p.context().close();
  console.log('PASS  桌面与触摸点选，智能标点，连续切割，收回与续切，拆分重切，分段标注后拖选与标记保留');
});

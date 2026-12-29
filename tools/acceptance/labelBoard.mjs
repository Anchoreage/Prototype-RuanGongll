import assert from 'node:assert/strict';
import {runBrowserCheck,promoteLead,button} from './session.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {practiceEditor} from './support/practice.mjs';
import {settled,checkLayout,screenshot,controls} from './support/layout.mjs';

async function swipe(p,handle,dy){
  const session=await p.context().newCDPSession(p);
  const box=await handle.boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  const send=(type,delta)=>session.send('Input.dispatchTouchEvent',{type,
    touchPoints:type==='touchEnd'?[]:[{x,y:y+delta}]});
  try{
    await send('touchStart',0);
    // Stop scrolling before lifting the finger. Releasing a fast swipe at peak velocity
    // can make Chromium on Linux consume the next tap to cancel a fling.
    const approach=dy-Math.sign(dy);
    for(let i=1;i<=8;i++){
      await send('touchMove',i*approach/8);
      await p.evaluate(()=>new Promise(requestAnimationFrame));
    }
    // This is the held part of the gesture, before the final pixel and lift.
    await p.waitForTimeout(140);
    await send('touchMove',dy);
    await send('touchEnd');
  }finally{
    await session.detach();
  }
  await settled(p);
}

async function tapOnce(target,name,point){
  const trace=await target.evaluateHandle(el=>{
    const log=[],controller=new AbortController();
    for(const type of ['touchstart','touchend','touchcancel','click']){
      el.addEventListener(type,event=>log.push(event.isTrusted?type:'synthetic'),{signal:controller.signal,passive:true});
    }
    return {log,controller};
  });
  try{
    // For a multiline mark the first clickable fragment (its number) can
    // be above the reader. Tap the visible, hit-tested center in that case.
    if(point)await target.page().touchscreen.tap(point.x,point.y);
    else await target.tap({scroll:'none'});
    await target.page().waitForFunction(({log})=>log.includes('click') || log.includes('touchcancel'),trace);
    assert.deepEqual(await trace.evaluate(t=>t.log),['touchstart','touchend','click'],name+' 单次触摸应产生点击');
  }catch(error){
    console.error(name,'触摸记录',await trace.evaluate(t=>t.log));
    throw error;
  }finally{
    await trace.evaluate(t=>t.controller.abort());
    await trace.dispose();
  }
}

// A wrapped mark can have its bounding-box center between lines. Tap an
// actual glyph fragment after centering the line in the visible paper.
async function tapMark(mark,name){
  const line=await mark.evaluate(el=>{
    const pane=el.closest('.aw-paper-view');
    const rects=el.getClientRects(),index=Math.floor(rects.length/2);
    const rect=rects[index],box=pane.getBoundingClientRect();
    pane.scrollTop+=rect.top-box.top+(rect.height-box.height)/2;
    return index;
  });
  await settled(mark.page());
  const center=await mark.evaluate((el,line)=>{
    const r=el.getClientRects()[line];
    const x=r.x+r.width/2,y=r.y+r.height/2;
    return {x,y,hit:el.contains(document.elementFromPoint(x,y))};
  },line);
  assert.ok(center.hit,name+' 点击中心应命中原文');
  await tapOnce(mark,name,center);
}

await runBrowserCheck(async({account,api,pageFor,base})=>{
  const owner=await account('标签负责人'),writer=await account('标签研究员');
  await promoteLead(api,owner);
  const spans=sample.props.map(({start,end})=>({start,end}));
  for(const width of [1365,390,320]){
    const mobile=width<600;
    const {case:item}=await api('/cases',owner,{title:'劳务合同纠纷 '+width,text:sample.text,type:'合同',
      annotatorIds:[writer.id],reviewerId:owner.id});
    const path='/cases/'+item.id;
    const {case:cut}=await api(path+'/cuts',writer,{revision:item.revision,spans,submit:true});
    await api(path+'/unify',owner,{revision:cut.revision,spans,reason:'核对原文'});
    console.log(base+'/#'+path.slice(1));
    const p=await pageFor(writer,path.slice(1),{mobile,viewport:{width,height:width===320?640:mobile?844:920}});
    const {studio,marks,tool,mode}=practiceEditor(p);
    const board=studio.locator('.aw-tools'),paper=studio.locator('.aw-paper-view');
    const action=name=>button(studio,name);
    const press=target=>mobile?target.tap():target.click();
    const name='科研要素-'+width;
    await marks.last().waitFor();
    await p.locator('.login-welcome').waitFor({state:'hidden'});
    assert.equal(await studio.getAttribute('data-mode'),'label');
    assert.equal(await mode('cut').count()+await mode('graph').count(),0);
    await checkLayout(p,name);
    const initial=await paper.boundingBox();
    const toolbar=studio.locator('.aw-toolbar');
    const before=await toolbar.boundingBox();
    const primary=studio.locator((mobile?'.aw-quick':'.aw-grid')+' button[data-tool]');
    assert.equal((await controls(primary)).length,4);
    await screenshot(p,'标签板-'+name);
    await press(tool('GM',mobile));
    if(mobile){
      assert.ok(await board.isHidden(),'快捷工具不应遮住正文');
      await tapOnce(action('完整工具板'),name+' 完整工具板');
    }
    const types=()=>board.locator('button[data-ink]').evaluateAll(els=>els.map(el=>el.dataset.tool));
    const general=await types();
    assert.ok(general.includes('GM-L'));
    await press(tool('SM'));
    const all=new Set([...general,...await types()]);
    assert.equal(all.size,16,'四大类、六个细分类型和六个非命题类型均可选');
    await press(tool('GM'));
    assert.deepEqual(await paper.boundingBox(),initial,'切换标签不应推移原文');
    assert.ok(await action('撤销').isDisabled(),'仅选工具不应写入编辑历史');
    if(mobile){
      assert.ok(await board.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await screenshot(p,'展开-'+name);
      await swipe(p,board,-140);
      assert.ok(await board.evaluate(el=>el.scrollTop>0),'完整工具板可触摸滚动');
      await tool('Non-O').scrollIntoViewIfNeeded();
      assert.equal((await controls(tool('Non-O'))).length,1);
      await tapOnce(action('关闭工具'),name+' 关闭工具');
      assert.ok(await board.isHidden());
      await tapOnce(action('完整工具板'),name+' 重新展开');
    }
    await tool('GM-L').scrollIntoViewIfNeeded();
    await controls(tool('GM-L'));
    await press(tool('GM-L'));
    assert.equal(await board.isHidden(),mobile);
    assert.deepEqual(await paper.boundingBox(),initial);
    for(const n of [2,3]){
      const mark=marks.nth(n-1);
      if(mobile)await tapMark(mark,name+' p'+n);
      else await mark.click();
      assert.equal(await mark.getAttribute('data-label'),'GM-L');
    }
    assert.equal(await marks.nth(1).getAttribute('data-label'),'GM-L','连续点按保留前一项');
    await screenshot(p,'连续标注-'+name);
    async function saveDraft(count){
      await press(action('案件选项'));
      const [response]=await Promise.all([
        p.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith(path+'/elements')),
        press(action('保存要素草稿'))
      ]);
      assert.ok(response.ok());
      const draft=(await response.json()).case.elements[writer.id];
      assert.equal(draft.submitted,false);
      assert.deepEqual(draft.props.map(x=>[x.start,x.end,x.label]),
        spans.slice(1,count+1).map(({start,end})=>[start,end,'GM-L']));
      await studio.getByText('已保存',{exact:true}).waitFor();
      assert.deepEqual(await toolbar.boundingBox(),before,'保存不能移动操作栏');
    }
    await saveDraft(2);
    await press(action('撤销'));
    assert.equal(await marks.nth(2).getAttribute('data-label'),'');
    await saveDraft(1);
    await checkLayout(p,'连续标注及保存 '+width);
    await p.reload();
    await marks.last().waitFor();
    assert.equal(await marks.nth(1).getAttribute('data-label'),'GM-L');
    assert.equal(await marks.nth(2).getAttribute('data-label'),'');
    await p.close();
  }
});

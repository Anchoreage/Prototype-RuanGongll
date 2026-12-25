import assert from 'node:assert/strict';
import {runBrowserCheck,promoteTeacher,button,themes} from './session.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {chooseLabel,propMark} from './support/labels.mjs';
import {observeLayout,settled,checkLayout,screenshot,controls} from './support/layout.mjs';

async function swipe(p,handle,dy){
  const session=await p.context().newCDPSession(p);
  const box=await handle.boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  const send=(type,delta)=>session.send('Input.dispatchTouchEvent',{type,
    touchPoints:type==='touchEnd'?[]:[{x,y:y+delta}]});
  try{
    await send('touchStart',0);
    // Drag the divider to a stop. Releasing a fast swipe at peak velocity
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

async function selectPair(p,name){
  const selected=p.locator('.marked-prose mark[aria-pressed=true]');
  const numbers=()=>selected.evaluateAll(marks=>marks.map(mark=>mark.dataset.number));
  assert.deepEqual(await numbers(),['p2'],name+' 初始只应选中 p2');
  const toggle=button(p,'多选');
  assert.equal((await controls(toggle)).length,1);
  await tapOnce(toggle,name+' 多选');
  await p.getByRole('button',{name:'多选',exact:true,pressed:true}).waitFor();

  // Expanded, the reader is shorter than p3. Separate the scroll and the tap:
  // the automatic scroll inside tap() can leave only the edge of p3 exposed.
  const third=propMark(p,3);
  const line=await third.evaluate(mark=>{
    const pane=mark.closest('.marked-prose');
    // The center of an inline mark's union box may lie in the gap between
    // two lines. Aim at its middle fragment, or the single legacy block.
    const rects=mark.getClientRects();
    const index=Math.floor(rects.length/2);
    const rect=rects[index],box=pane.getBoundingClientRect();
    pane.scrollTop+=rect.top-box.top+(rect.height-box.height)/2;
    return index;
  });
  await settled(p);
  const center=await third.evaluate((mark,line)=>{
    const r=mark.getClientRects()[line];
    const x=r.x+r.width/2,y=r.y+r.height/2;
    return {x,y,hit:document.elementFromPoint(x,y)?.closest('mark')?.dataset.number};
  },line);
  assert.equal(center.hit,'p3',name+' 点按中心必须命中 p3');
  await tapOnce(third,name+' p3',center);
  await p.locator('.marked-prose mark[data-number="p3"][aria-pressed=true]').waitFor();
  assert.deepEqual(await numbers(),['p2','p3'],name+' 多选应保留 p2 并加入 p3');
  await p.locator('.label-board-head').getByText('已选 2 项',{exact:true}).waitFor();
}

await runBrowserCheck(async({account,api,pageFor,base})=>{
  const owner=await account('标签教师'),student=await account('标签学生');
  await promoteTeacher(api,owner);
  const record={title:'劳务合同纠纷',text:sample.text,type:'合同',props:sample.props,rels:sample.rels,source:'测试样例'};
  const {candidates:[c]}=await api('/teaching/import',owner,{records:[record]});
  const {standard:s}=await api('/teaching/candidates/'+c.id+'/publish',owner,{revision:c.revision,access:'open',confirmed:true});
  const path='/standards/'+s.id;
  const {attempt}=await api(path+'/claim',student,{});
  await api(path+'/attempt',student,{props:sample.props.map(prop=>({...prop,label:''})),rels:[],phase:'annotate',revision:attempt.revision,submit:false});
  console.log(base+'/#teaching/'+s.id);
  for(const width of [1365,390,320]){
    const mobile=width<600;
    const p=await pageFor(student,'teaching/'+s.id,{mobile});
    const board=p.locator('.label-board'),grip=p.locator('.label-grip'),heading=p.locator('.label-heading');
    await board.waitFor();
    await observeLayout(p);
    await p.setViewportSize({width,height:width===320?640:width===390?844:920});
    const shell=p.locator('.panes-labels');
    for(const [theme] of (mobile?themes:[themes[1]])){
      const name=theme+'-'+width;
      await p.evaluate(t=>localStorage.setItem('argument-showcase-theme-v1',t),theme);
      await p.reload();
      await board.waitFor();
      await propMark(p,2).click();
      await screenshot(p,'标签板-'+name);
      assert.equal(await grip.isVisible(),mobile);
      assert.equal(await board.locator('.label-group button').count(),16);
      const initial=await shell.boundingBox();
      if(mobile){
        assert.equal(await heading.getAttribute('data-level'),'1');
        assert.equal((await controls(heading.locator('button'))).length,4);
        const height=await board.evaluate(el=>el.clientHeight);
        await swipe(p,grip,-76);
        assert.equal(await heading.getAttribute('data-level'),'2');
        assert.ok(await board.evaluate(el=>el.clientHeight)>height);
        await screenshot(p,'展开-'+name);
        assert.ok(await propMark(p,2).evaluate(el=>{
          const box=el.getBoundingClientRect(),pane=el.parentElement.getBoundingClientRect();
          return box.top>=pane.top-1 && box.bottom<=pane.bottom+1;
        }),name+' 两行选中原文应完整露出');
        assert.deepEqual(await shell.boundingBox(),initial);
        assert.ok(await button(p,'撤销').isDisabled());
        try{await selectPair(p,name);}
        catch(error){
          await screenshot(p,'多选失败-'+name);
          throw error;
        }
        assert.equal(await p.locator('.marked-prose [aria-pressed=true]').count(),2);
        await screenshot(p,'标签板多选-'+name);
        const more=button(board,'更多标签');
        if(await more.isVisible())await tapOnce(more,name+' 更多标签');
        await board.evaluate(el=>el.scrollTop=100);
        const scroll=await board.evaluate(el=>el.scrollTop);
        assert.ok(scroll>0);
        await swipe(p,grip,70);
        assert.equal(await heading.getAttribute('data-level'),'1');
        await button(p,'降低标签板').tap();
        await screenshot(p,'摘要-'+name);
        assert.ok(await board.isHidden());
        assert.match(await grip.innerText(),/已选 2 项/);
        await grip.press('ArrowUp');
        assert.ok(await grip.evaluate(el=>document.activeElement===el));
        assert.equal(await board.evaluate(el=>el.scrollTop),scroll);
        assert.equal(await p.locator('.marked-prose [aria-pressed=true]').count(),2);
        assert.ok(await button(p,'撤销').isDisabled());
        await grip.tap();
        assert.equal(await heading.getAttribute('data-level'),'2');
        assert.ok(await board.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await button(p,'降低标签板').tap();
      }
      await checkLayout(p,name);
    }
    const save=button(p,'保存作业草稿');
    const before=await save.boundingBox();
    await chooseLabel(p,'GM-L');
    await p.locator('.attempt-status').getByText('已保存',{exact:true}).waitFor();
    assert.deepEqual(await save.boundingBox(),before,'自动保存不能移动操作栏');
    assert.equal(await propMark(p,2).getAttribute('data-label'),'GM-L');
    if(mobile){
      assert.equal(await propMark(p,3).getAttribute('data-label'),'GM-L');
      await button(p,'升高标签板').tap();
      await button(p,'撤销').click();
      await p.locator('.attempt-status').getByText('已保存',{exact:true}).waitFor();
      await checkLayout(p,'多选及保存 '+width);
      await p.reload();
      await heading.waitFor();
      assert.equal(await heading.getAttribute('data-level'),'2');
      assert.equal(await propMark(p,3).getAttribute('data-label'),'');
    }
    await p.close();
  }
});

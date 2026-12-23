import assert from 'node:assert/strict';
import {runBrowserCheck,promoteTeacher,button,themes} from './session.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {labelKey,propMark} from './support/labels.mjs';
import {observeLayout,settled,checkLayout,screenshot,controls} from './support/layout.mjs';

async function swipe(p,handle,dy){
  const session=await p.context().newCDPSession(p);
  const box=await handle.boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  const send=(type,delta)=>session.send('Input.dispatchTouchEvent',{type,
    touchPoints:type==='touchEnd'?[]:[{x,y:y+delta}]});
  await send('touchStart',0);
  for(let i=1;i<=8;i++)await send('touchMove',i*dy/8);
  await send('touchEnd');
  await session.detach();
  await settled(p);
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
      await screenshot(p,name);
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
        await button(p,'多选').tap();
        await propMark(p,3).tap();
        assert.equal(await p.locator('.marked-prose [aria-pressed=true]').count(),2);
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
    await labelKey(p,'GM-L').click();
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

import assert from 'node:assert/strict';
import {runBrowserCheck,promoteLead,button} from './session.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {practiceEditor} from './support/practice.mjs';
import {observeLayout,checkLayout,screenshot,controls,settled} from './support/layout.mjs';

await runBrowserCheck(async({api,account,pageFor,base})=>{
  const owner=await account('短屏裁定者'),writer=await account('短屏标注员');
  await promoteLead(api,owner);
  let item=(await api('/cases',owner,{title:sample.title,type:'普通裁判文书',text:sample.text,
    annotatorIds:[writer.id],reviewerId:owner.id})).case;
  const path='/cases/'+item.id;
  console.log(base+'/#'+path.slice(1));
  const post=async(actor,action,body)=>{
    item=(await api(path+'/'+action,actor,{...body,revision:item.revision})).case;
  };
  const spans=sample.props.map(({start,end})=>({start,end}));
  await post(writer,'cuts',{spans,submit:true});
  await post(owner,'unify',{spans});
  await post(writer,'elements',{props:sample.props,submit:true});
  await post(owner,'approve-elements',{});
  await post(writer,'annotations',{props:sample.props,rels:sample.rels,submit:false});
  for(const mobile of [false,true]){
    const p=await pageFor(writer,path.slice(1),{mobile});
    const {studio,node,row,choose,tool}=practiceEditor(p);
    const view=studio.locator('.aw-graph .graph-editor-scroll');
    const level=button(studio,'恢复原始大小');
    const source=node('p4');
    const undersized=[];
    await source.waitFor();
    await observeLayout(p);
    for(const [width,height] of mobile?[[320,640],[390,844],[844,390]]:[[1365,920]]){
      const name='科研关系-'+width;
      await p.setViewportSize({width,height});
      await p.reload();
      await source.waitFor();
      await settled(p);
      // The editor now fills the available height without a fullscreen toggle.
      const box=await view.boundingBox();
      await screenshot(p,name);
      assert.equal(await p.evaluate(()=>innerWidth),width);
      assert.equal(await studio.getAttribute('data-scope'),'relations');
      assert.equal(await studio.locator('.aw-quick').isVisible(),mobile);
      assert.ok(box.height>=(width===320?240:width===844?170:200),name+' '+box.height);
      assert.ok(box.y>=0 && box.y+box.height<=height,name+' 画布可见');
      assert.ok(parseInt(await level.innerText())>=90);
      if(width<760){
        const touch=await controls(studio.locator('.aw-quick button,.aw-zoom button'));
        assert.equal(touch.length,10,'命题浏览、五种关系、完整工具板、三个缩放按钮');
        for(const b of touch)if(b.width<44 || b.height<44)
          undersized.push(width+' '+b.name+' '+b.width+'×'+b.height);
      }
      await checkLayout(p,name+' 高度 '+box.height);
    }
    if(mobile){
      const tap=name=>button(studio,name).tap();
      await p.setViewportSize({width:320,height:640});
      await settled(p);
      await choose('S');
      await source.tap();await source.tap();
      assert.equal(await source.getAttribute('aria-pressed'),'false','再次点起点取消连线');
      assert.ok(await button(studio,'撤销').isDisabled());
      await source.tap();
      await tap('放大');
      const zoom=await level.innerText();
      assert.ok(parseInt(zoom)>100);
      await tap('完整工具板');
      await studio.locator('.aw-relation-detail[data-draft]').waitFor();
      await tap('关闭工具');
      await p.setViewportSize({width:844,height:390});
      await settled(p);
      assert.equal(await source.getAttribute('aria-pressed'),'true');
      assert.equal(await level.innerText(),zoom);
      await p.setViewportSize({width:320,height:640});
      await settled(p);
      const box=await view.boundingBox();
      await tap('浏览命题');
      await row(5).tap();
      assert.equal(await tool('S',true).getAttribute('aria-pressed'),'true');
      assert.equal(await source.getAttribute('aria-pressed'),'true','从命题列表定位不得取消连线');
      assert.ok(await button(studio,'提交独立标注').isDisabled());
      await node('p5').tap();
      assert.equal(await node('r11').getAttribute('aria-description'),'S(p4, p5)');
      assert.deepEqual(await view.boundingBox(),box);
      await tap('完整工具板');
      await studio.locator('.aw-links button[data-number=r11]').tap();
      if(await button(studio,'关闭工具').isVisible())await tap('关闭工具');
      await settled(p);
      const result=await node('r11').boundingBox();
      assert.ok(result.x>=box.x && result.y>=box.y && result.x+result.width<=box.x+box.width &&
        result.y+result.height<=box.y+box.height,'从工具板定位新关系后节点应进入可视区域');
      await screenshot(p,'触屏选择关系');
      await tap('撤销');
      assert.equal(await node('r11').count(),0);
      assert.ok(await button(studio,'提交独立标注').isEnabled());
      await checkLayout(p,'触屏连线与撤销');
    }
    await p.close();
    assert.deepEqual(undersized,[],'触屏按钮至少为 44×44');
  }
});

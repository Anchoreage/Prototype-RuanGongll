import assert from 'node:assert/strict';
import {runBrowserCheck,promoteLead,button,linkNodes} from './session.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {assignLabel} from './support/labels.mjs';
import {observeLayout,checkLayout,screenshot,controls,settled} from './support/layout.mjs';

await runBrowserCheck(async({api,account,pageFor,base})=>{
  console.log(base);
  const owner=await account('顶栏裁定者'),writer=await account('顶栏标注员');
  await promoteLead(api,owner);
  const spans=sample.props.map(({start,end})=>({start,end}));
  await Promise.all([['cuts','切割','切割'],['elements','要素','要素'],['annotations','标注','关系']].map(async ([stage,name,label])=>{
    let item=(await api('/cases',owner,{title:sample.title,type:'普通裁判文书',text:sample.text,
      annotatorIds:[writer.id],reviewerId:owner.id})).case;
    const path='/cases/'+item.id;
    async function post(actor,action,body){
      item=(await api(path+'/'+action,actor,{...body,revision:item.revision})).case;
    }
    if(stage!=='cuts'){
      await post(writer,'cuts',{spans,submit:true});
      await post(owner,'unify',{spans});
    }
    if(stage==='annotations'){
      await post(writer,'elements',{props:sample.props,submit:true});
      await post(owner,'approve-elements',{});
    }
    const p=await pageFor(writer,path.slice(1));
    const save=button(p,'保存'+name+'草稿'),bar=p.locator('.case-focus-bar'),more=button(bar,'更多');
    const buttons=bar.locator('button');
    await save.waitFor();
    await observeLayout(p);
    let slow;
    await p.route('**/api'+path+'/'+stage,async route=>{
      if(slow)await new Promise(resolve=>setTimeout(resolve,650));
      await route.continue();
    });
    for(const width of [320,360,375,390,414,460,1365]){
      const context=label+'-legaltech-'+width;
      slow=[320,390,1365].includes(width);
      await p.setViewportSize({width,height:width===320?640:width===1365?920:844});
      await p.reload();
      await save.waitFor();
      await settled(p);
      assert.equal(await p.locator('html').getAttribute('data-theme'),'legaltech');
      const before=await controls(buttons);
      assert.equal(before.length,width<875?7:8);
      if(width<875){
        await more.click();
        await button(bar,'刷新案件').waitFor();
        assert.equal((await controls(buttons)).length,9);
        if(slow && width===390 && stage==='elements')await screenshot(p,'更多');
        await p.keyboard.press('Escape');
        assert.ok(await more.evaluate(el=>el===document.activeElement));
      }
      if(stage==='cuts'){
        const source=p.getByRole('region',{name:'标注原文'});
        await source.evaluate((el,end)=>{
          getSelection().setBaseAndExtent(el.firstChild,0,el.firstChild,end);
        },spans[0].end);
        await source.dispatchEvent('mouseup');
        assert.equal(await source.locator('[data-selection-preview]').textContent(),sample.text.slice(0,spans[0].end));
        await button(p,'加入所选片段').click();
      }else if(stage==='elements')await assignLabel(p,1,'SF');
      else await linkNodes(p,'p4','p5','J');
      await p.locator('.save-state.dirty').waitFor();
      await p.locator('.studio-body>main').evaluate(el=>el.scrollTop=0);
      await settled(p);
      assert.deepEqual(await controls(buttons),before,context+' 编辑');
      await save.click();
      if(slow)assert.deepEqual(await controls(buttons),before,context+' 保存中');
      await p.getByText(name+'草稿已保存。',{exact:true}).waitFor();
      assert.deepEqual(await controls(buttons),before,context+' 已保存');
      if(slow)await screenshot(p,label+width);
      await button(bar,'撤销').click();
      item=(await api(path,writer)).case;
      await post(writer,stage,{submit:false,...(stage==='cuts'?{spans:[]}:stage==='elements'?{props:[]}:{props:sample.props,rels:[]})});
      await save.click();
      await p.locator('.draft-conflict').waitFor();
      await settled(p);
      assert.deepEqual(await controls(buttons),before,context+' 冲突');
      assert.ok(await save.isDisabled());
      if(slow && stage==='elements')await screenshot(p,'冲突'+width);
      await checkLayout(p,context);
      await button(p,'载入服务器版本').click();
    }
    await p.close();
  }));
});

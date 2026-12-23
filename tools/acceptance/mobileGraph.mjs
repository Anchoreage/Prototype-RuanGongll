import assert from 'node:assert/strict';
import {runBrowserCheck,promoteLead,button,themes} from './session.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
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
    const graph=p.locator('.graph-editor'),view=graph.locator('.graph-editor-scroll');
    const level=graph.locator('.ge-zoom button').nth(1);
    const source=button(graph,'图节点 p4');
    await source.waitFor();
    await observeLayout(p);
    for(const [theme] of mobile?themes:[themes[1]]){
      await p.evaluate(t=>localStorage.setItem('argument-showcase-theme-v1',t),theme);
      for(const [width,height] of mobile?[[320,640],[390,844],[844,390]]:[[1365,920]]){
        const name=theme+'-'+width;
        await p.setViewportSize({width,height});
        await p.reload();
        await source.waitFor();
        await settled(p);
        const box=await view.boundingBox();
        await screenshot(p,name);
        assert.equal(await p.evaluate(()=>innerWidth),width);
        assert.equal(await button(p,'展开界面').isVisible(),height<=740);
        assert.ok(box.height>=(width===320?240:width===844?170:200),name+' '+box.height);
        assert.ok(box.y+box.height<=height,name+' 画布可见');
        assert.ok(parseInt(await level.innerText())>=90);
        if(mobile){
          if(theme==='avantgarde')assert.ok(await graph.locator('.ge-overview').evaluate(map=>{
            const canvas=map.closest('.ge-canvas').getBoundingClientRect(),bounds=map.getBoundingClientRect();
            return canvas.right-bounds.right>=8 && canvas.bottom-bounds.bottom>=8;
          }),name+' 小地图应为阴影留出空间');
          const touch=await controls(graph.locator('.ge-edit .ge-toolbar button,.ge-zoom button'));
          assert.ok(touch.length>=9 && touch.every(b=>b.width>=44 && b.height>=44),JSON.stringify(touch));
        }
        await checkLayout(p,name+' 高度 '+box.height);
      }
    }
    if(mobile){
      await p.setViewportSize({width:320,height:640});
      await source.tap();
      await button(graph,'放大').tap();
      const zoom=await level.innerText();
      await button(p,'展开界面').tap();
      await p.locator('.ge-heading').waitFor();
      await button(p,'精简界面').tap();
      await p.setViewportSize({width:844,height:390});
      await settled(p);
      assert.equal(await source.getAttribute('aria-pressed'),'true');
      assert.equal(await level.innerText(),zoom);
      await p.setViewportSize({width:320,height:640});
      await settled(p);
      const box=await view.boundingBox();
      await button(graph,'图节点 p5').tap();
      await graph.locator('[data-relation-type=J]').waitFor();
      assert.deepEqual(await view.boundingBox(),box);
      await screenshot(p,'选择关系');
      await button(graph,'取消图上操作').tap();
      await button(graph,'从列表连线').tap();
      await p.locator('.annotation-pane[role=tabpanel]').waitFor();
    }
    await p.close();
  }
});

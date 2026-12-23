import {promoteLead} from './session.mjs';
import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {runBrowserCheck,button,captureEvidence} from './session.mjs';

await runBrowserCheck(async ({api,account,pageFor})=>{
  const reviewer=await account('画布裁定者'),writer=await account('画布标注员');
  await promoteLead(api,reviewer);
  let current=(await api('/cases',reviewer,{title:sample.title,type:'普通裁判文书',text:sample.text,
    annotatorIds:[writer.id],reviewerId:reviewer.id})).case;
  const path='/cases/'+current.id;
  async function post(who,action,body){
    current=(await api(path+'/'+action,who,{...body,revision:current.revision})).case;
  }
  const spans=sample.props.map(({start,end})=>({start,end}));
  await post(writer,'cuts',{spans,submit:true});
  await post(reviewer,'unify',{spans});
  await post(writer,'elements',{props:sample.props,submit:true});
  await post(reviewer,'approve-elements',{});
  await post(writer,'annotations',{props:sample.props,rels:sample.rels,submit:false});
  const p=await pageFor(writer,'cases');
  await p.locator('[data-open-case]').click();
  const editor=p.getByRole('region',{name:'图上编辑关系'});
  const node=n=>button(editor,'图节点 '+n);
  const surface=editor.locator('.graph-editor-scroll');
  await node('p4').hover();
  const p4=sample.props[3];
  assert.ok((await editor.getByRole('tooltip').textContent()).includes(sample.text.slice(p4.start,p4.end)));
  await node('p4').press('Enter');
  await button(p,'保存标注草稿').click();
  await p.getByText('标注草稿已保存。',{exact:true}).waitFor();
  assert.equal(await node('p4').getAttribute('aria-pressed'),'true','同稿保存应保留连线起点');
  assert.equal(await node('p4').getAttribute('data-trace'),'current');
  assert.equal(await node('r1').getAttribute('data-trace'),'downstream');
  assert.equal(await node('p10').getAttribute('data-trace'),'unrelated');
  await node('p4').press('Escape');
  await button(editor,'选择图中关系修改').click();
  await node('r1').press('Enter');
  assert.equal(await node('p4').getAttribute('data-trace'),'upstream');
  assert.equal(await node('r2').getAttribute('data-trace'),'downstream');
  await node('r1').press('Escape');
  await surface.press('f');
  assert.ok(await surface.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1));
  await surface.press('0');await button(editor,'100%').waitFor();
  const overview=editor.locator('.ge-overview');
  await surface.evaluate(el=>el.scrollTo(0,0));
  for(const mode of ['empty','singular','throw']){
    await overview.evaluate((el,mode)=>{
      el.getScreenCTM=()=>mode==='empty'?null:mode==='singular'
        ?new DOMMatrix([0,0,0,0,0,0]):{inverse(){throw new Error('不可逆矩阵');}};
    },mode);
    await overview.click({position:{x:75,y:35}});
    assert.equal(await surface.evaluate(el=>el.scrollLeft+el.scrollTop),0);
  }
  await overview.evaluate(el=>{delete el.getScreenCTM;});
  const labels=await editor.locator('.ge-toolbar .ge-short-label').allTextContents();
  assert.deepEqual(labels,['连线','编辑','布局']);
  assert.equal(await button(editor,'重置布局').count(),0);
  // The whole graph now fits at 100% on a wide pane. Zoom in first so
  // panning via the minimap can be verified even when no nodes were clipped.
  await button(editor,'放大').click();
  await button(editor,'125%').waitFor();
  await surface.evaluate(el=>el.scrollTo(0,0));
  await overview.press('ArrowRight');
  assert.ok(await surface.evaluate(el=>el.scrollLeft)>0);
  // Panning away from a selection is intentional. The editor must zoom
  // around the visible center, not jump back to the selected proposition.
  await node('p4').click();
  await overview.press('ArrowDown');await overview.press('ArrowRight');
  const p4InView=()=>surface.evaluate(el=>{
    const viewport=el.getBoundingClientRect();
    const selected=el.querySelector('[data-graph-node][aria-current=true]').getBoundingClientRect();
    return selected.bottom>viewport.top && selected.top<viewport.bottom;
  });
  assert.equal(await p4InView(),false,'应已通过小地图移到所选节点之外');
  const center=scale=>surface.evaluate((el,z)=>[(el.scrollLeft+el.clientWidth/2)/z,(el.scrollTop+el.clientHeight/2)/z],scale);
  const anchor=await center(1.25);
  for(const [label,scale] of [['放大',1.5],['缩小',1.25]]){
    await button(editor,label).click();
    await button(editor,scale*100+'%').waitFor();
    assert.equal(await p4InView(),false,label+'时不应强制返回选中节点');
    assert.ok((await center(scale)).every((n,i)=>Math.abs(n-anchor[i])<2),label+'时应保持当前画布中心');
  }
  await captureEvidence(editor,'画布平移后缩放');
  await surface.press('Escape');
  await p.locator('mark[data-number="p4"]').click();
  assert.ok(await p4InView(),'再次从原文选择命题时应定位到节点');
  await surface.press('Escape');
  await surface.press('l');
  await button(editor,'返回连线').waitFor();
  await button(editor,'吸附对齐').click();
  assert.equal(await button(editor,'吸附对齐').getAttribute('aria-pressed'),'false');
  await button(editor,'重置布局').waitFor();
  await surface.press('l');
  await button(editor,'指南标准图').click();
  await editor.getByRole('img',{name:'论证图 1'}).waitFor();
  await button(editor,'下一幅论证图').click();
  await editor.getByRole('img',{name:'论证图 2'}).waitFor();
  await button(editor,'编辑视图').click();
  await button(editor,'全屏').click();
  await button(editor,'退出全屏').waitFor();
  await button(editor,'适应画布').click();
  await captureEvidence(editor,'全屏编辑视图');
  await button(editor,'退出全屏').click();
  await button(editor,'全屏').waitFor();
  await node('r1').waitFor();
  const tab=name=>p.getByRole('tab',{name,exact:true});
  const header=p.locator('.case-focus-bar');
  for(const theme of ['classic','legaltech','blueprint','avantgarde']){
    await p.setViewportSize({width:1440,height:850});
    await p.evaluate(theme=>localStorage.setItem('argument-showcase-theme-v1',theme),theme);
    await p.reload();
    await node('r1').waitFor();
    assert.equal(await p.locator('html').getAttribute('data-theme'),theme);
    assert.ok((await header.boundingBox()).height<70,'保存、提交和下一条应在同一行');

    for(const [width,height] of [[320,640],[390,844]]){
      await p.setViewportSize({width,height});
      await tab('论证图').waitFor();
      await p.waitForFunction(()=>document.querySelector('.graph-editor-scroll')?.clientWidth<400);
      await p.waitForFunction(()=>document.querySelector('[data-graph-node]')?.getBoundingClientRect().width>65);
      assert.ok((await node('p4').boundingBox()).width>65,'编辑时必须能看清并点选节点');
      await button(editor,'适应画布').click();
      await p.waitForFunction(()=>{
        const box=document.querySelector('.graph-editor-scroll');
        return box?.clientWidth>0 && box.scrollWidth<=box.clientWidth+1 && box.scrollHeight<=box.clientHeight+1;
      });
      await surface.press('0');
      await button(editor,'100%').waitFor();
      assert.equal(await tab('论证图').getAttribute('aria-selected'),'true');
      const tools=editor.getByRole('group',{name:'图上关系工具'});
      assert.ok(await tools.getByText('连线',{exact:true}).isVisible());
      assert.ok(await tools.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.clientHeight<=54),'窄屏工具条应完整显示在一行');
      if(theme==='classic' && width===320)await captureEvidence(tools,'320宽连线工具');
      assert.equal(await p.getByRole('tabpanel').count(),1);
      assert.ok((await header.boundingBox()).height<110);
      const steps=p.locator('.case-focus .workflow-steps');
      if(height<=740)assert.ok(await steps.isHidden());
      else assert.ok((await steps.boundingBox()).height<45);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    if(theme==='classic')await captureEvidence(p.locator('.case-focus'),'手机关系标注');
    await node('p4').click();
    await p.locator('.pane-excerpt').click();
    await p.locator('mark[data-number="p4"][aria-current]').waitFor();
    await tab('要素').click();
    await p.locator('.case-unit[aria-current] b').getByText('p4',{exact:true}).waitFor();
    await tab('论证图').click();
    assert.equal(await node('p4').getAttribute('aria-pressed'),'true');
    await node('p5').click();
    assert.ok(await button(editor,'J 组合').isVisible());
    await button(editor,'取消图上操作').click();
    await button(editor,'从列表连线').press('Enter');
    await p.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='筛选端点');
    await p.keyboard.type('p4');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    await tab('论证图').click();
    assert.equal(await node('p4').getAttribute('aria-pressed'),'true','键盘筛选后应能直接选中端点');
    await button(editor,'取消图上操作').click();
    await button(editor,'指南标准图').click();
    await editor.getByText('● S 支持',{exact:true}).waitFor();
    await tab('原文').click();
    await p.setViewportSize({width:375,height:812});
    await tab('论证图').click();
    await p.waitForFunction(()=>{
      const box=document.querySelector('.diagram-view.ge-embedded figure');
      return box?.clientWidth>0 && box.querySelector('img').clientWidth>50 &&
        box.scrollWidth<=box.clientWidth+1 && box.scrollHeight<=box.clientHeight+1;
    });
  }
  const snapshot=(await api(path,writer)).case;
  assert.deepEqual(snapshot.annotations[writer.id].rels,sample.rels);
  assert.equal(snapshot.revision,current.revision+1);
  console.log('PASS  悬停预览、上下游追踪、键盘操作、缩放、小地图、多幅标准图、全屏及四主题手机页签保留选中端点');
});

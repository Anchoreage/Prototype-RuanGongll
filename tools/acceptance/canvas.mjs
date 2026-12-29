import {practiceEditor} from './support/practice.mjs';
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
  const {studio,node,row,tool,choose,setCaptions}=practiceEditor(p);
  const editor=studio.getByRole('region',{name:'图上编辑关系'});
  const surface=editor.locator('.graph-editor-scroll');
  const click=name=>button(studio,name).click();
  const option=async name=>{await click('案件选项');await click(name);};
  const header=studio.locator('.aw-toolbar');
  const zoom=button(studio,'恢复原始大小');
  const p4=sample.props[3],passage=sample.text.slice(p4.start,p4.end);
  await node('p4').hover();
  assert.equal(await row(4).getAttribute('aria-current'),'true');
  assert.equal(await row(4).locator('.aw-summary').innerText(),passage);
  assert.equal(await node('p4').getAttribute('data-preview'),'true');
  await node('p4').press('Enter');
  await option('保存标注草稿');
  await studio.locator('.save-state').filter({hasText:'已保存'}).waitFor();
  assert.equal(await node('p4').getAttribute('aria-pressed'),'true','同稿保存应保留连线起点');

  // The read-only map now owns the argument trace, fit and projection.
  // Opening it must keep the editor's pending operation intact.
  const stage=p.locator('dialog.lesson');
  const mapNode=n=>button(stage,'图节点 '+n);
  const map=stage.locator('.graph-editor-scroll');
  const fit=async()=>{
    await p.waitForFunction(()=>{
      const box=document.querySelector('dialog.lesson .graph-editor-scroll');
      return box?.clientWidth>0 && box.scrollWidth<=box.clientWidth+1 && box.scrollHeight<=box.clientHeight+1;
    });
  };
  await option('演示此图');
  assert.equal(await mapNode('p4').getAttribute('data-trace'),'current');
  assert.equal(await mapNode('r1').getAttribute('data-trace'),'downstream');
  assert.equal(await mapNode('p10').getAttribute('data-trace'),'unrelated');
  await mapNode('r1').press('Enter');
  assert.equal(await mapNode('p4').getAttribute('data-trace'),'upstream');
  assert.equal(await mapNode('r2').getAttribute('data-trace'),'downstream');
  await map.press('0');await button(stage,'100%').waitFor();
  await map.press('f');await fit();
  await button(stage,'放映').click();
  await button(stage,'退出放映').waitFor();
  await button(stage,'适应画布').click();await fit();
  await captureEvidence(stage,'全屏论证图');
  await button(stage,'退出放映').click();
  await button(stage,'退出讲解').click();
  await stage.waitFor({state:'detached'});
  assert.equal(await node('p4').getAttribute('aria-pressed'),'true');
  await node('p4').press('Escape');
  await choose('select');
  await node('r1').press('Enter');
  assert.deepEqual(await studio.locator('.aw-endpoint b').allTextContents(),['p4','p5']);
  await setCaptions(true);
  assert.ok(await node('p4').locator('.aw-node-excerpt').isVisible());
  await setCaptions(false);
  await click('放大');
  assert.equal(await zoom.innerText(),'110%');

  // Panning away from a selection is intentional. Zoom around the visible
  // center without jumping back to the selected proposition.
  await row(4).click();
  const p4InView=()=>surface.evaluate(el=>{
    const viewport=el.getBoundingClientRect();
    const selected=el.querySelector('[data-graph-node][aria-current=true]').getBoundingClientRect();
    return selected.bottom>viewport.top && selected.top<viewport.bottom;
  });
  assert.ok(await p4InView());
  await surface.evaluate(el=>el.scrollTo(el.scrollWidth/2,el.scrollHeight-el.clientHeight-80));
  assert.equal(await p4InView(),false,'平移后应已离开所选节点');
  const center=scale=>surface.evaluate((el,z)=>[(el.scrollLeft+el.clientWidth/2)/z,(el.scrollTop+el.clientHeight/2)/z],scale);
  const anchor=await center(1.1);
  for(const [label,scale] of [['放大',1.2],['缩小',1.1]]){
    await click(label);
    assert.equal(await zoom.innerText(),Math.round(scale*100)+'%');
    assert.equal(await p4InView(),false,label+'时不应强制返回选中节点');
    assert.ok((await center(scale)).every((n,i)=>Math.abs(n-anchor[i])<2),label+'时应保持当前画布中心');
  }
  await captureEvidence(studio,'画布平移后缩放');
  await surface.press('Escape');
  await row(4).click();
  assert.ok(await p4InView(),'再次从左栏选择命题时应定位到节点');
  await zoom.click();
  await p.setViewportSize({width:1440,height:850});
  await p.reload();
  await node('r1').waitFor();
  assert.equal(await p.locator('html').getAttribute('data-theme'),'legaltech');
  assert.ok((await header.boundingBox()).height<70,'案件选项和提交应在同一行');
  assert.equal(await studio.getAttribute('data-scope'),'relations');
  assert.equal(await header.locator('button[data-mode]').count(),0,'独立关系阶段不得切换到切割或要素');

  const tools=studio.getByRole('group',{name:'快捷工具'});
  for(const [width,height] of [[320,640],[390,844]]){
    await p.setViewportSize({width,height});
    await tools.waitFor();
    await p.waitForFunction(()=>document.querySelector('.aw-graph .graph-editor-scroll')?.clientWidth<400);
    assert.ok((await node('p4').boundingBox()).width>65,'编辑时必须能看清并点选节点');
    assert.equal(await zoom.innerText(),'100%');
    assert.equal(await tool('S',true).getAttribute('aria-pressed'),'true');
    assert.ok(await tools.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.clientHeight<=58),'窄屏工具条应完整显示在一行');
    if(width===320)await captureEvidence(tools,'320宽连线工具');
    assert.ok((await header.boundingBox()).height<60);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  await captureEvidence(studio,'手机关系标注');
  await node('p4').click();
  await click('浏览命题');
  assert.equal(await row(4).getAttribute('aria-current'),'true');
  assert.equal(await row(4).locator('.aw-summary').innerText(),passage);
  await row(5).press('Enter');
  assert.equal(await node('p4').getAttribute('aria-pressed'),'true','浏览另一命题后应保留连线起点');
  assert.equal(await node('p5').getAttribute('aria-current'),'true');
  await click('完整工具板');
  await button(studio,'关闭工具').click();
  await node('p4').press('Escape');
  assert.equal(await editor.getAttribute('data-unfinished-relation'),null);
  await tool('J',true).press('Enter');
  await node('p4').press('Enter');
  await option('演示此图');
  await mapNode('p4').waitFor();
  await p.setViewportSize({width:375,height:812});
  await button(stage,'适应画布').click();await fit();
  assert.equal(await stage.locator('[data-graph-node]').count(),sample.props.length+sample.rels.length);
  await button(stage,'退出讲解').click();
  await stage.waitFor({state:'detached'});
  assert.equal(await node('p4').getAttribute('aria-pressed'),'true');
  assert.equal(await tool('J',true).getAttribute('aria-pressed'),'true');
  await node('p4').press('Escape');
  const snapshot=(await api(path,writer)).case;
  assert.deepEqual(snapshot.annotations[writer.id].props,sample.props);
  assert.deepEqual(snapshot.annotations[writer.id].rels,sample.rels);
  assert.equal(snapshot.revision,current.revision+1);
  console.log('PASS  悬停联动、演示图上下游追踪、键盘操作、画布缩放、全屏及手机浏览与演示保留选中端点');
});

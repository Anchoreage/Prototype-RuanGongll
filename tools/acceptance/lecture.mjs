import {promoteLead} from './session.mjs';
import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,checkEntry,closeLogin,dialogThemes,entrySizes,explore,field,openLogin,runBrowserCheck,selectTheme,themes} from './session.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const bookmark=await pageFor(null,'overview/lecture');
  await button(bookmark,'退出讲解').click();
  assert.ok(bookmark.url().endsWith('#overview'));
  await bookmark.evaluate(()=>{location.hash='overview/lecture';});
  await button(bookmark,'退出讲解').waitFor();
  await bookmark.goBack();
  await bookmark.locator('dialog.lesson').waitFor({state:'hidden'});
  await bookmark.goForward();
  await button(bookmark,'退出讲解').click();
  await bookmark.evaluate(()=>{location.hash='overview/course';});
  await bookmark.locator('dialog.lesson').waitFor();
  assert.equal(await field(bookmark,'讲解案例').inputValue(),'course');
  await bookmark.locator('.lesson-leaves').getByText('原告已依约提供劳务，',{exact:true}).waitFor();
  await field(bookmark,'讲解案例').selectOption('printing');
  await bookmark.locator('.lesson-leaves').getByText(/签收了编号/).waitFor();
  await button(bookmark,'退出讲解').click();
  await bookmark.close();
  const p=await pageFor(null,'overview');
  await selectTheme(p,'classic','经典原版');
  const registration=await openLogin(p);
  await field(p,'显示名称').fill('课堂演示');
  for(const [key,name] of dialogThemes){
    await selectTheme(p,key,name,registration);
    assert.equal(await field(registration,'显示名称').inputValue(),'课堂演示');
  }
  await closeLogin(p);
  for(const [key,name] of themes){
    await selectTheme(p,key,name);
    for(const [width,height] of entrySizes){
      await p.setViewportSize({width,height});
      await checkEntry(p,'signup');
      await closeLogin(p);
    }
  }
  await p.setViewportSize({width:1365,height:920});
  await selectTheme(p,'legaltech','现代法科');
  await explore(p);
  const main=p.locator('.studio-body>main');
  const top=await main.evaluate(el=>el.scrollTop);
  await p.evaluate(()=>{location.hash='overview/lecture';});
  await button(p,'退出讲解').click();
  await p.waitForURL('**/#overview');
  assert.ok(top>0 && Math.abs(await main.evaluate(el=>el.scrollTop)-top)<=1,'退出讲解后应保留第二屏滚动位置');
  await p.evaluate(()=>{location.hash='overview/course';});
  await p.waitForURL('**/#overview/course');
  const room=p.getByRole('dialog',{name:'课堂讲解',exact:true});
  assert.equal(await field(room,'讲解案例').inputValue(),'course','课程讲解链接应直接打开余某、徐某案');
  await field(room,'讲解案例').selectOption('printing');
  await room.locator('.lesson-leaves').getByText(/签收了编号/).waitFor();
  const action=name=>button(room,name);
  await action('揭晓关系').waitFor();
  await p.keyboard.press('Space');
  await action('收起关系').waitFor();
  await p.keyboard.press('ArrowRight');
  await action('揭晓匹配依据').waitFor();
  await captureEvidence(room,'课堂讲解');
  await p.keyboard.press('p');
  assert.equal(await action('聚光笔').getAttribute('aria-pressed'),'true');
  await p.keyboard.press('Escape');
  assert.equal(await action('聚光笔').getAttribute('aria-pressed'),'false');
  await action('放映').click();
  await action('结束放映').click();
  await action('放映').waitFor();
  await action('第 6 步').click();
  await captureEvidence(room,'课堂讲解第六步');
  const wiring=await room.evaluate(el=>{
    const leaves=el.querySelector('.lesson-leaves');
    const mid=n=>{const rect=n.getBoundingClientRect();return rect.top+rect.height/2;};
    return {
      offset:Math.abs(mid(leaves)-mid(el.querySelector('.lesson-joint'))),
      width:leaves.clientWidth,
      connector:getComputedStyle(leaves,'::before').content
    };
  });
  assert.ok(wiring.width>=470,'宽屏讲解应给命题卡留足宽度');
  assert.ok(wiring.offset<=1,'引用行不能使连线偏离中心');
  assert.equal(wiring.connector,'none','第 6 步不需要额外的竖线补丁');
  await action('第 9 步').click();
  await action('揭晓反对对象').click();
  await room.locator('.lesson-reference').click();
  await action('揭晓结论').waitFor();
  assert.equal(await action('第 8 步').getAttribute('aria-current'),'step');
  await p.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await room.locator('.theme-picker').count(),0);
  for(const [width,height] of [[1280,720],[390,844],[320,640]]){
    await p.setViewportSize({width,height});
    assert.equal(await action('第 8 步').getAttribute('aria-current'),'step');
    assert.ok(await room.evaluate(el=>[el,...el.querySelectorAll('header,footer,.lesson-board,.lesson-tools')].every(n=>n.scrollWidth<=n.clientWidth+1)));
  }
  await p.keyboard.press('g');
  await action('图节点 r4').waitFor();
  await action('图节点 r4').click();
  const readable=await room.locator('.graph-object[data-trace="unrelated"] text').first().evaluate(el=>{
    const style=getComputedStyle(el);
    return style.fill===getComputedStyle(el.closest('dialog')).color && parseFloat(style.fontSize)>=16;
  });
  assert.ok(readable,'未聚焦的节点仍需要保留清晰的标签');
  await action('讲解此步').click();
  assert.equal(await action('第 4 步').getAttribute('aria-current'),'step');
  await p.keyboard.press('Escape');
  await room.waitFor({state:'hidden'});
  assert.equal(await p.locator('.case-auth').count(),0,'退出讲解后不应自动弹出注册表单');
  await main.evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
  const reopened=await openLogin(p);
  assert.equal(await field(reopened,'显示名称').inputValue(),'','关闭后重新注册不应残留之前的输入');
  await closeLogin(p);
  await button(p,'游客').click();
  await p.waitForURL('**/#work');
  await p.getByRole('heading',{name:'先认识命题，再理解关系'}).waitFor();
  await p.close();

  const reviewer=await account('演示裁定者'),writer=await account('演示标注员');
  await promoteLead(api,reviewer);
  let item=(await api('/cases',reviewer,{title:example.title,type:'普通裁判文书',text:example.text,
    annotatorIds:[writer.id],reviewerId:reviewer.id})).case;
  const path='/cases/'+item.id;
  async function post(who,action,body){
    item=(await api(path+'/'+action,who,{...body,revision:item.revision})).case;
  }
  const spans=example.props.map(({start,end})=>({start,end}));
  await post(writer,'cuts',{spans,submit:true});
  await post(reviewer,'unify',{spans});
  await post(writer,'elements',{props:example.props,submit:true});
  await post(reviewer,'approve-elements',{});
  await post(writer,'annotations',{props:example.props,rels:example.rels,submit:false});
  const q=await pageFor(writer,'cases');
  await q.locator('[data-open-case]').click();
  await button(q,'关系 10').click();
  await button(q.locator('.version-relations'),'移除关系').last().click();
  await button(q,'收起原文栏').click();
  await button(q,'收起要素与关系栏').click();
  await button(q,'演示此图').click();
  const stage=q.locator('dialog.lesson');
  await button(stage,'图节点 r9').waitFor();
  assert.equal(await stage.locator('[data-graph-node]').count(),22);
  await button(stage,'图节点 r2').click();
  await button(stage,'讲解此步').click();
  await button(stage,'揭晓匹配依据').click();
  await stage.getByText('当事人应当按照约定全面履行自己的义务。',{exact:true}).waitFor();
  await button(stage,'退出讲解').click();
  await button(q,'展开原文栏').click();
  await button(q,'展开要素与关系栏').click();
  await button(q,'关系 9').waitFor();
  await q.locator('.save-state.dirty').waitFor();
  assert.equal((await api(path,writer)).case.revision,item.revision);
  console.log('PASS  课堂讲解、聚光笔、案例切换、弹窗注册、手机布局与路由、只读展示当前稿、折叠恢复');
});

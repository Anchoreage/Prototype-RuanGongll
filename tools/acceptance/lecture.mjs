import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,checkEntrySizes,closeLogin,currentIdentity,explore,field,openLogin,promoteLead,runBrowserCheck,assertStudioTheme} from './session.mjs';
import {checkLayout,controls} from './support/layout.mjs';
import {practiceEditor} from './support/practice.mjs';

await runBrowserCheck(async({pageFor})=>{
  for(const [width,height] of [[1280,720],[390,844],[320,640]]){
    const p=await pageFor(null,'overview/course',{mobile:width<720,viewport:{width,height}});
    const room=p.locator('dialog.lesson'),pick=name=>button(room,name).click();
    const output=room.locator('.lesson-output');
    await pick('第 10 步');
    await checkLayout(p,'请求金额 '+width);
    await captureEvidence(room,'第10步-'+width);
    assert.match(await room.locator('.lesson-tools').innerText(),/原告主张另有劳务报酬600元/);
    assert.equal(await room.locator('.lesson-leaves .lesson-statement').count(),1,'请求不应增加推理前提');
    assert.doesNotMatch(await room.innerText(),/本院不予支持/);
    await pick('揭晓结论');
    assert.match(await output.innerText(),/本院不予支持/);
    await pick('第 7 步');
    await pick('揭晓结论');
    await room.locator('.lesson-cite').click();
    await checkLayout(p,'回看第6步 '+width);
    const tools=await controls(room.locator('.lesson-tools button'));
    assert.ok(tools.every(b=>Math.abs(b.y-tools[0].y)<2),'回看时工具栏应保持一行');
    await captureEvidence(room,'回看第6步-'+width);
    await pick('返回第 7 步');
    assert.match(await output.innerText(),/被告应向原告支付该11000元/);
    await captureEvidence(room,'回到第7步-'+width);
    await pick('收起结论');
    await p.keyboard.press('ArrowLeft');
    await p.keyboard.press('ArrowRight');
    assert.equal(await button(room,'第 7 步').getAttribute('aria-current'),'step');
    assert.ok(await button(room,'揭晓结论').isVisible(),'主动收起后不再自动揭晓');
    await pick('完整论证图');
    await pick('图节点 r10');
    await pick('讲解此步');
    assert.match(await output.innerText(),/本院不予支持/);
    for(const key of ['printing','course']){
      await field(room,'讲解案例').selectOption(key);
      await pick('第 10 步');
      assert.ok(await button(room,'揭晓结论').isVisible(),'换案重置揭晓状态');
      assert.equal((await room.innerText()).includes('劳务报酬600元'),key==='course');
    }
    await p.context().close();
  }
  console.log('PASS  讲解第 10 步请求摘要与答案分离，回看后可返回，收起或换案不泄露答案');
});

async function checkReadingZoom(page,lesson){
  const canvas=lesson.locator('.graph-editor-scroll');
  const level=()=>lesson.locator('.ge-zoom button').nth(1).innerText();
  async function resize(height){
    await page.setViewportSize({width:390,height});
    // Let ResizeObserver and the following layout effects settle before sampling.
    await canvas.evaluate(async()=>{
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
  }
  await button(lesson,'第 8 步').click();
  await button(lesson,'完整论证图').click();
  await button(lesson,'阅读节点').waitFor();
  const full=await level();
  await button(lesson,'阅读节点').click();
  for(const height of [760,844]){
    await resize(height);
    assert.equal(await level(),'100%','仅改变高度应保留节点阅读比例');
    assert.equal(await button(lesson,'第 8 步').getAttribute('aria-current'),'step');
    assert.ok(await canvas.evaluate(box=>{
      const node=box.querySelector('[data-graph-node][aria-current]');
      const rect=node.getBoundingClientRect(),{left,top}=box.getBoundingClientRect();
      return node.getAttribute('aria-label')==='图节点 r8' && rect.left>=left && rect.top>=top &&
        rect.right<=left+box.clientWidth && rect.bottom<=top+box.clientHeight;
    }),'缩短画布后当前节点应保持高亮并完整可见');
    await captureEvidence(lesson,'阅读节点-390x'+height);
  }
  await button(lesson,'查看全图').click();
  assert.equal(await level(),full);
  await resize(760);
  const short=await level();
  assert.ok(parseInt(short)<parseInt(full),'查看全图后应继续随高度适配');
  await canvas.press('0');
  await canvas.press('=');
  await resize(844);
  assert.equal(await level(),'125%','手动缩放也应保留');
  await canvas.press('f');
  assert.equal(await level(),full);
  await resize(760);
  assert.equal(await level(),short,'快捷键 F 应恢复自动适配');
  await button(lesson,'逐步讲解').click();
}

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
  const lesson=bookmark.locator('dialog.lesson');
  const pick=name=>button(lesson,name).click();
  for(const [start,width,height] of [[7,1280,720],[2,390,844]]){
    await bookmark.setViewportSize({width,height});
    await pick('第 '+start+' 步');
    await pick('完整论证图');
    await pick('图节点 p1');
    await captureEvidence(lesson,'独立命题-'+width);
    assert.ok(await button(lesson,'讲解此步').isDisabled(),'独立命题不能误讲前一步');
    assert.ok(await button(lesson,'逐步讲解').isDisabled());
    assert.match(await lesson.locator('.lesson-map-info').innerText(),/无对应讲解步骤.*依法成立的合同/s);
    assert.equal(await lesson.locator('.lesson-track [aria-current]').count(),0);
    await lesson.locator('.lesson-surface').focus();
    for(const key of ['g','Space']){
      await bookmark.keyboard.press(key);
      assert.equal(await button(lesson,'完整论证图').getAttribute('aria-pressed'),'true');
    }
    await pick('图节点 p13');
    await pick('讲解此步');
    assert.equal(await button(lesson,'第 10 步').getAttribute('aria-current'),'step');
  }
  await checkReadingZoom(bookmark,lesson);
  for(const [key,route,width,height] of [['printing','overview/lecture',390,844],['course','overview/course',1280,720]]){
    await bookmark.setViewportSize({width,height});
    await pick('放映');
    await field(bookmark,'讲解案例').selectOption(key);
    await button(lesson,'退出放映').waitFor();
    assert.equal(new URL(bookmark.url()).hash,'#'+route);
    await pick('退出放映');
    const first=key==='printing'?/签收了编号/:/原告已依约提供劳务/;
    async function checkLesson(tab){
      await tab.locator('.lesson-leaves').getByText(first).waitFor();
      assert.equal(await field(tab,'讲解案例').inputValue(),key);
      assert.equal(await button(tab,'第 1 步').getAttribute('aria-current'),'step');
      assert.equal(new URL(tab.url()).hash,'#'+route);
    }
    await checkLesson(bookmark);
    await bookmark.goBack();
    await lesson.waitFor({state:'hidden'});
    await bookmark.goForward();
    await checkLesson(bookmark);
    await pick('第 6 步');
    const shared=await pageFor(null,new URL(bookmark.url()).hash.slice(1));
    await checkLesson(shared);
    await shared.close();
    await bookmark.reload();
    await checkLesson(bookmark);
    await captureEvidence(lesson,'换案刷新-'+width);
  }
  await button(bookmark,'退出讲解').click();
  await bookmark.close();
  const p=await pageFor(null,'overview');
  await assertStudioTheme(p);
  const login=await openLogin(p);
  assert.equal(await field(login,'显示名称').count(),0,'空库也只显示登录表单');
  await field(login,'用户名').fill('课堂演示');
  assert.equal(await field(login,'用户名').inputValue(),'课堂演示');
  await closeLogin(p);
  await checkEntrySizes(p);
  await p.setViewportSize({width:1365,height:920});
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
  assert.equal(await action('聚光灯').getAttribute('aria-pressed'),'true');
  await p.keyboard.press('Escape');
  assert.equal(await action('聚光灯').getAttribute('aria-pressed'),'false');
  await action('放映').click();
  await action('退出放映').click();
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
  assert.equal(await login.count(),0,'退出讲解后不应自动弹出登录表单');
  await main.evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
  const reopened=await openLogin(p);
  assert.equal(await field(reopened,'用户名').inputValue(),'','重开登录不应残留之前的输入');
  await button(reopened,'注册新账号').click();
  await reopened.waitFor({state:'hidden'});
  const registration=p.getByRole('form',{name:'注册账号'});
  await p.waitForFunction(()=>document.activeElement.matches('form[aria-label="注册账号"] input[name="username"]'));
  await field(registration,'用户名').fill('演示裁定者');
  await field(registration,'显示名称').fill('课堂演示');
  await field(registration,'密码').fill(randomBytes(18).toString('hex'));
  const [created]=await Promise.all([
    p.waitForResponse(r=>r.url().endsWith('/api/register') && r.request().method()==='POST'),
    button(registration,'注册账号').click()
  ]);
  const {user}=await created.json();
  assert.equal(user.isAdmin,true,'通过第二屏注册的首位用户应取得管理员身份');
  const confirmation=p.locator('dialog.login-dialog');
  await confirmation.waitFor();
  assert.equal(await field(confirmation,'用户名').inputValue(),'演示裁定者');
  const [signedIn]=await Promise.all([
    p.waitForResponse(r=>r.url().endsWith('/api/login') && r.request().method()==='POST'),
    button(confirmation,'登录').click()
  ]);
  const {token}=await signedIn.json();
  await p.getByRole('heading',{name:'工作概览',exact:true}).waitFor();
  assert.equal(await currentIdentity(p),'student');
  await button(p,'切换导航').click();
  await button(p.getByRole('dialog'),'自主练习').click();
  await p.waitForURL('**/#work');
  await p.getByRole('region',{name:'标注原文'}).waitFor();
  await p.close();

  const reviewer={...user,token},writer=await account('演示标注员');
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
  const {studio,choose,node,tool}=practiceEditor(q);
  const links=studio.locator('.aw-links button');
  await links.nth(9).click();
  await choose('erase');await node('r10').click();
  assert.equal(await links.count(),9);
  await links.nth(8).click();
  await button(studio,'案件选项').click();
  await button(studio,'演示此图').click();
  const stage=q.locator('dialog.lesson');
  await button(stage,'图节点 r9').waitFor();
  assert.equal(await button(stage,'图节点 r9').getAttribute('aria-current'),'true');
  assert.equal(await stage.locator('[data-graph-node]').count(),22);
  await button(stage,'图节点 r2').click();
  await button(stage,'讲解此步').click();
  await button(stage,'揭晓匹配依据').click();
  await stage.getByText('当事人应当按照约定全面履行自己的义务。',{exact:true}).waitFor();
  const editorUrl=q.url();
  await field(stage,'讲解案例').selectOption('printing');
  await stage.locator('.lesson-leaves').getByText(/签收了编号/).waitFor();
  assert.equal(q.url(),editorUrl,'稿件内演示不能覆盖编辑器地址');
  await button(stage,'退出讲解').click();
  await stage.waitFor({state:'detached'});
  assert.equal(await links.count(),9);
  assert.equal(await tool('erase').getAttribute('aria-pressed'),'true');
  await q.locator('.save-state.dirty').waitFor();
  assert.equal((await api(path,writer)).case.revision,item.revision);
  console.log('PASS  课堂讲解、聚光灯、案例切换、从登录转到第二屏注册、手机布局与路由、只读展示当前稿、原工具保留');
});

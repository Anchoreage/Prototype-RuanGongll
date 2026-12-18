import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,checkEntry,entrySizes,field,runBrowserCheck,selectTheme,themes} from './session.mjs';

const desktop={width:1440,height:900};
const phone={width:390,height:844};

async function checkThemeMenu(p){
  const toggle=p.getByRole('button',{name:/切换展示主题/});
  const menu=p.getByRole('menu',{name:'选择展示主题'});
  await p.setViewportSize(phone);
  await toggle.click();
  const modern=menu.getByRole('menuitemradio',{name:/现代法科/});
  // Some browsers blur the active option without focusing the button being pressed.
  await modern.evaluate(item=>item.addEventListener('mousedown',event=>{
    event.preventDefault();
    document.activeElement.blur();
  },{once:true}));
  await modern.click();
  await menu.waitFor({state:'hidden'});
  assert.equal(await toggle.getAttribute('aria-label'),'切换展示主题，当前为现代法科','选项按下时失焦也应完成切换');
  await p.reload();
  await button(p,'切换展示主题，当前为现代法科').waitFor();
  await checkEntry(p);
  await toggle.click();
  await p.keyboard.press('End');
  assert.ok(await menu.getByRole('menuitemradio',{name:/先锋法理/}).evaluate(el=>document.activeElement===el));
  await p.keyboard.press('Tab');
  await menu.waitFor({state:'hidden'});
  await toggle.click();
  await p.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  assert.ok(await toggle.evaluate(el=>document.activeElement===el));
  await toggle.click();
  await p.locator('.studio-bar').click({position:{x:2,y:2}});
  await menu.waitFor({state:'hidden'});
}
async function jumpToSandbox(p){
  await button(p,'试标裁判理由').click();
  await p.waitForFunction(()=>{
    const first=document.querySelector('.lt-statute-prose mark');
    const r=first?.getBoundingClientRect();
    return r && r.top>=0 && r.bottom<=innerHeight;
  });
}
async function checkPreviewScroll(p){
  const code=p.locator('.lt-sandbox-json pre');
  await code.hover();
  const main=p.locator('.studio-body>main');
  const top=await main.evaluate(el=>el.scrollTop);
  assert.ok(top>0);
  await p.mouse.wheel(0,-118);
  await p.waitForFunction(y=>document.querySelector('.studio-body>main').scrollTop<y,top);
  assert.equal(await code.evaluate(el=>el.scrollTop),0,'滚轮应滚动页面并保留 JSON 开头');
}
async function checkSandbox(p,key){
  await jumpToSandbox(p);
  const panel=p.getByRole('group',{name:'裁判理由试标'});
  const json=async()=>JSON.parse(await panel.locator('pre').innerText());
  const prose=panel.locator('.lt-statute-prose');
  const first=prose.locator('mark').first();
  const baseline=await json();
  assert.equal(await prose.textContent(),example.text.slice(example.props[6].start,example.props[8].end));
  const offset=example.props[6].start;
  assert.deepEqual(baseline.props,example.props.slice(6,9).map(({id,label,start,end})=>({
    id,label,start:start-offset,end:end-offset,text:example.text.slice(start,end)
  })));
  assert.deepEqual(baseline.rels,[example.rels[3]]);
  assert.equal(await panel.locator('.lt-support code').innerText(),'S(p7, p8)');
  if(key==='avantgarde'){
    assert.ok(await first.evaluate(mark=>{
      const style=getComputedStyle(mark);
      return style.borderLeftWidth==='0px' && style.borderTopWidth==='0px' && style.color==='rgb(255, 255, 255)' && style.backgroundColor==='rgb(30, 58, 138)';
    }),'先锋原文只使用色底和下划线');
  }
  for(const [i,label] of ['SF','SM','GF','GM'].entries()){
    const hotkey=String(i+1);
    assert.ok((await panel.locator('[aria-keyshortcuts="'+hotkey+'"]').innerText()).includes(label));
    if(!i)await first.click();
    assert.equal(await first.getAttribute('aria-pressed'),'true');
    await p.keyboard.press(hotkey);
    const draft=await json();
    assert.equal(draft.props[0].label,label);
    assert.equal(await first.getAttribute('data-label-base'),label);
    assert.equal(draft.rels.length,label==='SF'?1:0,'改动原命题时不再展示示例推理');
  }
  await button(panel,'重置').click();
  await prose.locator('mark').nth(1).click();
  await p.keyboard.press('2');
  assert.equal((await json()).props[1].label,'SM');
  assert.match(await panel.locator('.lt-support').textContent(),/已移除/);
  await button(panel,'重置').click();
  // Select a partial phrase through nested text. Badge text must not alter coordinates.
  await first.locator('.lt-tag-head').evaluate(el=>{
    const range=document.createRange();
    range.selectNodeContents(el);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
  });
  p.once('dialog',d=>d.accept());
  await panel.locator('.lt-tag-btn').first().click();
  const partial=await json();
  assert.equal(partial.props[0].text,baseline.props[0].text.slice(0,4));
  assert.equal(partial.props[0].end,4);
  assert.equal(partial.rels.length,0);
  assert.equal(partial.props[0].id,'P10');
  await button(panel,'撤销').click();
  assert.deepEqual(await json(),baseline);
  await button(panel,'重置').click();
  assert.deepEqual(await json(),baseline);
  await first.press('Enter');
  await button(panel,'移除标注').click();
  assert.equal((await json()).rels.length,0);
  await button(panel,'重置').click();
  await p.getByRole('tab',{name:'四类命题示例'}).click();
  const preview=p.locator('.lt-window');
  await p.keyboard.press('4');
  assert.equal(await button(preview,'GM').getAttribute('aria-pressed'),'true');
  await p.keyboard.press('4');
  await p.keyboard.press('ArrowRight');
  await p.getByRole('tabpanel',{name:'七步协作流程'}).waitFor();
  await jumpToSandbox(p);
  await p.getByRole('tab',{name:'四类命题示例'}).click();
  if(key==='avantgarde'){
    const colors=await preview.locator('mark').evaluateAll(marks=>Object.fromEntries(marks.map(mark=>[
      mark.dataset.labelBase,getComputedStyle(mark).backgroundColor.match(/\d+/g).map(Number)
    ])));
    assert.ok(colors.SF[2]>colors.SF[1] && colors.GM[1]>colors.GM[0] && colors.GM[2]-colors.GM[1]<10,'先锋法理分别用蓝色和青色区分 SF 和 GM');
  }
  const rules=preview.getByRole('button',{name:/合同义务/});
  await rules.click();
  await rules.press('4');
  assert.equal(await preview.locator('mark[data-label-base="GM"]:not(.is-dim)').count(),3,'法条 GM-L 应按一般规范筛选');
  await button(preview,'全部').click();
  await preview.getByRole('button',{name:/四类命题示例/}).click();
  await p.getByRole('tab',{name:'七步协作流程'}).click();
  assert.equal(await p.locator('.lt-flow li').count(),7);
  await p.getByRole('tab',{name:'互动试标'}).click();
  await p.locator('.studio-body>main').evaluate(el=>el.scrollTo(0,0));
}
async function checkWidth(p,label){
  const extra=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.ok(extra<=1,label+' 横向溢出 '+extra+'px');
}
async function shot(p,name){
  if(process.env.QA_EVIDENCE_DIR)
    await p.screenshot({path:process.env.QA_EVIDENCE_DIR+'/'+name+'.png',animations:'disabled'});
}

await runBrowserCheck(async({api,pageFor,account})=>{
  const teacher=await account('陈老师'),writer=await account('课堂标注示例用户');
  let {case:item}=await api('/cases',teacher,{
    title:example.title+'（关系标注中）',type:'普通裁判文书',text:example.text,
    reviewerId:teacher.id,annotatorIds:[writer.id]
  });
  async function update(user,action,data){
    item=(await api('/cases/'+item.id+'/'+action,user,{revision:item.revision,...data})).case;
  }
  const spans=example.props.map(({start,end})=>({start,end}));
  await update(writer,'cuts',{spans,submit:true});
  await update(teacher,'unify',{spans});
  await update(writer,'elements',{props:example.props,submit:true});
  await update(teacher,'approve-elements',{});
  await update(writer,'annotations',{props:example.props,rels:example.rels.slice(0,6),submit:false});

  const visitor=await pageFor(null,'overview');
  await visitor.emulateMedia({reducedMotion:'reduce'});
  await visitor.evaluate(()=>localStorage.setItem('argument-showcase-theme-v1','showcase'));
  await visitor.reload();
  await button(visitor,'先做独立练习').waitFor();
  await checkThemeMenu(visitor);
  await field(visitor,'用户名').fill('访客试填');
  await field(visitor,'密码').fill('draft-password');
  for(const [key,name] of themes){
    await visitor.setViewportSize(desktop);
    await selectTheme(visitor,key,name);
    assert.equal(await field(visitor,'用户名').inputValue(),'访客试填');
    assert.equal(await field(visitor,'密码').inputValue(),'draft-password');
    {
      await visitor.locator('.lt-sandbox-json pre').waitFor();
      assert.equal(await visitor.locator('.studio-rail').count(),0);
      await checkSandbox(visitor,key);
      assert.deepEqual(await visitor.locator('.lt-metrics-row strong').allTextContents(),['13','10','2']);
      assert.ok(await button(visitor,'登录').evaluate(submit=>
        submit.offsetWidth>submit.parentElement.clientWidth/2),'登录按钮占主位');
      if(key==='avantgarde')assert.doesNotMatch(await visitor.locator('.lt-showcase').innerText(),/荧光笔|棉纸/);
      const fonts=await visitor.evaluate(async()=> (await document.fonts.load('500 13px "Workspace Mono"','1234')).length);
      assert.ok(fonts>0,'应能从本机加载等宽数字');
      await shot(visitor,name+'访客首页');
    }
    await visitor.locator('.studio-body>main').evaluate(el=>el.scrollTo(0,0));
    for(const [width,height] of entrySizes){
      await visitor.setViewportSize({width,height});
      await checkWidth(visitor,name+'首页 '+width);
      await checkEntry(visitor);
      if(width===390 || width===1280)await shot(visitor,name+'首页登录'+width);

      assert.ok(await visitor.locator('.lt-sandbox-json pre').evaluate(
        el=>el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1 && el.clientHeight>90),
      'JSON 必须完整显示，无需在面板内滚动');
      const inks=await visitor.locator(key==='avantgarde'?'.lt-tag-btn':'.lt-tag-btn kbd').evaluateAll(keys=>
        keys.filter(el=>el.clientWidth>0 || el.getClientRects().length).map(el=>getComputedStyle(el).backgroundColor));
      assert.equal(new Set(inks).size,4,name+' '+width+'px 应保留四色键帽');
      if(width===390 || width===1280){
        await jumpToSandbox(visitor);
        await shot(visitor,name+'首页试标'+width);
        if(width===1280)assert.ok(await visitor.locator('.lt-sandbox-json').evaluate(el=>{
          const rect=el.getBoundingClientRect();
          return rect.top>=0 && rect.bottom<=innerHeight;
        }),'投影画面可同时看到命题和关系');
        await checkPreviewScroll(visitor);
        await visitor.locator('.studio-body>main').evaluate(el=>el.scrollTo(0,0));
      }
    }
  }
  await visitor.close();

  for(const [key,name] of themes){
    const p=await pageFor(writer,'overview');
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.setViewportSize(desktop);
    await button(p,'继续标注').waitFor();
    await selectTheme(p,key,name);
    await p.reload();
    await button(p,'切换展示主题，当前为'+name).waitFor();
    await button(p,'继续标注').waitFor();
    if(key!=='classic') await shot(p,name+'工作概览');
    await p.setViewportSize(phone);
    await checkWidth(p,name+'概览');
    assert.ok(await p.locator('.studio-bar').evaluate(el=>el.clientHeight<65));
    assert.ok(await p.locator('.title-suffix').evaluate(el=>el.getClientRects().length===1));
    await p.setViewportSize(desktop);
    await button(p,'案件管理').click();
    await p.getByRole('heading',{name:'案件管理',exact:true}).waitFor();
    await p.setViewportSize({width:375,height:812});
    const filters=await p.locator('.case-queue select').evaluateAll(items=>items.map(el=>{
      const r=el.getBoundingClientRect();
      return [r.y,r.height];
    }));
    assert.equal(filters.length,3);
    assert.ok(filters.every(([y,h])=>y===filters[0][0] && h===filters[0][1] && h>=36));
    await p.setViewportSize(desktop);
    await button(p,'课堂讲解').click();
    const lesson=p.getByRole('dialog',{name:'课堂讲解',exact:true});
    const project=button(lesson,'放映'),exit=button(lesson,'退出讲解');
    await exit.hover();
    const box=btn=>btn.evaluate(el=>el.getBoundingClientRect().height);
    assert.ok(Math.abs(await box(project)-await box(exit))<=3,name+' 讲解操作应等高');
    assert.ok(await exit.evaluate(el=>{
      const style=getComputedStyle(el);
      return style.paddingLeft===style.paddingRight && style.borderLeftColor===style.borderRightColor;
    }),'分隔线应位于退出按钮的悬停范围外');
    if(key==='avantgarde')assert.ok(await project.evaluate(el=>getComputedStyle(el).borderTopWidth==='2px'));
    await button(lesson,'完整论证图').click();
    await button(lesson,'图节点 p10').waitFor();
    if(key==='legaltech')await shot(p,'现代法科讲解全图');
    await button(lesson,'退出讲解').click();
    await lesson.waitFor({state:'hidden'});
    await p.locator('.studio-table').waitFor();
    const sort=p.getByRole('columnheader',{name:/案件名称/}).getByRole('button');
    await sort.click();
    assert.ok(await sort.evaluate(b=>getComputedStyle(b).color===getComputedStyle(b.querySelector('span')).color));
    await button(p,'继续标注').click();
    await button(p,'图节点 p13').waitFor();
    assert.equal(await p.getByRole('button',{name:/切换展示主题/}).count(),0);
    assert.ok(await p.locator('.case-focus-bar').evaluate(el=>el.clientHeight<70),name+'桌面顶栏');
    assert.ok(await button(p,'案件信息').evaluate(el=>el.innerText.startsWith('案件信息')),name+' 案件信息用连续文本显示');
    await checkWidth(p,name+'标注');
    const p1=button(p,'图节点 p1');
    const firstMark=p.locator('.marked-prose mark[data-number=p1]');
    const firstUnit=p.locator('.case-unit').first();
    for(const target of [firstMark,firstUnit,p1])assert.equal(await target.getAttribute('data-label-base'),'GM','GM-L 必须映射为一般规范');
    if(key==='legaltech'){
      const ink=await firstUnit.locator('.unit-label').evaluate(el=>getComputedStyle(el).color);
      assert.equal(await firstMark.evaluate(el=>getComputedStyle(el,'::before').color),ink);
      assert.equal(await p1.locator('.ge-type-mark').evaluate(el=>getComputedStyle(el).stroke),ink);
      assert.ok(await firstMark.evaluate(el=>getComputedStyle(el.parentElement).fontFamily.includes('serif')));
    }else if(key==='avantgarde'){
      const wire=p.locator('.ge-edge:not(.edge-A)').first();
      assert.equal(await wire.evaluate(el=>getComputedStyle(el).stroke),'rgb(17, 17, 17)');
      assert.equal(await p.locator('.version-summary summary').evaluate(el=>getComputedStyle(el).color),'rgb(17, 17, 17)');
    }
    if(key!=='classic')await shot(p,name+'关系标注');
    await p.setViewportSize(phone);
    const tab=name=>p.getByRole('tab',{name,exact:true});
    await tab('论证图').waitFor();
    assert.equal(await tab('论证图').getAttribute('aria-selected'),'true');
    await checkWidth(p,name+'手机标注');
    assert.ok(await button(p,'下一条').evaluate(el=>el.innerText.includes('下一条')),name+' 手机保留下一条文字');
    assert.ok(await p.locator('.workflow-steps li[aria-current]').evaluate(el=>
      parseFloat(getComputedStyle(el,'::after').width)>=12),name+' 当前阶段后应有可见连线');
    assert.ok(await p.locator('.version-summary summary').evaluate(el=>
      el.getBoundingClientRect().bottom+scrollY<=innerHeight),name+' 手机首屏应完整显示命题角色');
    await tab('原文').click();
    await p.locator('.marked-original').waitFor();
    await tab('原文').press('ArrowRight');
    await p.locator('.case-unit').first().waitFor();
    await tab('论证图').click();
    await button(p,'图节点 p13').waitFor();
    if(key==='avantgarde')assert.ok(await p.locator('.ge-overview').evaluate(map=>{
      const canvas=map.closest('.ge-canvas').getBoundingClientRect(),bounds=map.getBoundingClientRect();
      return canvas.right-bounds.right>=8 && canvas.bottom-bounds.bottom>=8;
    }),'小地图及右下阴影应有余量');
    await shot(p,name+'手机论证图');
    await p.setViewportSize(desktop);
    await button(p,'返回案件列表').click();
    await button(p,'裁定练习').click();
    await button(p,'切换为教师 / 裁定者').click();
    await p.getByRole('heading',{name:'复核清单'}).waitFor();
    assert.equal(await button(p,'裁定练习').getAttribute('aria-current'),'page');
    assert.equal(await field(p,'演示角色').inputValue(),'teacher');
    assert.equal(await p.locator('.review-premises li').count(),6);
    await button(p,'采用版本 B').click();
    await field(p,'裁定理由').fill('检查切换案例的未保存保护');
    p.once('dialog',d=>d.dismiss());
    await p.locator('.review-index button').nth(1).click();
    assert.equal(await field(p,'裁定理由').inputValue(),'检查切换案例的未保存保护');
    await button(p,'保存裁定草稿').click();
    await p.locator('.page-notice').waitFor();
    assert.equal(await p.locator('.toast').count(),0);
    if(key==='avantgarde'){
      const disabled=button(p,'导出裁定记录与历史');
      assert.ok(await disabled.isDisabled());
      assert.ok(await disabled.evaluate(el=>getComputedStyle(el).boxShadow==='none' && getComputedStyle(el).opacity==='1'));
      await captureEvidence(p.locator('body'),'先锋法理裁定练习');
      await button(p,'独立练习').click();
      await p.getByRole('checkbox',{name:/我已阅读并理解当前指南/}).check();
      await button(p,'开始试标').click();
      const notice=p.locator('.version-summary .practice-notice');
      await notice.waitFor();
      assert.match(await notice.innerText(),/试标结果单独保存/);
      assert.equal(await p.locator('.toast').count(),0,'练习页的提示不应盖住底栏');
      await button(p,'开始新的独立练习').click();
      await button(p,'确认开始').click();
      assert.ok(await p.locator('.toast').evaluate(el=>{
        const style=getComputedStyle(el);
        return style.borderRadius==='0px' && style.borderTopWidth==='2px';
      }),'先锋法理提示条应使用直角黑框');
    }
    await p.close();
  }
  const teacherPage=await pageFor(teacher,'overview');
  await button(teacherPage,'标注指南').click();
  await teacherPage.locator('.guide-grid').waitFor();
  assert.equal(await field(teacherPage,'演示角色').inputValue(),'teacher');
  const upload=teacherPage.locator('.import-area input');
  await upload.setInputFiles({name:'导入预览.txt',mimeType:'text/plain',buffer:Buffer.from('待核对指南')});
  const activate=button(teacherPage,'确认规则并新建练习');
  await activate.click();
  await teacherPage.getByRole('alert').waitFor();
  await field(teacherPage,'指南版本').fill('v1.2');
  assert.equal(await teacherPage.getByRole('alert').count(),0);
  await field(teacherPage,'指南名称').clear();
  await activate.click();
  await teacherPage.getByRole('alert').waitFor();
  await button(teacherPage,'取消导入').click();
  assert.equal(await teacherPage.getByRole('alert').count(),0);
  const main=teacherPage.locator('.studio-body>main');
  await main.evaluate(node=>node.scrollTop=node.scrollHeight);
  assert.ok(await main.evaluate(node=>node.scrollTop>0));
  await selectTheme(teacherPage,'avantgarde','先锋法理');
  await button(teacherPage,'教学任务').click();
  await teacherPage.getByRole('heading',{name:'教学任务',exact:true}).waitFor();
  assert.equal(await main.evaluate(node=>node.scrollTop),0);
  await teacherPage.close();
  console.log('PASS  主题回退、案例试标与推理关系、四色键帽、离线字体、三栏标签、手机首屏、裁定练习与禁用态');
});

import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,field,runBrowserCheck} from './session.mjs';

const themes=[['classic','经典原版'],['legaltech','现代法科'],['avantgarde','先锋法理']];
const desktop={width:1440,height:900};
const phone={width:390,height:844};

async function selectTheme(p,key,name){
  const toggle=p.getByRole('button',{name:/切换展示主题/});
  await toggle.click();
  const choices=p.getByRole('menuitemradio');
  assert.deepEqual(await choices.locator('strong').allTextContents(),themes.map(t=>t[1]));
  await choices.filter({hasText:name}).click();
  await p.locator('html[data-theme="'+key+'"]').waitFor();
  await button(p,'切换展示主题，当前为'+name).waitFor();
}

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
  await button(p,'进入协作工作台').waitFor();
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
  for(const [key,name] of themes){
    await visitor.setViewportSize(desktop);
    await selectTheme(visitor,key,name);
    assert.equal(await field(visitor,'用户名').inputValue(),'访客试填');
    if(key==='classic'){
      const sample=visitor.locator('.reasoning-sample');
      await sample.locator('button[data-label-base=SM]').click();
      assert.equal(await sample.locator('mark[data-lit=true]').getAttribute('data-label-base'),'SM');
      await sample.locator('button[data-label-base=SF]').click();
      assert.equal(await sample.locator('mark[data-lit=true]').getAttribute('data-label-base'),'SF');
    }else{
      await visitor.locator('.lt-sandbox-json pre').waitFor();
      assert.match(await visitor.locator('.lt-sandbox-hint').innerText(),/上方条文/);
      if(key==='avantgarde')assert.doesNotMatch(await visitor.locator('.lt-showcase').innerText(),/荧光笔|棉纸/);
      const fonts=await visitor.evaluate(async()=> (await document.fonts.load('500 13px "Workspace Mono"','1234')).length);
      assert.ok(fonts>0,'应能从本机加载等宽数字');
      await shot(visitor,name+'访客首页');
    }
    for(const width of [1440,1280,1024,390,320]){
      await visitor.setViewportSize({width,height:820});
      await checkWidth(visitor,name+'首页 '+width);
      if(key==='classic')continue;
      assert.ok(await visitor.locator('.lt-sandbox-json pre').evaluate(
        el=>el.scrollWidth<=el.clientWidth+1 && el.clientHeight>90),'输出必须可读且没有横向截断');
      const inks=await visitor.locator('.lt-tag-btn kbd').evaluateAll(keys=>
        keys.filter(el=>el.clientWidth>0 || el.getClientRects().length).map(el=>getComputedStyle(el).backgroundColor));
      assert.equal(new Set(inks).size,4,name+' '+width+'px 应保留四色键帽');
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
    if(key==='avantgarde'){
      const disabled=button(p,'导出裁定记录与历史');
      assert.ok(await disabled.isDisabled());
      assert.ok(await disabled.evaluate(el=>getComputedStyle(el).boxShadow==='none' && getComputedStyle(el).opacity==='1'));
      await captureEvidence(p.locator('body'),'先锋法理裁定练习');
      await button(p,'独立练习').click();
      await p.getByRole('checkbox',{name:/我已阅读并理解当前指南/}).check();
      await button(p,'开始试标').click();
      assert.ok(await p.locator('.toast').evaluate(el=>{
        const style=getComputedStyle(el);
        return style.borderRadius==='0px' && style.borderTopWidth==='2px';
      }),'先锋法理提示条应使用直角黑框');
    }
    await p.close();
  }
  console.log('PASS  主题回退、首页样卡与四色键帽、离线字体、三栏标签、手机首屏、裁定练习与禁用态');
});

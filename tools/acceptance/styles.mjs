import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,field,runBrowserCheck} from './session.mjs';

const themes={vision:'远视主义',future:'未来主义',structure:'结构主义',classic:'经典原版'};
const storeKey='argument-appearance-v1';
const desktop={width:1586,height:992},mobile={width:390,height:844};

async function rendered(page,key,stored=true) {
  await page.locator('html[data-theme="'+key+'"]').waitFor({state:'attached'});
  if(stored)await page.waitForFunction(([name,value])=>localStorage.getItem(name)===value,[storeKey,key]);
  const {width,content}=await page.evaluate(()=>({width:innerWidth,content:document.documentElement.scrollWidth}));
  assert.ok(content<=width+1,themes[key]+' 的页面宽度 '+content+' 超过窗口 '+width);
}

async function openPicker(page) {
  const current=await page.evaluate(()=>document.documentElement.dataset.theme);
  // In a focused case the shell's control is hidden. Exactly one actionable
  // trigger must remain, regardless of shell or viewport.
  const trigger=button(page,'界面风格');
  await trigger.waitFor();
  assert.equal(await trigger.count(),1);
  await trigger.click();
  const panel=page.locator('dialog[open]');
  await panel.waitFor();
  for(const [key,label] of Object.entries(themes)) {
    const choice=button(panel,label);
    await choice.waitFor();
    assert.equal(await choice.getAttribute('aria-pressed'),String(key===current),label);
  }
  const box=await panel.boundingBox();
  assert.ok(box.x>=-1 && box.x+box.width<=page.viewportSize().width+1,'风格选择框超出视口');
  return panel;
}

async function choose(page,key) {
  const route=page.url();
  const panel=await openPicker(page);
  await button(panel,themes[key]).click();
  await panel.waitFor({state:'hidden'});
  assert.equal(page.url(),route,'切换风格应留在原任务');
  await rendered(page,key);
}

async function palette(page) {
  // Look at painted UI surfaces, not just the root data attribute or tokens.
  await page.mouse.move(0,0);
  return page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(resolve));
    await Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished));
    const paint=selector=>{
      const style=getComputedStyle(document.querySelector(selector));
      return [style.backgroundColor,style.backgroundImage,style.color,style.borderTopColor];
    };
    return ['html','.studio-rail','.studio-bar','.dashboard h1','.overview-numbers','.dashboard .button.primary',
      '.rail-inner nav [aria-current]','.dashboard .studio-table thead'].map(paint);
  });
}

await runBrowserCheck(async({base,account,api,pageFor})=>{
  // An empty installation first shows registration. Denied local storage
  // must not prevent switching or discard the untouched form.
  const guest=await pageFor(null,'overview');
  await guest.setViewportSize(mobile);
  await guest.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Disabled','SecurityError');}});
  });
  await guest.reload();
  await field(guest,'显示名称').fill('首位用户');
  await rendered(guest,'vision',false);
  await captureEvidence(guest.locator('body'),'手机首次注册');
  for(const key of ['classic','future']){
    const panel=await openPicker(guest);
    await button(panel,themes[key]).click();
    await rendered(guest,key,false);
    assert.equal(await field(guest,'显示名称').inputValue(),'首位用户');
    await button(guest,'注册并登录').waitFor();
  }
  await guest.close();

  const owner=await account('李思远'),teacher=await account('陈老师'),student=await account('林若文');
  await api('/users/'+teacher.id,owner,{canCreate:true},'PATCH');

  // Seed the same kinds of queues as the overview, with a real saved graph,
  // pending reviews, and assignments visible to two different students.
  const type='普通裁判文书';
  const records=['民事裁判说理与论证结构','劳务合同纠纷要素辨析'].map(title=>({...example,type,title,source:'课程示例'}));
  const {candidates}=await api('/teaching/import',teacher,{records});
  const ids=[];
  for(const row of candidates) {
    const {standard}=await api('/teaching/candidates/'+row.id+'/publish',teacher,{revision:row.revision,confirmed:true});
    ids.push(standard.id);
  }
  await api('/teaching/assign',teacher,{standardIds:ids,userIds:[owner.id,student.id]});
  const task='/standards/'+ids[0];
  await api(task+'/claim',owner,{});
  const {attempt}=await api(task+'/claim',student,{});
  const spans=example.props.map(({start,end})=>({start,end}));
  async function prepare(title,author,reviewer,stage) {
    let item=(await api('/cases',owner,{title,type,text:example.text,annotatorIds:[author.id],reviewerIds:[reviewer.id]})).case;
    async function update(actor,name,payload={}) {
      item=(await api('/cases/'+item.id+'/'+name,actor,{revision:item.revision,...payload})).case;
    }
    if(stage==='cut')return item;
    await update(author,'cuts',{spans,submit:true});
    if(stage==='unify')return item;
    await update(reviewer,'unify',{spans});
    if(stage==='elements')return item;
    await update(author,'elements',{props:example.props,submit:true});
    if(stage==='elementReview')return item;
    await update(reviewer,'approve-elements');
    await update(author,'annotations',{props:example.props,rels:example.rels,submit:stage==='review'});
    return item;
  }
  const draft=await prepare(example.title,owner,teacher,'annotate');
  await prepare('建设工程施工合同纠纷二审民事判决书',student,owner,'unify');
  await prepare('侵害作品信息网络传播权纠纷一审民事判决书',owner,teacher,'cut');
  await prepare('物业服务合同纠纷民事判决书',owner,teacher,'elements');
  await prepare('融资租赁合同纠纷二审民事判决书',student,owner,'elementReview');
  const review=await prepare('买卖合同纠纷一审民事判决书',owner,teacher,'review');

  const p=await pageFor(owner,'overview');
  await p.setViewportSize(desktop);
  const dashboard=p.getByRole('heading',{name:'工作概览',exact:true});
  await dashboard.waitFor();
  await rendered(p,'vision',false);
  const cards=p.locator('.overview-numbers strong');
  const amounts=await cards.allTextContents();
  assert.deepEqual(amounts,['5','2','1','0']);
  const palettes=new Map();
  for(const key of Object.keys(themes)) {
    if(key!=='vision')await choose(p,key);
    assert.deepEqual(await cards.allTextContents(),amounts);
    const paints=await palette(p);
    palettes.set(key,JSON.stringify(paints));
    if(key==='classic')assert.equal(paints[5][0],'rgb(36, 84, 71)','经典原版应保留原绿色主按钮');
    await captureEvidence(p.locator('body'),themes[key]+'工作概览');
    if(key==='vision'){
      const panel=await openPicker(p);
      assert.equal(await button(panel,themes.vision).evaluate(el=>el===document.activeElement),true);
      const previews=await panel.locator('.style-print').evaluateAll(async prints=>{
        const images=[];
        for(const el of prints) {
          const match=/url\("([^"]+)"\)/.exec(getComputedStyle(el).backgroundImage);
          if(!match)continue;
          const img=new Image();
          img.src=match[1];
          await img.decode();
          images.push(img.src);
        }
        return images;
      });
      assert.equal(new Set(previews).size,3,'三款新风格均须加载独立的预览图');
      await captureEvidence(panel,'风格切换');
      await p.keyboard.press('Escape');
      await panel.waitFor({state:'hidden'});
      assert.equal(await button(p,'界面风格').evaluate(el=>el===document.activeElement),true);
      await rendered(p,key,false);
    }
  }
  assert.equal(new Set(palettes.values()).size,4,'四种风格应有实际绘制差异');
  await p.reload();await dashboard.waitFor();
  await rendered(p,'classic');
  assert.equal(JSON.stringify(await palette(p)),palettes.get('classic'));
  await choose(p,'vision');
  assert.equal(JSON.stringify(await palette(p)),palettes.get('vision'),'切回远视主义应恢复初始配色');

  await p.setViewportSize(mobile);
  for(const key of ['future','classic','structure'])await choose(p,key);
  await button(p,'切换导航').click();
  await button(p.getByRole('dialog'),'案件管理').click();
  const search=field(p,'搜索案件名称');
  await search.fill('劳务');
  await rendered(p,'structure');
  await choose(p,'future');
  assert.equal(await search.inputValue(),'劳务');
  await p.setViewportSize(desktop);
  await p.locator('[data-open-case="'+draft.id+'"]').click();
  const relations=n=>button(p,'关系 '+n);
  await relations(10).click();
  await button(p.locator('.version-relations'),'移除关系').last().click();
  await relations(9).waitFor();
  const dirty=p.locator('.save-state.dirty');
  await dirty.waitFor();
  await choose(p,'structure');
  await captureEvidence(p.locator('.case-focus'),'结构主义标注');
  const path='/cases/'+draft.id;
  // A second tab shares the appearance preference but not the login token.
  // Change the preference there while the first editor has unsaved work.
  const tab=await p.context().newPage();
  tab.setDefaultTimeout(6500);
  await tab.setViewportSize(desktop);
  await tab.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  await tab.goto(base+'/#overview');
  await field(tab,'用户名').waitFor();
  await rendered(tab,'structure');
  await tab.evaluate(key=>localStorage.setItem(key,'unknown'),storeKey);
  await tab.reload();
  await field(tab,'用户名').waitFor();
  await rendered(tab,'vision',false);
  await rendered(p,'vision',false);
  await button(tab,'登录').waitFor();
  await captureEvidence(tab.locator('body'),'远视主义登录');
  await tab.setViewportSize(mobile);
  await rendered(tab,'vision',false);
  await captureEvidence(tab.locator('body'),'手机远视主义登录');
  await field(tab,'用户名').fill('手机访客');
  for(const key of ['structure','classic','future']) {
    await choose(tab,key);
    assert.equal(await field(tab,'用户名').inputValue(),'手机访客');
    await button(tab,'登录').waitFor();
  }
  await rendered(p,'future');
  await tab.close();
  assert.equal(await relations(9).getAttribute('aria-pressed'),'true');
  await dirty.waitFor();
  await p.setViewportSize(mobile);
  for(const key of ['vision','classic','future']){
    await choose(p,key);
    assert.equal(await relations(9).getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('.version-relations li').count(),9);
    assert.equal(await dirty.innerText(),'未保存');
  }
  const beforeSave=(await api(path,owner)).case;
  assert.equal(beforeSave.revision,draft.revision);
  assert.equal(beforeSave.annotations[owner.id].rels.length,10);
  let warning='';
  p.once('dialog',async dialog=>{warning=dialog.message();await dialog.dismiss();});
  await button(p,'返回案件列表').click();
  assert.match(warning,/未保存/);
  await relations(9).waitFor();
  await button(p,'保存标注草稿').click();
  await p.locator('.save-state').filter({hasText:'已保存'}).waitFor();
  const saved=(await api(path,owner)).case;
  assert.equal(saved.revision,draft.revision+1);
  assert.deepEqual(saved.annotations[owner.id].rels,beforeSave.annotations[owner.id].rels.slice(0,9));
  await p.setViewportSize(desktop);
  await button(p,'返回案件列表').click();
  await search.waitFor();
  await button(p,'账号信息').click();
  await button(p,'退出案件账号').click();
  await field(p,'用户名').fill('访客试填');
  await choose(p,'classic');
  assert.equal(await field(p,'用户名').inputValue(),'访客试填');
  await button(p,'先做独立练习').click();
  const understood=p.getByRole('checkbox',{name:/我已阅读并理解当前指南/});
  await understood.check();
  await choose(p,'structure');
  assert.ok(await understood.isChecked());
  assert.equal(await button(p,'人员与权限').count(),0);

  // Independent browser contexts start with the default and keep their own
  // changes, including partially completed review and teaching inputs.
  const t=await pageFor(teacher,'teaching/manage');
  await button(t,'任务分派与进度').waitFor();
  await rendered(t,'vision',false);
  await choose(t,'future');
  await button(t,'裁定中心').click();
  await t.locator('[data-open-case="'+review.id+'"]').click();
  await button(t,'采用版本 A').click();
  await field(t,'裁定理由').fill('核对原文和论证图。');
  await choose(t,'classic');
  assert.equal(await field(t,'裁定理由').inputValue(),'核对原文和论证图。');
  assert.equal(await button(t,'采用版本 A').getAttribute('aria-pressed'),'true');
  assert.equal((await api('/cases/'+review.id,teacher)).case.revision,review.revision);

  const s=await pageFor(student,'teaching/'+ids[0]);
  const original=field(s,'裁判理由原文');
  await original.waitFor();
  await rendered(s,'vision',false);
  assert.equal(await button(s,'人员与权限').count(),0);
  await original.evaluate((el,end)=>{el.focus();el.setSelectionRange(0,end);},spans[0].end);
  await button(s,'加入所选片段').click();
  await choose(s,'future');
  assert.equal(await s.locator('.marked-mirror mark').textContent(),example.text.slice(0,spans[0].end));
  assert.equal((await api(task,student)).attempt.revision,attempt.revision);
  await rendered(t,'classic');
  await rendered(p,'structure');
  console.log('PASS  四种界面实绘、偏好恢复、移动入口、访客与角色隔离、案件和作业草稿保护');
});

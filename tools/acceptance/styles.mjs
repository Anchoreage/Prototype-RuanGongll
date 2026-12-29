import {settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';
import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {button,captureEvidence,closeLogin,field,login,openLogin,promoteLead,promoteTeacher,runBrowserCheck,selectIdentity,assertStudioTheme} from './session.mjs';

const desktop={width:1586,height:992},mobile={width:390,height:844};

async function rendered(page) {
  await assertStudioTheme(page);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}

await runBrowserCheck(async({base,account,api,pageFor})=>{
  // An empty installation must work even if local storage is denied.
  const guest=await pageFor(null,'overview');
  await guest.setViewportSize(mobile);
  await guest.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Disabled','SecurityError');}});
  });
  await guest.reload();
  await button(guest.locator('.lt-hero'),'注册').waitFor();
  await rendered(guest);
  await button(guest.locator('.lt-hero'),'注册').click();
  const registration=guest.getByRole('form',{name:'注册账号'});
  await guest.waitForFunction(()=>{
    const field=document.querySelector('form[aria-label="注册账号"] input[name="username"]');
    const box=field?.getBoundingClientRect();
    return box && document.activeElement===field && field.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
  });
  await field(registration,'显示名称').fill('首位用户');
  await button(registration,'注册账号').waitFor();
  await captureEvidence(registration,'手机首次注册');
  await guest.close();

  const owner=await account('李思远'),teacher=await account('陈老师'),student=await account('林若文');
  await promoteLead(api,owner);
  await promoteTeacher(api,owner,teacher);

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

  async function studioPage(actor,hash){
    const p=await pageFor(actor,hash);
    await p.emulateMedia({reducedMotion:'reduce'});
    await assertStudioTheme(p);
    return p;
  }
  const p=await studioPage(owner,'overview');
  await p.setViewportSize(desktop);
  const dashboard=p.getByRole('heading',{name:'工作概览',exact:true});
  await dashboard.waitFor();
  await rendered(p);
  const cards=p.locator('.overview-numbers strong');
  assert.deepEqual(await cards.allTextContents(),['2','1','0','0']);
  await selectIdentity(p,'lead');
  await button(p,'创建案件').waitFor();
  const amounts=await cards.allTextContents();
  assert.deepEqual(amounts,['5','2','6','0']);
  assert.equal(await p.locator('.dashboard .button.primary').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(30, 58, 95)');
  await p.evaluate(()=>localStorage.setItem('argument-appearance-v1','future'));
  await p.reload();
  await dashboard.waitFor();
  await rendered(p);
  await captureEvidence(p.locator('body'),'统一工作台工作概览');
  await p.setViewportSize(mobile);
  await button(p,'切换导航').click();
  await p.getByRole('dialog').waitFor();
  await p.setViewportSize(desktop);
  await p.getByRole('dialog').waitFor({state:'hidden'});
  await p.setViewportSize(mobile);
  await button(p,'切换导航').click();
  await button(p.getByRole('dialog'),'案件工作台').click();
  await button(p,'我创建的').click();
  const search=field(p,'搜索案件名称');
  await search.fill('劳务');
  await rendered(p);
  assert.equal(await search.inputValue(),'劳务');
  await p.setViewportSize(desktop);
  await p.locator('[data-open-case="'+draft.id+'"]').click();
  const graph=practiceEditor(p);
  const links=graph.studio.locator('.aw-links button');
  await links.nth(9).click();
  await graph.choose('erase');
  await graph.node('r10').click();
  assert.equal(await links.count(),9);
  const dirty=p.locator('.save-state.dirty');
  await dirty.waitFor();
  await captureEvidence(p.locator('.case-focus'),'统一工作台标注');
  const path='/cases/'+draft.id;
  assert.equal(new URL(p.url()).hash,'#cases/'+draft.id);
  await p.setViewportSize(mobile);
  await rendered(p);
  const beforeSave=(await api(path,owner)).case;
  assert.equal(beforeSave.revision,draft.revision);
  assert.equal(beforeSave.annotations[owner.id].rels.length,10);
  let warning='';
  p.once('dialog',async dialog=>{warning=dialog.message();await dialog.dismiss();});
  await button(p,'案件选项').click();
  await button(p,'返回案件列表').click();
  assert.match(warning,/未保存/);
  assert.equal(await links.count(),9);
  assert.equal(await graph.studio.getAttribute('data-mode'),'graph');
  await button(p,'案件选项').click();
  await button(p,'保存标注草稿').click();
  await p.locator('.save-state').filter({hasText:'已保存'}).waitFor();
  const saved=(await api(path,owner)).case;
  assert.equal(saved.revision,draft.revision+1);
  assert.deepEqual(saved.annotations[owner.id].rels,beforeSave.annotations[owner.id].rels.slice(0,9));
  await p.setViewportSize(desktop);
  await button(p,'案件选项').click();
  await button(p,'返回案件列表').click();
  await search.waitFor();
  await button(p,owner.displayName).click();
  await button(p,'退出登录').click();
  const dialog=await openLogin(p);
  await field(dialog,'用户名').fill('访客试填');
  assert.equal(await field(dialog,'用户名').inputValue(),'访客试填');
  await closeLogin(p);
  assert.equal(await button(p,'游客').count(),0);
  assert.equal(await button(p,'用户与身份管理').count(),0);
  await login(p,student.username,student.password);
  await button(p,'自主练习').click();
  await p.getByRole('region',{name:'标注原文'}).waitFor();
  await button(p,'练习选项').click();
  await button(p,'查看指南').click();
  await p.getByRole('dialog',{name:/标注指南/}).waitFor();
  await button(p,'继续练习').click();
  assert.equal(await button(p,'用户与身份管理').count(),0);

  // Verify review and teaching state in separate sessions.
  const t=await studioPage(teacher,'teaching/manage');
  await button(t,'分派与进度').waitFor();
  await rendered(t);
  await selectIdentity(t,'researcher');
  await button(t,'案件工作台').click();
  await button(t,'我参与的').click();
  await t.locator('[data-open-case="'+review.id+'"]').click();
  await button(t,'采用版本 A').click();
  await field(t,'裁定理由').fill('核对原文和论证图。');
  assert.equal(await field(t,'裁定理由').inputValue(),'核对原文和论证图。');
  assert.equal(await button(t,'采用版本 A').getAttribute('aria-pressed'),'true');
  assert.equal((await api('/cases/'+review.id,teacher)).case.revision,review.revision);

  const s=await studioPage(student,'teaching/'+ids[0]);
  const original=s.getByRole('region',{name:'标注原文'});
  await original.waitFor();
  await s.locator('.login-welcome').waitFor({state:'hidden'});
  await settled(s);
  await rendered(s);
  assert.equal(await button(s,'用户与身份管理').count(),0);
  const {mode,marks,choose}=practiceEditor(s);
  for(const offset of [spans[0].start,spans[0].end-1])await s.mouse.click(...await glyph(original,offset));
  await mode('label').click();
  await choose('SF');
  await marks.first().click();
  assert.equal(await marks.first().getAttribute('data-label'),'SF');
  assert.equal(await original.locator('mark[data-number]').textContent(),example.text.slice(0,spans[0].end));
  assert.equal((await api(task,student)).attempt.revision,attempt.revision);
  await rendered(t);
  await rendered(p);
  console.log('PASS  统一工作台、历史偏好兼容、移动入口、访客与角色隔离、案件和作业草稿保护');
});

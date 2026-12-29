import assert from 'node:assert/strict';
import {glyph,practiceEditor} from './support/practice.mjs';
import {button,captureEvidence,field,login,promoteTeacher,runBrowserCheck} from './session.mjs';

const example={
  title:'导航练习',text:'已履行。应结清。',source:'验收用合成案例',type:'普通裁判文书',
  props:[{id:'a',start:0,end:4,label:'SF'},{id:'b',start:4,end:8,label:'SM'}],
  rels:[{id:'r',type:'S',sources:['a'],target:'b'}]
};

await runBrowserCheck(async ({api,account,pageFor,base})=>{
  const teacher=await account('导航教师'),student=await account('导航学生'),other=await account('其他学生');
  await promoteTeacher(api,teacher);
  const {candidates:[first]}=await api('/teaching/import',teacher,{records:[example]});
  const path='/teaching/candidates/'+first.id;
  let revision=first.revision;
  const ids=[];
  for(let i=1;i<=18;i++){
    const saved=await api(path+'/save',teacher,{revision,instructions:'练习要求第'+i+'版'});
    const result=await api(path+'/publish',teacher,{revision:saved.candidate.revision,confirmed:true});
    ids.push(result.standard.id);
    revision=result.candidate.revision;
  }
  await api('/teaching/assign',teacher,{standardIds:ids,userIds:[student.id]});

  async function checkDirectory(actor,isTeacher){
    const route=isTeacher?'teaching':'teaching/pending';
    const p=await pageFor(actor,route);
    await p.setViewportSize(isTeacher?{width:1280,height:660}:{width:390,height:844});
    await p.locator('main:not([inert]) .teach-controls').waitFor();
    const search=field(p,'搜索教学任务');
    const assigned=p.getByRole('button',{name:/^待领取 /});
    if(!isTeacher)await assigned.click();
    await search.fill('导航');
    const first=button(p,'查看任务').first();
    const initialId=await first.getAttribute('data-open-task');
    await first.click();
    await p.waitForURL(base+'/#teaching/'+initialId);
    async function checkInstructions(id){
      await button(p,'任务要求与指南').click();
      const guide=p.getByRole('dialog',{name:'任务要求与指南'});
      await guide.getByText('练习要求第'+(ids.indexOf(id)+1)+'版',{exact:true}).waitFor();
      await button(guide,'关闭详情').click();
    }
    await checkInstructions(initialId);
    await p.goBack();
    await button(p,'下一页').click();
    const pager=p.locator('.teach-pager').getByText('第 2 / 2 页');
    await pager.waitFor();
    const open=button(p,'查看任务').last();
    await open.scrollIntoViewIfNeeded();
    const task=await open.getAttribute('data-open-task');
    assert.notEqual(task,initialId);
    const scroll=()=>p.locator('main').evaluate(el=>el.scrollTop);
    const previous=await scroll();
    assert.ok(previous>0,'应滚动到列表下部再进入详情');
    const url=base+'/#teaching/'+task;
    async function checkReturn(){
      await p.waitForURL(base+'/#'+route);
      await pager.waitFor();
      assert.equal(await search.inputValue(),'导航');
      if(!isTeacher)assert.equal(await assigned.getAttribute('aria-pressed'),'true');
      assert.equal(await p.evaluate(()=>document.activeElement.dataset.openTask),task,'返回焦点应定位原版本');
      assert.ok(Math.abs(await scroll()-previous)<=2,'列表应恢复滚动位置');
    }
    assert.equal(await search.inputValue(),'导航');
    await open.click();
    await p.waitForURL(url);
    await checkInstructions(task);
    await p.reload();
    await checkInstructions(task);
    await p.goBack();
    await checkReturn();
    await p.goForward();
    await checkInstructions(task);
    await button(p,isTeacher?'返回教学管理':'返回我的作业').click();
    await checkReturn();
    await captureEvidence(p.locator('main'),isTeacher?'教师返回同名任务':'学生返回同名任务');
    return {p,task,url,open};
  }
  await checkDirectory(teacher,true);
  const {p,task,url,open}=await checkDirectory(student,false);
  await open.click();
  await button(p,'领取作业').click();
  const {studio,prose:text,marks}=practiceEditor(p);
  async function cut(){
    await text.waitFor();
    for(const i of [0,2])await p.mouse.click(...await glyph(text,i));
    assert.equal(await marks.first().innerText(),example.text.slice(0,4));
  }
  await cut();
  let discard=false;
  const dialogs=[];
  p.on('dialog',async d=>{
    dialogs.push(d.message());
    if(discard)await d.accept();
    else await d.dismiss();
  });
  await Promise.all([p.waitForEvent('dialog'),p.goBack()]);
  await p.waitForURL(url);
  await text.waitFor();
  assert.equal(dialogs.length,1,'取消浏览器后退只确认一次');
  discard=true;
  await button(studio,'作业选项').click();
  await button(p,'返回我的作业').click();
  await field(p,'搜索教学任务').waitFor();
  assert.equal(dialogs.length,2,'确认页面返回只询问一次');
  assert.equal((await api('/standards/'+task,student)).attempt.props.length,0);

  await p.goto(base+'/#overview');
  await button(p,'进入任务').first().click();
  await text.waitFor();
  assert.equal(p.url(),url,'概览应直接打开刚领取的草稿');
  const gate=Promise.withResolvers();
  await p.route('**/attempt',async route=>{
    await gate.promise;
    await route.continue();
  });
  await Promise.all([p.waitForRequest('**/attempt'),cut()]);
  try{
    await p.goBack();
    await p.waitForURL(url);
    assert.equal(dialogs.length,2,'保存中的后退应直接拦截，不能让用户丢弃正在写入的修改');
    await p.getByText('正在保存当前作业，保存完成后可离开。',{exact:true}).waitFor();
  }finally{gate.resolve();}
  await p.locator('.attempt-status').filter({hasText:/^已保存$/}).waitFor();
  await p.goBack();
  await button(p,'进入任务').first().waitFor();

  const ownTask=ids.find(id=>id!==task);
  await api('/teaching/assign',teacher,{standardIds:[ownTask],userIds:[other.id]});
  await p.setViewportSize({width:1280,height:800});
  await button(p,student.displayName).click();
  await button(p,'退出登录').click();
  await login(p,other.username,other.password);
  await button(p,'进入任务').waitFor();
  await p.goBack();
  await p.waitForURL(base+'/#teaching/pending');
  const search=field(p,'搜索教学任务');
  await search.waitFor();
  assert.equal(await search.inputValue(),'','不能读取上一个账号的搜索和翻页记录');
  assert.equal(await button(p,'查看任务').getAttribute('data-open-task'),ownTask);
  assert.equal(await p.getByRole('button',{name:/^待办 /}).getAttribute('aria-pressed'),'true');

  const denied=await pageFor(other,'teaching/'+task);
  await denied.getByText('教学标准不存在',{exact:true}).waitFor();
  assert.equal(await denied.getByText(example.title,{exact:true}).count(),0);
  await button(denied,'返回我的作业').click();
  await denied.waitForURL(base+'/#teaching');
  console.log('PASS  学生教师同名多版直达与刷新，恢复原页、筛选、焦点和滚动，拦截未确认返回和越权访问');
});

import {assignLabel} from './support/labels.mjs';
import assert from 'node:assert/strict';
import {captureEvidence,runBrowserCheck,finalizeExample,button,field,promoteTeacher,promoteLead} from './session.mjs';

const example={
  title:'临时文本练习',text:'甲。甲。乙。',metadata:{},
  props:['a','b','c'].map((id,i)=>({id,start:i*2,end:i*2+2,label:i===2?'SM':'SF'})),
  rels:[{id:'s',type:'S',sources:['a'],target:'c'}]
};

await runBrowserCheck(async ({api,account,pageFor})=>{
  const teacher=await account('授课人'), student=await account('练习者'), other=await account('其他学生');
  await promoteTeacher(api,teacher);
  await promoteLead(api,teacher);
  const annotators=[await account('甲'),await account('乙')];
  const c=await finalizeExample({api,teacher,annotators,example});
  const {standard}=await api('/cases/'+c.id+'/publish-standard',teacher,{revision:c.revision,access:'open',confirmed:true});
  const task='/standards/'+standard.id;
  const current=async ()=>(await api(task,student)).attempt;
  const p=await pageFor(student,'teaching');
  const click=name=>button(p,name).click();
  const original=field(p,'裁判理由原文');
  const add=async start=>{
    await original.evaluate((el,i)=>{el.focus();el.setSelectionRange(i,i+2);},start);
    await click('加入所选片段');
  };
  const edit=async text=>{
    await click('编辑临时文本');
    await field(p,'临时文本').fill('');
    await field(p,'临时文本').fill(text);
  };
  await click('查看任务');await click('领取作业');
  await add(0);
  const copy='注。'+example.text;
  await edit(copy);
  await click('应用修改并保存');
  await original.waitFor();
  assert.equal(await original.inputValue(),copy);
  await p.reload();await click('继续作业');
  assert.equal(await original.inputValue(),copy);
  assert.equal((await current()).props[0].start,2);
  assert.equal((await api(task,other)).attempt,null);
  assert.equal((await api(task,teacher)).standard.text,example.text);
  // Fill the old coordinates again. The shifted span must retain its own ID.
  for (const start of [0,4,6]) await add(start);
  await click('完成切割，开始标注');
  for (const [i,label] of ['SF','SF','SF','SM'].entries()) await assignLabel(p,i+1,label);
  await button(p,'进入关系构建').click();
  await p.getByText('表单建关系',{exact:true}).click();
  await field(p,'起点').selectOption({index:2});await field(p,'终点').selectOption({label:'p4 · SM'});
  await click('加入关系');
  // Both links refer to p2. Only r2 refers to the newly inserted prefix.
  await field(p,'起点').selectOption({index:2});await field(p,'终点').selectOption({label:'p1 · SF'});
  await click('加入关系');await click('返回修改切割');
  const second=p.locator('.case-spans li').nth(1);
  await second.waitFor();
  const prior=await current();
  await p.setViewportSize({width:390,height:844});
  const inspect=second.getByRole('button',{name:'保存并查看 r2'});
  await p.route('**'+task+'/attempt',route=>route.fulfill({status:503,json:{error:'暂时无法保存'}}),{times:1});
  await inspect.click();
  await p.getByText('暂时无法保存',{exact:true}).waitFor();
  assert.equal((await current()).revision,prior.revision);
  assert.ok(await second.isVisible());
  await inspect.click();
  assert.equal(await p.locator('.version-relations [aria-current] b').innerText(),'r2');
  await click('返回修改切割');
  await p.locator('.case-spans li[aria-current]').waitFor();
  assert.equal(await second.getAttribute('aria-current'),'true');
  for(const direction of ['左','右']){
    await click('调整片段 2 的边界');
    await click('终点'+direction+'移一字');
    if(direction==='左')await captureEvidence(p.locator('dialog.cut-boundary'),'作业改界保留引用');
    await click('确认调整');
    const saving=p.waitForResponse(res=>res.url().endsWith(task+'/attempt') && res.ok());
    await click('保存作业草稿');await saving;
    const after=await current();
    assert.deepEqual(after.props[1],{...prior.props[1],end:direction==='左'?3:4});
    assert.deepEqual(after.rels,prior.rels);
  }
  await p.setViewportSize({width:1280,height:800});
  await click('恢复题面原文');
  assert.ok(await button(p,'确认恢复并保存').isDisabled());
  await p.getByRole('checkbox',{name:'确认移除受影响的标注'}).check();
  await click('确认恢复并保存');
  assert.equal(await original.inputValue(),example.text);
  const restored=await current();
  assert.equal(restored.text,undefined);
  assert.deepEqual(restored.props.map(p=>p.start),[0,2,4]);
  assert.equal(restored.rels.length,1);
  await edit('甲。甲。丙。');
  assert.ok(await button(p,'应用修改并保存').isDisabled());
  await click('取消编辑');
  assert.equal(await original.inputValue(),example.text);
  await edit('甲。甲。丙。');
  await p.getByRole('checkbox',{name:'确认移除受影响的标注'}).check();
  await click('应用修改并保存');
  await add(4);await click('完成切割，开始标注');
  await assignLabel(p,3,'SM');
  await click('进入关系构建');
  await click('复核并提交');
  await click('提交作业并查看反馈');
  await p.getByText(/无法按原文比对的片段有 p3/).waitFor();
  const submitted=await current();
  assert.equal(submitted.feedback.summary.elements.labelCorrect,2);
  assert.equal(submitted.rels.length,0);
  assert.equal(submitted.feedback.elements.at(-1).actual.text,'丙。');
  await captureEvidence(p.getByRole('heading',{name:'我的临时文本'}).locator('..'),'临时文本反馈');
  console.log('PASS  临时文本编辑、草稿隔离、恢复与确认、改写差异反馈');
});

import assert from 'node:assert/strict';
import {captureEvidence,runBrowserCheck,finalizeExample,button,field,promoteTeacher,promoteLead} from './session.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';
import {checkLayout} from './support/layout.mjs';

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
  const p=await pageFor(student,'teaching/open',{mobile:true});
  const {studio,mode,prose,marks,choose,node,row}=practiceEditor(p);
  const click=name=>button(p,name).click();
  const option=async name=>{
    await button(studio,'作业选项').click();
    await button(studio,name).click();
  };
  const save=async()=>{
    await option('保存作业草稿');
    await p.locator('.attempt-status').filter({hasText:'作业草稿已保存'}).waitFor();
    return current();
  };
  const add=async start=>{
    await p.mouse.click(...await glyph(prose,start));
    await p.mouse.click(...await glyph(prose,start+1));
  };
  const edit=async text=>{
    await option('编辑临时文本');
    await field(p,'临时文本').fill('');
    await field(p,'临时文本').fill(text);
  };
  await click('查看任务');await click('领取作业');
  await mode('cut').click();await choose('cut');
  await add(0);
  const originalId=await marks.first().getAttribute('data-proposition-id');
  const copy='注。'+example.text;
  await edit(copy);
  await click('应用修改并保存');
  assert.equal(await prose.textContent(),copy);
  await p.reload();
  assert.equal(await prose.textContent(),copy);
  const shifted=await current();
  assert.equal(shifted.props[0].start,2);
  assert.equal(shifted.props[0].id,originalId);
  assert.equal((await api(task,other)).attempt,null);
  assert.equal((await api(task,teacher)).standard.text,example.text);
  // Fill the old coordinates again. The shifted span must retain its own ID.
  await mode('cut').click();await choose('cut');
  for (const start of [0,4,6]) await add(start);
  assert.deepEqual(await marks.allTextContents(),['注。','甲。','甲。','乙。']);
  await mode('label').click();await choose('SF');
  for(let i=0;i<3;i++)await marks.nth(i).click();
  await choose('SM');await marks.nth(3).click();
  await mode('graph').click();await choose('S');
  // Both links refer to p2. Only r2 refers to the newly inserted prefix.
  for(const end of ['p4','p1']){
    await node('p2').click();await node(end).click();
  }
  const prior=await save();
  assert.equal(prior.props[1].id,originalId);
  assert.deepEqual(prior.rels.map(r=>[...r.sources,r.target]),
    [[originalId,prior.props[3].id],[originalId,prior.props[0].id]]);
  await p.setViewportSize({width:390,height:844});
  await click('完整工具板');
  const inspect=studio.locator('.aw-links [data-number="r2"]');
  await inspect.click();
  assert.equal(await inspect.getAttribute('aria-current'),'true');
  await studio.getByRole('button',{name:'起点 p2 甲。'}).click();
  assert.equal(await node('p2').getAttribute('aria-current'),'true');
  await mode('cut').click();
  await click('浏览命题');await row(2).click();
  const second=marks.nth(1);
  assert.equal(await second.getAttribute('aria-current'),'true');
  await checkLayout(p,'手机临时文本作业');
  for(const [key,end] of [['ArrowLeft',3],['ArrowRight',4]]){
    await choose('adjust');
    await second.locator('[data-edge=end]').click();
    if(end===3)await p.route('**'+task+'/attempt',route=>route.fulfill({status:503,json:{error:'暂时无法保存'}}),{times:1});
    await p.keyboard.press(key);
    if(end===3){
      await option('保存作业草稿');
      await p.getByText('暂时无法保存',{exact:true}).waitFor();
      assert.equal((await current()).revision,prior.revision);
      assert.equal(await second.textContent(),'甲','保存失败后仍保留本地改界');
      await captureEvidence(studio,'作业改界保留引用');
    }
    const after=await save();
    assert.deepEqual(after.props[1],{...prior.props[1],end});
    assert.deepEqual(after.rels,prior.rels);
  }
  await p.setViewportSize({width:1280,height:800});
  await option('恢复题面原文');
  assert.ok(await button(p,'确认恢复并保存').isDisabled());
  await p.getByText(/修改涉及 1 个已切割片段和 1 条关联关系/).waitFor();
  await p.getByRole('checkbox',{name:'确认移除受影响的标注'}).check();
  await click('确认恢复并保存');
  assert.equal(await prose.textContent(),example.text);
  const restored=await current();
  assert.equal(restored.text,undefined);
  assert.equal(restored.textRuns,undefined);
  assert.deepEqual(restored.props.map(p=>p.start),[0,2,4]);
  assert.deepEqual(restored.rels,[prior.rels[0]]);
  await edit('甲。甲。丙。');
  assert.ok(await button(p,'应用修改并保存').isDisabled());
  await click('取消编辑');
  assert.equal(await prose.textContent(),example.text);
  assert.deepEqual(await current(),restored);
  await edit('甲。甲。丙。');
  await p.getByRole('checkbox',{name:'确认移除受影响的标注'}).check();
  await click('应用修改并保存');
  await mode('cut').click();await choose('cut');await add(4);
  await mode('label').click();await choose('SM');await marks.nth(2).click();
  await click('复核并提交');
  await click('提交作业并查看反馈');
  await p.getByText(/无法按原文比对的片段有 p3/).waitFor();
  const submitted=await current();
  assert.equal(submitted.status,'submitted');
  assert.equal(submitted.feedback.summary.elements.labelCorrect,2);
  assert.equal(submitted.rels.length,0);
  assert.equal(submitted.feedback.elements.at(-1).actual.text,'丙。');
  await captureEvidence(p.getByRole('heading',{name:'我的临时文本'}).locator('..'),'临时文本反馈');
  console.log('PASS  临时文本编辑、草稿隔离、恢复与确认、改写差异反馈');
});

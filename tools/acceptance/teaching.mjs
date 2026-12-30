import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {captureEvidence,runBrowserCheck,finalizeExample,button,field,promoteTeacher,promoteLead} from './session.mjs';
import {checkLayout,controls,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

const openExample={
  title:'公开练习 · 履行与结算',text:'已履行。应结清。',
  props:[{id:'a',start:0,end:4,label:'SF'},{id:'b',start:4,end:8,label:'SM'}],
  rels:[{id:'r',type:'S',sources:['a'],target:'b'}]
};

// Hold a real autosave until the next edit or graph selection has happened.
async function duringAutosave(p,edit,interact){
  const delayed=Promise.withResolvers();
  await p.route('**/attempt',async route=>{await delayed.promise;await route.continue();},{times:1});
  try{
    await Promise.all([p.waitForRequest('**/attempt'),edit()]);
    await interact();
  }finally{delayed.resolve();}
  await p.locator('.attempt-status').filter({hasText:/^已保存$/}).waitFor();
}

await runBrowserCheck(async ({api,account,pageFor})=>{
  const teacher=await account('验收教师'), student=await account('独立学生');
  await promoteTeacher(api,teacher);
  await promoteLead(api,teacher);
  const annotators=[await account('甲'),await account('乙')];
  const empty=await pageFor(student,'teaching');
  await empty.getByRole('link',{name:'去自主练习'}).click();
  await empty.waitForURL(/#work$/);
  await empty.close();
  const instructions='请核对切割边界，并标出支持关系。';
  async function publish(material,open=false){
    const finalized=await finalizeExample({api,teacher,annotators,example:material});
    const t=await pageFor(teacher,'publications/'+finalized.id);
    await t.locator('.login-welcome').waitFor({state:'hidden'});
    assert.ok(await button(t,'确认发布教学标准').isDisabled());
    assert.ok(await t.getByRole('radio',{name:'仅限指定学生'}).isChecked());
    if(open)await t.getByRole('radio',{name:'允许站内学生自行领取'}).check();
    await field(t,'作业说明').fill(instructions);
    assert.equal(await field(t,'作业说明').inputValue(),instructions);
    await t.getByRole('checkbox',{name:/已核对定稿/}).check();
    await button(t,'确认发布教学标准').click();
    await t.getByText(/已发布《/).waitFor();
    return t;
  }
  const t=await publish(example);
  await t.getByRole('link',{name:'分派此版本'}).click();
  await t.getByText('已选《'+example.title+'》版本 1',{exact:true}).waitFor();
  assert.equal(await t.getByRole('checkbox',{checked:true}).count(),1);
  assert.equal(await t.getByRole('checkbox',{name:'甲（甲）'}).count(),0);
  await t.getByRole('checkbox',{name:'独立学生（独立学生）'}).check();
  await button(t,'确认批量分派').click();
  await t.getByText(/新增 1 项分派/).waitFor();
  const publisher=await publish(openExample,true);
  await publisher.close();
  const p=await pageFor(student,'teaching',{mobile:true});
  const {studio,prose,marks,mode,choose,node,row}=practiceEditor(p);
  const savedStatus=p.locator('.attempt-status').filter({hasText:'作业草稿已保存'});
  const option=async name=>{
    await button(studio,'作业选项').click();
    await button(studio,name).click();
  };
  const submit=async()=>{
    await button(studio,'复核并提交').click();
    const review=p.getByRole('dialog',{name:'提交复核'});
    await button(review,'提交作业并查看反馈').click();
    await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
    assert.equal(await studio.count(),0,'已提交作业不可再次编辑');
  };
  async function claim(group,material){
    const table=p.getByRole('table',{name:group});
    await table.getByText(material.title,{exact:true}).waitFor();
    const task=button(table,'查看任务');
    const id=await task.getAttribute('data-open-task');
    await task.click();
    await button(p,'领取作业').click();
    await prose.waitFor();
    assert.equal(await prose.textContent(),material.text);
    assert.equal(await marks.count(),0,'领取后从空白答卷开始');
    assert.equal(await p.getByRole('heading',{name:'逐项反馈'}).count(),0);
    assert.equal(await mode('cut').getAttribute('aria-pressed'),'true');
    assert.equal((await controls(studio.locator('.aw-modes button'))).length,3);
    assert.equal(await button(studio,'提交并对照').count(),0);
    const path='/standards/'+id;
    const {standard,standardAnswer}=await api(path,student);
    assert.equal(standard.access,group==='个人作业'?'assigned':'open');
    assert.equal(standard.assigned,group==='个人作业');
    assert.equal(standardAnswer,undefined,'作答前不得泄露标准标注');
    return path;
  }
  const assignedPath=await claim('个人作业',example);
  await checkLayout(p,'指定作业工作区');
  for(const panel of ['.aw-nav','.aw-center','.aw-tool-panel']){
    assert.ok(await studio.locator(panel).isVisible(),panel+' 应在桌面工作区可见');
  }
  await option('任务要求与指南');
  const guide=p.getByRole('dialog',{name:'任务要求与指南'});
  await guide.getByText(instructions,{exact:true}).waitFor();
  await p.keyboard.press('Escape');
  await guide.waitFor({state:'hidden'});
  await option('编辑临时文本');
  assert.equal(await field(p,'临时文本').inputValue(),example.text);
  await button(p,'取消编辑').click();
  const [first,second,third]=example.props;
  const cuts=[{...first,start:first.start+1},second,third];
  await choose('cut');
  for(const {start,end} of cuts){
    await p.mouse.click(...await glyph(prose,start));
    await p.mouse.click(...await glyph(prose,end-1));
  }
  assert.deepEqual(await marks.allTextContents(),cuts.map(({start,end})=>example.text.slice(start,end)));
  await option('保存作业草稿');
  await savedStatus.waitFor();
  await mode('label').click();
  const undo=button(studio,'撤销'),redo=button(studio,'重做');
  const labels=()=>marks.evaluateAll(nodes=>nodes.map(n=>n.dataset.label));
  await duringAutosave(p,async()=>{
    await choose('GM-L');
    await marks.first().click();
    await marks.last().click();
  },async()=>{
    await choose('SM');await marks.nth(1).click();
    await undo.click();
    assert.deepEqual(await labels(),['GM-L','','GM-L']);
    await redo.click();
  });
  const {attempt:draft}=await api(assignedPath,student);
  assert.deepEqual(draft.props.map(prop=>prop.label),['GM-L','SM','GM-L'],'慢请求期间应保留最新草稿');
  await undo.click();await undo.click();
  assert.deepEqual(await labels(),['GM-L','',''],'同一工具连续标注的片段可逐次撤销');
  await redo.click();await redo.click();
  await captureEvidence(studio,'指定作业要素标注');
  const source=node('p2'),other=node('p3');
  await duringAutosave(p,async()=>{
    await choose('SF');await marks.nth(1).click();
  },async()=>{
    await mode('graph').click();await choose('S');
    await source.click();
  });
  assert.equal(await source.getAttribute('aria-pressed'),'true','自动保存不能取消连线起点');
  await other.click();
  assert.equal(await node('r1').getAttribute('aria-description'),'S(p2, p3)');
  await undo.click();
  assert.equal(await node('r1').count(),0);
  await redo.click();await node('r1').waitFor();
  await choose('select');
  await settled(p);
  const start=await source.boundingBox(),fixed=await other.boundingBox();
  const x=start.x+start.width/2,y=start.y+start.height/2;
  await p.keyboard.down('Alt');
  await p.mouse.move(x,y);await p.mouse.down();
  await p.mouse.move(x,y+58,{steps:8});await p.mouse.up();
  await p.keyboard.up('Alt');
  const moved=await source.boundingBox(),position=await source.getAttribute('transform');
  assert.ok(Math.abs(moved.y-start.y-58)<2,'拖拽应跟随指针');
  assert.ok(Math.abs((await other.boundingBox()).y-fixed.y)<2,'拖动时其他节点不应跳动');
  const saved=p.waitForResponse(r=>r.url().endsWith('/attempt') && r.ok());
  await p.keyboard.press('Control+s');await saved;
  await savedStatus.waitFor();
  assert.ok(Math.abs((await source.boundingBox()).y-moved.y)<2,'保存草稿不应推移画布');
  await p.reload();await node('r1').waitFor();
  assert.equal(await source.getAttribute('transform'),position,'返回作业应恢复节点布局');
  assert.equal(await row(2).locator('strong').innerText(),'SF');
  await mode('label').click();
  await choose('IS');await marks.nth(1).click();
  assert.equal(await marks.nth(1).getAttribute('data-label'),'SF','不能将被引用的命题改成非命题');
  await button(studio,'查看关系').click();
  assert.equal(await studio.locator('.aw-links [aria-current]').getAttribute('title'),'S(p2, p3)');
  await captureEvidence(studio,'指定作业关系构建');
  await submit();
  assert.equal(await p.locator('.teaching-space h1').count(),1);
  const {attempt}=await api(assignedPath,student);
  assert.equal(attempt.status,'submitted');
  assert.equal(attempt.feedback.summary.elements.expected,13);
  assert.equal(attempt.feedback.summary.elements.actual,3);
  assert.equal(attempt.feedback.summary.elements.boundaryCorrect,2);
  assert.equal(attempt.feedback.summary.elements.labelCorrect,1);
  assert.equal(attempt.feedback.summary.relations.expected,10);
  assert.equal(attempt.feedback.summary.relations.extra,1);
  assert.equal(await p.getByRole('button',{name:'提交作业并查看反馈'}).count(),0);
  const items=p.locator('.teach-comparison').first();
  await items.getByText('第 1–10 项 · 共 13 项').waitFor();
  assert.equal(await items.locator('tbody tr').count(),10);
  await button(items,'下一页').click();
  await items.getByText('第 11–13 项 · 共 13 项').waitFor();
  assert.equal(await items.locator('tbody tr').count(),3);
  await button(items,'上一页').click();
  const search=await field(p,'搜索反馈').boundingBox();
  const filter=await field(p,'核对结果').boundingBox();
  assert.ok(Math.abs(search.y-filter.y)<4,'反馈搜索与筛选应同行');
  await captureEvidence(p.getByRole('heading',{name:'逐项反馈'}).locator('..'),'逐项反馈');
  await p.setViewportSize({width:390,height:844});
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.setViewportSize({width:1280,height:720});
  await p.evaluate(()=>{location.hash='feedback';});
  await button(p,'查看教学作业反馈').click();
  await p.waitForURL('**/#teaching/submitted');
  await button(p,'查看作业反馈').click();
  await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
  console.log('PASS  指定分派、逐字切割、慢保存、撤销重做、关系布局恢复、提交锁定与三维反馈');

  await button(p,'返回我的作业').click();
  await p.getByRole('button',{name:/^公开练习 /}).click();
  await p.setViewportSize({width:390,height:844});
  const openPath=await claim('公开练习',openExample);
  await checkLayout(p,'公开练习手机工作区');
  await choose('cut');
  for(const {start,end} of openExample.props){
    await p.touchscreen.tap(...await glyph(prose,start));
    await p.touchscreen.tap(...await glyph(prose,end-1));
  }
  await mode('label').tap();
  for(const [i,prop] of openExample.props.entries()){
    await choose(prop.label);await marks.nth(i).tap();
  }
  await mode('graph').tap();await choose('S');
  await node('p1').tap();await node('p2').tap();
  assert.equal(await node('r1').getAttribute('aria-description'),'S(p1, p2)');
  await checkLayout(p,'公开练习手机连线');
  await captureEvidence(studio,'公开练习手机连线');
  await option('保存作业草稿');
  await savedStatus.waitFor();
  await option('返回我的作业');
  await p.getByRole('button',{name:/^作答中 /}).click();
  await button(p,'继续作业').click();
  await node('r1').waitFor();
  await submit();
  const {attempt:openAttempt}=await api(openPath,student);
  assert.equal(openAttempt.status,'submitted');
  assert.equal(openAttempt.feedback.summary.elements.labelCorrect,2);
  assert.equal(openAttempt.feedback.summary.relations.correct,1);
  assert.deepEqual((await api(assignedPath,student)).attempt,attempt,'个人作业与公开练习必须独立保存');
  console.log('PASS  公开领取、触屏切割标注和连线、返回续做、正确反馈与两份答卷隔离');
});

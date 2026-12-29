import assert from 'node:assert/strict';
import {button,captureEvidence,field,promoteTeacher,runBrowserCheck} from './session.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';
import {checkLayout} from './support/layout.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const teacher=await account('试做教师');
  await promoteTeacher(api,teacher);
  const props=[{id:'x',label:'SF',start:0,end:6},{id:'y',label:'SM',start:6,end:12}];
  const rels=[{id:'r',type:'S',sources:['x'],target:'y'}];
  const record={title:'试做样例',type:'普通裁判文书',text:'原告已付款。被告应交货。',source:'虚构课堂练习',props,rels};
  const {candidates:[candidate]}=await api('/teaching/import',teacher,{records:[record]});
  const path='/teaching/candidates/'+candidate.id;
  const saved=await api(path,teacher);
  const before=await api('/teaching/progress',teacher);
  const p=await pageFor(teacher,'teaching/manage');
  const click=label=>button(p,label).click();
  const {studio,prose,marks,mode,choose,node}=practiceEditor(p);
  const option=async name=>{
    await button(studio,'试做选项').click();
    await button(studio,name).click();
  };
  const candidateOption=async name=>{
    await click('核校选项');
    await click(name);
  };
  async function backToDraft(){
    await candidateOption('题面与教学解析');
    assert.equal(await field(p,'候选标题').inputValue(),'试做中的校正');
    await click('关闭详情');
    assert.equal(await mode('graph').getAttribute('aria-pressed'),'true');
    await node('r1').waitFor();
    assert.ok(await button(studio,'保存校正').isEnabled());
  }
  await click('核校候选');
  await mode('graph').click();
  await choose('S');await node('p2').click();
  assert.ok(await button(studio,'确认发布').isDisabled(),'未完成的候选关系阻止发布');
  await click('核校选项');
  assert.ok(await button(studio,'以学生视角试做').isDisabled(),'未完成的候选关系阻止试做');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  await candidateOption('题面与教学解析');
  await field(p,'候选标题').fill('试做中的校正');
  await p.locator('summary').filter({hasText:'命题角色'}).click();
  await p.getByRole('table',{name:'命题角色推导依据'}).waitFor();
  await click('关闭详情');
  const writes=[];
  p.on('request',r=>{if(r.method()!=='GET' && r.url().includes('/api/'))writes.push(r.url());});
  await choose('select');await node('p2').click();
  await candidateOption('演示此图');
  const lecture=p.locator('dialog.lesson');
  await button(lecture,'图节点 r1').waitFor();
  assert.equal(await button(lecture,'图节点 p2').getAttribute('aria-current'),'true');
  assert.equal(await lecture.locator('[data-graph-node]').count(),3);
  await button(lecture,'退出讲解').click();
  await lecture.waitFor({state:'detached'});
  await backToDraft();
  await candidateOption('以学生视角试做');
  await studio.getByRole('heading',{name:'试做中的校正'}).waitFor();
  assert.equal(await prose.textContent(),record.text);
  assert.equal(await marks.count(),0,'教师标准不能预填入试做');
  await checkLayout(p,'候选试做');
  await option('编辑临时文本');
  await field(p,'临时文本').fill('注。'+record.text);
  await click('应用修改并保存');
  assert.equal(await prose.textContent(),'注。'+record.text);
  await option('退出试做');
  await backToDraft();
  await candidateOption('以学生视角试做');
  assert.equal(await prose.textContent(),record.text,'退出后应丢弃试做副本');
  await mode('cut').click();await choose('cut');
  for(const {start,end} of props){
    await p.mouse.click(...await glyph(prose,start));
    await p.mouse.click(...await glyph(prose,end-1));
  }
  await mode('label').click();
  for(const [i,{label}] of props.entries()){
    await choose(label);await marks.nth(i).click();
  }
  await mode('graph').click();await choose('S');
  await node('p1').click();await node('p2').click();
  await node('r1').waitFor();
  await option('暂存试做');
  await p.locator('.attempt-status').filter({hasText:'本次试做已暂存'}).waitFor();
  await captureEvidence(p,'试做连线');
  await click('复核并提交');
  await click('模拟提交并查看反馈');
  await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
  assert.deepEqual((await p.locator('.teach-summary strong').allTextContents()).map(t=>t.replace(/\s/g,'')),
    ['2/2个','2/2个','1/1条']);
  await captureEvidence(p,'试做反馈');
  await click('退出试做');
  await backToDraft();
  assert.deepEqual(writes,[]);
  assert.deepEqual(await api(path,teacher),saved);
  assert.deepEqual(await api('/teaching/progress',teacher),before);
  assert.equal((await api('/standards',teacher)).standards.length,0);
  console.log('PASS  教师试做生成本地反馈，校正稿、发布版本和分派统计保持原样');
});

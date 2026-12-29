import assert from 'node:assert/strict';
import {button,promoteTeacher,runBrowserCheck,assertStudioTheme} from './session.mjs';
import {checkLayout,screenshot,settled} from './support/layout.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';

await runBrowserCheck(async({account,pageFor,api})=>{
  const teacher=await account('点选教师'),student=await account('点选学生');
  await promoteTeacher(api,teacher);
  const record={title:'点选课堂练习',type:'合同',source:'测试样例',text:sample.text,props:sample.props,rels:sample.rels};
  const {candidates:[c]}=await api('/teaching/import',teacher,{records:[record]});
  const {standard:s}=await api('/teaching/candidates/'+c.id+'/publish',teacher,{revision:c.revision,access:'open',confirmed:true});
  const task='/standards/'+s.id;
  await api(task+'/claim',student,{});
  const p=await pageFor(student,'teaching/'+s.id);
  const {studio,mode,prose,marks,choose,row}=practiceEditor(p);
  const spans=sample.props.slice(0,3);
  const expected=spans.map(({start,end})=>sample.text.slice(start,end));
  const cut=async({start,end})=>{
    await p.mouse.click(...await glyph(prose,start));
    await p.mouse.click(...await glyph(prose,end-2)); // Include the stop automatically.
  };
  await prose.waitFor();await settled(p);
  await choose('cut');await cut(spans[0]);
  await mode('label').click();await choose('SF');
  await row(1).click();await marks.first().click();
  await mode('cut').click();await cut(spans[1]);
  assert.deepEqual(await marks.allTextContents(),expected.slice(0,2));
  assert.equal(await row(1).locator('strong').innerText(),'SF','续切保留原有命题的标签');
  await studio.locator('.aw-list').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
  await screenshot(p,'已标注命题续切');

  // Only the two clicks commit a cut. A drag should leave the draft untouched.
  const third=spans[2];
  await p.mouse.move(...await glyph(prose,third.start));await p.mouse.down();
  await p.mouse.move(...await glyph(prose,third.end-2),{steps:8});await p.mouse.up();
  assert.equal(await marks.count(),2);
  assert.ok(await prose.locator('.aw-cut-anchor').isHidden());
  await cut(third);
  assert.deepEqual(await marks.allTextContents(),expected);
  await mode('label').click();await choose('SF');await marks.nth(2).click();
  assert.deepEqual(await marks.evaluateAll(nodes=>nodes.map(n=>n.dataset.label)),['SF','','SF']);
  assert.deepEqual(await marks.first().evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).color]),
    ['rgb(23, 62, 130)','rgb(255, 255, 255)']);
  await assertStudioTheme(p);
  await checkLayout(p,'作业切割与标注切换');
  await button(studio,'作业选项').click();await button(studio,'保存作业草稿').click();
  await studio.locator('.attempt-status').filter({hasText:'作业草稿已保存'}).waitFor();
  const {attempt}=await api(task,student);
  assert.deepEqual(attempt.props.map(({start,end,label})=>[start,end,label]),
    spans.map(({start,end},i)=>[start,end,i===1?'':'SF']));
  console.log('PASS  作业两点切割自动补标点、切换视图续切、拖动不误切、标记与原文位置保留');
});

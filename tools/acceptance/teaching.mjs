import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';
import {captureEvidence,runBrowserCheck,finalizeExample,button,field} from './session.mjs';

await runBrowserCheck(async ({api,account,pageFor})=>{
  const teacher=await account('验收教师'), student=await account('独立学生');
  const annotators=[await account('甲'),await account('乙')];
  await finalizeExample({api,teacher,annotators,example});
  const t=await pageFor(teacher,'cases');
  await button(t,'打开案件').click();
  assert.ok(await button(t,'确认发布教学标准').isDisabled());
  await t.getByRole('checkbox',{name:/已核对定稿/}).check();
  await button(t,'确认发布教学标准').click();
  await t.getByText(/已发布《/).waitFor();
  const p=await pageFor(student,'teaching');
  await button(p,'查看任务').click();
  await button(p,'领取作业').click();
  assert.equal(await p.getByRole('heading',{name:'逐项反馈'}).count(),0);
  const [first,second,third]=example.props;
  for(const [start,end] of [[first.start+1,first.end],[second.start,second.end],[third.start,third.end]]) {
    await field(p,'裁判理由原文').evaluate((el,[a,b])=>{el.focus();el.setSelectionRange(a,b);},[start,end]);
    await button(p,'加入所选片段').click();
  }
  await button(p,'完成切割，开始标注').click();
  for(const [index,label] of ['GM-L','SF','GM-L'].entries()) await field(p,'p'+(index+1)+' 标签').selectOption(label);
  const source=field(p,'起点'), target=field(p,'终点');
  await source.selectOption({index:2});await target.selectOption({index:3});
  await button(p,'加入关系').click();
  await button(p,'保存作业草稿').click();
  await p.getByText('作业草稿已保存。',{exact:true}).waitFor();
  await p.reload();await button(p,'继续作业').click();
  assert.equal(await field(p,'p2 标签').inputValue(),'SF');
  await button(p,'提交作业并查看反馈').click();
  await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
  const [standard]=(await api('/standards',student)).standards;
  const {attempt}=await api('/standards/'+standard.id,student);
  assert.equal(attempt.status,'submitted');
  assert.equal(attempt.feedback.summary.elements.expected,13);
  assert.equal(attempt.feedback.summary.elements.actual,3);
  assert.equal(attempt.feedback.summary.elements.boundaryCorrect,2);
  assert.equal(attempt.feedback.summary.elements.labelCorrect,1);
  assert.equal(attempt.feedback.summary.relations.expected,10);
  assert.equal(attempt.feedback.summary.relations.extra,1);
  assert.equal(await p.getByRole('button',{name:'提交作业并查看反馈'}).count(),0);
  await captureEvidence(p.getByRole('heading',{name:'逐项反馈'}).locator('..'),'逐项反馈');
  await p.setViewportSize({width:390,height:844});
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log('PASS  教师明确发布、独立切割、草稿恢复、定稿锁定、三个维度反馈与手机浏览');
});

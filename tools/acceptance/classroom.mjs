import assert from 'node:assert/strict';
import {captureEvidence,runBrowserCheck,button,field,promoteLead,promoteTeacher,selectIdentity} from './session.mjs';

// These confirmations live only in the isolated acceptance database.
await runBrowserCheck(async ({account,pageFor,api})=>{
  const teacher=await account('测试教师'), a=await account('学生甲'), b=await account('学生乙');
  const colleague=await account('其他授课人');
  await promoteTeacher(api,teacher);
  await promoteTeacher(api,teacher,colleague);
  await promoteLead(api,teacher,a);
  const t=await pageFor(teacher,'teaching');
  await button(t,'新建教学任务').click();
  await button(t,'全选内置样例').click();
  await button(t,'导入所选候选').click();
  await t.getByText(/新增 10 份候选/).waitFor();
  const {candidates}=await api('/teaching/candidates',teacher);
  assert.equal(candidates.length,10);
  assert.equal((await api('/standards',a)).standards.length,0);
  for(const candidate of candidates) {
    await t.locator('li').filter({hasText:candidate.title}).getByRole('button',{name:'核校候选'}).click();
    if(candidate===candidates[0]){
      await button(t,'核校选项').click();
      await button(t,'题面与教学解析').click();
      const title=field(t,'候选标题');
      await title.fill(candidate.title+'（临时）');
      assert.ok(await button(t,'保存候选校正').isEnabled());
      await title.fill(candidate.title);
      assert.ok(await button(t,'保存候选校正').isDisabled());
      await button(t,'关闭详情').click();
    }
    await button(t,'确认发布').click();
    assert.ok(await button(t,'发布当前标准版本').isDisabled(),'每份候选都需单独确认发布');
    assert.ok(await t.getByRole('radio',{name:'仅限指定学生'}).isChecked());
    await t.getByRole('checkbox',{name:/已核校此案/}).check();
    await button(t,'发布当前标准版本').click();
    const result=t.getByRole('dialog',{name:'发布结果'});
    await result.getByText(/版本 1 · /).waitFor();
    await button(result,'返回候选列表').click();
  }
  assert.equal(await t.getByText(/新增 10 份候选/).count(),0);
  await button(t,'分派与进度').click();
  await button(t,'全选标准版本').click();
  assert.equal(await t.getByRole('checkbox',{name:/其他授课人/}).count(),0);
  await t.getByRole('checkbox',{name:/学生甲/}).check();
  await t.getByRole('checkbox',{name:/学生乙/}).check();
  await button(t,'确认批量分派').click();
  await t.getByText(/新增 20 项分派/).waitFor();
  const {standards}=await api('/standards',a);
  assert.equal(standards.length,10);
  // Score all versions with their own annotated source; no client-side sample-specific answer table.
  for(const s of standards){
    const meta=candidates.find(c=>c.title===s.title);
    const {candidate}=await api('/teaching/candidates/'+meta.id,teacher);
    const {attempt}=await api('/standards/'+s.id+'/claim',a,{});
    const done=await api('/standards/'+s.id+'/attempt',a,{revision:attempt.revision,props:candidate.props,rels:candidate.rels,submit:true});
    assert.equal(done.attempt.feedback.summary.elements.labelCorrect,candidate.props.length);
    assert.equal(done.attempt.feedback.summary.relations.correct,candidate.rels.length);
  }
  const p=await pageFor(b,'teaching');
  await p.getByRole('heading',{name:'个人作业'}).waitFor();
  await p.getByRole('button',{name:'查看任务',exact:true}).first().click();
  await button(p,'领取作业').click();
  await p.getByRole('region',{name:'标注原文'}).waitFor();
  assert.equal(await p.locator('.aw-studio').getAttribute('data-mode'),'cut');
  await button(t,'刷新分派与进度').click();
  await button(t,'分派明细').click();
  await field(t,'作业状态').selectOption('draft');
  await t.getByRole('row').filter({hasText:'学生乙'}).first().waitFor();
  assert.equal(await t.locator('.teaching-table tbody tr').count(),1);
  await field(t,'作业状态').selectOption('submitted');
  assert.equal(await t.locator('.teaching-table tbody tr').count(),10);
  await captureEvidence(t.getByRole('heading',{name:'学生作业进度'}).locator('..'),'十案作业进度');
  console.log('PASS  十案逐一发布、分派给两名学生、十份独立标准反馈、进度区分已交与作答中');

  await promoteLead(api,teacher);
  await t.reload();
  await selectIdentity(t,'lead');
  await button(t,'案件工作台').click();
  await button(t,'我创建的').click();
  await button(t,'批量导入与分派').click();
  await field(t,'选择多份文书').setInputFiles(['甲案','乙案'].map(name=>({name:name+'.txt',mimeType:'text/plain',buffer:Buffer.from(name+'\n本院认为，双方已经达成合意。')})));
  await button(t,'下一步，分派人员').click();
  for(const [name,value] of [['批量标注员 A',a.id],['批量标注员 B',b.id],['批量裁定者',teacher.id]])await field(t,name).selectOption(value);
  await button(t,'下一步，核对分派').click();
  await button(t,'分派全部 2 份文书').click();
  await t.getByText('已分派 2 份文书。').waitFor();
  assert.equal((await api('/cases',a)).cases.length,2);
  console.log('PASS  两个 TXT 文件从案件界面批量导入并独立建案分派');
});

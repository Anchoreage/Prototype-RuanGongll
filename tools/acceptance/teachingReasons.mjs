import assert from 'node:assert/strict';
import {button,captureEvidence,field,promoteTeacher,runBrowserCheck} from './session.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const teacher=await account('核校教师'),student=await account('反馈学生');
  await promoteTeacher(api,teacher);
  const props=['SF','SF','SF','SM'].map((label,i)=>({id:'u'+i,start:i*5,end:i*5+5,label}));
  const rels=[{id:'left',type:'I',sources:['u0','u1']},{id:'right',type:'I',sources:['u1','u2']}];
  const text='甲已付款。乙已收款。双方合意。合同有效。';
  const record={title:'核校测试',source:'合成样本',text,type:'普通裁判文书',props,rels};
  const {candidates:[candidate]}=await api('/teaching/import',teacher,{records:[record]});
  const path='/teaching/candidates/'+candidate.id;
  const p=await pageFor(teacher,'teaching/manage');
  const {studio,marks,mode,choose,prose}=practiceEditor(p);
  const action=name=>button(studio,name).click();
  const option=async name=>{await action('核校选项');await action(name);};
  async function save(name){
    await button(p,name).click();
    await button(studio,'确认发布').waitFor();
    await studio.getByText('已保存候选校正。',{exact:true}).waitFor();
    return (await api(path,teacher)).candidate;
  }
  async function panel(){
    await option('题面与教学解析');
    if(!await p.locator('.teach-reasons').evaluate(e=>e.open))await p.locator('.teach-reasons summary').click();
    await field(p,'p4 教学解析').waitFor();
  }
  await button(p,'核校候选').click();
  await panel();
  const reasons={p4:'合同有效的依据',r1:'甲组',r2:'乙组'};
  for(const [number,note] of Object.entries(reasons))await field(p,number+' 教学解析').fill(note);
  const first=await save('保存候选校正');
  await mode('graph').click();
  await studio.locator('.aw-links [data-number="r1"]').click();
  await action('解散关系');
  await mode('cut').click();
  await choose('cancel');await marks.last().click();
  assert.equal(await marks.count(),3);
  const trimmed=await save('保存校正');
  assert.deepEqual(trimmed.elementReasons,{});
  assert.deepEqual(trimmed.relationReasons,{right:'乙组'});
  await action('撤销');await action('撤销');
  assert.equal(await marks.count(),4);
  await panel();
  for(const [number,note] of Object.entries(reasons))assert.equal(await field(p,number+' 教学解析').inputValue(),note);
  await captureEvidence(p,'撤销后教学解析');
  const restored=await save('保存候选校正');
  assert.deepEqual(restored.elementReasons,first.elementReasons);
  assert.deepEqual(restored.relationReasons,first.relationReasons);

  await option('以学生视角试做');
  await mode('cut').click();await choose('cut');
  for(const offset of [0,4])await p.mouse.click(...await glyph(prose,offset));
  await mode('label').click();await choose('SF');await marks.first().click();
  await action('复核并提交');await button(p,'模拟提交并查看反馈').click();
  await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
  const relationHint=page=>page.getByRole('table',{name:'关系逐项对照'}).locator('small').filter({hasText:'甲组'}).textContent();
  const hint=await relationHint(p);
  assert.equal(hint,'教学解析：甲组\n乙组');
  await captureEvidence(p,'试做合并同一解析');
  assert.deepEqual((await api(path,teacher)).candidate,restored);
  const {standard}=await api(path+'/publish',teacher,{revision:restored.revision,access:'open',confirmed:true});
  const route='/standards/'+standard.id;
  const {attempt}=await api(route+'/claim',student,{});
  const {attempt:submitted}=await api(route+'/attempt',student,{revision:attempt.revision,props:props.slice(0,1),rels:[],submit:true});
  assert.equal(hint,'教学解析：'+submitted.feedback.relations[0].hint);
  const studentPage=await pageFor(student,'teaching/'+standard.id);
  assert.equal(await relationHint(studentPage),submitted.feedback.relations[0].hint);
  await captureEvidence(studentPage,'正式反馈合并同一解析');
  console.log('PASS  核校删除并保存后撤销可恢复教学解析，试做与正式反馈完整保留重叠同一的解析');
});

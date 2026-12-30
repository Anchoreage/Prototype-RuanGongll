import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateCaseReference} from '../../src/caseReference.js';
import {button,field,runBrowserCheck,caseAction,captureEvidence,promoteLead} from './session.mjs';

await runBrowserCheck(async({api,account,pageFor})=>{
  const owner=await account('组长'),a=await account('甲'),b=await account('乙'),added=await account('丙');
  await promoteLead(api,owner);
  const first=await account('复核甲'),second=await account('复核乙');
  const spans=[{start:0,end:4},{start:4,end:9}];
  const props=spans.map((s,i)=>({...s,id:'p'+(i+1),label:i?'SM':'SF'}));
  const title='在途调整人员演示';
  const {case:c}=await api('/cases',owner,{title,text:'已签字。合同有效。',type:'普通裁判文书',
    annotatorIds:[a.id,b.id],reviewerIds:[]});
  const path='/cases/'+c.id;
  async function action(user,op,data) {
    const {revision}=(await api(path,user)).case;
    return (await api(path+'/'+op,user,{revision,...data})).case;
  }
  async function open(user) {
    const p=await pageFor(user,user===owner?'manage':'cases');
    await p.locator('[data-open-case]').click();
    await p.getByRole('heading',{name:title,level:1,exact:true}).first().waitFor();
    return p;
  }
  async function change(p,reason) {
    await field(p,'人员变更原因').fill(reason);
    await button(p,'保存人员变更').click();
    await p.getByText('参与人已更新。',{exact:true}).waitFor();
    return (await api(path,owner)).case;
  }
  for (const author of [a,b])await action(author,'cuts',{spans,submit:true});
  const leader=await open(owner);
  await leader.getByRole('dialog',{name:'案件信息'}).waitFor();
  await leader.getByText(/裁定者待分配/).first().waitFor();
  await field(leader,'裁定者 '+first.username).waitFor();
  for (const user of [first,second])await field(leader,'裁定者 '+user.username).check();
  const assigned=await change(leader,'补派两位裁定者');
  assert.deepEqual(assigned.reviewerIds,[first.id,second.id]);
  const r=await open(second);
  await button(r,'采用标注员 A 的切割').click();
  await caseAction(r,'确认统一边界');
  await r.getByText('统一边界已确认。',{exact:true}).waitFor();
  await action(a,'elements',{props,submit:true});
  const old=await open(b);
  await button(leader,'收起信息').click();
  await button(leader,'刷新案件').click();
  await leader.getByText('等待要素复核',{exact:true}).waitFor();
  await button(leader,'案件信息').click();
  await leader.getByText('边界裁定记录',{exact:true}).waitFor();
  await button(leader,'调整参与人').click();
  await field(leader,'标注员 乙').uncheck();
  await field(leader,'标注员 丙').check();
  await field(leader,'人员变更原因').fill('由丙接手新一轮独立切割');
  assert.ok(await button(leader,'保存人员变更').isDisabled());
  await field(leader,'确认归档并重开切割轮次').check();
  await captureEvidence(field(leader,'人员变更原因').locator('../..'),'在途人员调整');
  const revised=await change(leader,'由丙接手新一轮独立切割');
  assert.deepEqual(revised.annotatorIds,[a.id,added.id]);
  assert.equal(revised.stage,'cut');
  assert.equal(revised.round,2);
  await button(old,'案件选项').click();
  await button(old,'刷新案件').click();
  await old.getByRole('alert').filter({hasText:'案件不存在'}).waitFor();
  assert.equal(await button(old,'提交要素标注').count(),0);
  assert.deepEqual((await api('/cases',b)).cases,[]);
  const again=await action(added,'cuts',{spans,submit:true});
  assert.equal(again.stage,'unify');
  assert.equal(again.memberArchives,undefined);
  const approved=await action(first,'unify',{spans});
  assert.equal(approved.memberArchives[0].elements[a.id].submitted,true);
  for (const author of [a,added])await action(author,'elements',{props,submit:true});
  await action(first,'approve-elements',{});
  for (const author of [a,added])await action(author,'annotations',{props,rels:[],submit:true});
  await button(r,'刷新案件').click();
  await button(r,'采用版本 A').click();
  await field(r,'裁定理由').fill('已复核新一轮独立提交');
  await caseAction(r,'确认定稿并锁定');
  await r.getByRole('heading',{name:'定稿与导出'}).waitFor();
  const done=(await api(path,owner)).case;
  assert.equal(done.boundaryDecision.reviewerId,first.id);
  assert.equal(done.final.reviewerId,second.id);
  assert.ok(done.sourceMembers.includes(b.id));
  assert.deepEqual(done.participantDirectory.find(p=>p.userId===b.id).roles,['former']);
  await button(leader,'收起信息').click();
  await button(leader,'刷新案件').click();
  await leader.getByRole('heading',{name:'定稿与导出'}).waitFor();
  assert.equal(await button(leader,'调整参与人').count(),0);
  await field(leader,'导出文件名').fill('.zip');
  const [download,record]=await Promise.all([
    leader.waitForEvent('download'),
    leader.waitForResponse(r=>new URL(r.url()).pathname==='/api'+path+'/downloads'),
    button(leader,'下载定稿 JSON').click()
  ]);
  assert.equal(download.suggestedFilename(),title+'.json');
  assert.deepEqual(JSON.parse(await readFile(await download.path(),'utf8')).final,done.final);
  assert.equal((await record.json()).case.downloads.at(-1).format,'JSON');
  const author=await pageFor(a,'cases/final');
  await author.locator('[data-open-case="'+c.id+'"]').first().click();
  await author.getByRole('heading',{name:'定稿与导出'}).waitFor();
  assert.ok(await button(author,'下一条').isDisabled());
  assert.equal(await button(author,'确认发布教学标准').count(),0);
  const [memberFile]=await Promise.all([author.waitForEvent('download'),button(author,'下载定稿 JSON').click()]);
  const anonymous=JSON.parse(await readFile(await memberFile.path(),'utf8'));
  assert.equal(anonymous.anonymous,true);
  assert.equal(anonymous.participants,undefined);
  assert.equal(validateCaseReference(anonymous),null);
  for(const person of [owner,a,b,added,first,second])assert.ok(!JSON.stringify(anonymous).includes(person.id));
  assert.deepEqual(anonymous.final.props,done.final.props);
  console.log('PASS  暂缓和补派裁定者、定向换人、确认归档与收回权限、多裁定者签发');
});

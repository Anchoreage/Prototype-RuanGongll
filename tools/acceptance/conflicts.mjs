import {assignLabel,propMark,markAnswer} from './support/labels.mjs';
import {promoteLead,promoteTeacher} from './session.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {button,field,runBrowserCheck,caseAction,captureEvidence,selectIdentity} from './session.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const t=await account('复核教师'),a=await account('练习甲'),b=await account('练习乙');
  await promoteLead(api,t);await promoteTeacher(api,t);
  const text='双方已签字。合同有效。';
  const spans=[{start:0,end:6},{start:6,end:text.length}];
  const base={title:'并发保存复验',text,type:'普通裁判文书'};
  const {case:c}=await api('/cases',t,{...base,annotatorIds:[a.id,b.id],reviewerId:t.id});
  const path='/cases/'+c.id;
  async function add(p,{start,end}){
    await field(p,'裁判理由原文').evaluate((el,[a,b])=>{el.focus();el.setSelectionRange(a,b);},[start,end]);
    await button(p,'加入所选片段').click();
  }
  async function backup(p) {
    await p.getByText('草稿版本冲突',{exact:true}).waitFor();
    const downloading=p.waitForEvent('download');
    await button(p,'下载本地副本').click();
    return JSON.parse(await readFile(await (await downloading).path(),'utf8'));
  }
  async function verifyConflict(p,save,label) {
    const conflict=p.getByRole('alert').filter({hasText:'草稿版本冲突'});
    await conflict.waitFor();
    assert.ok(await button(p,save).isDisabled());
    assert.ok(await conflict.getByText('双方已签字。',{exact:false}).count());
    const local=await backup(p);
    assert.equal((local.props||local.spans)[0].start,6);
    await captureEvidence(conflict,label);
    await button(p,'载入服务器版本').click();
    await conflict.waitFor({state:'detached'});
    assert.ok(await button(p,save).isEnabled());
    assert.match(await p.locator('.case-spans,.practice-props').first().innerText(),/双方已签字/);
  }
  async function open(actor){
    const p=await pageFor(actor,'cases');
    await p.locator('[data-open-case]').click();
    await field(p,'裁判理由原文').waitFor();
    return p;
  }
  const [x,y,z]=await Promise.all([open(a),open(a),open(b)]);
  await add(x,spans[0]);await add(y,spans[1]);await add(z,spans[1]);
  await button(x,'保存切割草稿').click();await x.getByText('切割草稿已保存。').waitFor();
  await button(y,'保存切割草稿').click();await verifyConflict(y,'保存切割草稿','切割冲突');
  await button(z,'保存切割草稿').click();await z.getByText('切割草稿已保存。').waitFor();
  assert.deepEqual((await api(path,a)).case.cuts[a.id].spans,[spans[0]]);
  assert.deepEqual((await api(path,b)).case.cuts[b.id].spans,[spans[1]]);
  await add(y,spans[1]);
  await button(x,'提交独立切割').click();
  const dialog=x.getByRole('dialog',{name:'确认提交独立切割'});
  assert.match(await dialog.innerText(),/1 处非空白原文未切割/);
  await button(dialog,'确认提交').click();
  await x.getByText(/你的切割已提交/).waitFor();
  await button(y,'刷新案件').click();
  await y.getByText('草稿版本冲突',{exact:true}).waitFor();
  assert.ok(await button(y,'提交独立切割').isDisabled());
  console.log('PASS  案件同人冲突、手动刷新、本地备份和不同标注者并行保存');

  async function action(actor,name,payload) {
    const {revision}=(await api(path,actor)).case;
    return (await api(path+'/'+name,actor,{revision,...payload})).case;
  }
  const candidateReviewer=await account('复核候选'),extra=await account('增补标注员');
  const reviewerIds=[t.id,candidateReviewer.id];
  const changeReviewers=ids=>action(t,'members',{reviewerIds:ids,reason:'调整候选名单'});
  const review=await pageFor(t,'cases');
  await review.locator('[data-open-case="'+c.id+'"]').first().click();
  await button(review,'案件信息').click();
  await button(review,'调整参与人').click();
  await field(review,'裁定者 '+candidateReviewer.username).check();
  await field(review,'人员变更原因').fill('保留本地调整');
  await button(review,'收起信息').click();
  await button(review,'案件信息').click();
  assert.equal(await field(review,'人员变更原因').inputValue(),'保留本地调整');
  await action(b,'cuts',{spans:[spans[0]],submit:true});
  await button(review,'保存人员变更').click();
  const members=(await backup(review)).members;
  assert.equal(members.reason,'保留本地调整');
  assert.deepEqual(members.reviewerIds,reviewerIds);
  assert.equal(await field(review,'人员变更原因').inputValue(),'保留本地调整');
  await button(review,'载入服务器版本').click();
  await button(review,'收起信息').click();
  await button(review,'采用标注员 A 的切割').click();
  await field(review,'边界审查意见').fill('补齐末句');
  await changeReviewers(reviewerIds);
  await button(review,'刷新案件').click();
  const boundary=await backup(review);
  assert.equal(boundary.reason,'补齐末句');
  assert.deepEqual(boundary.spans,[spans[0]]);
  await button(review,'载入服务器版本').click();
  await action(t,'unify',{spans});

  // A clean same-user window should refresh without prompting. Its first
  // unsaved version must then reset even if the next round is also version 0.
  await button(z,'刷新案件').click();
  await propMark(z,2).waitFor();
  await assignLabel(z,1,'SF');
  await action(t,'members',{annotatorIds:[a.id,b.id,extra.id],reason:'重新统一',confirmReopen:true});
  await action(extra,'cuts',{spans:[spans[0]],submit:true});
  const unified=[{start:0,end:text.length}];
  await action(t,'unify',{spans:unified});
  await button(z,'刷新案件').click();
  assert.equal((await backup(z)).props.length,2);
  await button(z,'载入服务器版本').click();
  await propMark(z,2).waitFor({state:'detached'});
  assert.equal(await propMark(z,1).getAttribute('data-label'),'');

  const version={props:[{...unified[0],id:'u',label:'SM'}],submit:true};
  for(const actor of [a,b,extra])await action(actor,'elements',version);
  await button(review,'刷新案件').click();
  await field(review,'退回标注员 A').check();
  await field(review,'要素复核意见').fill('核对首条标签');
  await changeReviewers([t.id]);
  await button(review,'退回要素并反馈').click();
  const feedback=await backup(review);
  assert.deepEqual(feedback.targets,[a.id]);
  assert.equal(feedback.reason,'核对首条标签');
  assert.equal(await field(review,'要素复核意见').inputValue(),feedback.reason);
  await button(review,'载入服务器版本').click();
  await action(t,'approve-elements',{});
  for(const actor of [a,b,extra])await action(actor,'annotations',{...version,rels:[]});
  await button(review,'刷新案件').click();
  await button(review,'退回修正').click();
  await field(review,'裁定理由').fill('暂存的退回意见');
  await button(review,'定稿提交').click();
  await button(review,'以此版本重标').first().click();
  await assignLabel(review,1,'SF');
  await field(review,'裁定理由').fill('确认重标');
  await field(review,'专家复核意见（选填，随定稿导出）').fill('事实判断');
  await changeReviewers(reviewerIds);
  await caseAction(review,'确认定稿并锁定');
  const relabeled=await backup(review);
  assert.equal(relabeled.props[0].label,'SF');
  assert.equal(relabeled.expertOpinion,'事实判断');
  assert.equal(relabeled.reason,'确认重标');
  assert.equal(relabeled.returnReason,'暂存的退回意见');
  assert.ok(await button(review,'确认定稿并锁定').isDisabled());
  assert.equal(await propMark(review,1).getAttribute('data-label'),'SF');
  assert.equal((await api(path,t)).case.stage,'review');
  await button(review,'载入服务器版本').click();
  assert.equal(await field(review,'裁定理由').inputValue(),'');
  await button(review,'以此版本重标').first().click();
  await assignLabel(review,1,'SF');
  await button(review,'全员裁定').click();
  await field(review,'裁定理由').fill('逐项稿和重标稿分别保留');
  await changeReviewers([t.id]);
  await button(review,'刷新案件').click();
  const paired=await backup(review);
  assert.equal(paired.props[0].label,'SM');
  assert.equal(paired.relabelDraft?.props[0].label,'SF','切到逐项裁定后，本地备份仍应保留自由重标稿');
  await review.getByText('本窗口的重标稿',{exact:true}).click();
  assert.match(await review.locator('.draft-conflict details').innerText(),/SF/);
  await review.getByText('本轮尚未定稿',{exact:true}).waitFor();
  await captureEvidence(review.locator('.draft-conflict'),'并存的裁定与重标稿');
  await button(review,'载入服务器版本').click();
  console.log('PASS  成员、边界、要素复核、重标及两套意见冲突备份，干净刷新与跨轮次零版本重载');

  const props=spans.map((s,i)=>({...s,id:'p'+i,label:i?'SM':'SF'}));
  const {candidates:[candidate]}=await api('/teaching/import',t,{records:[{...base,props,rels:[],source:'合成样本'}]});
  const {standard:s}=await api('/teaching/candidates/'+candidate.id+'/publish',t,{revision:candidate.revision,confirmed:true});
  const route='/standards/'+s.id;
  await api('/teaching/assign',t,{userIds:[a.id],standardIds:[s.id]});
  await api(route+'/claim',a,{});
  for (const p of [x,y]){
    if(p===y)p.once('dialog',d=>d.accept());
    await button(p,'返回案件列表').click();
    await selectIdentity(p,'student');
    await button(p,'我的作业').click();
    await button(p,'继续作业').click();
    await p.getByRole('region',{name:'标注原文'}).waitFor();
  }
  await markAnswer(x,spans[0]);await markAnswer(y,spans[1]);
  await button(x,'保存作业草稿').click();await x.getByText('作业草稿已保存。').waitFor();
  await button(y,'保存作业草稿').click();
  await verifyConflict(y,'保存作业草稿','作业冲突');
  assert.equal((await api(route,a)).attempt.props[0].start,0);
  console.log('PASS  旧答卷无法覆盖新答卷，可对照、下载本地副本并载入服务器版本');
});

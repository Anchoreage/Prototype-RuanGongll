import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {button,field,runBrowserCheck,captureEvidence} from './session.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const t=await account('复核教师'),a=await account('练习甲'),b=await account('练习乙');
  const text='双方已签字。合同有效。';
  const spans=[{start:0,end:6},{start:6,end:text.length}];
  const base={title:'并发保存复验',text,type:'普通裁判文书'};
  const {case:c}=await api('/cases',t,{...base,annotatorIds:[a.id,b.id],reviewerId:t.id});
  const path='/cases/'+c.id;
  async function add(p,{start,end}){
    await field(p,'裁判理由原文').evaluate((el,[a,b])=>{el.focus();el.setSelectionRange(a,b);},[start,end]);
    await button(p,'加入所选片段').click();
  }
  async function verifyConflict(p,save,label) {
    const conflict=p.getByRole('alert').filter({hasText:'草稿版本冲突'});
    await conflict.waitFor();
    assert.ok(await button(p,save).isDisabled());
    assert.ok(await conflict.getByText('双方已签字。',{exact:false}).count());
    const downloading=p.waitForEvent('download');
    await button(p,'下载本地副本').click();
    const local=JSON.parse(await readFile(await (await downloading).path(),'utf8'));
    assert.equal((local.props||local.spans)[0].start,6);
    await captureEvidence(conflict,label);
    await button(p,'载入服务器版本').click();
    await conflict.waitFor({state:'detached'});
    assert.ok(await button(p,save).isEnabled());
    assert.match(await p.locator('.case-spans').innerText(),/双方已签字/);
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
  await x.getByText(/你的切割已提交/).waitFor();
  await button(y,'刷新案件').click();
  await y.getByText('草稿版本冲突',{exact:true}).waitFor();
  assert.ok(await button(y,'提交独立切割').isDisabled());
  console.log('PASS  案件同人冲突、手动刷新、本地备份和不同标注者并行保存');

  const props=spans.map((s,i)=>({...s,id:'p'+i,label:i?'SM':'SF'}));
  const {candidates:[candidate]}=await api('/teaching/import',t,{records:[{...base,props,rels:[],source:'合成样本'}]});
  const {standard:s}=await api('/teaching/candidates/'+candidate.id+'/publish',t,{revision:candidate.revision,confirmed:true});
  const route='/standards/'+s.id;
  await api('/teaching/assign',t,{userIds:[a.id],standardIds:[s.id]});
  await api(route+'/claim',a,{});
  for (const p of [x,y]){
    if(p===y)p.once('dialog',d=>d.accept());
    await button(p,'返回案件列表').click();
    await button(p,'教学任务').click();
    await button(p,'继续作业').click();
    await field(p,'裁判理由原文').waitFor();
  }
  await add(x,spans[0]);await add(y,spans[1]);
  await button(x,'保存作业草稿').click();await x.getByText('作业草稿已保存。').waitFor();
  await button(y,'保存作业草稿').click();
  await verifyConflict(y,'保存作业草稿','作业冲突');
  assert.equal((await api(route,a)).attempt.props[0].start,0);
  console.log('PASS  旧答卷无法覆盖新答卷，可对照、下载本地副本并载入服务器版本');
});

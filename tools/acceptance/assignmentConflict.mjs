import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {button,captureEvidence,promoteTeacher,runBrowserCheck} from './session.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const teacher=await account('复核教师'),student=await account('练习甲');
  await promoteTeacher(api,teacher);
  const text='双方已签字。合同有效。';
  const spans=[{start:0,end:6},{start:6,end:text.length}];
  const base={title:'并发保存复验',text,type:'普通裁判文书'};
  const props=spans.map((s,i)=>({...s,id:'p'+i,label:i?'SM':'SF'}));
  const {candidates:[candidate]}=await api('/teaching/import',teacher,{records:[{...base,props,rels:[],source:'合成样本'}]});
  const {standard:s}=await api('/teaching/candidates/'+candidate.id+'/publish',teacher,{revision:candidate.revision,confirmed:true});
  const route='/standards/'+s.id;
  await api('/teaching/assign',teacher,{userIds:[student.id],standardIds:[s.id]});
  await api(route+'/claim',student,{});
  async function openAssignment(){
    const p=await pageFor(student,'teaching');
    await button(p,'继续作业').click();
    await practiceEditor(p).prose.waitFor();
    return p;
  }
  const [x,y]=await Promise.all([openAssignment(),openAssignment()]);
  // Both windows have loaded the same revision before either starts editing.
  async function saveAnswer(p,{start,end}){
    const {studio,prose,marks,mode,choose}=practiceEditor(p);
    await mode('cut').click();
    for(const offset of [start,end-1])await p.mouse.click(...await glyph(prose,offset));
    await mode('label').click();
    await choose('SF');
    await marks.first().click();
    assert.equal(await marks.first().getAttribute('data-label'),'SF');
    await button(studio,'作业选项').click();
    await button(studio,'保存作业草稿').click();
  }
  await saveAnswer(x,spans[0]);
  await x.getByText('作业草稿已保存。',{exact:true}).waitFor();
  await saveAnswer(y,spans[1]);
  const conflict=y.getByRole('alert').filter({hasText:'草稿版本冲突'});
  await conflict.waitFor();
  const {studio,marks}=practiceEditor(y);
  const options=studio.locator('button[aria-label="作业选项"]');
  assert.ok(await options.isDisabled());
  assert.match(await conflict.innerText(),/双方已签字。/);
  assert.match(await conflict.innerText(),/合同有效。/);
  const downloading=y.waitForEvent('download');
  await button(y,'下载本地副本').click();
  const local=JSON.parse(await readFile(await (await downloading).path(),'utf8'));
  assert.equal(local.props[0].start,spans[1].start);
  assert.equal(local.props[0].label,'SF');
  await captureEvidence(conflict,'作业冲突');
  await button(y,'载入服务器版本').click();
  await conflict.waitFor({state:'detached'});
  assert.ok(await options.isEnabled());
  assert.equal(await marks.first().innerText(),'双方已签字。');
  assert.equal(await marks.first().getAttribute('data-label'),'SF');
  assert.equal((await api(route,student)).attempt.props[0].start,0);
  console.log('PASS  旧答卷无法覆盖新答卷，可对照、下载本地副本并载入服务器版本');
});

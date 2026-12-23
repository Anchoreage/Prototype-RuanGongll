import assert from 'node:assert/strict';
import {button,captureEvidence,field,linkNodes,promoteTeacher,runBrowserCheck} from './session.mjs';
import {assignLabel} from './support/labels.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const teacher=await account('试做教师');
  await promoteTeacher(api,teacher);
  const props=[{id:'x',label:'SF',start:0,end:6},{id:'y',label:'SM',start:6,end:12}];
  const rels=[{id:'r',type:'S',sources:['x'],target:'y'}];
  const record={title:'试做样例',type:'普通裁判文书',text:'原告已付款。被告应交货。',source:'虚构课堂练习',props,rels};
  await api('/teaching/import',teacher,{records:[record]});
  const before=await api('/teaching/progress',teacher);
  const p=await pageFor(teacher,'teaching/manage');
  const click=label=>button(p,label).click();
  await click('核校候选');
  await click('校正标签与关系');
  await p.getByRole('checkbox',{name:/我已核校此案/}).check();
  await click('图节点 p2');await click('图节点 p1');
  await click('发布当前标准版本');
  await p.getByText('请先完成或取消正在编辑的关系。').waitFor();
  await click('以学生视角试做');
  assert.equal(await button(p,'退出试做').count(),0);
  await click('取消图上操作');
  await field(p,'候选标题').fill('试做中的校正');
  const writes=[];
  p.on('request',r=>{if(r.method()!=='GET' && r.url().includes('/api/'))writes.push(r.url());});
  await click('以学生视角试做');
  const text=field(p,'裁判理由原文');
  for(const span of props){
    await text.evaluate((el,{start,end})=>{el.focus();el.setSelectionRange(start,end);},span);
    await click('加入所选片段');
  }
  await click('完成切割，开始标注');
  await assignLabel(p,1,'SF');await assignLabel(p,2,'SM');
  await click('进入关系构建');
  await linkNodes(p,'p1','p2');
  await captureEvidence(p,'试做连线');
  await click('复核并提交');
  await click('模拟提交并查看反馈');
  await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
  await captureEvidence(p,'试做反馈');
  await click('退出试做');
  assert.equal(await field(p,'候选标题').inputValue(),'试做中的校正');
  assert.deepEqual(writes,[]);
  assert.deepEqual(await api('/teaching/progress',teacher),before);
  assert.equal((await api('/standards',teacher)).standards.length,0);
  console.log('PASS  教师试做生成本地反馈，校正稿、发布版本和分派统计保持原样');
});

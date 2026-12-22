import assert from 'node:assert/strict';
import {button,captureEvidence,field,finalizeExample,promoteLead,promoteTeacher,runBrowserCheck} from './session.mjs';

const example={
  title:'合同履行与价款结算',text:'已履行。应结清。',source:'验收用合成案例',type:'普通裁判文书',
  props:[{id:'a',start:0,end:4,label:'SF'},{id:'b',start:4,end:8,label:'SM'}],
  rels:[{id:'r',type:'S',sources:['a'],target:'b'}]
};
const narrow=async page=>{
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'窄屏不应横向溢出');
};

await runBrowserCheck(async ({api,account,pageFor})=>{
  const teacher=await account('教学检查员'),a=await account('练习甲'),b=await account('练习乙');
  await promoteTeacher(api,teacher);
  const records=Array.from({length:6},(_,i)=>({...example,title:example.title+'（'+(i+1)+'）'}));
  const {candidates}=await api('/teaching/import',teacher,{records});
  const ids=[];
  for(const c of candidates){
    const {standard}=await api('/teaching/candidates/'+c.id+'/publish',teacher,{revision:c.revision,confirmed:true});
    ids.push(standard.id);
  }
  await api('/teaching/assign',teacher,{standardIds:ids,userIds:[a.id,b.id]});
  const path='/standards/'+ids[0];
  const {attempt}=await api(path+'/claim',a,{});
  await api(path+'/attempt',a,{revision:attempt.revision,props:[example.props[0]],rels:[],submit:true});
  await api('/standards/'+ids[1]+'/claim',b,{});
  const t=await pageFor(teacher,'teaching');
  const published=t.getByRole('table',{name:'我发布的任务'});
  await published.getByText('1 / 2',{exact:true}).waitFor();
  assert.equal(await published.getByText('仅查看').count(),0);
  assert.equal(await t.getByRole('group',{name:'按作业进度筛选'}).count(),0);
  await captureEvidence(t.locator('.teaching-space'),'我管理的教学任务');
  assert.equal(await button(t,'我参与的').count(),0);
  assert.equal(await button(t,'我管理的').count(),0);
  await button(published,'查看任务').first().click();
  await button(t,'分派此版本').click();
  await t.getByText('已选《'+records[0].title+'》版本 1',{exact:true}).waitFor();
  await button(t,'返回作业管理').click();
  await button(t,'任务分派与进度').click();
  await t.getByText('1 / 12 项已提交').waitFor();
  await t.getByRole('table',{name:'按作业汇总'}).waitFor();
  assert.equal(await t.locator('.teach-progress tbody tr').count(),6);
  await button(t,'分派明细').click();
  const actionCell=t.locator('.teach-progress tbody tr').first().locator('td').last();
  assert.ok(await actionCell.evaluate(cell=>{
    const style=getComputedStyle(cell);
    return style.borderLeftWidth==='0px' && style.verticalAlign==='middle';
  }),'学生进度表应采用水平行线且操作居中');
  await button(t,'下一页').click();
  assert.equal(await t.locator('.teach-progress tbody tr').count(),2);
  await button(t,'按作业汇总').click();
  const row=t.getByRole('row').filter({hasText:records[0].title});
  await row.getByText('50%',{exact:true}).waitFor();
  await field(t,'作业状态').selectOption('submitted');
  assert.equal(await t.locator('.teach-progress tbody tr').count(),1);
  await row.getByText('1 / 2',{exact:true}).waitFor();
  await button(row,'查看明细').click();
  const dialog=t.getByRole('dialog');
  await dialog.getByText(b.displayName).waitFor();
  assert.equal(await dialog.getByText('已履行。').count(),0);
  await t.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await button(t,'清空筛选').click();
  await captureEvidence(t.locator('.teaching-space'),'按作业汇总');
  await button(t,'按学生汇总').click();
  await field(t,'筛选姓名或题目').fill(a.displayName);
  await t.locator('.teach-progress tbody').getByText('1 / 6',{exact:true}).waitFor();
  await narrow(t);
  await button(t,'查看明细').click();
  await dialog.getByText('已提交 1 / 6 项').waitFor();
  await captureEvidence(dialog,'学生进度抽屉');
  await button(t,'关闭详情').click();
  await t.reload();
  await t.getByRole('table',{name:'按学生汇总'}).waitFor();
  assert.equal(await t.locator('.teach-progress tbody tr').count(),2,'记住视图但不保留上次的姓名筛选');
  const p=await pageFor(a,'teaching/'+ids[0]);
  await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
  await p.getByRole('button',{name:/只看差异/}).click();
  assert.equal(await button(p,'定位标准 p1').count(),0);
  await button(p,'定位标准 p2').click();
  assert.equal(await p.getByRole('dialog').locator('mark').textContent(),'应结清。');
  await button(p,'关闭详情').click();
  await button(p,'定位标准 r1').click();
  const d=p.getByRole('dialog');
  assert.equal(await d.locator('mark').textContent(),'已履行。');
  await button(d,'p2').click();
  assert.equal(await d.locator('mark').textContent(),'应结清。');
  await narrow(p);
  await captureEvidence(d,'关系端点原文定位');
  await button(p,'关闭详情').click();
  await narrow(p);
  const q=await pageFor(b,'teaching/draft');
  await button(q,'继续作业').waitFor();
  assert.equal(await button(q,'我管理的').count(),0);
  assert.equal(await button(q,'管理教学案例').count(),0);
  assert.equal(await button(q,'查看任务').count(),0);
  await promoteLead(api,teacher);
  await finalizeExample({api,teacher,annotators:[a,b],example});
  const r=await pageFor(teacher,'quality');
  await r.locator('.quality-case summary').click();
  await r.locator('.quality-months').getByText('1 案 / 1 对').waitFor();
  assert.equal(await r.locator('.quality-months .quality-score').filter({hasText:'100.0%'}).count(),3);
  await button(r,'提交稿与定稿').click();
  await r.locator('.quality-months').getByText('1 案 / 2 对').waitFor();
  await narrow(r);
  await r.locator('.quality-case summary').click();
  await narrow(r);
  await captureEvidence(r.locator('.quality-metrics'),'手机一致率概览');
  console.log('PASS  作业汇总、分页与进度抽屉、作答中筛选、反馈原文定位及质控窄屏');
});

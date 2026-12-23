import {assignLabel} from './support/labels.mjs';
import {runBrowserCheck,button,field,captureEvidence,promoteTeacher} from './session.mjs';
import assert from 'node:assert/strict';
await runBrowserCheck(async({api,account,pageFor})=>{
 const r=await account('授课教师'), u=await account('练习学生');
 await promoteTeacher(api,r);
 const text='原告已付款。原告已履行付款义务。被告应交货。';
 const props=[{id:'x',label:'SF',start:0,end:6},{id:'y',label:'SF',start:6,end:16},{id:'z',label:'SM',start:16,end:text.length}];
 const rels=[{id:'i',type:'I',sources:['x','y'],target:null},{id:'s',type:'S',sources:['y'],target:'z'}];
 const {candidates:[c]}=await api('/teaching/import',r,{records:[{text,title:'同一命题引用测试',type:'普通裁判文书',source:'课堂复测用合成样本',props,rels}]});
 const {standard:s}=await api('/teaching/candidates/'+c.id+'/publish',r,{revision:c.revision,confirmed:true});
 await api('/teaching/assign',r,{userIds:[u.id],standardIds:[s.id]});
 const path='/standards/'+s.id;
 await api(path+'/claim',u,{});
 const open=async()=>{const t=await pageFor(u,'teaching');await button(t,'继续作业').click();await t.getByRole('heading',{name:'独立切割'}).waitFor();return t;}
 const y=await open();
 const add=async(p,{start,end})=>{
  await field(p,'裁判理由原文').evaluate((e,[s,t])=>{e.focus();e.setSelectionRange(s,t)},[start,end]);
  await button(p,'加入所选片段').click();
 };
 await add(y,props[2]);
 await add(y,props[0]);await add(y,props[1]);await button(y,'完成切割，开始标注').click();
 for(let [i,p] of props.entries())await assignLabel(y,i+1,p.label);
 await button(y,'进入关系构建').click();
  await y.getByText('表单建关系',{exact:true}).click();
  await field(y,'起点').selectOption({index:1});await field(y,'终点').selectOption({label:'p3 · SM'});await button(y,'加入关系').click();
 await field(y,'关系类型').selectOption('I');
 const members=y.locator('.case-checks input');await members.nth(0).check();await members.nth(1).check();await button(y,'加入关系').click();
 console.log('student answers',await y.locator('.case-list code').allTextContents());
 await button(y,'复核并提交').click();
  await button(y,'提交作业并查看反馈').click();await y.getByRole('heading',{name:'逐项反馈'}).waitFor();
 const {attempt}=await api(path,u);
 assert.deepEqual(attempt.feedback.summary.relations,{expected:2,actual:2,correct:2,missing:0,extra:0}); console.log('PASS  同一关系顺序不影响判分');
 await captureEvidence(y.getByRole('heading',{name:'逐项反馈'}).locator('..'),'同一关系反馈');
});

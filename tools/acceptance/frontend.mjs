import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {button,captureEvidence,field,runBrowserCheck} from './session.mjs';

const desktop={width:1586,height:992},mobile={width:390,height:844};
async function verify(p) {
  assert.match(await p.title(),/论证研习/);
  assert.equal(await p.locator('vite-error-overlay').count(),0);
  assert.ok((await p.locator('main').innerText()).length>10);
  const {width,content}=await p.evaluate(()=>({width:innerWidth,content:document.documentElement.scrollWidth}));
  assert.ok(content<=width+1,'页面宽度 '+content+' 超过窗口 '+width);
}

await runBrowserCheck(async({api,account,pageFor})=>{
  const writer=await account('李思远'),reviewer=await account('陈老师'),other=await account('王明');
  await api('/users/'+reviewer.id,writer,{canCreate:true},'PATCH');
  const doc={...sample,type:'普通裁判文书',source:'课堂练习'};
  const {candidates}=await api('/teaching/import',reviewer,{records:['民事判决书说理结构标注（合同纠纷专题）','侵权责任裁判论证要素识别'].map(title=>({...doc,title}))});
  const ids=[];
  for(const row of candidates){
    const {standard}=await api('/teaching/candidates/'+row.id+'/publish',reviewer,{revision:row.revision,confirmed:true});
    ids.push(standard.id);
  }
  await api('/teaching/assign',reviewer,{standardIds:ids,userIds:[writer.id]});
  await api('/standards/'+ids[0]+'/claim',writer,{});
  const titles=[sample.title,'王某与某建设公司建设工程施工合同纠纷二审民事判决书','张某诉某网络科技有限公司侵害作品信息网络传播权纠纷民事判决书','刘某与某物业管理公司物业服务合同纠纷一审民事判决书','徐某与某融资租赁有限公司融资租赁合同纠纷二审民事判决书'];
  const spans=sample.props.map(({start,end})=>({start,end}));
  for(let i=0;i<12;i++){
    const judge=i===1||i===4;
    const author=judge||i>=5?other:writer;
    let {case:c}=await api('/cases',writer,{title:titles[i]||'参考文书 '+i,type:doc.type,text:doc.text,
      annotatorIds:[author.id],reviewerId:judge?writer.id:reviewer.id});
    async function update(actor,op,data){
      c=(await api('/cases/'+c.id+'/'+op,actor,{revision:c.revision,...data})).case;
    }
    if(i>=5||i===2)continue;
    await update(author,'cuts',{spans,submit:true});
    if(judge)continue;
    await update(reviewer,'unify',{spans});
    if(i===3)continue;
    await update(author,'elements',{props:sample.props,submit:true});
    await update(reviewer,'approve-elements',{});
    await update(author,'annotations',{props:sample.props,rels:sample.rels,submit:false});
  }
  const p=await pageFor(writer,'overview');
  await p.setViewportSize(desktop);
  await p.getByRole('heading',{name:'工作概览'}).waitFor();
  await verify(p);
  const cards=p.locator('.overview-numbers');
  assert.deepEqual(await cards.locator('strong').allTextContents(),['5','2','1','0']);
  assert.equal(await p.locator('[data-open-case]').count(),5);
  await captureEvidence(p.locator('body'),'工作概览');
  await p.setViewportSize(mobile);await verify(p);
  await captureEvidence(p.locator('body'),'手机工作概览');
  await button(p,'切换导航').click();
  await button(p.getByRole('dialog'),'裁定中心').click();
  await p.getByRole('table',{name:'案件列表'}).waitFor();
  assert.equal(await p.locator('[data-open-case]').count(),2);
  await verify(p);
  await field(p,'案件排序').selectOption('title1');
  assert.equal(await field(p,'案件排序').inputValue(),'title1');
  await p.setViewportSize(desktop);
  await button(p,'案件管理').click();
  await button(p,'下一页').click();
  assert.equal(await p.locator('[data-open-case]').count(),2);
  await button(p,'上一页').click();
  await p.getByRole('columnheader',{name:/案件名称/}).getByRole('button').click();
  assert.equal(await p.locator('[aria-sort="ascending"]').count(),1);
  await field(p,'搜索案件名称').fill('劳务');
  assert.equal(await p.locator('[data-open-case]').count(),1);
  await button(p,'继续标注').click();
  const original=p.locator('.marked-original mark');
  await original.first().waitFor();
  assert.equal(await p.locator('.marked-prose').textContent(),sample.text);
  await button(p,'关系 10').click();
  await p.locator('.version-relations .unit-locate').first().click();
  assert.ok(await original.evaluateAll(marks=>marks.filter(m=>m.dataset.related).length)>=2);
  await button(p,'要素 13').click();
  await p.locator('[data-number="p7"]').click();
  await p.locator('.case-unit[aria-current] b').getByText('p7',{exact:true}).waitFor();
  assert.equal(await button(p,'图节点 p7').getAttribute('data-trace'),'current');
  await p.locator('.case-unit .unit-locate').nth(3).click();
  assert.equal(await original.nth(3).getAttribute('aria-current'),'true');
  assert.equal(await p.locator('.save-state').textContent(),'已保存');
  await verify(p);
  await captureEvidence(p.locator('.case-focus'),'关系标注工作区');
  await p.setViewportSize(mobile);await verify(p);
  await p.setViewportSize(desktop);
  await button(p,'返回案件列表').click();
  await field(p,'搜索案件名称').waitFor();
  assert.equal(await field(p,'搜索案件名称').inputValue(),'劳务');
  await button(p,'创建案件').click();
  await button(p,'下一步，分派人员').click();
  await p.getByRole('alert').filter({hasText:'案件名称'}).waitFor();
  await button(p,'使用课程真实案例').click();
  await button(p,'下一步，分派人员').click();
  await field(p,'标注模式').selectOption('one');
  await field(p,'筛选可选账号').fill('李思');
  await field(p,'标注员 A').selectOption(writer.id);
  await field(p,'筛选可选账号').fill('陈');
  await field(p,'裁定者').selectOption(reviewer.id);
  await button(p,'下一步，核对分派').click();
  await button(p,'创建并分配').waitFor();
  await button(p,'上一步').click();
  assert.equal(await field(p,'标注员 A').inputValue(),writer.id);
  p.once('dialog',d=>d.dismiss());
  await button(p,'工作概览').click();
  await field(p,'标注员 A').waitFor();
  p.once('dialog',d=>d.accept());
  await button(p,'返回案件列表').click();
  await button(p,'工作概览').click();
  await cards.getByText('作答中').click();
  await button(p,'继续作业').waitFor();
  await button(p,'工作概览').click();
  await button(p,'进入任务').first().click();
  await button(p,'返回教学任务列表').waitFor();
  await field(p,'裁判理由原文').evaluate(el=>{el.focus();el.setSelectionRange(0,6);});
  await button(p,'加入所选片段').click();
  p.once('dialog',d=>d.dismiss());
  await button(p,'人员与权限').click();
  await button(p,'保存作业草稿').click();
  await p.getByText('作业草稿已保存。',{exact:true}).waitFor();
  await button(p,'人员与权限').click();
  await field(p,'搜索人员').fill('王明');
  await button(p,'授予创建权限').click();
  await button(p,'撤回创建权限').waitFor();
  assert.equal((await api('/me',other)).user.canCreate,true);
  await button(p,writer.displayName).click();
  await button(p,'退出案件账号').click();
  await field(p,'用户名').waitFor();
  await verify(p);
  assert.equal(await button(p,'人员与权限').count(),0);
  await captureEvidence(p.locator('body'),'账号登录');
  await p.setViewportSize(mobile);
  await verify(p);
  await button(p,'免登录练习').click();
  await p.getByRole('heading',{name:'先认识命题，再理解关系'}).waitFor();
  await verify(p);
  for(const name of ['标注指南','学习反馈']){
    await button(p,'切换导航').click();
    await button(p.getByRole('dialog'),name).click();
    await p.getByRole('heading',{name,exact:true}).waitFor();
    await verify(p);
  }
  console.log('PASS  登录、概览计数、移动导航、分组筛选、分页排序、三栏联动、草稿状态、建案回退及权限');
});

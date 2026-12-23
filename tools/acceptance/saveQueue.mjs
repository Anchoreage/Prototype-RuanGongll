import assert from 'node:assert/strict';
import {button,promoteTeacher,runBrowserCheck} from './session.mjs';
import {assignLabel,propMark} from './support/labels.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const teacher=await account('授课教师'),student=await account('编辑学生');
  await promoteTeacher(api,teacher);
  const props=[{start:0,end:5,label:'SF',id:'a'},{start:5,end:10,label:'SM',id:'b'}];
  const record={title:'保存中撤销',text:'甲已付款。乙应交货。',type:'合同',props,rels:[],source:'合成示例'};
  const {candidates:[c]}=await api('/teaching/import',teacher,{records:[record]});
  const {standard:s}=await api('/teaching/candidates/'+c.id+'/publish',teacher,{revision:c.revision,access:'open',confirmed:true});
  const path='/standards/'+s.id;
  const {attempt}=await api(path+'/claim',student,{});
  await api(path+'/attempt',student,{props:[props[0],{...props[1],label:''}],rels:[],phase:'annotate',revision:attempt.revision,submit:false});
  const p=await pageFor(student,'teaching/'+s.id);
  const requests=[],dialogs=[],gate=Promise.withResolvers(),first=Promise.withResolvers();
  p.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss();});
  await p.route('**/attempt',async route=>{
    requests.push(route.request().postDataJSON());
    if(requests.length===1){first.resolve();await gate.promise;}
    await route.continue();
  });
  await assignLabel(p,1,'SM');
  await first.promise;
  try{
    await button(p,'撤销').click();
    assert.equal(await propMark(p,1).getAttribute('data-label'),'SF');
    await button(p,'返回我的作业').click();
    assert.equal(await p.locator('.attempt').count(),1);
    assert.ok(p.url().endsWith('#teaching/'+s.id));
  }finally{gate.resolve();}
  await p.locator('.attempt-status').getByText('已保存',{exact:true}).waitFor();
  assert.deepEqual(requests.map(r=>r.props[0].label),['SM','SF']);
  assert.equal(requests[1].revision,requests[0].revision+1);
  await button(p,'返回我的作业').click();
  await button(p,'继续作业').click();
  assert.equal(await propMark(p,1).getAttribute('data-label'),'SF');
  assert.deepEqual(dialogs,[]);
  console.log('PASS  自动保存中撤销并返回，最后确认的答卷与撤销后的一致');
});

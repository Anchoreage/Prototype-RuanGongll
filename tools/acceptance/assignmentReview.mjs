import assert from 'node:assert/strict';
import {button,captureEvidence,promoteTeacher,runBrowserCheck} from './session.mjs';
import {practiceEditor} from './support/practice.mjs';

// Use a multi-line task long enough that review links must scroll the paper.
// Neither opening a review nor locating a passage should change the draft.
await runBrowserCheck(async({account,api,pageFor})=>{
  const teacher=await account('复核教师'),student=await account('复核学生');
  await promoteTeacher(api,teacher);
  const first='当事人应当依约履行。\n'.repeat(38),middle='原告已交付货物。',last='被告应当支付价款。';
  const text=first+middle+'\n'+last;
  const props=[
    {id:'a',start:0,end:first.length-1,label:'GM'},
    {id:'b',start:first.length,end:first.length+middle.length,label:'SF'},
    {id:'c',start:text.length-last.length,end:text.length,label:'SM'}
  ];
  const record={title:'货物交付',type:'合同',source:'复核定位测试',text,props,rels:[]};
  const {candidates:[candidate]}=await api('/teaching/import',teacher,{records:[record]});
  const {standard}=await api('/teaching/candidates/'+candidate.id+'/publish',teacher,{revision:candidate.revision,confirmed:true,access:'open'});
  const path='/standards/'+standard.id;
  const {attempt}=await api(path+'/claim',student,{});
  const p=await pageFor(student,'teaching/'+standard.id);
  const {studio,mode,tool,prose,marks,choose}=practiceEditor(p);
  const check=button(studio,'复核并提交'),review=p.getByRole('dialog',{name:'提交复核'});
  const submit=button(review,'提交作业并查看反馈');
  await check.click();
  assert.equal(await submit.isDisabled(),true,'空白答卷禁止提交');
  await button(review,'继续修改').click();
  const draft=[props[0],{...props[2],label:''}];
  const saved=await api(path+'/attempt',student,{revision:attempt.revision,phase:'annotate',props:draft,rels:[],submit:false});
  const oldKey='practice-position-v1:'+encodeURIComponent(student.id)+':'+encodeURIComponent('assignment:'+standard.id+':'+standard.version);
  await p.addInitScript(key=>localStorage.setItem(key,JSON.stringify({tab:'proposition',pane:1,top:180,focusId:'c'})),oldKey);
  await p.reload();
  await marks.last().waitFor();
  assert.equal(await mode('label').getAttribute('aria-pressed'),'true');
  assert.equal(await marks.last().getAttribute('aria-current'),'true','旧作业保留命题焦点');
  assert.equal(await studio.locator('.aw-paper-view').evaluate(el=>el.scrollTop),180,'旧作业保留阅读位置');
  await mode('graph').click();
  await check.click();
  assert.equal(await submit.isDisabled(),true,'缺少要素标签时禁止提交');
  await button(review,'p2').click();
  assert.equal(await mode('label').getAttribute('aria-pressed'),'true');
  assert.equal(await marks.last().getAttribute('aria-current'),'true');
  const inView=el=>el.evaluate(node=>{
    const rect=node.getBoundingClientRect(),box=node.closest('.aw-paper-view').getBoundingClientRect();
    return rect.top>=box.top && rect.top<box.bottom;
  });
  assert.ok(await inView(marks.last()),'从关系视图跳回末段');
  await check.click();
  await review.locator('.review-notes').getByText(/可按指南细分为/).filter({hasText:'GM'}).getByRole('button',{name:'p1'}).click();
  assert.equal(await tool('GM').getAttribute('aria-pressed'),'true');
  assert.ok(await tool('GM-L').isVisible());
  assert.ok(await inView(marks.first()),'定位可细分的父类型');
  await check.click();
  await review.locator('.review-gaps button').click();
  assert.equal(await mode('cut').getAttribute('aria-pressed'),'true');
  assert.equal(await prose.textContent(),text);
  const selection=await prose.evaluate(el=>{
    const [range]=CSS.highlights.get('reading-gap');
    const rect=range.getBoundingClientRect(),box=el.closest('.aw-paper-view').getBoundingClientRect();
    return [range.toString(),rect.top>=box.top && rect.top<box.bottom];
  });
  assert.deepEqual(selection,[middle,true]);
  assert.deepEqual((await api(path,student)).attempt,saved.attempt);
  await captureEvidence(studio,'作业复核定位未切原文');
  await mode('label').click();
  await choose('SM');
  await marks.last().click();
  await check.click();
  assert.ok(await submit.isEnabled(),'允许保留未切原文，未连线提示不阻止提交');
  await submit.click();
  await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
  assert.equal((await api(path,student)).attempt.status,'submitted');
  console.log('PASS  空白和缺标禁止提交，跨视图复核定位、细分类型、原文空隙和可选检查');
});

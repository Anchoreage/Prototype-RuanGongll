import assert from 'node:assert/strict';
import {runBrowserCheck,button,captureEvidence,promoteTeacher} from './session.mjs';
import {glyph,practiceEditor} from './support/practice.mjs';

await runBrowserCheck(async({api,account,pageFor})=>{
  const teacher=await account('授课教师'),first=await account('先画支持'),second=await account('先画同一');
  await promoteTeacher(api,teacher);
  const text='原告已付款。原告已履行付款义务。被告应交货。';
  const props=[{id:'x',label:'SF',start:0,end:6},{id:'y',label:'SF',start:6,end:16},{id:'z',label:'SM',start:16,end:text.length}];
  const rels=[{id:'i',type:'I',sources:['x','y'],target:null},{id:'s',type:'S',sources:['y'],target:'z'}];
  const {candidates:[c]}=await api('/teaching/import',teacher,{records:[{text,title:'同一命题引用测试',type:'普通裁判文书',source:'课堂复测用合成样本',props,rels}]});
  const {standard}=await api('/teaching/candidates/'+c.id+'/publish',teacher,{revision:c.revision,confirmed:true});
  await api('/teaching/assign',teacher,{userIds:[first.id,second.id],standardIds:[standard.id]});
  const path='/standards/'+standard.id;

  async function answer(student,supportFirst){
    const p=await pageFor(student,'teaching');
    await button(p,'查看任务').click();
    await button(p,'领取作业').click();
    const {studio,prose,marks,mode,choose,node}=practiceEditor(p);
    await choose('cut');
    for(const {start,end} of props.toReversed()){
      await p.mouse.click(...await glyph(prose,start));
      await p.mouse.click(...await glyph(prose,end-1));
    }
    assert.deepEqual(await marks.allTextContents(),props.map(p=>text.slice(p.start,p.end)),'逆序切割仍按原文编号');
    await mode('label').click();
    for(const [i,{label}] of props.entries()){
      await choose(label);await marks.nth(i).click();
    }
    await mode('graph').click();
    const merged=node('p1/p2');
    const support=node(supportFirst?'r1':'r2');
    if(supportFirst){
      await choose('S');await node('p1').click();await node('p3').click();
      assert.equal(await support.getAttribute('aria-description'),'S(p1, p3)');
    }
    await choose('I');await node('p2').click();await node('p1').click();
    await merged.waitFor();
    await studio.locator('svg [data-identity-motion]').waitFor({state:'detached'});
    assert.equal(await studio.locator('.graph-object.prop').count(),2,'同一组应合成一个节点');
    assert.equal(await studio.locator('.aw-entry').count(),3,'原文仍可独立定位三段');
    if(!supportFirst){
      await choose('S');await merged.click();await node('p3').click();
    }
    assert.equal(await support.getAttribute('aria-description'),'S(p2, p3)','支持关系应使用同一组代表命题');
    if(supportFirst){
      await button(studio,'作业选项').click();
      await button(studio,'保存作业草稿').click();
      await p.locator('.attempt-status').filter({hasText:'作业草稿已保存'}).waitFor();
      const {attempt:draft}=await api(path,student);
      assert.deepEqual(draft.rels[0].sources,[draft.props[0].id],'草稿保留原始端点以便解散同一组');
      await p.reload();await merged.waitFor();
      assert.equal(await support.getAttribute('aria-description'),'S(p2, p3)');
      await captureEvidence(studio,'同一命题合并与支持');
    }
    await button(studio,'复核并提交').click();
    await button(p.getByRole('dialog',{name:'提交复核'}),'提交作业并查看反馈').click();
    await p.getByRole('heading',{name:'逐项反馈'}).waitFor();
    const {attempt}=await api(path,student);
    assert.equal(attempt.status,'submitted');
    assert.deepEqual(attempt.rels.map(r=>r.type),supportFirst?['S','I']:['I','S']);
    const [a,b,c]=attempt.props;
    const link=attempt.rels.find(r=>r.type==='S');
    assert.deepEqual(attempt.rels.find(r=>r.type==='I').sources,[a.id,b.id]);
    assert.deepEqual(link.sources,[b.id],'正式提交后将支持起点归一到 p2');
    assert.equal(link.target,c.id);
    assert.equal(attempt.feedback.summary.elements.labelCorrect,3);
    assert.deepEqual(attempt.feedback.summary.relations,{expected:2,actual:2,correct:2,missing:0,extra:0});
    if(supportFirst)await captureEvidence(p.locator('.teach-feedback'),'同一关系反馈');
    await p.close();
  }
  await answer(first,true);
  await answer(second,false);
  console.log('PASS  逆序切割、同一合并、草稿端点恢复与正式提交归一，先画支持和先画同一均得满分');
});

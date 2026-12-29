import assert from 'node:assert/strict';
import {GUIDE_EXAMPLE as sample} from '../../src/data.js';
import {button,promoteTeacher,runBrowserCheck} from './session.mjs';
import {practiceEditor} from './support/practice.mjs';
import {checkLayout,controls,screenshot} from './support/layout.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const teacher=await account('刷标教师');
  await promoteTeacher(api,teacher);
  const record={title:'劳务合同纠纷',text:sample.text,type:'合同',props:sample.props,rels:sample.rels,source:'测试样例'};
  const {candidates:[candidate]}=await api('/teaching/import',teacher,{records:[record]});
  const {standard}=await api('/teaching/candidates/'+candidate.id+'/publish',teacher,{revision:candidate.revision,access:'open',confirmed:true});
  const path='/standards/'+standard.id;
  for(const [width,height] of [[1365,920],[390,844],[320,640]]){
    const student=await account('刷标学生'+width);
    const {attempt}=await api(path+'/claim',student,{});
    const props=sample.props.map(p=>({...p,label:''}));
    await api(path+'/attempt',student,{props,rels:[],phase:'annotate',revision:attempt.revision,submit:false});
    const mobile=width<600;
    const p=await pageFor(student,'teaching/'+standard.id,{mobile,viewport:{width,height}});
    const {studio,marks,mode,tool,choose,row,node}=practiceEditor(p);
    const action=loc=>mobile?loc.tap():loc.click();
    const press=name=>action(button(studio,name));
    const mark=n=>action(marks.nth(n-1));
    const labels=()=>marks.evaluateAll(nodes=>nodes.map(el=>el.dataset.label));
    const selected=control=>control.getAttribute('aria-pressed');
    await action(mode('label'));
    assert.equal(await marks.count(),props.length);
    assert.equal((await controls(studio.locator(mobile?'.aw-quick button[data-tool]':'.aw-grid button'))).length,4);
    await choose('GM-L');
    if(mobile){
      assert.ok(await tool('GM-L').isHidden(),'在完整工具板选择子类后应收起工具板');
      assert.equal(await button(studio,'完整工具板').innerText(),'GM-L');
    }
    await mark(1);await mark(2);
    assert.deepEqual((await labels()).slice(0,2),['GM-L','GM-L']);
    await press('撤销');
    assert.deepEqual((await labels()).slice(0,2),['GM-L',''],'每次刷标单独撤销');
    await press('重做');
    if(mobile)await press('浏览命题');
    await action(row(3));
    assert.equal(await marks.nth(2).getAttribute('aria-current'),'true');
    assert.equal(await marks.nth(2).getAttribute('data-label'),'','浏览定位不能修改标签');
    assert.equal(await selected(tool('GM-L')),'true','浏览定位不取消画笔');
    await mark(3);
    assert.deepEqual((await labels()).slice(0,3),['GM-L','GM-L','GM-L']);
    if(!mobile)await row(3).evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
    await screenshot(p,'连续刷标-'+width);
    await choose('select');
    await mark(4);
    await choose('SF');
    assert.equal(await marks.nth(3).getAttribute('data-label'),'','选工具不修改已定位的片段');
    await mark(4);
    assert.equal(await marks.nth(3).getAttribute('data-label'),'SF');
    await choose('erase');
    await mark(2);
    assert.equal(await marks.nth(1).getAttribute('data-label'),'');
    await p.keyboard.press('Escape');
    assert.equal(await selected(tool('select')),'true','Esc 应停用橡皮擦');
    await mark(3);
    const before=await labels();
    assert.equal(before[2],'GM-L');
    for(const [key,code] of [['1','SF'],['3','GF'],['4','GM'],['2','SM']]){
      await p.keyboard.press(key);
      assert.equal(await selected(tool(code,mobile)),'true',key+' 选择 '+code);
    }
    assert.deepEqual(await labels(),before,'数字快捷键只切换画笔');
    if(mobile){
      await press('完整工具板');
      assert.equal(await selected(tool('SM')),'true');
      await press('关闭工具');
      assert.equal(await selected(tool('SM',true)),'true','完整工具板与快捷栏应保持一致');
    }
    await mark(2);
    const expected=props.map((_,i)=>['GM-L','SM','GM-L','SF'][i]||'');
    assert.deepEqual(await labels(),expected);
    await checkLayout(p,'课堂刷标 '+width);
    await action(mode('cut'));await choose('select');await mark(1);
    await p.keyboard.press('2');
    assert.equal(await selected(tool('select',mobile)),'true','切割视图不启用标注快捷键');
    await action(mode('graph'));await choose('S');await action(node('p1'));
    await p.keyboard.press('2');
    assert.equal(await selected(tool('S',mobile)),'true','关系视图不启用标注快捷键');
    assert.equal(await selected(node('p1')),'true','数字键不能取消连线起点');
    await choose('select');
    await action(mode('label'));
    assert.deepEqual(await labels(),expected,'跨视图浏览与快捷键不应覆盖任何标签');
    await p.keyboard.press('Control+s');
    await p.locator('.attempt-status').filter({hasText:'作业草稿已保存'}).waitFor();
    const {attempt:saved}=await api(path,student);
    assert.deepEqual(saved.props.map(prop=>prop.label),expected);
    assert.deepEqual(saved.rels,[],'取消的连线不能写入作业');
    await p.context().close();
  }
  console.log('PASS  桌面及手机连续刷标、工具切换、逐次撤销、数字快捷键、跨视图隔离与草稿保存');
});

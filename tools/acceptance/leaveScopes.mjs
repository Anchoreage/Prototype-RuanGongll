import assert from 'node:assert/strict';
import {button,field,promoteTeacher,runBrowserCheck} from './session.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const teacher=await account('独立编辑区');
  await promoteTeacher(api,teacher);
  const record={title:'待核校样本',type:'教学样例',text:'约定有效。',source:'课堂练习',
    props:[{id:'p1',label:'SM',start:0,end:5}],rels:[]};
  await api('/teaching/import',teacher,{records:[record]});
  const page=await pageFor(teacher,'teaching/new');
  const click=name=>button(page,name).click();
  const option=async name=>{await click('核校选项');await click(name);};
  const prompts=[];
  page.on('dialog',async dialog=>{prompts.push(dialog.message());await dialog.dismiss();});
  await field(page,'批量选择文书或定稿文件').setInputFiles({name:'合同纠纷.txt',mimeType:'text/plain',
    buffer:Buffer.from('正文\n本院认为，双方已签字。\n综上，合同有效。\n依照有关规定，判决如下：\n附文。')});
  const submit=button(page,'导入所选候选');
  await page.locator('.teaching-editor .button.primary:enabled').first().waitFor();
  assert.ok(await submit.isEnabled());
  await click('核校候选');
  await option('题面与教学解析');
  await field(page,'候选标题').fill('核校后的标题');
  await click('关闭详情');
  await click('工作概览');
  assert.equal(prompts.length,1);
  assert.match(prompts[0],/2 处/);
  await option('放弃本次编辑并返回候选列表');
  assert.equal(prompts.length,2);
  assert.match(prompts[1],/教学候选/);
  await option('保存候选校正');
  await page.getByText('已保存候选校正。',{exact:true}).waitFor();
  await option('返回候选列表');
  assert.ok(await submit.isEnabled());
  assert.equal(prompts.length,2,'只返回上层时保留待导入材料，不提示放弃');
  await click('已发布');
  assert.equal(prompts.length,3);
  assert.match(prompts[2],/未导入的教学材料/);
  assert.ok(await submit.isEnabled());
  assert.equal(new URL(page.url()).hash,'#teaching/new');
  console.log('PASS  教学材料和候选校正独立登记，保存与关闭子稿不解除上层保护');
});

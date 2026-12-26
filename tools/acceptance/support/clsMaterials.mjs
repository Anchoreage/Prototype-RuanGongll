import assert from 'node:assert/strict';
import {button,field,promoteTeacher,runBrowserCheck} from '../session.mjs';
import {checkLayout,screenshot,settled} from './layout.mjs';

await runBrowserCheck(async({api,account,pageFor})=>{
  const teacher=await account('教师验收'),student=await account('学生验收');
  await promoteTeacher(api,teacher);
  const sizes=[[1365,920],[390,844],[320,640],[568,320]];
  async function materials(options,name){
    const p=await pageFor(teacher,'teaching/new',options);
    const candidates=p.getByRole('heading',{name:'我的教学候选'});
    await button(p,'全选内置样例').waitFor();
    const gate=Promise.withResolvers();
    await p.route('**/api/teaching/catalog',async route=>{await gate.promise;await route.continue();});
    await p.reload();
    await p.getByText('正在读取候选…',{exact:true}).waitFor();
    await settled(p);
    const before=await candidates.boundingBox();
    assert.ok(before);
    await screenshot(p,'备课-读取-'+name);
    await p.waitForTimeout(800);
    gate.resolve();
    await p.locator('.teach-pick-list input').first().waitFor();
    await settled(p);
    assert.deepEqual(await candidates.boundingBox(),before,'教学候选不应被异步表单推移');
    await screenshot(p,'备课-就绪-'+name);
    await checkLayout(p,'备课-'+name);
    await p.route('**/api/teaching/catalog',route=>route.fulfill({status:503,json:{error:'读取失败'}}),{times:1});
    await p.reload();
    await p.getByRole('alert').filter({hasText:'读取失败'}).waitFor();
    await settled(p);
    assert.deepEqual(await candidates.boundingBox(),before);
    await button(p,'刷新候选列表').click();
    await p.locator('.teach-pick-list input').first().waitFor();
    await checkLayout(p,'备课重试-'+name);
    await p.context().close();
  }
  async function preview(options,name){
    const p=await pageFor(student,'guide',options);
    const choose=button(p,'选择文件'),heading=p.locator('main>.guide-heading');
    await choose.waitFor();
    await p.locator('.login-welcome').waitFor({state:'hidden'});
    await choose.scrollIntoViewIfNeeded();
    const before=await heading.boundingBox();
    const pending=p.waitForEvent('filechooser');
    await choose.click();
    const chooser=await pending;
    await p.waitForTimeout(850);
    await chooser.setFiles({name:'法院案例标注指南.txt',mimeType:'text/plain',buffer:Buffer.from('待核对指南')});
    const dialog=p.getByRole('dialog',{name:'导入预览'});
    await field(dialog,'指南版本').waitFor();
    await settled(p);
    assert.deepEqual(await heading.boundingBox(),before);
    assert.ok(await dialog.evaluate(el=>[el,...el.querySelectorAll('div,section')].every(x=>x.scrollWidth<=x.clientWidth+1 || getComputedStyle(x).overflowX==='auto')),'导入预览横向溢出');
    const submit=button(dialog,'确认规则并新建练习');
    async function restingBox(){
      // Compare both states outside the theme's 1px hover lift.
      await p.mouse.move(1,1);
      await settled(p);
      await submit.evaluate(el=>Promise.all(el.getAnimations().map(animation=>animation.finished)));
      return submit.boundingBox();
    }
    const initial=await restingBox();
    assert.ok(initial);
    await screenshot(p,'指南预览-'+name);
    await submit.click();
    await dialog.getByRole('alert').waitFor();
    assert.deepEqual(await restingBox(),initial);
    await p.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    assert.deepEqual(await heading.boundingBox(),before);
    assert.ok(await choose.evaluate(el=>el===document.activeElement));
    await checkLayout(p,'指南预览-'+name);
    await p.locator('.import-area input').setInputFiles({name:'复用指南.txt',mimeType:'text/plain',buffer:Buffer.from('正文')});
    await field(dialog,'指南版本').fill('v1.2');
    await submit.click();
    await p.locator('.aw-studio .aw-prose').waitFor();
    assert.ok(p.url().endsWith('#work'));
    await checkLayout(p,'启用指南-'+name);
    await p.context().close();
  }
  for(const [width,height] of sizes){
    const options={viewport:{width,height},mobile:width<900};
    await Promise.all([materials(options,width),preview(options,width)]);
  }
},{deviceScaleFactor:1});

import assert from 'node:assert/strict';
import {button,captureEvidence,runBrowserCheck} from './session.mjs';
import {DEFAULT_GUIDE,isPropositionLabel} from '../../src/data.js';

await runBrowserCheck(async ({account,pageFor})=>{
  await account('初始化管理员');
  const student=await account('自主练习学生');
  const t=await pageFor(student,'guide');
  await t.locator('.login-welcome').waitFor({state:'hidden'});
  const guide={...DEFAULT_GUIDE,version:'v1.1',subtypes:undefined,
    tags:DEFAULT_GUIDE.tags.filter(t=>isPropositionLabel(t.code))};
  await t.locator('.import-area input[type=file]').setInputFiles({
    name:'旧版指南.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(guide))
  });
  await button(t,'确认规则并新建练习').click();
  for(const reload of [false,true]){
    if(reload){
      await t.reload();
      await t.locator('.login-welcome').waitFor({state:'hidden'});
    }
    await button(t,'练习选项').click();
    await button(t,'查看指南').click();
    const dialog=t.getByRole('dialog',{name:'标注指南 · v1.1'});
    await dialog.waitFor();
    assert.deepEqual(await dialog.locator('dl dt').allTextContents(),[...guide.tags,...guide.relations].map(t=>t.code));
    assert.equal(await t.locator('.recovery').count(),0);
    if(reload)await captureEvidence(dialog,'legacy-guide');
    await button(dialog,'继续练习').click();
    await dialog.waitFor({state:'hidden'});
  }
});

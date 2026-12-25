import assert from 'node:assert/strict';
import {assertStudioTheme,button,checkEntrySizes,closeLogin,explore,field,openLogin,promoteLead,runBrowserCheck} from './session.mjs';

await runBrowserCheck(async({account,api,pageFor})=>{
  const visitor=await pageFor(null,'overview');
  await visitor.emulateMedia({reducedMotion:'reduce'});
  await assertStudioTheme(visitor);
  // Retired preferences must have no effect, including on a fresh load.
  await visitor.evaluate(()=>localStorage.setItem('argument-showcase-theme-v1','retired'));
  await visitor.reload();
  await checkEntrySizes(visitor);
  await visitor.setViewportSize({width:1365,height:920});
  await explore(visitor);
  await assertStudioTheme(visitor);
  const login=await openLogin(visitor,'right');
  await field(login,'用户名').fill('统一工作台');
  await assertStudioTheme(visitor);
  assert.equal(await field(login,'用户名').inputValue(),'统一工作台');
  await closeLogin(visitor,true);

  const lead=await account('主题验收负责人');
  await promoteLead(api,lead);
  const p=await pageFor(lead,'manage');
  await button(p,'创建案件').waitFor();
  await assertStudioTheme(p);
  await button(p,'管理案件指南').click();
  await field(p,'新版本号').waitFor();
  await assertStudioTheme(p);
  console.log('PASS  访客、登录、案件工作台与指南固定使用 legaltech，忽略旧偏好');
});

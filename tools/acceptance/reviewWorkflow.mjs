import assert from 'node:assert/strict';
import {runBrowserCheck,promoteLead,captureEvidence} from './session.mjs';
import {GUIDE_EXAMPLE as example} from '../../src/data.js';

await runBrowserCheck(async({account,api,pageFor})=>{
  const owner=await account('裁定甲'),a=await account('标注甲'),b=await account('标注乙');
  await promoteLead(api,owner);
  let item=(await api('/cases',owner,{title:example.title,type:'裁判文书',text:example.text,annotatorIds:[a.id,b.id],reviewerId:owner.id})).case;
  const update=async(who,action,payload)=>{item=(await api('/cases/'+item.id+'/'+action,who,{...payload,revision:item.revision})).case;};
  const spans=example.props.map(({start,end})=>({start,end}));
  await update(a,'cuts',{spans,submit:true});
  const p=await pageFor(a,'cases/'+item.id);
  const current=p.locator('.workflow-steps [aria-current]');
  assert.match(await current.innerText(),/本人已交/);
  assert.equal(await p.locator('.workflow-steps li').count(),4);
  await p.locator('.login-welcome').waitFor({state:'hidden'});
  await p.setViewportSize({width:320,height:640});
  assert.ok(await p.locator('.workflow-steps').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await captureEvidence(p.locator('body'),'review-stage');
  console.log('PASS  案件四段进度、当前状态及手机宽度');
});

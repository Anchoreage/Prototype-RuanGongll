import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {unzipSync,strFromU8} from 'fflate';
import assert from 'node:assert/strict';
import {button,captureEvidence,field,runBrowserCheck,selectTheme,promoteLead} from './session.mjs';
import {validateCaseReference} from '../../src/caseReference.js';

// Synthetic load test. First and last UI selections exercise range visibility,
// while the API populates the intervening paragraphs for end-to-end export.
for(const pages of [2,10])await runBrowserCheck(async({account,api,pageFor})=>{
  const teacher=await account('长文裁定人'),a=await account('长文试标人');
  await promoteLead(api,teacher);
  const t=await pageFor(teacher,'manage');
  await button(t,'创建案件').click();
  const fixtures=process.env.QA_DOCUMENTS||fileURLToPath(new URL('../../tests/fixtures',import.meta.url));
  const filename=pages===10?'十页合成文书.pdf':'两页合成文书.pdf';
  const begin=performance.now();
  await field(t,'从文书导入').setInputFiles(fixtures+'/'+filename);
  await t.waitForFunction(name=>document.querySelector('[aria-label="文书来源"]')?.value===name,filename);
  const text=await field(t,'裁判理由').inputValue();
  const elapsed=Math.round(performance.now()-begin);
  if(pages===10)assert.equal(text.length,9223);
  assert.ok(text.endsWith(pages===10?'第10页末句，应按照约定履行。':'第2页第30段，双方签署的合同已经履行，相关证明材料已提交。'));
  await button(t,'下一步，分派人员').click();
  await field(t,'标注模式').selectOption('one');
  await field(t,'标注员 A').selectOption(a.id);await field(t,'裁定者').selectOption(teacher.id);
  await button(t,'下一步，核对分派').click();
  const created=t.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/api/cases'));
  await button(t,'创建并分配').click();
  const item=(await (await created).json()).case;
  const spans=Array.from(text.matchAll(/[^。\s][^。]*。/gu),m=>({start:m.index,end:m.index+m[0].length}));
  assert.equal(spans.length,30*pages);
  const p=await pageFor(a,'cases');
  await selectTheme(p,'classic','经典原版');
  await p.locator('[data-open-case]').click();
  const source=field(p,'裁判理由原文');
  const dossier=p.locator('.classic-dossier-spine');
  const at=percent=>dossier.getByText(percent+'%',{exact:true}).waitFor();
  await at(0);
  await source.evaluate(el=>el.scrollTop=Math.ceil((el.scrollHeight-el.clientHeight)/2));
  await at(50);
  await captureEvidence(p.locator('.classic-dossier'),'卷宗阅读进度-'+pages+'页');
  await source.evaluate(el=>el.scrollTop=el.scrollHeight);
  await at(100);
  await source.evaluate(el=>el.scrollTop=0);
  await at(0);
  for(const span of [spans[0],spans.at(-1)]){
    await source.evaluate((el,{start,end})=>{el.focus();el.setSelectionRange(start,end);},span);
    await button(p,'加入所选片段').click();
  }
  await button(p,'定位片段 2').click();
  assert.ok(await source.evaluate(el=>el.scrollTop>0 && el.selectionEnd===el.value.length));
  await at(100);
  const path='/cases/'+item.id;
  let revision=item.revision;
  const act=async(actor,action,body)=>{
    const c=(await api(path+'/'+action,actor,{revision,...body})).case;
    revision=c.revision;
  };
  await act(a,'cuts',{spans,submit:true});await act(teacher,'unify',{spans});
  const props=spans.map((r,i)=>({...r,id:'t'+i,label:(i+1)%30?'SF':'SM'}));
  await act(a,'elements',{props,submit:true});await act(teacher,'approve-elements',{});
  const rels=Array.from({length:pages},(_,i)=>({type:'S',id:'r'+i,sources:['t'+(i*30)],target:'t'+(i*30+29)}));
  await act(a,'annotations',{props,rels,submit:true});
  await act(teacher,'finalize',{sourceUserId:a.id,reason:'长文负载测试，仅测试坐标及输出稳定性'});
  // The case account lives in session storage. Preferences may be blocked.
  await t.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError');}}));
  const detailURL=t.url();
  await t.reload();
  await button(t,'返回案件列表').waitFor();
  assert.equal(t.url(),detailURL);
  await t.locator('.case-figures figure').nth(pages-1).waitFor();
  const stamp=performance.now(),dl=t.waitForEvent('download');
  await button(t,'下载定稿成果包').click();
  const zip=unzipSync(await readFile(await(await dl).path()));
  const download=Math.round(performance.now()-stamp);
  const record=JSON.parse(strFromU8(zip['result.json']));
  assert.equal(validateCaseReference(record),null);
  assert.equal(record.text,text);assert.deepEqual(record.final.props.at(-1),props.at(-1));
  assert.equal(Object.keys(zip).filter(k=>k.endsWith('.svg')).length,pages);
  console.log('PASS  '+filename+'，'+text.length+' UTF-16 单元，首尾定位、'+spans.length+' 要素和 '+pages+' 图完整回读。导入 '+elapsed+' ms，下载与解压 '+download+' ms');
});

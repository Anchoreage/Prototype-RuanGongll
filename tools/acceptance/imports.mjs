import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {button,field,runBrowserCheck} from './session.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const t=await account('文书教师');
  const p=await pageFor(t,'cases');
  const expected='双方已签字。\n综上，合同有效。';
  const raw='正文\r\n本院认为，'+expected+'\n依照有关规定，判决如下：\n附文。';
  const file={name:'合同纠纷.txt',mimeType:'text/plain',buffer:Buffer.from(raw)};
  await button(p,'创建案件').click();
  {
    const fixtures=process.env.QA_DOCUMENTS || fileURLToPath(new URL('../../tests/fixtures',import.meta.url));
    for(const [name,end] of [['参考案例.docx','法院依法作出如上判决。'],['十页合成文书.pdf','第10页末句，应按照约定履行。']]){
      const start=performance.now();
      await field(p,'从文书导入').setInputFiles(fixtures+'/'+name);
      await p.waitForFunction(name=>document.querySelector('[aria-label="文书来源"]')?.value===name,name);
      const text=await field(p,'裁判理由').inputValue();
      assert.ok(text.endsWith(end),text.slice(-60));
      console.log(name,text.length,'UTF-16 units',Math.round(performance.now()-start),'ms');
    }
  }
  await field(p,'从文书导入').setInputFiles(file);
  await p.waitForFunction(()=>document.querySelector('[aria-label="文书来源"]')?.value==='合同纠纷.txt');
  assert.equal(await field(p,'裁判理由').inputValue(),expected);
  await p.getByText('查看文书全文并调整范围').click();
  await field(p,'文书全文').evaluate(el=>el.setSelectionRange(el.value.indexOf('综上'),el.value.indexOf('依照')-1));
  await button(p,'使用所选文字').click();
  assert.equal(await field(p,'裁判理由').inputValue(),'综上，合同有效。');
  await button(p,'恢复初始范围').click();
  assert.equal(await field(p,'裁判理由').inputValue(),expected);
  p.once('dialog',d=>d.accept());
  await button(p,'教学任务').click();await button(p,'管理教学样例').click();
  await field(p,'批量选择文书或定稿文件').setInputFiles(file);
  await p.locator('summary').filter({hasText:'合同纠纷'}).click();
  assert.equal(await field(p,'裁判理由').inputValue(),expected);
  await field(p,'裁判理由').fill('人工校正。');
  await button(p,'导入所选候选').click();
  await p.getByText(/新增 1 份候选/).waitFor();
  const {candidates:[candidate]}=await api('/teaching/candidates',t);
  const result=(await api('/teaching/candidates/'+candidate.id,t)).candidate;
  assert.equal(result.text,'人工校正。');
  assert.equal(result.original,undefined);
  console.log('PASS  保留独立总结句、人工重选、恢复提取和教学导入前校正');
});

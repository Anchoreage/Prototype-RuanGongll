import {DEFAULT_GUIDE} from '../../src/data.js';
import {zipSync,strToU8} from 'fflate';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {button,field,runBrowserCheck,promoteLead,promoteTeacher,selectIdentity} from './session.mjs';

await runBrowserCheck(async ({account,api,pageFor})=>{
  const t=await account('文书教师');
  await promoteLead(api,t);
  await promoteTeacher(api,t);
  await api('/guides',t,{...DEFAULT_GUIDE,basedOn:DEFAULT_GUIDE.version,version:'v2.0'});
  const p=await pageFor(t,'manage');
  const expected='双方已签字。\n综上，合同有效。';
  const raw='正文\r\n本院认为，'+expected+'\n依照有关规定，判决如下：\n附文。';
  const file={name:'合同纠纷.txt',mimeType:'text/plain',buffer:Buffer.from(raw)};
  await button(p,'创建案件').click();
  await p.locator('summary').filter({hasText:'案件基本信息'}).click();
  await field(p,'案由').fill('原始字段');
  await field(p,'案由').clear();
  await field(p,'审级').fill('二审');
  await field(p,'裁判理由').fill('案由：劳动合同纠纷\n一审\n本院认为，约定有效。\n裁判结果类型：部分支持');
  await button(p,'从粘贴全文提取裁判理由').click();
  assert.equal(await field(p,'案由').inputValue(),'劳动合同纠纷');
  assert.equal(await field(p,'裁判结果类型').inputValue(),'部分支持');
  assert.equal(await field(p,'审级').inputValue(),'二审');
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
  const box='<w:p><w:r><w:t>框内文字</w:t></w:r></w:p>';
  const xml='<w:document xmlns:w="word" xmlns:mc="compat"><w:body><w:p><w:r><w:t>开头</w:t>'+
    '<mc:AlternateContent><mc:Choice>'+box+'</mc:Choice><mc:Fallback>'+box+'</mc:Fallback></mc:AlternateContent>'+
    '<w:t>末尾</w:t></w:r></w:p></w:body></w:document>';
  await field(p,'从文书导入').setInputFiles({name:'文本框.docx',mimeType:'application/octet-stream',
    buffer:Buffer.from(zipSync({'word/document.xml':strToU8(xml)}))});
  await p.waitForFunction(()=>document.querySelector('[aria-label="文书来源"]')?.value==='文本框.docx');
  assert.equal(await field(p,'裁判理由').inputValue(),'开头\n框内文字\n末尾');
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
  await selectIdentity(p,'teacher');
  await button(p,'教学管理').click();
  await button(p,'新建教学任务').click();
  await field(p,'批量选择文书或定稿文件').setInputFiles(file);
  await field(p,'导入文书的指南').selectOption('v2.0');
  await p.locator('summary').filter({hasText:'合同纠纷'}).click();
  assert.equal(await field(p,'裁判理由').inputValue(),expected);
  await field(p,'裁判理由').fill('人工校正。');
  await button(p,'导入所选候选').click();
  await p.getByText(/新增 1 份候选/).waitFor();
  const {candidates:[candidate]}=await api('/teaching/candidates',t);
  const result=(await api('/teaching/candidates/'+candidate.id,t)).candidate;
  assert.equal(result.text,'人工校正。');
  assert.equal(result.guide.version,'v2.0');
  assert.equal(result.original,undefined);
  console.log('PASS  保留独立总结句、人工重选、恢复提取和教学导入前校正');
});

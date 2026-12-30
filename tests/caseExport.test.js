import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8, strToU8, zipSync } from 'fflate';
import { DEFAULT_GUIDE, GUIDE_EXAMPLE as example } from '../src/data.js';
import { extractReasoning, readCaseDocument } from '../src/caseDocument.js';
import { exportFilename, makeWorkbook, finalRecord } from '../src/caseExport.js';
import { buildGraphFigures } from '../src/caseGraph.js';
import { validateCaseReference } from '../src/caseReference.js';

const provenance={reviewerId:'reviewer',reviewerName:'老师',at:'2026-05-10T12:00:00Z'};
const approved = {stage:'final', id:'example',title:example.title,type:'普通裁判文书',metadata:example.metadata,text:example.text,
  guide:DEFAULT_GUIDE,boundaryDecision:{...provenance,round:1,agreement:1,method:'完整区间 Dice',reason:''},
  unified:example.props.map(({start,end})=>({start,end})),final:{...provenance,version:7,guideVersion:DEFAULT_GUIDE.version,
    choice:'accept',sourceUserId:'A',submittedVersions:['A','B'].map((userId,i)=>({userId,version:5+i,at:provenance.at})),
    reason:'核对原文',props:example.props,rels:example.rels}};

test('参与人目录仅在有数组时写入定稿，旧格式和回导校验仍兼容',()=>{
  const participantDirectory=[{userId:'A',username:'alice',displayName:'甲',roles:['annotator']}];
  const record=finalRecord({...approved,participantDirectory});
  assert.deepEqual(record.participants,participantDirectory);
  assert.equal(validateCaseReference(record),null);
  assert.equal(finalRecord(approved).participants,undefined);
  assert.equal(finalRecord({...approved,participantDirectory:{}}).participants,undefined);
});
test('定稿导出避免隐藏文件名、重复扩展名和路径字符',()=>{
  assert.equal(exportFilename(' .zip ','测试案件','ZIP'),'测试案件.zip');
  assert.equal(exportFilename('..','.zip','JSON'),'案件定稿.json');
  assert.equal(exportFilename('.冲突/文稿.ZIP','测试案件','XLSX'),'冲突_文稿.xlsx');
  assert.equal(exportFilename('文稿.txt','','TXT'),'文稿.txt');
});
test('课程原始文书可提取为完整示例，定稿 JSON 及成果包可以作为新任务资料回导', async()=>{
  const raw=await readFile(new URL('../public/examples/余某、徐某劳务合同纠纷.txt',import.meta.url),'utf8');
  assert.equal(extractReasoning(raw),example.text);
  const record=finalRecord(approved), json=strToU8(JSON.stringify(record));
  for (const [name,bytes] of [['final.json',json],['final.zip',zipSync({'result.json':json})]]) {
    const imported=await readCaseDocument(new File([bytes],name));
    assert.equal(imported.text,approved.text);
    assert.deepEqual(imported.reference,record);
  }
  assert.throws(()=>finalRecord({...approved,stage:'review'}));
});
test('历史裁定须与原文区间、指南和所引用版本一致，JSON 与 ZIP 导入均检查关系端点',async()=>{
  const record=finalRecord(approved);
  for(const damage of [
    r=>{r.offsetEncoding='UTF-8';},r=>{r.interval='[start,end]';},
    r=>{r.final.props[0]=null;},r=>{r.final.props[0].label='未知';},
    r=>{r.unified[0].end=r.text.length+1;},r=>{r.unified[0].start=1;},
    r=>{r.final.props[0].start=r.final.props[1].start;},
    r=>{r.guide.tags[1].code=r.guide.tags[0].code;},r=>{r.final.guideVersion='与指南不同';},
    r=>{r.final.rels[0].id=r.final.props[0].id;},r=>{r.final.rels[0].sources=['无效'];},
    r=>{r.final.submittedVersions=[];},r=>{r.final.sourceUserId='没有提交的人';},
    r=>{r.metadata.案号={};},r=>{r.boundaryDecision.agreement=0.8;}
  ]) {
    const corrupted=structuredClone(record);
    damage(corrupted);
    assert.equal(typeof validateCaseReference(corrupted),'string');
  }
  const invalid=structuredClone(record);
  invalid.final.rels[0].sources=['P1','missing'];
  const json=strToU8(JSON.stringify(invalid));
  for(const [name,bytes] of [['bad.json',json],['bad.zip',zipSync({'result.json':json})]]) {
    await assert.rejects(()=>readCaseDocument(new File([bytes],name)),/起点或成员/);
  }
});
test('v1.2 指南的两个独立论证分别绘图，J 与 M 共用节点，同一关系共框',()=>{
  const figures=buildGraphFigures(example.props,example.rels);
  assert.equal(figures.length,2);
  assert.equal(figures[0].svg.match(/<circle /g).length,5);
  assert.equal(figures[1].svg.match(/<circle /g).length,3);
  assert.match(figures[1].svg,/>p13</);
  const ident=buildGraphFigures(example.props.slice(0,2),[{id:'I1',type:'I',sources:['P1','P2'],target:null}]);
  assert.match(ident[0].svg,/>p1\/p2</);
});
test('Excel 产物包含要素坐标、两级标签、结构化关系和关系矩阵',()=>{
  const files=unzipSync(makeWorkbook(finalRecord(approved)));
  assert.match(strFromU8(files['xl/workbook.xml']),/关系矩阵/);
  const props=strFromU8(files['xl/worksheets/sheet2.xml']);
  assert.match(props,/>GM-L</);assert.match(props,/>GM</);assert.match(props,/>p13</);
  assert.match(strFromU8(files['xl/worksheets/sheet3.xml']),/S\(p11, p13\)/);
});

test('逐项裁定、重新标注和整稿采纳在 JSON 和 Excel 中可区分，匿名版不写入裁定人姓名',async()=>{
  for(const [choice,itemized,label] of [['accept',false,'采用提交版本'],['relabel',false,'自由重标'],['relabel',true,'逐项裁定']]){
    const record=finalRecord({...approved,itemized,itemDecision:{private:'裁定细节'},
      final:{...approved.final,choice,sourceUserId:choice==='accept'?'A':null}});
    assert.equal(record.itemized??false,itemized);
    assert.equal(record.itemDecision,undefined);
    assert.equal(validateCaseReference(record),null);
    assert.doesNotMatch(JSON.stringify(record),/老师|裁定细节/);
    const workbook=unzipSync(makeWorkbook(record));
    const sheet=strFromU8(workbook['xl/worksheets/sheet1.xml']);
    assert.ok(sheet.includes(label));
    assert.doesNotMatch(sheet,/老师|裁定细节/);
    assert.ok(sheet.includes(record.final.reviewerName));
    const imported=await readCaseDocument(new File([JSON.stringify(record)],'定稿.json'));
    assert.deepEqual(imported.reference,record);
  }
  const accepted=finalRecord(approved);
  assert.match(validateCaseReference({...accepted,itemized:true}),/逐项裁定/);
  assert.match(validateCaseReference({...accepted,participants:[]}),/匿名/);
});

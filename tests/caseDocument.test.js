import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {strFromU8,unzipSync} from 'fflate';
import {extractReasoning,prepareDocument,readDocumentBatch,reviewedBatch,reviewedDocument,missingMetadata,documentProblem} from '../src/caseDocument.js';
import {COURSE_CASE} from '../src/courseCase.js';

test('换行的综上保留结论，剔除含判决如下的整句，兼容跨页的法条引用',()=>{
  const text='合同成立。\n综上，原告的请求应予支持。';
  for(const stop of ['\n依照有关规定，判决如下：','综上所述，依照有关\n法条，判决如下：','\n裁定如下：','\n判决如下']) {
    assert.equal(extractReasoning('本院认为，'+text+stop+'\n一、准许。'),text);
  }
  assert.equal(extractReasoning('本院认为：'+text),text);
  assert.equal(extractReasoning('仅有案情，无说理标题。'),'仅有案情，无说理标题。');
});

test('修订指南三份文书的提取范围和三套案件字段',()=>{
  const bytes=readFileSync(new URL('../public/guides/法律论证结构标注与图示指南-v1.2.docx',import.meta.url));
  const xml=strFromU8(unzipSync(bytes,{filter:e=>e.name==='word/document.xml'})['word/document.xml']);
  const raw=[...xml.matchAll(/<w:p(?:\s+[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(
    ([,p])=>[...p.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(m=>m[1]).join('')
  ).join('\n');
  function example(start,end) {
    assert.ok(raw.includes(start) && raw.indexOf(end)>raw.indexOf(start));
    return prepareDocument(raw.slice(raw.indexOf(start),raw.indexOf(end)),'课堂示例','课程指南');
  }
  const ordinary=example('【文书一','从判决书示例可以看出');
  assert.equal(ordinary.text,COURSE_CASE.text);
  assert.equal(ordinary.metadata.案号,COURSE_CASE.metadata.案号);
  assert.equal(ordinary.metadata.裁判法院,COURSE_CASE.metadata.裁判法院);
  assert.equal(documentProblem(ordinary),'');
  const guide=example('【文书二','【文书三');
  assert.equal(guide.type,'指导性案例');
  assert.match(guide.text,/^法院生效裁判认为：.*不予支持。$/);
  assert.equal(guide.metadata.发布时间,'2011年12月20日');
  assert.deepEqual(missingMetadata(guide),[]);
  const ref=example('【文书三','可以看出，在指导性案例');
  assert.equal(ref.type,'参考案例');
  assert.match(ref.text,/^本案的争议焦点是[\s\S]*法院依法作出如上判决。$/);
  assert.match(ref.metadata.相关法条,/土地管理法/);
  assert.match(ref.metadata.裁判要旨,/二十年/);
});

test('专门栏目优先于案情引语，原文按文本框换行规则保留，提交仅传校正后的正文',async()=>{
  const original='基本案情\r\n一审称“本院认为，旧内容”。\r\n【裁判理由】甲。\r\n综上来看，乙。\r\n【关联索引】参照资料';
  const [doc]=await readDocumentBatch([new File([original],'案例.txt')],'参考案例');
  assert.equal(doc.original,original.replaceAll('\r\n','\n'));
  assert.equal(doc.text,'甲。\n综上来看，乙。');
  const reviewed={...doc,text:doc.original.slice(doc.original.indexOf('乙。'),doc.original.indexOf('乙。')+2)};
  for (const teaching of [true,false]) {
    const [saved]=reviewedBatch([reviewed],{teaching});
    assert.equal(saved.text,'乙。');
    for(const key of ['original','initialText','key','marker']) assert.ok(!(key in saved));
  }
});

test('批量建案逐份校验来源、日期和类型字段，保留用户自定义补充字段',()=>{
  const doc=prepareDocument('本院认为，甲。','甲','甲.txt');
  const invalid={...doc,metadata:{裁判日期:'2023-02-29'}};
  assert.throws(()=>reviewedBatch([doc,invalid]),/第 2 份文书.*裁判日期/);
  assert.throws(()=>reviewedBatch([{...doc,source:' '}],{teaching:true}),/来源/);
  assert.throws(()=>reviewedBatch([{...doc,metadata:{案由:'甲'.repeat(8001)}}]),/8000/);
  const other={...doc,type:'指导性案例',metadata:{案号:'旧类别',发布时间:'2024-02-29',备注:'补充说明'}};
  assert.deepEqual(reviewedDocument(other).metadata,{发布时间:'2024-02-29',备注:'补充说明',source:'甲.txt'});
});

test('历史定稿改正文后新案件不复用索引，教学候选仅带来源依据',async()=>{
  const zip=readFileSync(new URL('../deliverables/验收样例-余某徐某劳务合同纠纷.zip',import.meta.url));
  const [doc]=await readDocumentBatch([new File([zip],'历史.zip')]);
  assert.equal(reviewedDocument(doc).reference,doc.reference);
  assert.equal(reviewedDocument(doc,{teaching:true}),doc.reference);
  const edited={...doc,text:doc.text.slice(1)};
  assert.equal(reviewedDocument(edited).reference,undefined);
  const candidate=reviewedDocument(edited,{teaching:true});
  assert.equal(candidate.sourceReference,doc.reference);
  assert.equal(candidate.text,edited.text);
  assert.ok(!candidate.props && !candidate.rels && !candidate.schema);
});

test('普通文书识别案由和裁判结果类型，停止提取后附字段',()=>{
  const doc=prepareDocument('案由：买卖合同纠纷\n本院认为，已付款。\n裁判结果类型：部分支持','测试','');
  assert.equal(doc.metadata.案由,'买卖合同纠纷');
  assert.equal(doc.metadata.裁判结果类型,'部分支持');
  assert.equal(doc.text,'已付款。');
  assert.equal(prepareDocument('本案系租赁合同纠纷。判决如下：维持原判。','测试','').metadata.裁判结果类型,'维持原判');
});

test('GBK 文本可读，损坏的压缩包和定稿有中文提示',async()=>{
  const [doc]=await readDocumentBatch([new File([Uint8Array.of(0xd6,0xd0,0xce,0xc4)],'文书.txt')]);
  assert.equal(doc.text,'中文');
  for(const ext of ['docx','zip','json']){
    await assert.rejects(readDocumentBatch([new File(['broken'],'文书.'+ext)]),/损坏|无法解析/);
  }
});

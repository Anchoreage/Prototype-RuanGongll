import test from 'node:test';
import assert from 'node:assert/strict';
import {runnerImport} from 'vite';
import {DEFAULT_GUIDE} from '../src/data.js';
import {guideSnapshot} from '../src/guideSchema.js';
import {COURSE_CASE} from '../src/courseCase.js';
import {reviewedDocument} from '../src/caseDocument.js';

const config={configFile:false,plugins:[{
  name:'ignore-styles',enforce:'pre',
  resolveId(id){if(id.endsWith('.css'))return '\0styles';},
  load(id){if(id==='\0styles')return 'export default {}';}
}]};
const {module:{guideDiff}}=await runnerImport('./src/GuideLibrary.jsx',config);
const {module:{trackDocumentEdit}}=await runnerImport('./src/CreateCase.jsx',config);

test('指南摘要按组和代码比较规范化规则，展示定义与示例的修改并忽略顺序',()=>{
  const next=guideSnapshot(DEFAULT_GUIDE);
  next.version='v2';
  next.tags.reverse();
  assert.deepEqual(guideDiff(DEFAULT_GUIDE,next),{added:[],modified:[],removed:[]});
  const old=next.subtypes.pop();
  next.tags[0].description='重新定义';
  next.tags[0].example='示例文书';
  next.relations.push({code:old.code,name:'扩展关系',base:'S'});
  const diff=guideDiff(DEFAULT_GUIDE,next);
  assert.deepEqual(diff.removed,[{group:'subtypes',entry:old}]);
  assert.deepEqual(diff.added,[{group:'relations',entry:next.relations.at(-1)}]);
  assert.equal(diff.modified.length,1);
  assert.deepEqual(diff.modified[0].fields,['description','example']);
  assert.equal(diff.modified[0].entry.code,next.tags[0].code);
  next.relations.push({...next.relations.at(-1)});
  assert.throws(()=>guideDiff(DEFAULT_GUIDE,next),/代码重复/);
});

test('换文提醒在撤销或清空信息后消失，原文选区和新建空文书不触发，旧文本不提交',()=>{
  const doc={...COURSE_CASE,type:'普通裁判文书'};
  const changed=trackDocumentEdit(doc,{...doc,text:'另一份文书'});
  assert.equal(changed.metadataText,doc.text);
  const extracted=trackDocumentEdit(changed,{...changed,original:changed.text,text:'文书'});
  assert.equal(extracted.metadataText,doc.text);
  assert.equal(reviewedDocument(changed).metadataText,undefined);
  assert.equal(trackDocumentEdit(changed,{...changed,text:doc.text}).metadataText,undefined);
  assert.equal(trackDocumentEdit(changed,{...changed,metadata:{},source:''}).metadataText,undefined);
  assert.equal(trackDocumentEdit(doc,{...doc,text:doc.text.slice(4),original:doc.text}).metadataText,undefined);
  assert.equal(trackDocumentEdit({text:''},{text:'甲',metadata:{}}).metadataText,undefined);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_GUIDE,GUIDE_EXAMPLE,feedback,freshAttempt} from '../src/data.js';
import {guideSnapshot} from '../src/guideSchema.js';
import {exampleHint,labelChildren,labelDifference,labelHint,labelPath} from '../src/labelGuidance.js';

const gm=DEFAULT_GUIDE.tags.find(t=>t.code==='GM');
const custom=guideSnapshot({...DEFAULT_GUIDE,version:'V3',subtypes:[
  {code:'EVIDENCE',name:'证据',parent:'SF'},
  {code:'BANK',name:'银行流水',parent:'EVIDENCE'},
  {code:'LETTER',name:'函件',parent:'EVIDENCE'}
]});

test('指南示例将快捷键保存的父类与实际法律条文子类放在一起，未提供子类时无错误引导',()=>{
  assert.equal(labelPath('GM-L'),'GM 一般规范判断 → GM-L 法律条文');
  assert.match(exampleHint(gm,DEFAULT_GUIDE),/GM-L 法律条文.*按 4.*父类/);
  assert.equal(exampleHint({...gm,example:'另一个例子'},DEFAULT_GUIDE),'');
  assert.equal(exampleHint(gm,custom),'');
  assert.match(labelHint('GM'),/父类.*子类/);
  assert.doesNotMatch(labelHint('GM',custom),/子类/);
  assert.match(labelDifference('GM-L','GM',custom),/不含参考标签/);
  assert.doesNotMatch(labelHint('GM-L'),/父类/);
});

test('反馈按当前指南中的父链解释缺少子类、同父异子、细分过多和大类不同',()=>{
  assert.equal(labelPath('BANK',custom),'SF 个别事实判断 → EVIDENCE 证据 → BANK 银行流水');
  assert.deepEqual(labelChildren('SF',custom).map(t=>t.code),['EVIDENCE']);
  assert.match(labelDifference('BANK','EVIDENCE',custom),/缺少子类 BANK 银行流水/);
  assert.match(labelDifference('BANK','SF',custom),/缺少子类 EVIDENCE 证据 → BANK 银行流水/);
  assert.match(labelDifference('BANK','LETTER',custom),/子类不同/);
  assert.match(labelDifference('GM','BANK',custom),/大类不同/);
  assert.match(labelDifference('EVIDENCE','BANK',custom),/细分过多/);
  assert.equal(labelDifference('BANK','BANK',custom),'');
});

test('同一选区保存 GM 仍须细分到 GM-L 才算正确',()=>{
  const span=GUIDE_EXAMPLE.props[1];
  const attempt=label=>feedback({...freshAttempt(),props:[{...span,label}]});
  assert.equal(attempt('GM').propCorrect,0);
  assert.equal(attempt('GM-I').propCorrect,0);
  assert.equal(attempt('GM-L').propCorrect,1);
  assert.match(labelDifference('GM-L','GM'),/父类正确，缺少子类 GM-L 法律条文/);
});

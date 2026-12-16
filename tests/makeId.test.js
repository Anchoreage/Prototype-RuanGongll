import test from 'node:test';
import assert from 'node:assert/strict';
import {makeId} from '../src/makeId.js';
import {validCaseNodeId} from '../src/caseReference.js';
import {readDocumentBatch} from '../src/caseDocument.js';

function replaceCrypto(t,value){
  const original=Object.getOwnPropertyDescriptor(globalThis,'crypto');
  Object.defineProperty(globalThis,'crypto',{value,configurable:true});
  t.after(()=>Object.defineProperty(globalThis,'crypto',original));
}

test('优先使用原生 UUID',t=>{
  replaceCrypto(t,{randomUUID:()=>'native-id'});
  assert.equal(makeId(),'native-id');
});

test('局域网 HTTP 下仅有 getRandomValues 时，批量导入和要素编辑仍可生成有效 ID',async t=>{
  const bytes=globalThis.crypto.getRandomValues.bind(globalThis.crypto);
  replaceCrypto(t,{getRandomValues:bytes});
  const docs=await readDocumentBatch([new File(['甲。'],'甲.txt'),new File(['乙。'],'乙.txt')]);
  const ids=[makeId(),...docs.map(doc=>doc.key)];
  assert.equal(new Set(ids).size,3);
  for(const id of ids){
    assert.match(id,/^[a-zA-Z0-9_-]{1,80}$/);
    assert.ok(validCaseNodeId(id));
    assert.ok(validCaseNodeId('unit-'+id));
  }
});

test('缺少 Web Crypto 时，同一毫秒创建的多个本地条目仍有不同 ID',t=>{
  replaceCrypto(t,undefined);
  t.mock.method(Date,'now',()=>0);
  t.mock.method(Math,'random',()=>0.25);
  const ids=Array.from({length:100},()=>makeId());
  assert.equal(new Set(ids).size,ids.length);
  assert.ok(ids.every(validCaseNodeId));
});

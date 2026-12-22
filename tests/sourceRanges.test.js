import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldOffset,sourceDifference,sourceRange} from '../src/sourceRanges.js';

test('浏览器文本框的 CRLF 选区还原为未归一化文书中的 UTF-16 半开区间',()=>{
  const text='\r\n甲\r\n𠀀。\r\n乙\r丙\n';
  const normalized=text.replace(/\r\n?/g,'\n');
  for(let i=0;i<=normalized.length;i++){
    for(let j=i;j<=normalized.length;j++){
      const {start,end}=sourceRange(text,i,j);
      assert.equal(fieldOffset(text,start),i);
      assert.equal(fieldOffset(text,end),j);
      assert.equal(text.slice(start,end).replace(/\r\n?/g,'\n'),normalized.slice(i,j));
    }
  }
  assert.deepEqual(sourceRange(text,3,5),{start:5,end:7});
});

test('修订预览保留首尾补录、空白、换行和完整增补字符',()=>{
  const old='甲𠀀，乙。';
  assert.deepEqual(sourceDifference(old,'  序\n'+old),{start:0,removed:'',added:'  序\n'});
  assert.deepEqual(sourceDifference(old,old+'尾'),{start:old.length,removed:'',added:'尾'});
  for(const next of ['𠀁','\u{20400}']){
    assert.deepEqual(sourceDifference(old,old.replace('𠀀',next)),{start:1,removed:'𠀀',added:next});
  }
  assert.deepEqual(sourceDifference(old,'甲乙。'),{start:1,removed:'𠀀，',added:''});
});

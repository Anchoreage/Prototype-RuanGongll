import test from 'node:test';
import assert from 'node:assert/strict';
import {freshAttempt,emptyReviewChecks} from '../src/data.js';
import {restoreAttempt} from '../src/useWorkspace.js';

test('重复初始化草稿不会改写原数据，旧稿缺少阶段与复核记录时按原模式恢复',()=>{
  const saved=freshAttempt(true,undefined,'legacy');
  delete saved.stage;
  delete saved.reviewChecks;
  const expected={...saved,stage:'training',reviewChecks:emptyReviewChecks()};
  assert.deepEqual(restoreAttempt(saved),expected);
  assert.deepEqual(restoreAttempt(saved),expected);
  assert.ok(!('stage' in saved) && !('reviewChecks' in saved));
  assert.equal(restoreAttempt({...saved,submitted:true}).stage,'revision');
  assert.equal(restoreAttempt({...saved,mode:'independent'}).stage,'annotation');
});

test('恢复练习拒绝无效要素、悬空关系与不完整的指南',()=>{
  const saved=freshAttempt();
  assert.deepEqual(restoreAttempt(saved),saved);
  for(const invalid of [
    null,
    {...saved,props:[null]},
    {...saved,props:[{...saved.props[0],end:100000}]},
    {...saved,rels:[{id:'missing',type:'S',sources:['removed'],target:'P1'}]},
    {...saved,guide:{...saved.guide,relations:[]}}
  ])assert.equal(restoreAttempt(invalid),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {freshAttempt,emptyReviewChecks} from '../src/data.js';
import {restoreAttempt} from '../src/useWorkspace.js';
import {copyPractice,listPractices,loadPractice,readPractice,savePractice,selectPractice} from '../src/practiceStore.js';

function practiceStorage(){
  const data=new Map();
  return {
    get length(){return data.size;},
    key:index=>[...data.keys()][index],getItem:key=>data.get(key)??null,
    setItem:(key,value)=>data.set(key,value)
  };
}

test('旧进度导入一次，独立编号跨阶段保存，切换不会改写其他记录',()=>{
  const storage=practiceStorage(),old=freshAttempt();
  storage.setItem('argument-learning-v1',JSON.stringify(old));
  const legacy=loadPractice(storage);
  const first=savePractice(storage,legacy.attempt,legacy);
  const second=savePractice(storage,freshAttempt(false));
  const trial=savePractice(storage,{...second.attempt,stage:'trial'},second);
  assert.equal(second.id,trial.id);
  assert.equal(loadPractice(storage).id,second.id);
  assert.deepEqual(selectPractice(storage,first.id).attempt,old);
  assert.equal(loadPractice(storage).id,first.id);
  assert.equal(storage.getItem('argument-learning-v1'),JSON.stringify(old));
  storage.setItem('argument-learning-v2:attempt:bad','{');
  assert.equal(listPractices(storage).length,2);
  assert.equal(readPractice(storage,trial.id).attempt.stage,'annotation');
});

test('过期草稿和已提交记录不能被覆盖，写入失败保留原进度',()=>{
  const storage=practiceStorage();
  const draft=savePractice(storage,freshAttempt(false));
  const submitted=savePractice(storage,{...draft.attempt,stage:'revision',submitted:true},draft);
  assert.throws(()=>savePractice(storage,draft.attempt,draft));
  assert.throws(()=>savePractice(storage,draft.attempt,submitted));
  storage.setItem=()=>{throw new Error('full');};
  assert.throws(()=>savePractice(storage,freshAttempt()),/full/);
  assert.deepEqual(loadPractice(storage),submitted);
});

test('重复初始化草稿不会改写原数据，旧稿缺少阶段与复核记录时按原模式恢复',()=>{
  const saved=freshAttempt(true,undefined,'legacy');
  delete saved.stage;
  delete saved.reviewChecks;
  const expected={...saved,stage:'annotation',reviewChecks:emptyReviewChecks()};
  assert.deepEqual(restoreAttempt(saved),expected);
  assert.deepEqual(restoreAttempt(saved),expected);
  assert.ok(!('stage' in saved) && !('reviewChecks' in saved));
  assert.equal(restoreAttempt({...saved,submitted:true}).stage,'revision');
  assert.equal(restoreAttempt({...saved,mode:'independent'}).stage,'annotation');
});

test('恢复练习拒绝无效要素、悬空关系与不完整的指南',()=>{
  const saved=freshAttempt(true);
  assert.deepEqual(restoreAttempt(saved),saved);
  for(const invalid of [
    null,
    {...saved,props:[null]},
    {...saved,props:[{...saved.props[0],end:100000}]},
    {...saved,rels:[{id:'missing',type:'S',sources:['removed'],target:'P1'}]},
    {...saved,guide:{...saved.guide,relations:[]}}
  ])assert.equal(restoreAttempt(invalid),null);
});

test('旧试标可以接续，另存完整副本不解除原提交的只读状态',()=>{
  const storage=practiceStorage();
  const draft={...freshAttempt(true),stage:'trial',mode:'trial'};
  const old=savePractice(storage,draft);
  const restored=loadPractice(storage).attempt;
  assert.equal(restored.stage,'annotation');
  assert.deepEqual(restored.props,draft.props);
  assert.deepEqual(restored.rels,draft.rels);
  const locked=savePractice(storage,{...restored,stage:'revision',submitted:true},old);
  const copy=copyPractice(storage,old.id);
  assert.notEqual(copy.id,old.id);
  assert.equal(copy.attempt.submitted,false);
  assert.equal(copy.attempt.stage,'annotation');
  assert.deepEqual(copy.attempt.source,{id:old.id,revision:locked.revision});
  assert.deepEqual(copy.attempt.rels,draft.rels);
  assert.deepEqual(loadPractice(storage),copy);
  assert.deepEqual(readPractice(storage,old.id),locked);
});

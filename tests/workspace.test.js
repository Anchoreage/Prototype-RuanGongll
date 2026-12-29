import test from 'node:test';
import assert from 'node:assert/strict';
import {feedback,freshAttempt,practiceSubmission} from '../src/data.js';
import {restoreAttempt} from '../src/useWorkspace.js';
import {practiceStore} from '../src/practiceStore.js';
import {initialPosition} from '../src/useStudioPosition.js';
import {paperEditAllowed,studioViews} from '../src/studioAccess.js';

test('续做时按当前练习里仍存在的 ID 定位命题或关系',()=>{
  const attempt=freshAttempt(true);
  const prop=attempt.props[1],relation=attempt.rels[0];
  const saved={tab:'relation',pane:2,top:126,focusId:relation.id};
  assert.deepEqual(initialPosition(saved,attempt),{
    tab:'relation',top:126,prop:undefined,relationId:relation.id
  });
  assert.equal(initialPosition({focusId:prop.id},attempt).prop,prop);
  assert.deepEqual(initialPosition(saved,freshAttempt()),{
    tab:'relation',top:126,prop:undefined,relationId:null
  });
});

test('缺失或异常的视图位置在空稿时回退到切割',()=>{
  const attempt=freshAttempt();
  for(const saved of [null,{},'旧记录',{tab:'other',pane:3,top:-1},{pane:'1',top:Infinity}]){
    assert.deepEqual(initialPosition(saved,attempt),{
      tab:'cut',top:0,prop:undefined,relationId:null
    });
  }
});

test('统一编辑器恢复三种视图，兼容旧作业保存的双页签位置',()=>{
  const blank=freshAttempt(),draft=freshAttempt(true);
  assert.equal(initialPosition(null,blank).tab,'cut');
  assert.equal(initialPosition(null,draft).tab,'proposition');
  for(const tab of ['cut','proposition','relation']){
    assert.equal(initialPosition({tab},draft).tab,tab);
  }
  const old={tab:'proposition',pane:1,top:98,focusId:draft.props[1].id};
  assert.equal(initialPosition(old,blank).tab,'cut');
  assert.deepEqual(initialPosition(old,draft),{tab:'proposition',prop:draft.props[1],relationId:null,top:98});
  assert.equal(initialPosition({tab:'proposition'},blank).tab,'proposition','新版明确选择的视图应保留');
});

test('科研阶段限制优先于旧视图和本机偏好，裁定者自由重标不能进入切割',()=>{
  const draft=freshAttempt(true);
  for(const [scope,views,tab] of [
    ['cut',['cut'],'cut'],['elements',['label'],'proposition'],['relations',['graph'],'relation']
  ]){
    assert.deepEqual(studioViews(scope),views);
    for(const stored of ['cut','proposition','relation','unknown']){
      assert.equal(initialPosition({tab:stored},draft,scope).tab,tab);
    }
  }
  assert.deepEqual(studioViews('fixed'),['label','graph']);
  assert.equal(initialPosition({tab:'cut'},draft,'fixed').tab,'proposition');
  assert.equal(initialPosition({tab:'relation'},draft,'fixed').tab,'relation');
});

test('原文编辑命令同时受阶段和工具所在视图限制',()=>{
  for(const scope of ['full','cut','elements','relations','fixed']){
    for(const kind of ['add','adjust','divide','split','merge','remove']){
      assert.equal(paperEditAllowed(scope,'cut',kind),['full','cut'].includes(scope));
      assert.equal(paperEditAllowed(scope,'label',kind),false);
      assert.equal(paperEditAllowed(scope,'graph',kind),false);
    }
    assert.equal(paperEditAllowed(scope,'label','labels'),['full','elements','fixed'].includes(scope));
    assert.equal(paperEditAllowed(scope,'graph','labels'),false);
    assert.equal(paperEditAllowed(scope,'cut','labels'),false);
    assert.equal(paperEditAllowed(scope,'cut','unknown'),false);
  }
});

function practiceStorage(){
  const data=new Map();
  return {
    get length(){return data.size;},
    key:index=>[...data.keys()][index],getItem:key=>data.get(key)??null,
    setItem:(key,value)=>data.set(key,value)
  };
}

test('无归属的旧练习保留原值，不能自动归给下一位登录者',()=>{
  const storage=practiceStorage(),old=freshAttempt();
  const legacy={
    'argument-learning-v1':JSON.stringify(old),
    'argument-learning-v2:current':'shared',
    'argument-learning-v2:attempt:shared':JSON.stringify({id:'shared',revision:1,updatedAt:1,attempt:old})
  };
  for(const [key,value] of Object.entries(legacy))storage.setItem(key,value);
  for(const ownerId of [null,undefined,'',' '])assert.throws(()=>practiceStore(storage,ownerId));
  for(const ownerId of ['甲','乙']){
    const store=practiceStore(storage,ownerId);
    assert.ok(store.hasLegacy());
    assert.equal(store.load(),null);
    assert.deepEqual(store.list(),[]);
    assert.equal(store.read('shared'),null);
    store.save(freshAttempt());
  }
  for(const [key,value] of Object.entries(legacy))assert.equal(storage.getItem(key),value);
});

test('同浏览器的当前练习、列表、复制和指针回退按账号隔离',()=>{
  const storage=practiceStorage(),a=practiceStore(storage,'a'),b=practiceStore(storage,'a:b');
  const one=a.save(freshAttempt(),null,'甲的记录');
  assert.equal(a.hasLegacy(),false);
  assert.equal(b.load(),null);
  assert.equal(b.read(one.id),null);
  assert.throws(()=>b.select(one.id));
  assert.throws(()=>b.copy(one.id));
  assert.throws(()=>b.save(one.attempt,one));
  const two=b.save(freshAttempt(),null,'乙的记录');
  assert.deepEqual(a.list(),[one]);
  assert.deepEqual(b.list(),[two]);
  assert.deepEqual(a.load(),one);
  storage.setItem('argument-learning-v3:a:current',two.id);
  storage.setItem('argument-learning-v3:a:attempt:'+two.id,JSON.stringify(two));
  assert.deepEqual(a.load(),one);
  assert.equal(a.read(two.id),null);
  assert.deepEqual(b.load(),two);
});

test('独立编号跨阶段保存，切换不会改写其他记录',()=>{
  const storage=practiceStorage(),store=practiceStore(storage,'a'),old=freshAttempt();
  const first=store.save(old);
  const second=store.save(freshAttempt(false));
  const trial=store.save({...second.attempt,stage:'trial'},second);
  assert.equal(second.id,trial.id);
  assert.equal(store.load().id,second.id);
  assert.deepEqual(store.select(first.id).attempt,old);
  assert.equal(store.load().id,first.id);
  storage.setItem('argument-learning-v3:a:attempt:bad','{');
  assert.equal(store.list().length,2);
  assert.equal(store.read(trial.id).attempt.stage,'annotation');
});

test('过期草稿和已提交记录不能被覆盖，写入失败保留原进度',()=>{
  const storage=practiceStorage(),store=practiceStore(storage,'a');
  const draft=store.save(freshAttempt(true));
  const submitted=store.save({...draft.attempt,submitted:true},draft);
  assert.throws(()=>store.save(draft.attempt,draft));
  assert.throws(()=>store.save(draft.attempt,submitted));
  storage.setItem=()=>{throw new Error('full');};
  assert.throws(()=>store.save(freshAttempt()),/full/);
  assert.deepEqual(store.load(),submitted);
});

test('重复初始化草稿不会改写原数据，旧稿缺少阶段时按原模式恢复',()=>{
  const saved=freshAttempt(true,undefined,'legacy');
  delete saved.stage;
  const expected={...saved,stage:'annotation'};
  assert.deepEqual(restoreAttempt(saved),expected);
  assert.deepEqual(restoreAttempt(saved),expected);
  assert.ok(!('stage' in saved) && !('reviewChecks' in saved));
  assert.deepEqual(restoreAttempt({...saved,submitted:true}),{...expected,submitted:true});
  assert.equal(restoreAttempt({...saved,mode:'independent'}).stage,'annotation');
});

test('旧复核草稿直接可交，已交稿仍只读且对照结果不变，读取不改写旧记录',()=>{
  for(const submitted of [false,true]){
    const storage=practiceStorage(),store=practiceStore(storage,'a');
    const submittedAt=submitted?'2026-01-01T00:00:00Z':null;
    const expected={...freshAttempt(true),submitted,submittedAt};
    const old={...expected,stage:'revision',reviewConfirmedAt:submittedAt,
      reviewChecks:{boundaries:true,labels:submitted,relations:submitted}};
    const record=store.save(old);
    const key='argument-learning-v3:a:attempt:'+record.id;
    const original=storage.getItem(key);
    const restored=store.load();
    assert.deepEqual(restored.attempt,expected);
    assert.equal(practiceSubmission(restored.attempt).canSubmit,!submitted);
    assert.equal(storage.getItem(key),original);
    if(submitted){
      assert.deepEqual(feedback(restored.attempt),feedback(old));
      assert.throws(()=>store.save(freshAttempt(),restored));
    }else{
      store.save({...restored.attempt,submitted:true},restored);
      assert.deepEqual(store.load().attempt,{...expected,submitted:true});
    }
  }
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
  const storage=practiceStorage(),store=practiceStore(storage,'a');
  const draft={...freshAttempt(true),stage:'trial',mode:'trial'};
  const old=store.save(draft);
  const restored=store.load().attempt;
  assert.equal(restored.stage,'annotation');
  assert.deepEqual(restored.props,draft.props);
  assert.deepEqual(restored.rels,draft.rels);
  const locked=store.save({...restored,submitted:true},old);
  const copy=store.copy(old.id);
  assert.notEqual(copy.id,old.id);
  assert.equal(copy.attempt.submitted,false);
  assert.equal(copy.attempt.stage,'annotation');
  assert.deepEqual(copy.attempt.source,{id:old.id,revision:locked.revision});
  assert.deepEqual(copy.attempt.rels,draft.rels);
  assert.deepEqual(store.load(),copy);
  assert.deepEqual(store.read(old.id),locked);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {freshAttempt,GUIDE_EXAMPLE,practiceSubmission} from '../src/data.js';

const [first,second]=GUIDE_EXAMPLE.props;
const support={id:'R1',type:'S',sources:[first.id],target:second.id};

test('首次进入与新练习均可直接标注，预填示例仅在明确请求时启用',()=>{
  for(const draft of [freshAttempt(),freshAttempt(false)]){
    assert.equal(draft.stage,'annotation');
    assert.equal(draft.mode,'independent');
    assert.deepEqual(draft.props,[]);
    assert.deepEqual(draft.rels,[]);
    assert.ok(!('reviewChecks' in draft) && !('reviewConfirmedAt' in draft));
    assert.equal(practiceSubmission(draft).canSubmit,false);
  }
  assert.ok(freshAttempt(true).props.length);
});

test('仅标非命题、单命题、零关系或已有合法关系均可直接提交并对照',()=>{
  for(const [props,rels] of [
    [[{...first,label:'Non-O'}],[]],
    [[first],[]],
    [[first,second],[]],
    [[first,second],[support]]
  ]){
    const draft={...freshAttempt(),props,rels};
    assert.equal(practiceSubmission(draft).canSubmit,true);
    assert.equal(practiceSubmission({...draft,submitted:true}).canSubmit,false);
  }
});

test('空稿、未标片段和无效关系阻止提交，旧稿勾选状态不能绕过校验',()=>{
  const checked={stage:'revision',reviewChecks:{boundaries:true,labels:true,relations:true}};
  for(const old of [{},checked])for(const [props,rels,reason] of [
    [[],[],/至少标注一个要素/],
    [[first,{...second,label:''}],[],/标签/],
    [[first],[support],/终点/],
    [[first,second],[support,{id:'R2',type:'I',sources:[first.id,second.id]}],/不同于起点/]
  ]){
    const info=practiceSubmission({...freshAttempt(),...old,props,rels});
    assert.equal(info.canSubmit,false);
    assert.match(info.reason,reason);
  }
});

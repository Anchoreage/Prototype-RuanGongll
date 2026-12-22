import test from 'node:test';
import assert from 'node:assert/strict';
import {freshAttempt,FLOW_STAGES,GUIDE_EXAMPLE,practiceReview,reviewComplete,REVIEW_CHECKS} from '../src/data.js';

const reviewChecks=Object.fromEntries(REVIEW_CHECKS.map(check=>[check.code,true]));
const [first,second]=GUIDE_EXAMPLE.props;
const support={id:'R1',type:'S',sources:[first.id],target:second.id};

test('首次进入与新练习均可直接标注，预填示例仅在明确请求时启用',()=>{
  assert.deepEqual(FLOW_STAGES.map(s=>s.code),['annotation','revision']);
  for(const draft of [freshAttempt(),freshAttempt(false)]){
    assert.equal(draft.stage,'annotation');
    assert.equal(draft.mode,'independent');
    assert.deepEqual(draft.props,[]);
    assert.deepEqual(draft.rels,[]);
    assert.equal(practiceReview(draft).canReview,false);
  }
  assert.ok(freshAttempt(true).props.length);
});

test('局部练习允许仅非命题、单命题或零关系，必须对现有内容复核后才能交',()=>{
  for(const [props,rels,n] of [
    [[{...first,label:'Non-O'}],[],0],
    [[first],[],1],
    [[first,second],[],2],
    [[first,second],[support],2]
  ]){
    const draft={...freshAttempt(),props,rels};
    const info=practiceReview(draft);
    assert.equal(info.propositions,n);
    assert.equal(info.nonPropositions,props.length-n);
    assert.equal(info.canReview,true);
    assert.equal(reviewComplete({...draft,reviewChecks}),false);
    const reviewed={...draft,stage:'revision',reviewChecks};
    assert.equal(reviewComplete(reviewed),true);
    assert.equal(reviewComplete({...reviewed,submitted:true}),false);
    for(const {code,name} of REVIEW_CHECKS){
      const incomplete=practiceReview({...reviewed,reviewChecks:{...reviewChecks,[code]:false}});
      assert.equal(incomplete.canSubmit,false);
      assert.ok(incomplete.reason.includes(name));
    }
  }
});

test('复核中删除最后要素或留下无效关系，重新勾选三项仍不能提交',()=>{
  const reviewed={...freshAttempt(),stage:'revision',reviewChecks};
  assert.equal(reviewComplete(reviewed),false);
  assert.match(practiceReview(reviewed).reason,/至少标注一个要素/);
  const dangling={...reviewed,props:[first],rels:[support]};
  assert.equal(reviewComplete(dangling),false);
  assert.equal(practiceReview({...dangling,stage:'annotation'}).canReview,false);
});

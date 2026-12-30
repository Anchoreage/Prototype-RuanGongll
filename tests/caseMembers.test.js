import test from 'node:test';
import assert from 'node:assert/strict';
import {newCase,view,apply,summary,member} from '../server/cases.js';
import {caseParticipants} from '../server/caseParticipants.js';
import {validateCaseReference} from '../src/caseReference.js';
import {finalRecord} from '../src/caseExport.js';

const users=new Set(['owner','a','b','added','r1','r2','r3']);
const actor=id=>({id,displayName:id,canCreate:id==='owner'});
const spans=[{start:0,end:1},{start:1,end:2}];
const props=spans.map((s,i)=>({...s,label:i?'SM':'SF',id:'p'+i}));
const cuts={spans,submit:true},labels={props,submit:true},answer={...labels,rels:[]};
const choice={sourceUserId:'a',reason:'复核结束'};
function setup(reviewers={reviewerIds:['r1']}) {
  const c=newCase({title:'成员调整复验',text:'甲乙',type:'普通裁判文书',annotatorIds:['a','b'],...reviewers},actor('owner'),users);
  const act=(id,action,input={})=>apply(c,action,{revision:c.revision,...input},actor(id),users);
  const adjust=input=>act('owner','members',{reason:'调整分工',...input});
  return {c,act,adjust};
}

test('延后指定裁定者，多人可分阶段复核，旧决定不会被覆盖',()=>{
  const {c,act,adjust}=setup({reviewerIds:[]});
  assert.equal(c.reviewerId,null);
  for(const id of ['a','b'])act(id,'cuts',cuts);
  assert.equal(c.stage,'unify');
  assert.throws(()=>act('owner','unify',{spans}),/指定裁定者/);
  adjust({reviewerIds:['r1','r2']});
  assert.equal(c.reviewerId,'r1');
  assert.deepEqual(summary(c).reviewerIds,['r1','r2']);
  const revision=c.revision;
  act('r2','unify',{spans});
  assert.throws(()=>act('r1','unify',{spans,revision}),/版本已变化/);
  assert.equal(c.boundaryDecision.reviewerId,'r2');
  for(const id of ['a','b'])act(id,'elements',labels);
  act('r1','approve-elements');
  act('a','annotations',answer);
  adjust({reviewerIds:['r3']});
  assert.equal(c.stage,'annotate');
  assert.equal(c.annotations.a.submitted,true);
  assert.equal(c.elementDecision.reviewerId,'r1');
  assert.throws(()=>view(c,actor('r2')),/案件不存在/);
  act('b','annotations',answer);
  assert.throws(()=>act('r1','finalize',choice),/案件不存在/);
  act('r3','finalize',choice);
  assert.equal(c.final.reviewerId,'r3');
  assert.throws(()=>adjust({reviewerIds:[]}),/锁定/);
  assert.deepEqual(new Set(caseParticipants(null,c)),new Set(['owner','a','b','r1','r2','r3']));
});

test('移除标注者不会重开已统一的边界，移除的稿件归档且不泄漏私人草稿',()=>{
  const {c,act,adjust}=setup();
  for(const id of ['a','b'])act(id,'cuts',cuts);
  act('r1','unify',{spans});
  act('b','elements',{props:[props[0]],submit:false});
  act('a','elements',labels);
  adjust({annotatorIds:['a']});
  assert.equal(c.stage,'elementReview');
  assert.equal(c.round,1);
  assert.ok(c.memberArchives[0].elements.b);
  assert.deepEqual(view(c,actor('r1')).memberArchives[0].elements,{});
  assert.equal(view(c,actor('a')).memberArchives,undefined);
  assert.ok(!member(c,'b'));
  assert.throws(()=>act('b','elements',labels),/案件不存在/);
  act('r1','approve-elements');
  act('a','annotations',answer);
  act('r1','finalize',choice);
  assert.deepEqual(view(c,actor('r1')).memberArchives[0].elements,{});
  assert.equal(c.final.submittedVersions.length,1);
  assert.equal(c.boundaryDecision.agreement,1);
  assert.deepEqual(c.boundaryDecision.annotatorIds,['a','b']);
});

test('在途新增须确认重开并保留旧轮次，原标注人切割复用，新成员独立切割',()=>{
  const {c,act,adjust}=setup();
  for(const id of ['a','b'])act(id,'cuts',cuts);
  act('r1','unify',{spans});
  for(const id of ['a','b'])act(id,'elements',labels);
  act('r1','approve-elements');
  for(const id of ['a','b'])act(id,'annotations',answer);
  const old=structuredClone(c),requested={annotatorIds:['a','added']};
  assert.throws(()=>adjust(requested),/重开切割/);
  assert.deepEqual(c,old);
  adjust({...requested,confirmReopen:true});
  assert.equal(c.stage,'cut');assert.equal(c.round,2);
  assert.deepEqual(c.memberArchives[0].annotations,old.annotations);
  assert.deepEqual(c.memberArchives[0].boundaryDecision,old.boundaryDecision);
  assert.deepEqual(c.cuts,{a:old.cuts.a});
  assert.deepEqual(c.annotations,{});assert.deepEqual(c.elements,{});
  assert.deepEqual(c.unified,[]);
  assert.equal(view(c,actor('added')).memberArchives,undefined);
  assert.deepEqual(view(c,actor('added')).cuts,{});
  act('added','cuts',cuts);
  assert.equal(c.stage,'unify');assert.equal(c.agreement,1);
  act('r1','unify',{spans});
  assert.equal(c.stage,'elements');assert.equal(c.boundaryDecision.round,2);
  assert.throws(()=>act('a','annotations',answer),/其他阶段/);
});

test('切割中增删参与人重算门槛，旧对象适配单裁定人，限制无效身份和相互换岗',()=>{
  const {c,act,adjust}=setup({reviewerId:'r1'});
  delete c.reviewerIds;
  assert.deepEqual(summary(c).reviewerIds,['r1']);
  assert.deepEqual(view(c,actor('r1')).reviewerIds,['r1']);
  assert.throws(()=>act('a','members',{annotatorIds:['b']}),/创建者/);
  assert.throws(()=>adjust({annotatorIds:[]}),/不同的标注者/);
  assert.throws(()=>adjust({reviewerIds:['r1','r1']}),/不同的裁定者/);
  assert.throws(()=>adjust({reviewerIds:['missing']}),/不存在/);
  assert.throws(()=>adjust({reviewerIds:['a']}),/独立/);
  act('a','cuts',cuts);
  act('b','cuts',{spans:[{start:0,end:2}],submit:true});
  assert.equal(c.agreement,0);
  adjust({annotatorIds:['a']});
  assert.equal(c.stage,'unify');assert.equal(c.agreement,null);
  assert.throws(()=>adjust({reviewerIds:['b']}),/互换/);
  adjust({annotatorIds:['a','added']});
  assert.equal(c.stage,'cut');
  act('added','cuts',cuts);assert.equal(c.agreement,1);
});

test('换人后的成果可回导，身份链、历史裁定人及旧作者人数均需可追溯',()=>{
  const {c,act,adjust}=setup();
  for(const id of ['a','b'])act(id,'cuts',cuts);
  act('r1','unify',{spans});
  adjust({annotatorIds:['a'],reviewerIds:['r2']});
  act('a','elements',labels);
  act('r2','approve-elements');
  act('a','annotations',answer);
  act('r2','finalize',choice);
  const record=finalRecord(view(c,actor('a')));
  assert.equal(validateCaseReference(record),null);
  assert.equal(record.anonymous,true);
  assert.equal(new Set(record.sourceMembers).size,5);
  assert.ok(record.sourceMembers.every(id=>/^成员[1-5]$/.test(id)));
  assert.equal(record.memberHistory[0].actorName,record.creatorId);
  assert.equal(record.memberHistory[0].before.reviewerIds[0],record.boundaryDecision.reviewerId);
  assert.equal(record.final.reviewerId,record.elementDecision.reviewerId);
  assert.equal(record.final.sourceUserId,record.elementDecision.submittedVersions[0].userId);
  assert.equal(c.final.sourceUserId,'a');
  assert.deepEqual(new Set(finalRecord({...c,participantDirectory:[]}).sourceMembers),new Set(['owner','a','b','r1','r2']));
  assert.equal(record.memberArchives,undefined);
  assert.equal(record.memberHistory.length,1);
  for(const damage of [
    r=>{r.memberHistory=[];},
    r=>{r.memberHistory[0].after.annotatorIds=r.formerMemberIds;},
    r=>{r.boundaryDecision.reviewerId='ghost';},
    r=>{r.reviewerIds=['r1'];},
    r=>{r.formerMemberIds=['b','b'];}
  ]) {
    const changed=structuredClone(record);damage(changed);
    assert.ok(validateCaseReference(changed));
  }
});

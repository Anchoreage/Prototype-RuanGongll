import test from 'node:test';
import assert from 'node:assert/strict';
import {strFromU8,unzipSync} from 'fflate';
import {apply,newCase,summary,view} from '../server/cases.js';
import {caseResult} from '../src/casePurpose.js';
import {finalRecord,makeWorkbook} from '../src/caseExport.js';
import {validateCaseReference} from '../src/caseReference.js';

const known=new Set(['owner','a','b','r','extra']);
const actor=id=>({id,displayName:id,canCreate:id==='owner'});
const spans=[{start:0,end:2},{start:2,end:4}];
const props=spans.map((span,i)=>({...span,id:'p'+i,label:i?'SM':'SF'}));
const divergent=[{...props[0],label:'SM'},props[1]];
const rels=[{id:'r',type:'S',sources:['p0'],target:'p1'}];
function setup(purpose,annotatorIds=['a','b']){
  const c=newCase({title:'试标',type:'参考案例',text:'甲。乙。',purpose,annotatorIds,reviewerId:'r'},actor('owner'),known);
  const act=(id,action,input={})=>apply(c,action,{revision:c.revision,...input},actor(id),known);
  const read=id=>view(c,actor(id));
  return {c,act,read};
}

test('用途限定初始分派，改派不能悄悄改变用途或把团队试标缩成单人',()=>{
  for(const purpose of ['formal','team-pilot'])assert.throws(()=>setup(purpose,['a']),/至少需要两名/);
  assert.throws(()=>setup('solo-pilot'),/只能分派一名/);
  assert.throws(()=>setup('pilot'),/标注用途/);
  const {act}=setup('team-pilot');
  assert.throws(()=>act('owner','members',{annotatorIds:['a'],reason:'减员'}),/至少需要两名/);
  assert.throws(()=>act('owner','members',{purpose:'formal',reason:'改用'}),/不能变更用途/);
  assert.equal(setup(undefined,['a']).c.purpose,'solo-pilot');
  assert.equal(setup(undefined).c.purpose,'formal');
});

test('低一致性只对团队试标放行。分歧稿留存、定稿标识和历史回导凭据一致',()=>{
  for(const purpose of ['formal','team-pilot']){
    const {act,c,read}=setup(purpose);
    act('a','cuts',{spans,submit:true});
    assert.deepEqual(read('b').cuts,{});
    act('b','cuts',{spans:[{start:0,end:4}],submit:true});
    assert.equal(c.agreement,0);
    if(purpose==='formal'){
      assert.throws(()=>act('r','unify',{spans}),/80%/);
      continue;
    }
    assert.throws(()=>act('owner','unify',{spans}),/指定裁定者/);
    assert.throws(()=>act('r','unify',{spans:[spans[0]]}),/遗漏/);
    act('r','unify',{spans,reason:'按独立主张切分'});
    assert.equal(c.cuts.b.spans.length,1);
    act('a','elements',{props,submit:true});
    assert.deepEqual(read('b').elements,{});
    act('b','elements',{props:divergent,submit:true});
    act('r','approve-elements');
    act('a','annotations',{props,rels,submit:true});
    assert.deepEqual(read('b').annotations,{});
    act('b','annotations',{props:divergent,rels:[],submit:true});
    act('r','finalize',{sourceUserId:'a',reason:'保留支持关系'});
    assert.equal(summary(c).outcome,'team-pilot');
    assert.equal(summary(c).submissionCount,2);
    assert.deepEqual(read('a').annotations.b,undefined);
    const record=finalRecord(read('a'));
    assert.equal(validateCaseReference(record),null);
    assert.equal(record.outcome,'team-pilot');
    assert.equal(record.submissionCount,2);
    assert.match(strFromU8(unzipSync(makeWorkbook(record))['xl/worksheets/sheet1.xml']),/团队试标/);
    for(const patch of [{submissionCount:1},{outcome:'formal'},{purpose:'formal'},{purpose:'solo-pilot'}]){
      assert.ok(validateCaseReference({...record,...patch}));
    }
  }
});

test('正式案统一后减员只算独立单稿。旧包无用途也按实际凭据核算',()=>{
  const {c,act,read}=setup('formal');
  for(const id of ['a','b'])act(id,'cuts',{spans,submit:true});
  act('r','unify',{spans});
  act('owner','members',{annotatorIds:['a'],reason:'减员'});
  act('a','elements',{props,submit:true});
  act('r','approve-elements');
  act('a','annotations',{props,rels,submit:true});
  act('r','finalize',{props,rels,reason:'裁定者重标'});
  const record=finalRecord(read('a'));
  assert.deepEqual(caseResult(record),{purpose:'formal',outcome:'single',submissionCount:1});
  assert.ok(validateCaseReference({...record,outcome:'formal'}));
  delete record.purpose;
  delete record.outcome;
  delete record.submissionCount;
  delete record.boundaryDecision.purpose;
  assert.equal(validateCaseReference(record),null);
  assert.equal(caseResult(record).outcome,'single');
  const invalid=structuredClone(record);
  invalid.final.submittedVersions.push({...invalid.final.submittedVersions[0],userId:'r'});
  assert.ok(validateCaseReference(invalid));
  assert.equal(caseResult(invalid).submissionCount,1);
});

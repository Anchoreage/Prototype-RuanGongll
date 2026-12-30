import test from 'node:test';
import assert from 'node:assert/strict';
import {strFromU8,unzipSync} from 'fflate';
import {apply,newCase,summary,view} from '../server/cases.js';
import {caseResult,membershipError,retryGuideVersion} from '../src/casePurpose.js';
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
  invalid.final.submittedVersions.push({...invalid.final.submittedVersions[0],userId:invalid.final.reviewerId});
  assert.ok(validateCaseReference(invalid));
  assert.equal(caseResult(invalid).submissionCount,1);
});

test('团队试标交齐才开放对照，校准意见保留当轮凭据，退回与定稿都不改写原始分歧',()=>{
  const {act,c,read}=setup('team-pilot');
  act('a','cuts',{spans,submit:true});
  act('b','cuts',{spans:[{start:0,end:4}],submit:false});
  for(const id of ['owner','r']) {
    assert.deepEqual(read(id).cuts,{});
    assert.throws(()=>act(id,'calibrate',{reason:'提前校准'}),/交齐/);
  }
  act('b','cuts',{spans:[{start:0,end:4}],submit:true});
  assert.deepEqual(read('owner').cuts,c.cuts);
  assert.throws(()=>act('a','calibrate',{reason:'越权'}),/负责人/);
  assert.throws(()=>act('owner','calibrate',{reason:' '}),/校准意见/);
  const revision=c.revision;
  act('owner','calibrate',{reason:'明确断句依据'});
  assert.throws(()=>act('owner','calibrate',{revision,reason:'重复校准'}),/版本已变化/);
  assert.equal(read('a').calibrations,undefined);
  assert.equal(c.calibrations[0].submittedVersions[1].version,c.cuts.b.version);
  act('r','return-cuts',{reason:'核对句号'});
  for(const id of ['a','b'])act(id,'cuts',{spans,submit:true});
  act('r','unify',{spans});
  act('a','elements',{props,submit:true});
  assert.deepEqual(read('owner').elements,{});
  act('b','elements',{props:divergent,submit:true});
  act('r','approve-elements');
  act('a','annotations',{props,rels,submit:true});
  assert.deepEqual(read('owner').annotations,{});
  act('b','annotations',{props:divergent,rels:[],submit:true});
  act('r','calibrate',{reason:'核对事实与规范的边界'});
  act('r','finalize',{sourceUserId:'a',reason:'采用第一稿'});
  const original=structuredClone(c.final);
  act('owner','calibrate',{reason:'补充指南示例'});
  assert.deepEqual(c.final,original);
  assert.equal(read('a').calibrations.length,3);
  assert.equal(read('owner').history[0].cuts.b.spans.length,1);
  assert.deepEqual(read('owner').annotations.b.props,divergent);
  assert.equal(read('a').annotations.b,undefined);
  assert.throws(()=>setup('formal').act('owner','calibrate',{reason:'无效'}),/团队试标/);
});

test('负责人亲自参与时在定稿前也只能看到本人提交',()=>{
  const {act,read}=setup('team-pilot',['owner','b']);
  for(const id of ['owner','b'])act(id,'cuts',{spans,submit:true});
  assert.deepEqual(Object.keys(read('owner').cuts),['owner']);
  assert.throws(()=>act('owner','calibrate',{reason:'提前查看'}),/团队试标/);
});

test('减员和补员后按原轮次、原分派顺序恢复切割对照，不能从归档带出草稿',()=>{
  const roster=['a','b','extra'];
  const {act,c,read}=setup('team-pilot',roster);
  const original=[{start:0,end:4}];
  const submit=()=>{
    for(const id of ['extra','b','a'])act(id,'cuts',{spans:id==='a'?original:spans,submit:true});
  };
  submit();
  act('r','return-cuts',{reason:'对照独立判断'});
  submit();
  const second=structuredClone(c.cuts);
  act('r','unify',{spans});
  for(const id of ['extra','b','a'])act(id,'elements',{props,submit:true});
  act('r','return-elements',{targets:['a'],reason:'重新核对'});
  act('a','elements',{props:divergent,submit:false});
  act('owner','members',{annotatorIds:['b','extra'],reason:'减员'});
  for(const id of ['owner','r']){
    const result=read(id);
    assert.deepEqual(result.history[0].annotatorIds,roster);
    assert.deepEqual(result.elementHistory[0].annotatorIds,roster);
    assert.deepEqual(Object.keys(result.cuts).sort(),['b','extra']);
    assert.deepEqual(result.pilotCutRounds,[{round:2,agreement:0,annotatorIds:roster,cuts:second}]);
    assert.equal(result.memberArchives?.[0].elements.a,undefined);
  }
  assert.equal(read('b').pilotCutRounds,undefined);
  assert.equal(read('b').history[0].cuts.a,undefined);
  assert.throws(()=>read('a'),/案件不存在/);
  act('owner','members',{annotatorIds:['b','extra','a'],reason:'补员再试',confirmReopen:true});
  assert.deepEqual(read('owner').pilotCutRounds[0].cuts,second);
  act('a','cuts',{spans,submit:false});
  assert.deepEqual(read('owner').cuts,{});
  assert.equal(read('owner').pilotCutRounds.length,1);
  assert.equal(read('a').pilotCutRounds,undefined);
  act('a','cuts',{spans,submit:true});
  const [previous,current]=read('owner').pilotCutRounds;
  assert.equal(previous.agreement,0);
  assert.deepEqual(previous.cuts.a.spans,original);
  assert.deepEqual(current.annotatorIds,['b','extra','a']);
  assert.equal(current.agreement,1);
  assert.deepEqual(current.cuts.a.spans,spans);
});

test('旧案无用途时，单人补员重开按实际多人流程判定，成员表、接口与回导一致',()=>{
  const {c,act,read}=setup(undefined,['a']);
  delete c.purpose;
  act('a','cuts',{spans,submit:true});
  act('r','unify',{spans});
  const before=read('owner');
  assert.equal(before.purpose,'solo-pilot');
  assert.equal(before.inferredPurpose,true);
  assert.equal(membershipError(before,2),null);
  act('owner','members',{annotatorIds:['a','b'],reason:'增员',confirmReopen:true});
  assert.equal(summary(c).purpose,'formal');
  act('b','cuts',{spans,submit:true});
  act('r','unify',{spans});
  for(const id of c.annotatorIds)act(id,'elements',{props,submit:true});
  act('r','approve-elements');
  for(const id of c.annotatorIds)act(id,'annotations',{props,rels,submit:true});
  act('r','finalize',{sourceUserId:'a',reason:'审核通过'});
  assert.equal(read('a').outcome,'formal');
  const record=finalRecord(read('a'));
  assert.equal(validateCaseReference(record),null);
  for(const field of ['purpose','outcome','submissionCount'])delete record[field];
  delete record.boundaryDecision.purpose;
  assert.deepEqual(caseResult(record),{purpose:'formal',outcome:'formal',submissionCount:2});
  assert.equal(validateCaseReference(record),null);
  assert.ok(validateCaseReference({...record,purpose:'solo-pilot'}));
  assert.ok(validateCaseReference({...record,purpose:'team-pilot'}));

  const explicit=setup('solo-pilot',['a']);
  assert.match(membershipError(explicit.read('owner'),2),/只能分派一名/);
  assert.throws(()=>explicit.act('owner','members',{annotatorIds:['a','b'],reason:'不能增员'}),/只能分派一名/);
});

test('旧案单人轮换不算多人，曾经多人后减员即使切割前只剩一人也属于单稿审查',()=>{
  for(const added of [false,true]){
    const {c,act,read}=setup(undefined,['a']);
    delete c.purpose;
    if(added)act('owner','members',{annotatorIds:['a','b'],reason:'增员'});
    act('owner','members',{annotatorIds:['b'],reason:'轮换或者减员'});
    act('b','cuts',{spans,submit:true});
    act('r','unify',{spans});
    act('b','elements',{props,submit:true});
    act('r','approve-elements');
    act('b','annotations',{props,rels,submit:true});
    act('r','finalize',{sourceUserId:'b',reason:'单稿审查'});
    assert.equal(summary(c).outcome,added?'single':'solo-pilot');
    const record=finalRecord(read('b'));
    assert.equal(validateCaseReference(record),null);
    assert.equal(record.outcome,summary(c).outcome);
  }
});

test('再次试标按采纳版本的发布顺序选择，忽略缺失版本和未关联的全局版本',()=>{
  const item={guide:{version:'original'},adoptedGuides:[
    {revision:8,version:'z'},{revision:6,version:'a'},{revision:8,version:'a'},{revision:6,version:'missing'}]};
  const guides=['original','unrelated','a','z'].map(version=>({version}));
  assert.equal(retryGuideVersion(item,guides),'a');
  assert.equal(retryGuideVersion(item,[guides[0],guides[3]]),'z');
  delete item.adoptedGuides;
  assert.equal(retryGuideVersion(item,guides),'original');
  assert.equal(retryGuideVersion(item,guides,'a'),'a');
  assert.equal(retryGuideVersion(item,[guides[1]]),'');
});

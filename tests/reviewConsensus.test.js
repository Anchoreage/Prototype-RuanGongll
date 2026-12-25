import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,view} from '../server/cases.js';
import {DEFAULT_GUIDE as guide,STANDARD_PROPS,STANDARD_RELS} from '../src/data.js';
import {parseExpression} from '../src/relationExpression.js';
import {reviewModel,resolveReview,decideReview,subchainKeys,decideReviewSubchain,verifyReview} from '../src/reviewConsensus.js';

const spans=[0,2,4].map(start=>({start,end:start+2}));
function makeItem(){
  const versions={};
  for(const [index,id] of ['a','b','c'].entries()){
    const props=spans.map((span,i)=>({...span,id:id+i,label:i===2?'SM':'SF'}));
    if(id==='b')props[0].label='GF';
    if(id==='c')props[2].label='GM';
    const rels=[{id:'pair',type:'J',sources:id==='b'?[id+'1',id+'0']:[id+'0',id+'1'],target:null}];
    if(id==='c')rels.push({id:'third',type:'S',sources:['pair'],target:'c2'});
    versions[id]={props,rels,submitted:true,version:index+1};
  }
  return {id:'case',guide,annotations:versions,annotatorIds:['a','b','c'],unified:spans,text:'甲。乙。丙。',
    stage:'review',revision:6,annotationRound:1,reviewerIds:['r'],cuts:{},history:[],downloads:[]};
}

test('裁定按全员语义交集预填，争议不继承左稿，嵌套关系等待下层决定',()=>{
  const c=makeItem(),model=reviewModel(c),start=resolveReview(model);
  const original=structuredClone(c.annotations);
  assert.equal(start.pending.length,3);
  assert.equal(start.waiting.length,1);
  assert.deepEqual(start.version.props.map(p=>p.label),['','SF','']);
  const [p1,p3,third]=model.disputes;
  assert.equal(third.byAuthor.size,1);
  assert.throws(()=>decideReview(model,start,third.key,{author:'c'}),/下层/);
  const a=decideReview(model,start,p1.key,{author:'b'});
  assert.equal(a.version.props[2].label,'');
  assert.equal(a.version.rels.length,1);
  assert.equal(a.waiting.length,0);
  const b=decideReview(model,a,p3.key,{label:'SM'});
  const done=decideReview(model,b,third.key,{author:'c'});
  assert.equal(done.version.rels[1].sources[0],done.version.rels[0].id);
  assert.equal(decideReview(model,done,p1.key,{author:'a'}).pending[0].key,third.key);
  assert.deepEqual(c.annotations,original);
});

function chainModel(otherRels=[]){
  const props=STANDARD_PROPS.map((p,i)=>({...p,label:['SF','GF','SM'][i]||p.label}));
  return reviewModel({guide,unified:STANDARD_PROPS,annotatorIds:['a','b'],annotations:{
    a:{props:STANDARD_PROPS,rels:STANDARD_RELS,submitted:true,version:1},
    b:{props,rels:otherRels,submitted:true,version:2}
  }});
}

test('一键采纳 J → M → S 先处理依赖，只改所选子链，重复采纳不增加决定',()=>{
  const model=chainModel();
  const [p1,p2,p3,j,m,s,other]=model.disputes;
  const start=resolveReview(model,{[other.key]:{skip:true}});
  const expected=[p2,p3,j,p1,m,s].map(row=>row.key);
  assert.deepEqual(subchainKeys(model,start,s.key,'a'),expected);
  const {result,count,keys}=decideReviewSubchain(model,start,s.key,'a');
  assert.deepEqual(keys,expected);
  assert.equal(count,6);
  for(const key of keys)assert.deepEqual(result.choices[key],{author:'a'});
  assert.deepEqual(result.choices[other.key],{skip:true});
  assert.deepEqual(start.choices,{[other.key]:{skip:true}});
  assert.deepEqual(result.version.props.map(p=>p.label),STANDARD_PROPS.map(p=>p.label));
  const [joint,match,support]=result.version.rels;
  assert.deepEqual(result.version.rels.map(r=>r.type),['J','M','S']);
  assert.deepEqual(match.sources,[joint.id]);
  assert.deepEqual(support.sources,[match.id]);
  assert.deepEqual(verifyReview(model.item,result.record,true).version,result.version);
  const again=decideReviewSubchain(model,result,s.key,'a');
  assert.equal(again.result,result);
  assert.equal(again.count,0);
  assert.deepEqual(again.keys,[]);
  assert.throws(()=>subchainKeys(model,start,'missing','a'),/来源无效/);
  assert.throws(()=>decideReviewSubchain(model,start,s.key,'b'),/来源无效/);
});

test('穿过已一致的组合核对下层标签，替换冲突或跳过的选择，保留同来源决定',()=>{
  const model=chainModel([STANDARD_RELS[0]]);
  const [p1,p2,p3,m,s,other]=model.disputes;
  const joint=model.rows.find(row=>row.node.type==='J');
  assert.ok(joint.agreed);
  const start=resolveReview(model,{[p1.key]:{label:'SF'},[p2.key]:{author:'b'},[p3.key]:{author:'a'},
    [m.key]:{skip:true},[s.key]:{skip:true}});
  assert.deepEqual(subchainKeys(model,start,joint.key,'a'),[p2.key]);
  const {result,keys,count}=decideReviewSubchain(model,start,s.key,'a');
  assert.deepEqual(keys,[p2.key,p1.key,m.key,s.key]);
  assert.equal(count,4);
  assert.equal(result.choices[joint.key],undefined);
  assert.deepEqual(result.choices[p3.key],{author:'a'});
  assert.deepEqual(result.pending,[other]);
  assert.deepEqual(result.waiting,[]);
  assert.deepEqual(result.version.rels.map(r=>r.type),['J','M','S']);
  assert.deepEqual(start.choices[m.key],{skip:true});
});

test('表达式复用同一支持关系时，按原文编号解析，采纳只计一次且保留两个引用',()=>{
  const graph=parseExpression('J(S(p2,p4),A(p3,S(p2,p4)))',[...STANDARD_PROPS].reverse(),guide);
  assert.deepEqual(graph.props,STANDARD_PROPS);
  assert.deepEqual(graph.rels.map(r=>r.type),['S','A','J']);
  const model=reviewModel({guide,unified:graph.props,annotatorIds:['a','b'],annotations:{
    a:{...graph,submitted:true,version:1},
    b:{props:graph.props,rels:[],submitted:true,version:2}
  }});
  const [s,a,j]=model.disputes;
  const {result,count,keys}=decideReviewSubchain(model,resolveReview(model),j.key,'a');
  assert.deepEqual(keys,[s.key,a.key,j.key]);
  assert.equal(count,3);
  const [support,attack,joint]=result.version.rels;
  assert.equal(attack.target,support.id);
  assert.deepEqual(joint.sources,[support.id,attack.id]);
});

test('同一组闭包会重定向子链端点时，两个采纳顺序都拒绝整批决定并保留原稿',()=>{
  const model=chainModel([{id:'i',type:'I',sources:['std-p3','std-p5'],target:null}]);
  const support=[model.disputes.find(row=>row.node.id==='std-r3').key,'a'];
  const identity=[model.disputes.find(row=>row.node.type==='I').key,'b'];
  const original=structuredClone(model.item.annotations);
  for(const [first,second] of [[identity,support],[support,identity]]){
    const {result}=decideReviewSubchain(model,resolveReview(model),...first);
    const before=structuredClone(result);
    assert.throws(()=>decideReviewSubchain(model,result,...second),/同一组改变/);
    assert.deepEqual(result,before);
    assert.deepEqual(model.item.annotations,original);
  }
});

test('拒绝缺稿、待裁、未交来源、伪造的决定或版本。明确排除只影响本人裁定稿',()=>{
  const c=makeItem(),model=reviewModel(c);
  const [p1,p3,third]=model.disputes;
  const choices={[p1.key]:{author:'a'},[p3.key]:{author:'c'},[third.key]:{skip:true}};
  const record=resolveReview(model,choices).record;
  assert.throws(()=>verifyReview(c,{...record,versions:[]},true),/已变化/);
  assert.throws(()=>verifyReview(c,{...record,choices:{}},true),/待裁定/);
  for(const invalid of [{other:{author:'a'}},{[p1.key]:{skip:true}},{[third.key]:{author:'b'}},
    {[p1.key]:{label:'XXX'}},{[p3.key]:{author:'a',skip:true}}]){
    assert.throws(()=>verifyReview(c,{...record,choices:invalid},true),/无效/);
  }
  const submit=payload=>apply(c,'finalize',{revision:c.revision,reason:'核对',itemReview:record,...payload},{id:'r'});
  assert.throws(()=>submit({sourceUserId:'a'}),/仅提交决定/);
  c.annotations.c.submitted=false;
  assert.throws(()=>submit({}),/全部独立/);
  c.annotations.c.submitted=true;
  submit({});
  assert.equal(c.final.rels.length,1);
  assert.deepEqual(view(c,{id:'r'}).itemDecision,record);
  assert.equal(view(c,{id:'a'}).itemDecision,undefined);
  assert.equal(c.final.itemDecision,undefined);
});

test('多人退回以各自的语义对象为准，缺失关系退化到本人片段，私有定位只回传给本人',async()=>{
  const {returnTargets,feedbackLocations}=await import('../src/reviewReturns.js');
  const {reviewRows}=await import('../src/reviewComparison.js');
  const c=makeItem(),targets=['a','c'];
  const row=reviewRows(c.annotations.a,c.annotations.c,guide).find(r=>r.right?.id==='third');
  const locations=returnTargets(c,'annotations',targets,[row]);
  assert.deepEqual(locations[0].ids,['a0','a1','a2']);
  assert.deepEqual(locations[1].ids,['third']);
  const send=input=>apply(c,'return-annotations',{targets,reason:'请检查',revision:c.revision,locations:input},{id:'r'});
  for(const patch of [{version:99},{ids:['third']},{authorId:'b'},{caseId:'other'},{sourceVersion:99},{round:7}]){
    assert.throws(()=>send([{...locations[0],...patch}]),/退回定位/);
    assert.equal(c.stage,'review');
  }
  send(locations);
  assert.deepEqual(view(c,{id:'b'}).annotationHistory,[]);
  const a=view(c,{id:'a'}).annotationHistory[0];
  assert.deepEqual(Object.keys(a.anchors),['a']);
  assert.deepEqual(Object.keys(a.annotations),['a']);
  const v=c.annotations.c;
  const anchors=view(c,{id:'c'}).annotationHistory[0].anchors.c;
  assert.equal(anchors[0].excerpt,'甲。 … 乙。 … 丙。');
  assert.equal(anchors[0].number,'r2');
  assert.equal(feedbackLocations(c,v,anchors)[0].node.id,'third');
  assert.equal(feedbackLocations(c,{...v,rels:[v.rels[0],{...v.rels[1],id:'new'}]},anchors)[0].node.id,'new');
  assert.equal(feedbackLocations(c,{...v,rels:[v.rels[0]]},anchors)[0].node,undefined);
  assert.ok(!feedbackLocations({...c,sourceVersion:2},v,anchors)[0].node);
});

test('返工保留同一裁定者未受影响的判断，定位未改和实际修改均须重新检查',async()=>{
  const {reviewDelta,resumeReview}=await import('../src/reviewDelta.js');
  const c=makeItem(),model=reviewModel(c);
  c.reviewerIds.push('r2');
  const [p1,p3,third]=model.disputes;
  const choices={[p1.key]:{author:'a'},[p3.key]:{author:'c'},[third.key]:{author:'c'}};
  const itemReview=resolveReview(model,choices).record;
  const send=()=>apply(c,'return-annotations',{revision:c.revision,itemReview,targets:['c'],reason:'核对',
    locations:[{authorId:'c',caseId:c.id,version:3,round:1,sourceVersion:1,ids:['c0']}]},{id:'r'});
  send();
  const previous=c.annotationHistory[0],anchors=previous.anchors.c;
  assert.equal(view(c,{id:'c'}).reviewSnapshot,undefined);
  assert.equal(view(c,{id:'r'}).reviewSnapshot,undefined);
  const before=previous.annotations.c;
  const next={...before,rels:[{...before.rels[0],sources:['c1','c0']},before.rels[1]]};
  apply(c,'annotations',{...next,revision:c.revision,submit:true},{id:'c'});
  const delta=reviewDelta(before,c.annotations.c,guide,anchors);
  assert.deepEqual(delta.rows.map(r=>r.reason),['退回未改','受影响引用','受影响引用']);
  assert.deepEqual(reviewDelta(before,c.annotations.c,guide).rows,[]);
  const reviewer=view(c,{id:'r'});
  assert.equal(view(c,{id:'r2'}).reviewSnapshot,undefined);
  assert.equal(view(c,{id:'a'}).reviewSnapshot,undefined);
  const resumed=resumeReview(reviewModel(reviewer));
  assert.deepEqual(resumed.result.choices,{[p3.key]:{author:'c'}});
  assert.deepEqual(resumed.recheck,[p1.key,third.key]);
  reviewer.annotations.c.props[2].label='SF';
  assert.deepEqual(resumeReview(reviewModel(reviewer)).result.choices,{});
  assert.equal(reviewDelta(before,reviewer.annotations.c,guide,anchors).rows[1].reason,'其他变更');
  assert.throws(()=>send(),/轮次/);
});

test('逐项、换边、返工对照按同一语义定位，收件人仅获得自己的对象',async()=>{
  const {reviewFocus,containsFocus,reviewSessionKey}=await import('../src/reviewFocus.js');
  const {returnTargets}=await import('../src/reviewReturns.js');
  const {reviewRows}=await import('../src/reviewComparison.js');
  const item=makeItem();
  const {a,b,c}=item.annotations;
  const entry=reviewModel(item).disputes.at(-1);
  const focus=reviewFocus(entry);
  assert.ok(!reviewRows(a,b,guide).some(row=>containsFocus(row,focus)));
  for(const rows of [reviewRows(a,c,guide),reviewRows(c,a,guide)]){
    const selected=rows.find(row=>containsFocus(row,focus));
    assert.equal(reviewFocus(selected).key,entry.key);
  }
  assert.deepEqual(returnTargets(item,'annotations',['a','c'],[focus]).map(x=>x.ids),[['a0','a1','a2'],['third']]);
  const session=()=>reviewSessionKey(item,'annotations');
  const key=session();
  item.revision++;
  assert.equal(session(),key);
  c.version++;
  assert.notEqual(session(),key);
  c.version--;
  item.annotationRound++;
  assert.notEqual(session(),key);
});

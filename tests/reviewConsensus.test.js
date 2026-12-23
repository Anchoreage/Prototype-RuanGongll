import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,view} from '../server/cases.js';
import {DEFAULT_GUIDE as guide} from '../src/data.js';
import {reviewModel,resolveReview,decideReview,verifyReview} from '../src/reviewConsensus.js';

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

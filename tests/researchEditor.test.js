import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,newCase,view} from '../server/cases.js';

const authors=['a','b'];
const actor=id=>({id,displayName:id,canCreate:id==='lead'});
const spans=[{start:0,end:5},{start:5,end:10}];
const labels=id=>spans.map((span,i)=>({...span,id:id+i,label:i?'SM':'SF'}));
const link=id=>({id:id+'S',type:'S',sources:[id+'0'],target:id+'1'});
const answer=id=>({props:labels(id),rels:[link(id)]});
const moved=[{...labels('a')[0],end:4},{...labels('a')[1],start:4}];

function setup(){
  const item=newCase({title:'阶段隔离',type:'合同',text:'甲已交货。乙应付款。',annotatorIds:authors,reviewerIds:['r']},
    actor('lead'),new Set([...authors,'lead','r']));
  const act=(id,action,data={})=>apply(item,action,{revision:item.revision,...data},actor(id));
  const read=id=>view(item,actor(id));
  function reject(id,action,data,status){
    const before=structuredClone(item);
    assert.throws(()=>act(id,action,data),{status});
    assert.deepEqual(item,before,'被拒绝的操作须保留原稿、审查意见和版本号');
  }
  function unify(){
    for(const id of authors)act(id,'cuts',{spans,submit:true});
    act('r','unify',{spans});
  }
  return {item,act,read,reject,unify};
}

test('独立切割和统一边界只保留原文区间，编辑器临时编号和标签不进入后续阶段',()=>{
  const {act,read,reject}=setup();
  const input={spans:labels('a'),rels:[link('a')]};
  act('a','cuts',input);
  assert.deepEqual(read('a').cuts.a.spans,spans);
  assert.equal(read('a').cuts.a.rels,undefined);
  for(const id of ['lead','r','b'])assert.deepEqual(read(id).cuts,{});
  reject('a','elements',{props:labels('a')},409);
  act('a','cuts',{...input,submit:true});
  reject('a','cuts',{spans:[]},409);
  reject('r','unify',input,409);
  act('b','cuts',{spans,submit:true});
  reject('lead','unify',input,403);
  act('r','unify',input);
  assert.deepEqual(read('b').unified,spans);
  assert.deepEqual(read('b').elements,{});
  reject('b','elements',{props:moved},400);
  reject('b','elements',answer('b'),400);
  reject('r','elements',{props:labels('b')},403);
});

test('关系草稿与退回修改都锁定本人的已复核编号，裁定者自由重标仍锁定统一边界',()=>{
  const {act,read,reject,unify}=setup();
  unify();
  for(const id of authors)act(id,'elements',{props:labels(id),submit:true});
  act('r','approve-elements');
  reject('a','annotations',answer('b'),400);
  reject('a','annotations',{props:labels('a').slice(1),rels:[]},400);
  for(const id of authors)act(id,'annotations',{...answer(id),submit:true});
  act('r','return-annotations',{targets:['a'],reason:'核对关系方向'});
  reject('b','annotations',answer('b'),409);
  reject('a','elements',{props:labels('a')},409);
  const corrected={props:[{...labels('a')[0],label:'GF'},labels('a')[1]],rels:[link('a')]};
  reject('a','annotations',corrected,400);
  act('a','annotations',{...answer('a'),submit:true});
  reject('lead','save-review-draft',{source:'custom',customDraft:corrected},403);
  reject('r','save-review-draft',{source:'custom',customDraft:{props:moved,rels:[]}},400);
  act('r','save-review-draft',{source:'custom',customDraft:corrected});
  assert.deepEqual(read('r').reviewDraft.customDraft,corrected);
  assert.equal(read('a').reviewDraft,undefined);
  reject('r','finalize',{props:moved,rels:[],reason:'自由重标'},400);
  act('r','finalize',{...corrected,reason:'自由重标'});
  assert.deepEqual(read('r').final.props,corrected.props);
  assert.deepEqual(read('a').annotations.a.props,labels('a'));
});

test('未经历要素复核的旧案仍可在标注阶段编辑标签和关系，不能重切或修改统一边界',()=>{
  const {item,act,read,reject,unify}=setup();
  unify();
  item.stage='annotate';
  delete item.elements;
  delete item.elementDecision;
  act('a','annotations',answer('a'));
  reject('a','cuts',{spans},409);
  reject('a','annotations',{props:moved,rels:[]},400);
  const props=labels('a');
  props[0].label='GF';
  act('a','annotations',{props,rels:[link('a')],submit:true});
  assert.deepEqual(read('a').annotations.a.props,props);
  assert.deepEqual(read('b').annotations,{});
});

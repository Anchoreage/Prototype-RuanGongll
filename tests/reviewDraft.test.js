import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,newCase,view} from '../server/cases.js';
import {reviewModel,resolveReview} from '../src/reviewConsensus.js';
import {reviewDraftPreview,sameReviewBase} from '../src/reviewDraft.js';

function setup(){
  const users=['lead','peer','a','b'].map(id=>({id,displayName:id,canCreate:id==='lead'}));
  const [lead,peer,...authors]=users;
  const ids=new Set(users.map(u=>u.id));
  const item=newCase({title:'多裁定者',text:'甲。乙。',type:'合同',
    annotatorIds:['a','b'],reviewerIds:['lead','peer']},lead,ids);
  const act=(user,action,payload)=>apply(item,action,{revision:item.revision,...payload},user,ids);
  const read=()=>structuredClone(view(item,lead));
  const spans=[{start:0,end:2},{start:2,end:4}];
  const labels=user=>spans.map((span,i)=>({...span,id:user.id+i,label:i===1 && user.id==='b'?'SM':'SF'}));
  for(const author of authors)act(author,'cuts',{spans,submit:true});
  act(lead,'unify',{spans});
  for(const author of authors)act(author,'elements',{props:labels(author),submit:true});
  act(lead,'approve-elements',{});
  for(const author of authors)act(author,'annotations',{props:labels(author),rels:[],submit:true});
  return {act,read,lead,peer};
}

test('首次保存或已有裁定私稿时，只接受不影响本人视图的同伴保存',()=>{
  const {act,read,lead,peer}=setup();
  for(const existing of [false,true]){
    if(existing)act(lead,'save-review-draft',{reason:'我的意见'});
    const before=read();
    act(peer,'save-review-draft',{reason:'同伴私稿'});
    const after=read();
    assert.equal(sameReviewBase(before,after,lead.id),true);
    assert.ok(!JSON.stringify(after).includes('同伴私稿'));
    assert.equal(sameReviewBase(after,before,lead.id),false);
    assert.equal(sameReviewBase(before,before,lead.id),false);
    assert.equal(sameReviewBase(before,after,'a'),false);
  }
});

test('本人另存、人员、材料、来源、提交、校准或任一轮次变化均保留冲突',()=>{
  const {act,read,lead,peer}=setup();
  act(lead,'save-review-draft',{source:'a',reason:'初稿'});
  const before=read();
  act(peer,'save-review-draft',{reason:'另一裁定者'});
  for(const patch of [
    {reviewerIds:['peer']},{reviewerIds:['peer','lead']},{annotatorIds:['b','a']},
    {stage:'annotate'},{supersededBy:'new'},{sourceVersion:2},{text:'新原文'},
    {guide:{...before.guide,version:'v3'}},{unified:before.unified.slice(1)},
    {round:2},{annotationRound:2},{elementRound:2},{calibrations:[{reason:'重新校准'}]},
    {annotations:{...before.annotations,a:{...before.annotations.a,version:100}}}
  ])assert.equal(sameReviewBase(before,{...read(),...patch},lead.id),false,Object.keys(patch)[0]);
  act(lead,'save-review-draft',{source:'b',reason:'另一个窗口'});
  assert.equal(sameReviewBase(before,read(),lead.id),false);
  act(lead,'members',{reviewerIds:['lead'],reason:'调整候选'});
  const single=read();
  assert.equal(sameReviewBase(single,{...single,revision:single.revision+1},lead.id),false);
});

test('冲突对照分别还原本人逐项决定、暂存重标稿、整稿来源和退回意见',()=>{
  const {act,read,lead}=setup();
  const item=read();
  const model=reviewModel(item);
  const result=resolveReview(model,{[model.disputes[0].key]:{author:'b'}});
  const customDraft={props:item.annotations.a.props,rels:[]};
  const payload={itemReview:result.record,customDraft,returnMode:true,targets:['b'],returnReason:'核对标签'};
  for(const [source,title,active] of [
    ['itemized','逐项裁定',result.version],['custom','重标稿',customDraft],['b','版本 B',item.annotations.b]
  ]){
    act(lead,'save-review-draft',{...payload,source});
    const current=read();
    const preview=reviewDraftPreview(current,current.reviewDraft);
    assert.deepEqual(preview,reviewDraftPreview(current,current.reviewDraft,result.version));
    assert.equal(preview.sourceLabel,title);
    assert.deepEqual(preview.props,active.props);
    assert.deepEqual(preview.relabelDraft,source==='custom'?undefined:customDraft);
    assert.equal(preview.returnReason,payload.returnReason);
    assert.deepEqual(preview.targets,payload.targets);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {openSession,previewEdit,revise} from '../src/editSession.js';
import {connectionCandidate} from '../src/graphEditing.js';
import {chapters,lesson,lessonState,readProgress,seedChapter} from '../src/lessonProgress.js';
import {studioBoundary,studioCut} from '../src/studioCuts.js';

test('跳到任一章只预置其前置成果，撤销章需要实际操作，反馈章可以直接试交',()=>{
  const drafts=chapters.map((_,i)=>seedChapter(i));
  const {props,rels}=lesson.final;
  assert.deepEqual(drafts,[
    {props:[],rels:[]},
    {props:props.map(p=>({...p,label:''})),rels:[]},
    {props,rels:[]},
    {props,rels:[rels[0]]},
    lesson.final,lesson.final
  ]);
  assert.deepEqual(drafts.map((v,i)=>!!lessonState(i,v).done),[false,false,false,false,false,true]);
});

test('逆序点切按原文区间判定，漏句号时即使段数正确也要调界，贴标签另行判定',()=>{
  let draft=seedChapter(0);
  function edit(operation){
    const session={...lesson,...draft};
    const result=previewEdit(session,operation(session));
    assert.ifError(result.error);
    draft=result.after;
  }
  for(const {start,end} of lesson.final.props.toReversed()){
    edit(session=>studioCut(session,start,end-2,start!==0));
  }
  assert.equal(draft.props.length,3);
  assert.ok(!lessonState(0,draft).done);
  const first=draft.props[0];
  assert.match(lessonState(0,draft).instruction,/调整边界/);
  edit(session=>studioBoundary(session,{target:first,edge:'end'},first.end));
  assert.ok(lessonState(0,draft).done);
  assert.ok(!lessonState(1,draft).done);
  edit(()=>({kind:'labels',ids:draft.props.map(p=>p.id),label:'SF'}));
  assert.ok(!lessonState(1,draft).done);
  edit(()=>({kind:'labels',ids:[draft.props[2].id],label:'SM'}));
  assert.ok(lessonState(1,draft).done);
});

test('动态编号下组合成员可互换，支持关系必须从共同前提指向第三句',()=>{
  const props=lesson.final.props.map((p,i)=>({...p,id:'unit-'+(30-i)}));
  const [a,b,c]=props.map(p=>p.id);
  const group=connectionCandidate('group','J',[b,a],lesson.guide);
  assert.ok(lessonState(2,{props,rels:[group]}).done);
  assert.ok(!lessonState(2,{props,rels:[{...group,sources:[a,c]}]}).done);
  const draft=(from,to)=>({props,rels:[group,connectionCandidate('link','S',[from,to],lesson.guide)]});
  assert.ok(!lessonState(2,draft(group.id,c)).done);
  for(const chapter of [3,5]){
    assert.ok(!lessonState(chapter,draft(c,group.id)).done);
    assert.ok(!lessonState(chapter,draft(a,c)).done);
    assert.ok(lessonState(chapter,draft(group.id,c)).done);
  }
});

const restored=session=>!!lessonState(4,session.present,session.future[0]).done;

test('擦除后手工重画不能过关，撤销到擦除之前才过关，重做会再次锁定',()=>{
  const initial=seedChapter(4);
  const [group,support]=initial.rels;
  const erased=revise(openSession(initial),v=>({...v,rels:[group]}));
  assert.ok(!restored(erased));
  const redrawn=revise(erased,v=>({...v,rels:[group,{...support,id:'new-link'}]}));
  assert.ok(!restored(redrawn));
  const missing=revise(redrawn,'undo');
  assert.ok(!restored(missing));
  const complete=revise(missing,'undo');
  assert.ok(restored(complete));
  assert.ok(!restored(revise(complete,'redo')));
  assert.ok(!restored(openSession(complete.present)),'重试不能继承上一轮撤销历史');
});

test('撤销无关修改或恢复另一组成员不能通过撤销章',()=>{
  const initial=seedChapter(4);
  const [group,support]=initial.rels;
  for(const [reason,rels] of [
    ['改变支持类型',[group,{...support,type:'A'}]],
    ['替换组合编号',[{...group,id:'new-group'}]],
    ['改为同一',[{...group,type:'I'}]],
    ['换掉组合成员',[{...group,sources:[group.sources[0],support.target]}]]
  ]){
    const changed=revise(openSession(initial),v=>({...v,rels}));
    assert.ok(!restored(revise(changed,'undo')),reason);
  }
});

test('进度只保留当前账号的有效章节和布尔完成标记，损坏或不可读时从头开始',()=>{
  const saved=JSON.stringify({chapter:3,done:[true,1,'true',false,true,null,true],draft:lesson.final});
  const storage={getItem:key=>key==='one'?saved:null};
  assert.deepEqual(readProgress(storage,'one'),{chapter:3,done:[true,false,false,false,true,false]});
  const fresh={chapter:0,done:[]};
  assert.deepEqual(readProgress(storage,'two'),fresh);
  for(const raw of ['{','null','{"chapter":2,"done":{}}',...[-1,1.5,'1',chapters.length].map(chapter=>JSON.stringify({chapter,done:[]}))]){
    assert.deepEqual(readProgress({getItem:()=>raw},'one'),fresh);
  }
  assert.deepEqual(readProgress({getItem(){throw Error('disabled');}},'one'),fresh);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {DEFAULT_GUIDE,GUIDE_EXAMPLE} from '../src/data.js';
import {previewEdit} from '../src/editSession.js';
import {studioBoundary,studioCut} from '../src/studioCuts.js';

function change(doc,edit){
  assert.ok(!edit.error,edit.error);
  const result=previewEdit(doc,edit);
  assert.ok(!result.error,result.error);
  return {...doc,...result.after};
}

test('空稿从各段末字顺次切出原文含标点的全部 13 段',()=>{
  let doc={text:GUIDE_EXAMPLE.text,props:[],rels:[],guide:DEFAULT_GUIDE};
  for(const [i,p] of GUIDE_EXAMPLE.props.entries()){
    doc=change(doc,studioCut(doc,p.end-(i%2?2:1)));
    const {start,end,label}=doc.props[i];
    assert.deepEqual([start,end,label],[p.start,p.end,'']);
  }
  assert.equal(doc.props.length,13);
  assert.equal(new Set(doc.props.map(p=>p.id)).size,13);
});

test('局部拖选不吞掉空白区间，允许补切首段与未带标点的末段，金额不可拆开',()=>{
  let doc={text:'甲、乙。\r\n𠮷欠11,000元。丙丁',props:[],rels:[],guide:DEFAULT_GUIDE};
  const {text}=doc;
  doc=change(doc,studioCut(doc,null,{start:text.indexOf('𠮷'),end:text.indexOf('元')+1}));
  assert.ok(studioCut(doc,text.indexOf('1')).error);
  assert.ok(studioCut(doc,null,{start:0,end:text.length}).error);
  doc=change(doc,studioCut(doc,text.indexOf('乙')));
  doc=change(doc,studioCut(doc,text.length-1));
  doc=change(doc,studioCut(doc,0));
  assert.deepEqual(doc.props.map(p=>text.slice(p.start,p.end)),['甲','、乙。','𠮷欠11,000元。','丙丁']);
});

test('移界保留命题、标签与嵌套关系，越界、切断金额与拆分被引用片段均被拒绝',()=>{
  const doc={...GUIDE_EXAMPLE,guide:DEFAULT_GUIDE};
  const target=doc.props[4];
  const edge={target,edge:'end'};
  const moved=change(doc,studioBoundary(doc,edge,99));
  assert.equal(moved.props[4].end,100);
  assert.equal(moved.props[5].start,100);
  assert.deepEqual(moved.props.map(p=>[p.id,p.label]),doc.props.map(p=>[p.id,p.label]));
  assert.equal(moved.rels,doc.rels);
  assert.ok(studioBoundary(doc,edge,doc.props[6].start).error);
  assert.ok(studioBoundary(doc,{target:doc.props[6],edge:'end'},doc.text.indexOf('11000')).error);
  assert.ok(previewEdit(doc,studioCut(doc,99)).error);
});

test('切割时补句号，手动调界能精确移到句号之前再移回',()=>{
  const doc={text:'甲乙。丙丁',props:[],rels:[],guide:DEFAULT_GUIDE};
  const cut=change(doc,studioCut(doc,1));
  assert.equal(cut.props[0].end,3);
  const moved=change(cut,studioBoundary(cut,{target:cut.props[0],edge:'end'},1));
  assert.equal(moved.props[0].end,2);
  const restored=change(moved,studioBoundary(moved,{target:moved.props[0],edge:'end'},2));
  assert.deepEqual(restored.props,cut.props);
});

test('单独移动片段首尾时不跨越未切区域另一侧的片段',()=>{
  const doc={text:'甲乙丙丁戊己庚',props:[{id:'a',start:0,end:1},{id:'b',start:3,end:4},{id:'c',start:6,end:7}],rels:[],guide:DEFAULT_GUIDE};
  const target=doc.props[1];
  for(const [edge,allowed,invalid] of [['start',1,0],['end',5,6]]){
    const part={target,edge};
    assert.ok(studioBoundary(doc,part,invalid).error);
    assert.equal(change(doc,studioBoundary(doc,part,allowed)).props[1][edge],edge==='start'?1:6);
  }
});

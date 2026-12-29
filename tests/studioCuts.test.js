import assert from 'node:assert/strict';
import test from 'node:test';
import {DEFAULT_GUIDE,GUIDE_EXAMPLE} from '../src/data.js';
import {openSession,previewEdit,revise} from '../src/editSession.js';
import {cutPreview,studioBoundary,studioCut} from '../src/studioCuts.js';

function change(doc,edit){
  assert.ok(!edit.error,edit.error);
  const result=previewEdit(doc,edit);
  assert.ok(!result.error,result.error);
  return {...doc,...result.after};
}

test('空稿逐段点击首字和末字，切出原文含标点的全部 13 段',()=>{
  let doc={text:GUIDE_EXAMPLE.text,props:[],rels:[],guide:DEFAULT_GUIDE};
  for(const [i,p] of GUIDE_EXAMPLE.props.entries()){
    doc=change(doc,studioCut(doc,p.start,p.end-(i%2?2:1)));
    const {start,end,label}=doc.props[i];
    assert.deepEqual([start,end,label],[p.start,p.end,'']);
  }
  assert.equal(doc.props.length,13);
  assert.equal(new Set(doc.props.map(p=>p.id)).size,13);
  assert.equal(doc.props.map(p=>doc.text.slice(p.start,p.end)).join(''),doc.text);
});

test('两点之间只切所选原文，允许补切首段与未带标点的末段，金额不可拆开',()=>{
  let doc={text:'甲、乙。\r\n𠮷欠11,000元。丙丁',props:[],rels:[],guide:DEFAULT_GUIDE};
  const {text}=doc;
  assert.ok(studioCut(doc,0).error);
  doc=change(doc,studioCut(doc,text.indexOf('𠮷'),text.indexOf('元')));
  assert.ok(studioCut(doc,text.indexOf('𠮷'),text.indexOf('1')).error);
  assert.ok(studioCut(doc,0,text.length-1).error);
  doc=change(doc,studioCut(doc,0,text.indexOf('乙')));
  doc=change(doc,studioCut(doc,text.length-1,text.indexOf('丙')));
  doc=change(doc,studioCut(doc,0,0));
  assert.deepEqual(doc.props.map(p=>text.slice(p.start,p.end)),['甲','、乙。','𠮷欠11,000元。','丙丁']);
});

test('在已切片段内点选首尾，保留两侧原文，焦点落在所选一段，撤销一次完整恢复',()=>{
  const text='甲乙丙丁戊己';
  const doc={text,props:[{start:0,end:6,label:'SF',id:'p'}],guide:DEFAULT_GUIDE};
  for(const [a,b,parts] of [[0,1,['甲乙','丙丁戊己']],[2,3,['甲乙','丙丁','戊己']],[4,5,['甲乙丙丁','戊己']]]){
    const edit=studioCut(doc,a,b);
    const history=revise(openSession(doc),s=>change(s,edit));
    const {props}=history.present;
    assert.deepEqual(props.map(p=>text.slice(p.start,p.end)),parts);
    assert.ok(props.every(p=>!p.label));
    assert.equal(props.find(p=>p.id===edit.id).start,a);
    assert.equal(revise(history,'undo').present,doc);
  }
  assert.ok(studioCut(doc,0,5).unchanged);
});

test('拆分可吸附逗号，不能切断金额、侵入下一段或破坏已有引用',()=>{
  const text='先付500元，后付余款。次日。';
  const target={id:'a',label:'SF',start:0,end:text.indexOf('次')};
  const next={id:'b',label:'SM',start:target.end,end:text.length};
  const doc={text,props:[target,next],guide:DEFAULT_GUIDE};
  for(const i of [2,3,target.end])assert.ok(studioCut(doc,0,i).error);
  assert.ok(studioCut(doc,0,target.end-2).unchanged);
  const edit=studioCut(doc,0,text.indexOf('元'));
  const {props}=change(doc,edit);
  assert.deepEqual(props.map(p=>[text.slice(p.start,p.end),p.label]),[['先付500元，',''],['后付余款。',''],['次日。','SM']]);
  assert.equal(props[2],next);
  assert.equal(new Set(props.map(p=>p.id)).size,3);
  const rels=[{id:'r1',sources:['a'],target:'b',type:'S'}];
  assert.equal(previewEdit({...doc,rels},edit).relationId,'r1');
});

test('调界跨过 CRLF，点击扩展汉字的任一 UTF-16 单元均保留完整字符',()=>{
  const text='甲\r\n𠮷乙';
  const left={start:0,end:1},right={start:5,end:6};
  const doc={text,props:[left,right]};
  for(const offset of [1,2]){
    assert.ok(studioBoundary(doc,{target:left,edge:'end'},offset).unchanged);
  }
  for(const offset of [3,4]){
    const a=change(doc,studioBoundary(doc,{target:left,edge:'end'},offset));
    const b=change(doc,studioBoundary(doc,{target:right,edge:'start'},offset));
    assert.deepEqual(a.props,[{start:0,end:5},right]);
    assert.deepEqual(b.props,[left,{start:3,end:6}]);
    const paired=studioBoundary(a,{target:a.props[0],edge:'end',paired:true},0);
    assert.deepEqual(change(a,paired).props,[left,{start:1,end:6}]);
  }
});

test('手动缩小开头只移动当前边界，禁止越过相邻命题或复用过期选择',()=>{
  const text='本案中，已付。判决。';
  const target={id:'a',label:'SF',start:0,end:text.indexOf('判')};
  const props=[target,{id:'b',label:'SM',start:target.end,end:text.length}];
  const rels=[{id:'r1',sources:['a'],target:'b',type:'S'}];
  const doc={text,props,rels,guide:DEFAULT_GUIDE};
  const edge={target,edge:'start'};
  assert.ok(studioBoundary(doc,edge,target.end).error);
  const after=change(doc,studioBoundary(doc,edge,text.indexOf('已')));
  assert.deepEqual(after.props[0],{...target,start:text.indexOf('已')});
  assert.equal(after.rels,rels);
  assert.match(studioBoundary(after,edge,0).error,/原片段已变化/);
});

test('相邻命题可单独缩进两侧、保留未切原文并重新贴合，标签和关系不变',()=>{
  const doc={...GUIDE_EXAMPLE,guide:DEFAULT_GUIDE};
  const [left,right]=doc.props.slice(4,6);
  const end={target:left,edge:'end'},start={target:right,edge:'start'};
  assert.ok(studioBoundary(doc,end,right.start).error);
  assert.ok(studioBoundary(doc,start,left.end-1).error);
  const shorter=change(doc,studioBoundary(doc,end,left.end-2));
  assert.equal(shorter.props[5],right);
  const later=change(doc,studioBoundary(doc,start,right.start+2));
  assert.equal(later.props[4],left);
  const gap=change(shorter,studioBoundary(shorter,start,right.start+2));
  const [a,b]=gap.props.slice(4,6);
  assert.deepEqual(a,{...left,end:left.end-1});
  assert.deepEqual(b,{...right,start:right.start+2});
  assert.equal(gap.text.slice(a.end,b.start),'，被告');
  assert.equal(gap.rels,doc.rels);
  assert.ok(studioBoundary(gap,{target:a,edge:'end',paired:true},left.end-1).error);
  const closed=change(shorter,studioBoundary(shorter,{target:a,edge:'end'},left.end-1));
  assert.deepEqual(closed.props,doc.props);
  assert.deepEqual(change(later,studioBoundary(later,{target:later.props[5],edge:'start'},right.start)).props,doc.props);
});

test('双击联动保留命题、标签与嵌套关系，越界、切断金额与拆分被引用片段均被拒绝',()=>{
  const doc={...GUIDE_EXAMPLE,guide:DEFAULT_GUIDE};
  const target=doc.props[4];
  const edge={target,edge:'end',paired:true};
  const history=revise(openSession(doc),s=>change(s,studioBoundary(s,edge,99)));
  const moved=history.present;
  assert.equal(moved.props[4].end,100);
  assert.equal(moved.props[5].start,100);
  assert.deepEqual(moved.props.map(p=>[p.id,p.label]),doc.props.map(p=>[p.id,p.label]));
  assert.equal(moved.rels,doc.rels);
  assert.equal(revise(history,'undo').present,doc);
  assert.ok(studioBoundary(doc,edge,doc.props[6].start).error);
  assert.match(studioBoundary(doc,{...edge,target:doc.props[6]},doc.text.indexOf('11000')).error,/完整数字/);
  assert.ok(previewEdit(doc,studioCut(doc,target.start,99)).error);
});

test('剪刀预览停在末字后，点字时补标点，点字缝时保留精确终点',()=>{
  for(const stop of ['。','，']){
    const doc={text:'甲𠮷'+stop+'丙丁',props:[],rels:[],guide:DEFAULT_GUIDE};
    assert.equal(cutPreview(doc,0,1).range.end,3);
    assert.equal(change(doc,studioCut(doc,0,1)).props[0].end,4);
    assert.equal(change(doc,studioCut(doc,0,1,false)).props[0].end,3);
  }
});

test('切割时补句号，手动调界能精确移到句号之前再移回',()=>{
  const doc={text:'甲乙。丙丁',props:[],rels:[],guide:DEFAULT_GUIDE};
  const cut=change(doc,studioCut(doc,0,1));
  assert.equal(cut.props[0].end,3);
  const moved=change(cut,studioBoundary(cut,{target:cut.props[0],edge:'end'},1));
  assert.equal(moved.props[0].end,2);
  assert.equal(cutPreview(moved,1,1).range.end,2,'拆分预览不能越过手动设置的终点吸附标点');
  const restored=change(moved,studioBoundary(moved,{target:moved.props[0],edge:'end'},2));
  assert.deepEqual(restored.props,cut.props);
});

test('共享界线的预览不能把右侧命题挤空或只剩标点',()=>{
  const doc={text:'甲乙丙。',props:[{start:0,end:1},{start:1,end:4}]};
  const edge={target:doc.props[0],edge:'end',paired:true};
  assert.equal(studioBoundary(doc,edge,1).offset,2);
  assert.ok(studioBoundary(doc,edge,2).error);
  assert.ok(studioBoundary(doc,edge,3).error);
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

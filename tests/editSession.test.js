import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_GUIDE as guide,GUIDE_EXAMPLE} from '../src/data.js';
import {openSession,previewEdit,rangeError,revise,versionFromSpans} from '../src/editSession.js';
import {studioBoundary} from '../src/studioCuts.js';
import {initialRuns,editTextDraft,replayEdits} from '../src/textEdits.js';

test('按统一切割生成工作稿，只有边界完全相同的命题才沿用原编号和类型',()=>{
  const spans=[{start:0,end:2},{start:4,end:8},{start:8,end:12}];
  const saved={props:[
    {...spans[2],id:'c',label:'SM'},
    {start:4,end:7,id:'old',label:'GF'},
    {...spans[0],id:'a',label:'SF'}
  ],rels:[{id:'r',type:'S',sources:['a'],target:'c'}]};
  const initial=versionFromSpans(spans);
  assert.deepEqual(initial.props.map(p=>p.label),['','','']);
  assert.deepEqual(initial.rels,[]);
  const restored=versionFromSpans(spans,saved);
  assert.deepEqual(restored.props,[saved.props[2],initial.props[1],saved.props[0]]);
  assert.deepEqual(restored.rels,saved.rels);
  assert.equal(saved.props[1].label,'GF');
});

test('原文坐标必须落在完整字符边界，禁止拆开代理对或 CRLF',()=>{
  assert.ok(rangeError(' ，。',{start:0,end:3}));
  for(const unit of ['𠮷','😀','\r\n']){
    const text='甲'+unit+'乙';
    assert.equal(rangeError(text,{start:0,end:3}),'');
    assert.equal(rangeError(text,{start:1,end:4}),'');
    assert.match(rangeError(text,{start:0,end:2}),/完整字符/);
    assert.match(rangeError(text,{start:2,end:4}),/完整字符/);
  }
});

test('按原命题修改同标签边界，一次撤销与恢复，同一稿保留嵌套关系和稳定编号',()=>{
  const draft=structuredClone({...GUIDE_EXAMPLE,guide});
  const target=draft.props[1];
  target.end--;
  const edit=studioBoundary(draft,{target,edge:'end'},target.end);
  const {after}=previewEdit(draft,edit);
  assert.deepEqual(after.props,GUIDE_EXAMPLE.props);
  assert.equal(after.rels,draft.rels);
  assert.ok(previewEdit(draft,{...edit,range:{...edit.range,end:edit.range.end+1}}).error);
  assert.ok(previewEdit(draft,{kind:'remove',target}).error);
  assert.match(previewEdit(draft,{kind:'labels',ids:[target.id],label:'Non-O'}).error,/请先调整/);
  assert.ok(previewEdit({...draft,submitted:true},edit).error);
  assert.match(previewEdit(draft,{kind:'remove',target,cascade:true}).error,/请先调整/,'切割操作不可隐式删除依赖关系');
  const original=openSession(draft);
  const changed=revise(original,s=>({...s,...after}));
  const undone=revise(changed,'undo');
  assert.equal(undone.present,draft);
  assert.equal(revise(undone,'redo').present,changed.present);
  const closed=revise(changed,s=>({...s,submitted:true}));
  assert.equal(revise(closed,'undo'),closed);
});

test('文本编辑保存净变更与坐标映射，改文可预览嵌套引用损失，原版本继续可用',()=>{
  const source={...GUIDE_EXAMPLE,guide},text=source.text;
  const insert=editTextDraft(text,{text,runs:initialRuns(text)},'新增'+text,2);
  const {after,removed}=previewEdit(source,{kind:'text',...insert});
  assert.equal(removed,0);
  assert.equal(after.props[0].start,2);
  assert.deepEqual(replayEdits(text,after.text,after.textEdits),insert.runs);
  const i=source.props[1].start;
  const patch=editTextDraft(text,{text,runs:initialRuns(text)},text.slice(0,i)+'某'+text.slice(i+1),i+1);
  const proposal=previewEdit(source,{kind:'text',...patch});
  assert.equal(proposal.removed,1);
  assert.equal(proposal.removedRelations,2);
  assert.equal(source.rels.length,10);
});

test('批量标注为一次编辑，陈旧选择、非法标签或破坏已有引用时整批拒绝',()=>{
  const [a,b]=GUIDE_EXAMPLE.props;
  const before={props:[a,b],rels:[{id:'r1',type:'S',sources:[a.id],target:b.id}],guide};
  const apply=(label,ids=[a.id,b.id])=>previewEdit(before,{kind:'labels',ids,label});
  assert.match(apply('IS').error,/关系 r1/);
  assert.equal(apply('IS').relationId,'r1');
  assert.ok(apply('SF',[b.id,'missing']).error);
  assert.ok(apply('invalid').error);
  const {after}=apply('SM');
  assert.deepEqual(after.props.map(p=>p.label),['SM','SM']);
  assert.equal(after.rels,before.rels);
  const history=revise(openSession(before),()=>after);
  assert.equal(revise(history,'undo').present,before);
  assert.equal(previewEdit({...before,submitted:true},{kind:'labels',ids:[a.id],label:'SM'}).after,undefined);
});

test('共享边界仅改变两段坐标，拒绝脱离的区间、空段、纯标点或不完整字符',()=>{
  const text='甲😀。乙\r\n丙。';
  const props=[{id:'a',start:0,end:4,label:'SF'},{id:'b',start:4,end:text.length,label:'SM'}];
  const rels=[{id:'r',type:'S',sources:['a'],target:'b'}];
  const session={text,props,rels,guide};
  const divide=(offset,target=props[0])=>previewEdit(session,{kind:'divide',target,offset});
  const result=divide(5);
  assert.deepEqual(result.after.props,[{...props[0],end:5},{...props[1],start:5}]);
  assert.equal(result.after.rels,rels);
  for(const point of [0,2,6,text.length-1,text.length])assert.ok(divide(point).error);
  assert.ok(divide(5,props[1]).error);
  assert.ok(previewEdit({...session,props:[props[0],{...props[1],start:5}]},{kind:'divide',target:props[0],offset:3}).error);
  assert.ok(previewEdit(session,{kind:'split',target:props[0],ids:['x','y'],offsets:[1]}).error);
  assert.ok(previewEdit(session,{kind:'merge',target:props[0],id:'x'}).error);
});

test('拆合生成新片段，整组可撤销；无指南稿只保存边界',()=>{
  const text='甲乙丙丁';
  const target={start:0,end:4,id:'a',label:'SF'};
  const current={guide,text,props:[target]};
  const split={kind:'split',target,ids:['b','c'],offsets:[2]};
  const {after}=previewEdit(current,split);
  assert.deepEqual(after.props,[{id:'b',start:0,end:2,label:''},{id:'c',start:2,end:4,label:''}]);
  const plain=previewEdit({...current,guide:null},split);
  assert.deepEqual(plain.after.props,[{start:0,end:2},{start:2,end:4}]);
  const history=revise(openSession(current),()=>after);
  assert.equal(revise(history,'undo').present,current);
  const paired=after.props.map(p=>({...p,label:'SF'}));
  assert.deepEqual(previewEdit({...current,props:paired},{kind:'merge',target:paired[0],id:'d'}).after.props,[{...target,id:'d'}]);
});

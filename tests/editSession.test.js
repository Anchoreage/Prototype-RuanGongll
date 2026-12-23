import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_GUIDE as guide,GUIDE_EXAMPLE} from '../src/data.js';
import {openSession,previewEdit,rangeError,revise,selectedSpan,stepBoundary} from '../src/editSession.js';
import {initialRuns,editTextDraft,replayEdits} from '../src/textEdits.js';

test('新选区仅自动吸附空闲的尾标点，原文、内部标点和数字保持原样',()=>{
  const sample=(text,selection,spans=[])=>{
    const {start,end}=selectedSpan(text,selection,spans);
    return text.slice(start,end);
  };
  for(const stop of [...'，。；！？,;!?.','？！']){
    const text=' 甲'+stop+'乙';
    assert.equal(sample(text,{start:0,end:2}),'甲'+stop);
    assert.equal(sample(text,{start:2,end:text.length}),'乙');
    assert.equal(sample(text,{start:1,end:2},[{start:2,end:text.length}]),'甲');
  }
  const text='“甲、乙”支付11,000.50元。';
  const end=text.indexOf('元')+1;
  assert.equal(sample(text,{start:0,end}),text);
  for(const token of [',','.'])assert.equal(sample(text,{start:0,end:text.indexOf(token)}),text.split(token)[0]);
  assert.ok(rangeError(' ，。',{start:0,end:3}));
  assert.equal(rangeError('𠮷。',{start:0,end:2}),'');
  assert.ok(rangeError('𠮷。',{start:0,end:1}));
  assert.deepEqual(stepBoundary('甲\r\n乙',{start:0,end:1},'end',1),{start:0,end:3});
  assert.ok(rangeError('甲\r\n乙',{start:0,end:2}));
  assert.deepEqual(stepBoundary('甲𠮷。',{start:0,end:1},'end',1),{start:0,end:3});
  assert.deepEqual(stepBoundary('甲𠮷。',{start:0,end:3},'end',-1),{start:0,end:1});
});

test('按原命题修改同标签边界，一次撤销与恢复，同一稿保留嵌套关系和稳定编号',()=>{
  const draft=structuredClone({...GUIDE_EXAMPLE,guide});
  const target=draft.props[1];
  target.end--;
  const range=selectedSpan(draft.text,target,draft.props,target);
  const {after}=previewEdit(draft,{kind:'adjust',target,range});
  assert.deepEqual(after.props,GUIDE_EXAMPLE.props);
  assert.equal(after.rels,draft.rels);
  assert.ok(previewEdit(draft,{kind:'adjust',target,range:{...range,end:range.end+1}}).error);
  assert.ok(previewEdit(draft,{kind:'remove',target}).error);
  assert.ok(previewEdit(draft,{kind:'label',target,label:'Non-O'}).error);
  assert.ok(previewEdit({...draft,submitted:true},{kind:'adjust',target,range}).error);
  assert.equal(previewEdit(draft,{kind:'remove',target,cascade:true}).removedRelations,2);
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
  assert.ok(apply('IS').error);
  assert.ok(apply('SF',[b.id,'missing']).error);
  assert.ok(apply('invalid').error);
  const {after}=apply('SM');
  assert.deepEqual(after.props.map(p=>p.label),['SM','SM']);
  assert.equal(after.rels,before.rels);
  const history=revise(openSession(before),()=>after);
  assert.equal(revise(history,'undo').present,before);
  assert.equal(previewEdit({...before,submitted:true},{kind:'labels',ids:[a.id],label:'SM'}).after,undefined);
});

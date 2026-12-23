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
  assert.ok(previewEdit(session,{kind:'split',target:props[0],ids:['x','y'],offset:1}).error);
  assert.ok(previewEdit(session,{kind:'merge',target:props[0],id:'x'}).error);
});

test('拆合生成新片段，整组可撤销；无指南稿只保存边界',()=>{
  const text='甲乙丙丁';
  const target={start:0,end:4,id:'a',label:'SF'};
  const current={guide,text,props:[target]};
  const split={kind:'split',target,ids:['b','c'],offset:2};
  const {after}=previewEdit(current,split);
  assert.deepEqual(after.props,[{id:'b',start:0,end:2,label:''},{id:'c',start:2,end:4,label:''}]);
  const plain=previewEdit({...current,guide:null},split);
  assert.deepEqual(plain.after.props,[{start:0,end:2},{start:2,end:4}]);
  const history=revise(openSession(current),()=>after);
  assert.equal(revise(history,'undo').present,current);
  const paired=after.props.map(p=>({...p,label:'SF'}));
  assert.deepEqual(previewEdit({...current,props:paired},{kind:'merge',target:paired[0],id:'d'}).after.props,[{...target,id:'d'}]);
});

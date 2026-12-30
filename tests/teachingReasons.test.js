import assert from 'node:assert/strict';
import test from 'node:test';
import {DEFAULT_GUIDE} from '../src/data.js';
import {openSession,revise} from '../src/editSession.js';
import {saveRehearsal,startRehearsal} from '../src/rehearsal.js';
import {candidateReasons,feedbackReasons,removedReasons} from '../src/teachingReasons.js';

const props=['first','second','third','fourth'].map((id,start)=>({id,start,end:start+1,label:'SF'}));
const rels=[
  {id:'ab',type:'I',sources:['first','second']},
  {id:'bc',type:'I',sources:['second','third']}
];
const version={props,rels};
const original={elementReasons:{fourth:'第四句'},relationReasons:{ab:'前两条',bc:'后两条'}};

test('保存只写入当前节点，撤销删除可找回原解析及删除前的最新修改',()=>{
  const edits={ab:'新解析',bc:'',fourth:'末句'};
  const deleted=revise(openSession(version),()=>({props:props.slice(0,3),rels:[rels[1]]}));
  const saved=candidateReasons(deleted.present,original,edits);
  assert.deepEqual(saved,{elementReasons:{},relationReasons:{}});
  const retained=removedReasons(deleted.present,original,edits);
  assert.deepEqual(retained,{ab:'新解析',fourth:'末句'});
  const undo=revise(deleted,'undo');
  assert.deepEqual(candidateReasons(undo.present,saved,retained),{
    elementReasons:{fourth:'末句'},relationReasons:{ab:'新解析'}
  });
  assert.deepEqual(candidateReasons(revise(undo,'redo').present,saved,retained),saved);
  assert.deepEqual(removedReasons(undo.present,saved,retained),{});
});

test('同编号的新节点不继承被移除节点的解析，显式清空不会被保存前的旧值覆盖',()=>{
  const replacement={props:[...props.slice(0,3),{...props[3],id:'replacement'}],rels:[rels[1]]};
  const retained=removedReasons(replacement,original,{ab:''});
  assert.deepEqual(retained,{fourth:'第四句'});
  assert.deepEqual(candidateReasons(replacement,original,retained),{
    elementReasons:{},relationReasons:{bc:'后两条'}
  });
});

test('重叠同一按一条计分，讲评按标准顺序显示，漏标和补交单组时都保留所有解析',()=>{
  const material={title:'样例',text:'甲乙丙丁',guide:DEFAULT_GUIDE,final:version,...original};
  for(const submitted of [[],[{id:'one',type:'I',sources:['first','second','third']}]]){
    const record=startRehearsal(material);
    assert.equal(record.standard.relationReasons,undefined);
    const {attempt}=saveRehearsal(record,{revision:1,submit:true,props,rels:submitted},version);
    const {feedback}=attempt;
    assert.equal(feedback.relations.length,1);
    assert.deepEqual(feedbackReasons(material,feedback),{fourth:'第四句',ab:'前两条\n后两条'});
    assert.equal(feedbackReasons({...material,relationReasons:{bc:'仅第二条'}},feedback).ab,'仅第二条');
    assert.deepEqual(feedbackReasons({final:version},feedback),{});
  }
});

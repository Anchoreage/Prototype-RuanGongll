import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {DEFAULT_GUIDE} from '../src/data.js';
import {composeRuns,cutGaps,editsForCopy,editTextDraft,initialRuns,inverseRuns,replacement,replayEdits,transferVersion} from '../src/textEdits.js';
import {initializeClassroom,classroomRequest} from '../server/classroom.js';
import {teachingSchema,teachingRequest} from '../server/teaching.js';
import {workingCopy,compareWorkingCopy} from '../server/temporaryFeedback.js';

test('切割提示保留原文 UTF-16 坐标，忽略纯空白和已划入下一段的标点',()=>{
  assert.deepEqual(cutGaps('甲已付款。乙已收款。',[{start:0,end:4},{start:5,end:10}]),
    [{index:1,start:4,end:5,value:'。'}]);
  assert.deepEqual(cutGaps('甲 \n。乙',[{start:0,end:1},{start:3,end:5}]),[]);
  assert.deepEqual(cutGaps(' 𠮷甲乙。\n',[{start:3,end:5}]),[
    {index:0,start:1,end:3,value:'𠮷'},{index:1,start:5,end:6,value:'。'}]);
});

const text='甲。甲。乙。';
const props=['a','b','c'].map((id,i)=>({id,label:i===2?'SM':'SF',start:i*2,end:i*2+2}));
const rels=[{id:'group',type:'J',sources:['a','b'],target:null},{id:'s',type:'S',sources:['group'],target:'c'}];
const final={props,rels};
const standard={id:'sample',access:'open',title:'测试',version:1,teacherId:'teacher',teacherName:'老师',sourceMembers:[],
  text,guide:DEFAULT_GUIDE,final};

test('编辑前缀并跨次保存后，可比区间投回教师原坐标，保留答卷坐标和嵌套关系',()=>{
  const prefix='😀新。';
  const copy=workingCopy(text,{},{text:prefix+text});
  const answer=transferVersion(final,copy.textRuns);
  assert.deepEqual(answer.props.map(p=>p.start),[4,6,8]);
  const next=workingCopy(text,copy,{text:copy.text+'后注'});
  const feedback=compareWorkingCopy(standard,answer,next);
  assert.equal(feedback.summary.elements.labelCorrect,3);
  assert.equal(feedback.summary.relations.correct,2);
  assert.deepEqual(feedback.elements[1].actual.originalRange,{start:2,end:4});
  assert.deepEqual([feedback.elements[1].actual.start,feedback.elements[1].actual.text],[6,'甲。']);
  assert.deepEqual(transferVersion(answer,inverseRuns(next.textRuns)),final);
});

test('重复句在不同位置增删时，按实际编辑而非第一次文字匹配定位',()=>{
  const next='甲。乙。';
  const copy=workingCopy(text,{},{text:next,textEdits:[replacement(text,next,0)]});
  const answer=transferVersion(final,copy.textRuns);
  assert.deepEqual(answer.props.map(p=>p.id),['b','c']);
  assert.deepEqual(answer.rels,[]);
  const feedback=compareWorkingCopy(standard,answer,copy);
  assert.deepEqual(feedback.elements.map(r=>r.status),['missing','correct','correct']);
  const inserted='甲。'+text;
  const shifted=workingCopy(text,{},{text:inserted,textEdits:[replacement(text,inserted,2)]});
  assert.deepEqual(shifted.textRuns,[{start:2,end:8,origin:0}]);
  const firstOnly=compareWorkingCopy(standard,{props:props.slice(0,1),rels:[]},shifted);
  assert.equal(firstOnly.summary.elements.labelCorrect,0);
  assert.equal(firstOnly.elements.at(-1).actual.originalRange,null);
});

test('改写不获原位正确分，相关嵌套关系失配；未改片段仍可对照',()=>{
  const revised='乙。甲。乙。';
  const copy=workingCopy(text,{},{text:revised,textRuns:initialRuns(text)});
  const f=compareWorkingCopy(standard,final,copy);
  assert.equal(f.summary.elements.labelCorrect,2);
  assert.equal(f.summary.relations.correct,0);
  assert.equal(f.elements.at(-1).actual.text,'乙。');
  assert.equal(f.elements.at(-1).actual.number,'p1');
  assert.equal(f.elements.at(-1).actual.originalRange,null);
  assert.equal(f.relations.at(-1).actual.expression,'S(J(p1, p2), p3)');
  const merged=workingCopy(text,{},{text:'甲甲。乙。',textEdits:[{start:1,end:2,insert:''}]});
  const g=compareWorkingCopy(standard,{props:[{...props[0],end:3}],rels:[]},merged);
  assert.equal(g.elements.at(-1).actual.originalRange,null);
});

test('多处改动合成为按上次保存位置排列的替换，变动后恢复原文不保留私有映射',()=>{
  let runs=initialRuns(text),current=text;
  for (const [next,caret] of [['前'+text,1],['前甲。甲。丙。',6],['前甲。甲。丙。后',8]]) {
    const edit=replacement(current,next,caret);
    runs=composeRuns(replayEdits(current,next,[edit]),runs);
    current=next;
  }
  const textEdits=editsForCopy(text,current,runs);
  assert.equal(textEdits.length,3);
  const copy=workingCopy(text,{},{text:current,textEdits});
  assert.deepEqual(copy.textRuns,runs);
  assert.equal(transferVersion(final,runs).props.length,2);
  assert.deepEqual(workingCopy(text,copy,{text,textEdits:editsForCopy(current,text,inverseRuns(runs))}),{});
});

test('本人可重开编辑草稿，拒绝不实编辑和过期写入，教师和其他学生不能读到副本',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE cases(id TEXT PRIMARY KEY,data TEXT);
    CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,display TEXT,disabled INTEGER NOT NULL DEFAULT 0,can_create INTEGER DEFAULT 0,admin INTEGER DEFAULT 0,
      teacher INTEGER DEFAULT 0,demo INTEGER DEFAULT 0);
    ${teachingSchema}`);
  initializeClassroom(db);
  for (const id of ['teacher','student','other']) db.prepare('INSERT INTO users(id,username,display) VALUES (?,?,?)').run(id,id,id);
  db.prepare('INSERT INTO teaching_standards VALUES(?,NULL,1,?)').run('sample',JSON.stringify(standard));
  const call=(id,action,data={})=>teachingRequest(db,action?'POST':'GET',
    action?['standards','sample',action]:['standards','sample'],data,{id});
  const start=call('student','claim').attempt;
  const privateText='私密注释'+text;
  const edit={text:privateText,revision:start.revision,props:[],rels:[],phase:'cut',submit:false};
  for (const textEdits of [[],null,[{start:0,end:0,insert:'假'}],[{start:-1,end:0,insert:''}],
    [{start:1,end:4,insert:''},{start:3,end:4,insert:''}]]) {
    assert.throws(()=>call('student','attempt',{...edit,textEdits}),e=>e.status===400);
  }
  for (const bad of [' ',false,null,'甲'.repeat(1_000_001)]) {
    assert.throws(()=>call('student','attempt',{...edit,text:bad}),e=>e.status===400);
  }
  const saved=call('student','attempt',edit).attempt;
  assert.equal(saved.text,privateText);
  assert.throws(()=>call('student','attempt',{...edit,text:'旧版'}),e=>e.status===409);
  assert.deepEqual(call('student').attempt,saved);
  const shifted=transferVersion(final,saved.textRuns);
  const submitted=call('student','attempt',{...shifted,revision:saved.revision,submit:true}).attempt;
  assert.equal(submitted.feedback.summary.relations.correct,2);
  assert.equal(submitted.text,privateText);
  assert.throws(()=>call('student','attempt',{...edit,revision:submitted.revision,text}),e=>e.status===409);
  for (const response of [call('teacher'),call('other','claim'),classroomRequest(db,'GET',['progress'],{},{id:'teacher'})]) {
    assert.ok(!JSON.stringify(response).includes('私密注释'));
  }
  assert.deepEqual(JSON.parse(db.prepare('SELECT data FROM teaching_standards').get().data),standard);
});


test('清空后粘贴或逐字重填只移除改写片段，未改的后文仍可按教师原文计分',()=>{
  for(const pasted of [true,false]){
    const revised='丙。甲。乙。';
    const draft={text,runs:initialRuns(text)};
    let next=editTextDraft(text,draft,'',0);
    for(const chunk of pasted?[revised]:[...revised]) {
      next=editTextDraft(text,next,next.text+chunk,next.text.length+chunk.length,pasted);
    }
    const textEdits=editsForCopy(text,next.text,next.runs);
    assert.deepEqual(textEdits,[{start:0,end:1,insert:'丙'}]);
    const copy=workingCopy(text,{},{text:next.text,textEdits});
    const answer=transferVersion(final,copy.textRuns);
    assert.deepEqual(answer.props.map(p=>p.id),['b','c']);
    assert.equal(compareWorkingCopy(standard,answer,copy).summary.elements.labelCorrect,2);
    const later=editTextDraft(text,next,'丙。甲。丁。',5);
    assert.deepEqual(transferVersion(final,later.runs).props.map(p=>p.id),['b']);
  }
});


function replaceCopy(before,after,clear=true) {
  let draft={text:before,runs:initialRuns(before)};
  if(clear)draft=editTextDraft(before,draft,'',0);
  const {runs}=editTextDraft(before,draft,after,after.length,true);
  const textEdits=editsForCopy(before,after,runs);
  const copy=workingCopy(before,{},{text:after,textEdits});
  assert.deepEqual(copy.textRuns,runs);
  return copy;
}

test('整篇重填且首尾同时改写，按原文保留中间要素与关系并由服务端校验计分',()=>{
  const middle='原告已履约。被告应付款。';
  const before='旧。'+middle+'尾。',after='新说明。'+middle+'另有争议。';
  const props=[{id:'first',start:0,end:2,label:'SF'},{id:'a',start:2,end:8,label:'SF'},
    {id:'b',start:8,end:14,label:'SM'},{id:'last',start:14,end:16,label:'SF'}];
  const relation={id:'support',type:'S',sources:['a'],target:'b'};
  const final={props,rels:[relation,{id:'other',type:'S',sources:['first'],target:'b'}]};
  for(const clear of [false,true]){
    const copy=replaceCopy(before,after,clear);
    const answer=transferVersion(final,copy.textRuns);
    assert.deepEqual(answer.props.map(p=>[p.id,p.start,p.end]),[['a',4,10],['b',10,16]]);
    assert.deepEqual(answer.rels,[relation]);
    const feedback=compareWorkingCopy({...standard,text:before,final},answer,copy);
    assert.equal(feedback.summary.elements.labelCorrect,2);
    assert.equal(feedback.summary.relations.correct,1);
  }
});

test('重填遇到重复或颠倒的分句不猜测归属，保留顺序确定的分句',()=>{
  for(const [before,after] of [
    ['旧。甲。甲。丙。尾。','新。甲。丙。末。'],
    ['旧。甲。丙。尾。','新。甲。甲。丙。末。'],
    ['旧。甲。乙。丙。尾。','新。乙。甲。丙。末。']
  ]){
    const copy=replaceCopy(before,after);
    assert.deepEqual(copy.textRuns.map(r=>after.slice(r.start,r.end)),['丙。','。']);
  }
});

test('百万字符的整篇重填无需构建二次方大小的差异矩阵',()=>{
  const middle='证'.repeat(999995)+'。';
  const before='原。'+middle+'旧。',after='新。'+middle+'末。';
  const copy=replaceCopy(before,after);
  assert.deepEqual(copy.textRuns[0],{origin:2,start:2,end:999998});
});

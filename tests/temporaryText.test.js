import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {DEFAULT_GUIDE} from '../src/data.js';
import {composeRuns,editsForCopy,initialRuns,inverseRuns,replacement,replayEdits,transferVersion} from '../src/textEdits.js';
import {initializeClassroom,classroomRequest} from '../server/classroom.js';
import {teachingSchema,teachingRequest} from '../server/teaching.js';
import {workingCopy,compareWorkingCopy} from '../server/temporaryFeedback.js';

const text='甲。甲。乙。';
const props=['a','b','c'].map((id,i)=>({id,label:i===2?'SM':'SF',start:i*2,end:i*2+2}));
const rels=[{id:'group',type:'J',sources:['a','b'],target:null},{id:'s',type:'S',sources:['group'],target:'c'}];
const final={props,rels};
const standard={id:'sample',title:'测试',version:1,teacherId:'teacher',teacherName:'老师',sourceMembers:[],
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
    CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,display TEXT,disabled INTEGER NOT NULL DEFAULT 0);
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

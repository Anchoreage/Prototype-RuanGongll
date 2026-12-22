import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {apply,newCase,view} from '../server/cases.js';
import {caseBatchSchema,createCaseBatch} from '../server/caseBatch.js';
import {classroomRequest,initializeClassroom} from '../server/classroom.js';
import {teachingSchema} from '../server/teaching.js';
import {activeUserIds} from '../server/userDirectory.js';
import {progressRows} from '../src/teachingProgress.js';

const owner={id:'teacher',displayName:'老师',canCreate:true};
function setup(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,display TEXT,disabled INTEGER NOT NULL DEFAULT 0,
      can_create INTEGER DEFAULT 0,admin INTEGER DEFAULT 0,teacher INTEGER DEFAULT 0,demo INTEGER DEFAULT 0);
    CREATE TABLE cases(id TEXT PRIMARY KEY,data TEXT);
    ${teachingSchema}
    ${caseBatchSchema}`);
  for(const id of ['teacher','a','b','reviewer','other'])
    db.prepare('INSERT INTO users(id,username,display) VALUES(?,?,?)').run(id,id,'姓名 '+id);
  initializeClassroom(db);
  return db;
}

test('停用后禁止新建和批量分派，保留原成员与历史稿件，允许安排替补',t=>{
  const db=setup(t);
  const doc={title:'分派',text:'甲乙',type:'普通'};
  const team={annotatorIds:['a'],reviewerIds:['reviewer']};
  const c=newCase({...doc,...team},owner,activeUserIds(db));
  const batch={requestId:'saved',documents:[doc],...team};
  const {ids}=createCaseBatch(db,owner,batch);
  const cuts={spans:[{start:0,end:1}],submit:false};
  apply(c,'cuts',{...cuts,revision:c.revision},{id:'a'});
  db.exec("UPDATE users SET disabled=1 WHERE id IN ('a','other')");
  assert.throws(()=>newCase({...doc,...team},owner,activeUserIds(db)),/已停用/);
  assert.throws(()=>createCaseBatch(db,owner,{...batch,requestId:'new'}),/已停用/);
  assert.deepEqual(createCaseBatch(db,owner,batch),{ids,replayed:true});
  const adjust=patch=>apply(c,'members',{revision:c.revision,reason:'换人',...patch},owner,activeUserIds(db));
  adjust({reviewerIds:['reviewer',owner.id]});
  assert.deepEqual(c.cuts.a.spans,cuts.spans);
  assert.throws(()=>adjust({reviewerIds:['other']}),/已停用/);
  adjust({annotatorIds:['b']});
  assert.deepEqual(c.memberArchives[0].cuts.a.spans,cuts.spans);
  assert.deepEqual(view(c,owner).memberArchives[0].cuts,{});
  assert.throws(()=>adjust(team),/已停用/);
  db.exec("UPDATE users SET disabled=0 WHERE id='a'");
  adjust(team);
  assert.deepEqual(c.annotatorIds,['a']);
});

test('停用学生不再可选，既有教学进度保留姓名，恢复后可继续分派',t=>{
  const db=setup(t);
  const standard={teacherId:owner.id,id:'s',version:1,title:'作业',sourceMembers:[]};
  db.prepare('INSERT INTO teaching_standards VALUES (?,NULL,1,?)').run(standard.id,JSON.stringify(standard));
  const assign=userIds=>classroomRequest(db,'POST',['assign'],{standardIds:['s'],userIds},owner);
  const progress=()=>classroomRequest(db,'GET',['progress'],{},owner);
  assign(['a']);
  db.exec("UPDATE users SET disabled=1 WHERE id IN ('a','other')");
  assert.throws(()=>assign(['b','a']),/已停用/);
  const info=progress();
  assert.ok(info.students.every(s=>!['a','other'].includes(s.id)));
  assert.deepEqual(info.inactiveStudents.map(s=>s.id),['a']);
  const rows=progressRows(info);
  assert.equal(rows.length,1);
  assert.equal(rows[0].student.displayName,'姓名 a');
  assert.equal(rows[0].student.disabled,true);
  db.exec("UPDATE users SET disabled=0 WHERE id='a'");
  assert.deepEqual(assign(['a','b']),{created:1,existing:1});
  assert.deepEqual(progress().inactiveStudents,[]);
});

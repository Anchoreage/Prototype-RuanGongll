import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {initializeClassroom} from '../server/classroom.js';

test('原有公开标准和已锁定答卷在开启定向分派后保留主键与外键',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(`PRAGMA foreign_keys=ON;
      CREATE TABLE cases(id TEXT PRIMARY KEY);
      CREATE TABLE users(id TEXT PRIMARY KEY);
      CREATE TABLE teaching_standards (
        id TEXT PRIMARY KEY,case_id TEXT NOT NULL REFERENCES cases(id),final_version INTEGER NOT NULL,
        data TEXT NOT NULL,UNIQUE(case_id,final_version));
      CREATE TABLE teaching_attempts (
        standard_id TEXT NOT NULL REFERENCES teaching_standards(id),
        user_id TEXT NOT NULL REFERENCES users(id),data TEXT NOT NULL,
        PRIMARY KEY(standard_id,user_id));
      INSERT INTO cases VALUES('case-1');
      INSERT INTO users VALUES('student');
      INSERT INTO teaching_standards VALUES('v1','case-1',7,'{"title":"原题"}');
      INSERT INTO teaching_attempts VALUES('v1','student','{"status":"submitted","revision":3}');
      BEGIN IMMEDIATE;`);
    initializeClassroom(db);
    db.exec('COMMIT');
    initializeClassroom(db);
    assert.deepEqual(db.prepare('SELECT data FROM teaching_attempts').get().data,'{"status":"submitted","revision":3}');
    assert.equal(db.prepare('SELECT case_id FROM teaching_standards').get().case_id,'case-1');
    db.prepare('INSERT INTO teaching_standards VALUES(?,NULL,?,?)').run('private',1,'{}');
    db.prepare('INSERT INTO users VALUES(?)').run('teacher');
    db.prepare('INSERT INTO teaching_assignments VALUES(?,?,?,?)')
      .run('private','student','teacher','2026-05-10T09:00:00.000Z');
    db.prepare('INSERT INTO teaching_attempts VALUES(?,?,?)').run('private','student','{"status":"draft","revision":1}');
    const rows=db.prepare(`SELECT a.standard_id AS id,json_extract(a.data,'$.status') AS status,
      x.assigned_by AS teacher FROM teaching_attempts a LEFT JOIN teaching_assignments x
      ON x.standard_id=a.standard_id AND x.user_id=a.user_id ORDER BY a.rowid`).all();
    assert.deepEqual(rows.map(row=>({...row})),[
      {id:'v1',status:'submitted',teacher:null},{id:'private',status:'draft',teacher:'teacher'}
    ]);
    assert.throws(()=>db.prepare('INSERT INTO teaching_attempts VALUES(?,?,?)').run('nonexistent','student','{}'),/FOREIGN KEY/);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally { db.close(); }
});

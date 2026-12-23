import assert from 'node:assert/strict';
import test from 'node:test';
import {containsTerm,feedbackLocations,pageOf,progressGroups,progressRows,progressTotals,taskAudience,taskStatus,teachingTodos} from '../src/teachingProgress.js';

test('作业按当前教学身份展示，课堂演示的两种身份不混用',()=>{
  const demo={demo:true,isTeacher:true};
  const student={isAdmin:true,canCreate:true,isTeacher:false};
  const teacher={isTeacher:true};
  const publication={managedByMe:true},assigned={assigned:true},draft={attemptStatus:'draft'};
  assert.equal(taskAudience(publication,'teacher',teacher),'managed');
  assert.equal(taskAudience(publication,'teacher',demo),'managed');
  assert.equal(taskAudience(publication,'student',demo),null);
  assert.equal(taskAudience(publication,'teacher',student),null);
  assert.equal(taskAudience(assigned,'student',student),'personal');
  assert.equal(taskAudience(assigned,'teacher',demo),null);
  assert.equal(taskAudience(assigned,'student',demo),'personal');
  assert.equal(taskAudience(assigned,'teacher',teacher),'history');
  assert.equal(taskAudience(draft,'teacher',teacher),'history');
  assert.equal(taskAudience({attemptStatus:'submitted'},'teacher',teacher),'history');
  assert.equal(taskAudience({canClaim:true},'teacher',teacher),null);
  assert.equal(taskAudience(assigned,'student',teacher),null);
});

test('转为教师的学生仍可归入原先的分派统计，并保留真实启用状态',()=>{
  const student={id:'former',isTeacher:true,disabled:false};
  const [row]=progressRows({standards:[],students:[],inactiveStudents:[student],assignments:[{userId:student.id}]});
  assert.deepEqual(row.student,student);
});

test('个人待办只计定向待领取和作答中，已领取不重复计入',()=>{
  const assigned={assigned:true,canClaim:true},draft={attemptStatus:'draft'};
  const rows=[assigned,{canClaim:true},{assigned:true,attemptStatus:'submitted'},draft,{...draft,assigned:true},{assigned:true,canClaim:false}];
  assert.deepEqual(teachingTodos(rows),[draft,rows[4],assigned]);
  assert.equal(rows[0],assigned);
});

test('分派统计以版本和学生为项，未分派的候选账号不计入，空组不显示虚假完成率',()=>{
  const data={
    standards:[{id:'s1',title:'练习 A',version:1},{id:'s2',title:'练习 A',version:2}],
    students:[{id:'a',username:'甲'},{id:'b',username:'乙'},{id:'z',username:'丙'}],
    assignments:[
      {standardId:'s1',userId:'a',status:'submitted',assignedAt:'1',updatedAt:'2',submittedAt:'3'},
      {standardId:'s1',userId:'b',status:'draft',assignedAt:'1',updatedAt:'2'},
      {standardId:'s2',userId:'a',status:'assigned',assignedAt:'1'}
    ]
  };
  const rows=progressRows(data);
  assert.deepEqual(rows.map(r=>r.latest),['3','2','1']);
  assert.deepEqual(progressTotals(rows),{assigned:1,draft:1,submitted:1,total:3,students:2,standards:2,completion:1/3});
  assert.equal(progressTotals([]).completion,null);
  assert.deepEqual(progressGroups(rows,'standardId').map(g=>[g.id,g.totals.completion]),[['s1',0.5],['s2',0]]);
  assert.deepEqual(progressGroups(rows,'userId').map(g=>[g.id,g.totals.total]),[['a',2],['b',1]]);
  assert.ok(containsTerm(' a ',rows[0].standard.title,rows[0].student.username));
});

test('作业列表识别已领取与仅查看，筛选后页码限制在结果范围内',()=>{
  assert.equal(taskStatus({attemptStatus:'submitted',canClaim:false}),'submitted');
  assert.equal(taskStatus({attemptStatus:'draft',canClaim:false}),'draft');
  assert.equal(taskStatus({canClaim:true}),'assigned');
  assert.equal(taskStatus({canClaim:false}),'blocked');
  assert.deepEqual(pageOf([],2),{page:1,pages:1,total:0,items:[]});
  assert.deepEqual(pageOf([1,2,3,4,5],6,2),{page:3,pages:3,total:5,items:[5]});
});

test('反馈按对应文本和各自编号定位，保留嵌套表达式的首次出现顺序',()=>{
  const elements=[
    {actual:{number:'p1',start:0},expected:null},
    {actual:{number:'p2',start:7},expected:{number:'p1',start:0}},
    {actual:{number:'p3',start:19},expected:{number:'p2',start:12}}
  ];
  const node={expression:'A(p2, S(p1, p2))'};
  assert.deepEqual(feedbackLocations(node,true,elements,'expected').map(p=>p.start),[12,0]);
  assert.deepEqual(feedbackLocations(node,true,elements,'actual').map(p=>p.start),[7,0]);
  assert.deepEqual(feedbackLocations(null,true,elements,'expected'),[]);
  assert.deepEqual(feedbackLocations(elements[1].actual,false,elements,'actual'),[{number:'p2',start:7}]);
});

test('待领取、公开练习和作答中互斥，个人待办包括自领草稿',async()=>{
  const {filterStudentTasks}=await import('../src/teachingProgress.js');
  const a={assigned:true,canClaim:true},b={canClaim:true},c={attemptStatus:'draft'},d={attemptStatus:'submitted'};
  const rows=[a,b,c,d];
  assert.deepEqual(filterStudentTasks(rows,'assigned'),[a]);
  assert.deepEqual(filterStudentTasks(rows,'open'),[b]);
  assert.deepEqual(filterStudentTasks(rows,'pending'),[c,a]);
});

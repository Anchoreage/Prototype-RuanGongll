import test from 'node:test';
import assert from 'node:assert/strict';
import {caseQueue,caseRole} from '../src/caseQueue.js';
import {baseView,matchingCases,scopeCases,studentTasks,pendingQueue} from '../src/workspaceLists.js';
import {teachingTodos} from '../src/teachingProgress.js';

const base={type:'参考案例',title:'合同案',creatorId:'other',annotatorIds:['a','b'],reviewerIds:['r']};
const cases=[
  {...base,id:6,stage:'cut',todo:'补派裁定者',creatorId:'me',reviewerIds:[]},
  {...base,id:5,stage:'unify',todo:'边界裁定',creatorId:'me',reviewerIds:['r','me']},
  {...base,id:4,stage:'cut',todo:'独立切割',annotatorIds:['me','b']},
  {...base,id:3,stage:'final',todo:'',creatorId:'me'},
  {...base,id:2,stage:'review',todo:'标注裁定',reviewerId:'me',reviewerIds:undefined},
  {...base,id:1,stage:'final',todo:'',annotatorIds:['a','me']}
];
const ids=items=>items.map(c=>c.id);

test('研究成果默认只列正式多人定稿，试标和减员单稿可分别筛选',()=>{
  const items=['formal','team-pilot','solo-pilot','single'].map(outcome=>({...cases[2],stage:'final',id:outcome,outcome}));
  const scope=scopeCases(items,'cases/final','me',true);
  const {filters}=baseView('cases/final');
  assert.deepEqual(ids(matchingCases(scope,'me',filters)),['formal']);
  for(const {outcome} of items)assert.deepEqual(ids(matchingCases(scope,'me',{...filters,outcome})),[outcome]);
});

test('负责人继承研究员的个人案件，管理范围只含自己创建的案件，定稿集合去重且不含进行中案件',()=>{
  const scope=(route,lead=true)=>scopeCases(cases,route,'me',lead);
  assert.deepEqual(ids(scope('cases')),[5,4,2,1]);
  assert.deepEqual(ids(scope('cases',false)),[5,4,2,1]);
  assert.deepEqual(ids(scope('manage')),[6,5,3]);
  assert.deepEqual(scope('manage',false),[]);
  assert.deepEqual(ids(scope('cases/final')),[3,1]);
  assert.deepEqual(ids(scope('cases/final',false)),[1]);
  assert.deepEqual(ids(caseQueue(scope('todo'))),[2,4,5,6]);
  assert.deepEqual(ids(caseQueue(scope('todo',false))),[2,4,5]);
});

test('同一账号可以跨案担任两个职责，筛选与下一条保留相同范围，待裁定捷径排除补派',()=>{
  const matched=(route,patch={})=>matchingCases(scopeCases(cases,route,'me',true),'me',{...baseView(route).filters,...patch});
  assert.equal(caseRole(cases[1],'me'),'裁定者');
  assert.equal(caseRole(cases[2],'me'),'标注者');
  assert.deepEqual(ids(caseQueue(matched('cases/review'))),[2,5]);
  assert.deepEqual(ids(caseQueue(matched('cases/review'),'',2)),[5]);
  assert.deepEqual(ids(matched('cases/review',{stage:'review'})),[2]);
  assert.deepEqual(ids(matched('cases',{duty:'annotate',search:' 合同案 '})),[4,1]);
  assert.deepEqual(ids(matched('cases',{duty:'review',type:'普通裁判文书'})),[]);
  assert.equal(baseView('cases/review').filters.onlyTodo,true);
  assert.equal(baseView('cases').filters.onlyTodo,false);
});

test('学生概览不显示本人管理的版本和禁止领取的公开题，未领取公开题不计入待办',()=>{
  const standards=[
    {id:1,managedByMe:true,canClaim:true},
    {id:2,canClaim:false},
    {id:3,canClaim:true},
    {id:4,canClaim:true,assigned:true},
    {id:5,attemptStatus:'submitted'},
    {id:6,attemptStatus:'draft'}
  ];
  const tasks=studentTasks(standards);
  assert.deepEqual(ids(tasks),[6,4,3,5]);
  assert.deepEqual(ids(teachingTodos(tasks)),[6,4]);
});

test('自定义顺序的下一条跳过当前案与已办案并能回绕',()=>{
  const rows=[{id:2,title:'b',todo:true},{id:3,title:'c',todo:true},{id:1,title:'a',todo:true},{id:4,title:'d'}];
  assert.deepEqual(pendingQueue(rows,{key:'title'},2).map(c=>c.id),[3,1]);
  assert.deepEqual(pendingQueue(rows,{key:'title',desc:true},2).map(c=>c.id),[1,3]);
});

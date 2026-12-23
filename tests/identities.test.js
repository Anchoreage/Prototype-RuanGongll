import test from 'node:test';
import assert from 'node:assert/strict';
import {activePage,identitiesFor,menu,resolveSpace,teachingLocation,titleFor} from '../src/identities.js';

const normal={id:'u'},teacher={...normal,isTeacher:true},lead={...normal,canCreate:true};
const demo={...teacher,...lead,isAdmin:true,demo:true};

test('未登录的访问者没有工作空间身份，不能用旧链接进入本机练习',()=>{
  assert.deepEqual(identitiesFor(null),[]);
  for(const page of ['work','feedback','guide','review']){
    assert.deepEqual(resolveSpace(null,page,'student'),{identity:null,allowed:false});
  }
});

test('身份相互独立，负责人合并个人研究，演示账号可单独展示两种研究视图',()=>{
  assert.deepEqual(identitiesFor(normal),['student','researcher']);
  assert.deepEqual(identitiesFor(teacher),['teacher','researcher']);
  assert.deepEqual(identitiesFor(lead),['student','lead']);
  assert.deepEqual(identitiesFor({...normal,isAdmin:true}),['student','researcher','admin']);
  assert.deepEqual(identitiesFor(demo),['student','teacher','researcher','lead','admin']);
  const limitedDemo={demo:true,isTeacher:false,canCreate:false,isAdmin:false};
  assert.deepEqual(identitiesFor(limitedDemo),['student','researcher']);
  assert.equal(resolveSpace(limitedDemo,'teaching/manage','teacher').allowed,false);
  for(const user of [normal,teacher,lead,demo]){
    for(const id of identitiesFor(user)){
      for(const [, ...items] of menu[id])for(const [route,,label] of items){
        assert.deepEqual(resolveSpace(user,route,id),{identity:id,allowed:true},id+'/'+route);
        assert.equal(titleFor(id,route),label);
      }
    }
  }
});
test('地址栏受账号限制，旧偏好不能恢复已撤销身份',()=>{
  for(const route of ['users','manage','guides','lecture','publications','teaching/manage','teaching/assign-123','teaching/progress']){
    assert.deepEqual(resolveSpace(normal,route,'lead'),{identity:'student',allowed:false});
  }
  assert.equal(resolveSpace(teacher,'work','teacher').allowed,false);
  assert.equal(resolveSpace(lead,'lecture','lead').allowed,false);
  assert.equal(resolveSpace(teacher,'guides','teacher').allowed,false);
  assert.equal(resolveSpace({isAdmin:true},'manage','admin').allowed,false);
  assert.deepEqual(resolveSpace(normal,'overview','teacher'),{identity:'student',allowed:true});
});
test('案件链接和教学链接选择已有身份，保持当前视角的个人职责',()=>{
  assert.equal(resolveSpace(lead,'cases/7','student').identity,'lead');
  assert.equal(resolveSpace(normal,'cases/review','student').identity,'researcher');
  assert.equal(resolveSpace(demo,'cases','researcher').identity,'researcher');
  assert.equal(resolveSpace(demo,'guide','teacher').identity,'teacher');
  assert.equal(resolveSpace(demo,'teaching/assign-uuid','researcher').identity,'teacher');
  assert.equal(resolveSpace(demo,'teaching/submitted','teacher').identity,'student');
  assert.equal(activePage('cases/123','manage'),'todo');
  assert.equal(activePage('publications/7'),'teaching');
});

test('合并后的侧栏仍能定位旧页面，教师新建与学生待办各自受限',()=>{
  for(const [identity,count] of Object.entries({student:4,teacher:4,researcher:4,lead:6,admin:1})){
    assert.equal(menu[identity].flatMap(([, ...links])=>links).length,count);
  }
  assert.equal(activePage('feedback'),'work');
  assert.equal(activePage('cases/123','cases/final'),'cases/final');
  assert.equal(resolveSpace(normal,'teaching/new','student').allowed,false);
  assert.equal(resolveSpace(demo,'teaching/pending','teacher').identity,'student');
  assert.equal(titleFor('teacher','teaching/progress'),'教学管理');
  assert.equal(titleFor('lead','manage'),'案件工作台');
});

test('同一教学路由在身份校验和页面分发中指向同一版本或列表',()=>{
  assert.deepEqual(teachingLocation('teaching'),{kind:'list',filter:''});
  for(const filter of ['pending','assigned','draft','submitted','open']){
    const route='teaching/'+filter;
    assert.deepEqual(teachingLocation(route),{kind:'list',filter});
    assert.equal(resolveSpace(demo,route,'teacher').identity,'student');
  }
  for(const view of ['assign','progress']){
    const route='teaching/'+view+'-uuid-2';
    assert.deepEqual(teachingLocation(route),{kind:'teacher',view,standardId:'uuid-2'});
    assert.equal(resolveSpace(normal,route,'student').allowed,false);
  }
  assert.deepEqual(teachingLocation('teaching/uuid-2'),{kind:'task',standardId:'uuid-2'});
  assert.equal(resolveSpace(demo,'teaching/uuid-2','teacher').identity,'teacher');
  assert.equal(resolveSpace(demo,'teaching/uuid-2','student').identity,'student');
});

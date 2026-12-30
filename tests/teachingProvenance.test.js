import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {newCase,apply} from '../server/cases.js';
import {initializeClassroom,classroomRequest} from '../server/classroom.js';
import {teachingSchema,publishStandard,teachingRequest} from '../server/teaching.js';
import {caseParticipants} from '../server/caseParticipants.js';
import {guideSchema,guidesRequest} from '../server/guides.js';
import {finalRecord as exportRecord} from '../src/caseExport.js';
import {validateCaseReference} from '../src/caseReference.js';

const actors=['creator','author','teacher','next','editor','former','student'];
const user=id=>({id,displayName:id,canCreate:true});
const teacher={...user('teacher'),isTeacher:true};
const props=[{id:'p1',start:0,end:2,label:'SF'},{id:'p2',start:2,end:4,label:'SM'}];
const rels=[{id:'r1',type:'S',sources:['p1'],target:'p2'}];

function finalize(creator='creator',author='author',reference) {
  const c=newCase({title:'演示',type:'普通裁判文书',text:'甲。乙。',annotatorIds:[author],reviewerId:teacher.id},user(creator),new Set(actors));
  if (reference) c.reference=reference;
  const act=(who,action,data)=>apply(c,action,{revision:c.revision,...data},who);
  const spans=props.map(({start,end})=>({start,end}));
  act(user(author),'cuts',{spans,submit:true});
  act(teacher,'unify',{spans});
  act(user(author),'elements',{props,submit:true});
  act(teacher,'approve-elements',{});
  act(user(author),'annotations',{props,rels,submit:true});
  act(teacher,'finalize',{sourceUserId:author,reason:'复核'});
  return c;
}
// Cross-database provenance requires a lead's identified archive.
const finalRecord=c=>exportRecord({...c,participantDirectory:[]});
function legacy(c) {
  const {creatorId,sourceMembers,...record}=finalRecord(c);
  return record;
}
function setup(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE cases(id TEXT PRIMARY KEY,data TEXT);
    CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,display TEXT,disabled INTEGER NOT NULL DEFAULT 0,
      can_create INTEGER DEFAULT 0,admin INTEGER DEFAULT 0,teacher INTEGER DEFAULT 0,demo INTEGER DEFAULT 0);
    ${teachingSchema}`);
  initializeClassroom(db);
  for (const id of actors) db.prepare('INSERT INTO users(id,username,display) VALUES (?,?,?)').run(id,id,id);
  const store=c=>db.prepare('INSERT INTO cases VALUES (?,?)').run(c.id,JSON.stringify(c));
  const post=(path,data)=>classroomRequest(db,'POST',path.split('/'),data,teacher);
  const get=path=>classroomRequest(db,'GET',path.split('/'),{},teacher);
  const load=record=>post('import',{records:[record]}).candidates[0];
  const publish=c=>post('candidates/'+c.id+'/publish',{confirmed:true,revision:c.revision}).standard.id;
  const assign=(id,who)=>post('assign',{standardIds:[id],userIds:[who]});
  const claim=(id,who)=>teachingRequest(db,'POST',['standards',id,'claim'],{},user(who));
  return {db,store,post,get,load,publish,assign,claim};
}

test('定稿保留创建者与历史参与者，兼容旧 v1，拒绝格式错误的来源名单',()=>{
  const original=finalize();
  original.formerMemberIds=['former','author'];
  const record=finalRecord(original);
  assert.equal(record.creatorId,'creator');
  assert.deepEqual(new Set(record.sourceMembers),new Set(['creator','author','teacher','former']));
  assert.equal(validateCaseReference(record),null);
  assert.equal(validateCaseReference(legacy(original)),null);
  for (const fields of [{creatorId:''},{sourceMembers:{}},{sourceMembers:['a','a']},{sourceMembers:[null]}]) {
    assert.match(validateCaseReference({...record,...fields}),/创建者|参与者/);
  }
});

test('成员匿名导出同库回导沿用真实来源名单，与负责人版去重，作业排除历任参与者',t=>{
  const {store,load,publish,assign,db}=setup(t);
  const original=finalize();
  original.formerMemberIds=['former'];
  store(original);
  const anonymous=exportRecord(original);
  assert.equal(validateCaseReference(anonymous),null);
  const c=load(anonymous);
  assert.equal(load(finalRecord(original)).id,c.id);
  const expected=['author','creator','former','teacher'];
  assert.deepEqual(caseParticipants(db,{reference:anonymous}).sort(),expected);
  assert.deepEqual(caseParticipants(db,{reference:{...anonymous,text:'不同正文'}}),[]);
  const version=publish(c);
  for(const id of expected) assert.throws(()=>assign(version,id),id===teacher.id?/发布人本人/:/原案参与人/);
  assign(version,'student');
});

test('旧定稿多次回导时按同库版本补齐来源，公开和定向作业均排除原案参与者',t=>{
  const {db,store,load,publish,assign,claim,get}=setup(t);
  const first=finalize();
  first.formerMemberIds=['former'];
  const second=finalize('next','editor',legacy(first));
  store(first);store(second);
  const again=finalize('next','editor',legacy(second));
  store(again);
  const publicId=publishStandard(db,again,teacher,{access:'open',confirmed:true,revision:again.revision}).standard.id;
  const assignedId=publish(load(legacy(again)));
  for (const who of ['creator','author','former','next','editor']) {
    assert.throws(()=>claim(publicId,who),/已参与原案/);
    assert.throws(()=>assign(assignedId,who),/原案参与人/);
  }
  const exported=finalRecord({...again,reference:undefined,sourceMembers:caseParticipants(db,again)});
  assert.deepEqual(new Set(exported.sourceMembers),new Set(actors.slice(0,-1)));
  assert.equal(exported.reference,undefined);
  assert.equal(get('progress').assignments.length,0);
  assign(assignedId,'student');
  assert.equal(claim(assignedId,'student').standard.sourceMembers,undefined);
  assert.equal(claim(publicId,'student').attempt.status,'draft');
});

test('跨库补导新来源时保留已有校正和版本，旧格式重试不缩减名单',t=>{
  const {load,publish,assign,claim,post,get}=setup(t);
  const first=finalize();
  const c=load(legacy(first));
  const updated=post('candidates/'+c.id+'/save',{revision:c.revision,title:'改名保留'}).candidate;
  const version=publish(updated);
  assign(version,'creator');
  assert.equal(load(finalRecord(first)).id,c.id);
  assert.equal(load(legacy(first)).title,'改名保留');
  assert.equal(get('candidates/'+c.id).candidate.versions.length,1);
  assert.throws(()=>claim(version,'creator'),/已参与原案/);
  assert.throws(()=>assign(version,'creator'),/原案参与人/);
});

test('教学候选改标题保留标注，改正文丢弃错位标注，两个入口都保留原案限制',t=>{
  const {get,load,post,publish,assign}=setup(t);
  const reference=finalRecord(finalize());
  const entry={title:'校正',type:reference.type,source:'演示.json',text:reference.text,sourceReference:reference};
  const corrected=load(entry);
  const content=get('candidates/'+corrected.id).candidate;
  assert.deepEqual(content.props,props);assert.deepEqual(content.rels,rels);
  assert.throws(()=>assign(publish(corrected),'creator'),/原案参与人/);
  const changed=load({...entry,text:'丙。乙。',props,rels});
  assert.notEqual(changed.id,corrected.id);
  const empty=get('candidates/'+changed.id).candidate;
  assert.deepEqual(empty.props,[]);assert.deepEqual(empty.rels,[]);
  const correctedAgain=post('candidates/'+changed.id+'/save',{revision:changed.revision,props,rels}).candidate;
  assert.throws(()=>assign(publish(correctedAgain),'creator'),/原案参与人/);
  assert.throws(()=>load({...entry,sourceReference:{...reference,creatorId:false}}),/创建者/);
});

test('改写定稿时结构化来源沿用普通候选的校验和保存规则',t=>{
  const {get,load}=setup(t);
  const reference=finalRecord(finalize());
  const source={title:'课程资料',kind:'判例',locator:'第三章',url:'https://example.org/course'};
  const edit={sourceReference:reference,title:'课程改写',type:reference.type,text:'新案情。',source};
  const candidate=get('candidates/'+load(edit).id).candidate;
  assert.deepEqual(candidate.provenance,source);
  assert.equal(candidate.source,source.title);
  assert.equal(candidate.sourceUrl,source.url);
  assert.throws(()=>load({...edit,source:{...source,title:'  '}}),/来源名称/);
  assert.throws(()=>load({...edit,source:{...source,url:'无效地址'}}),/来源网址/);
});

test('教学回导忽略空白可选说明，改正文保留跨库指南，允许显式切换已发布版本',t=>{
  const {db,get,load,post}=setup(t);
  db.exec(guideSchema);
  const reference=finalRecord(finalize());
  const {guide}=guidesRequest(db,'POST',teacher,{...reference.guide,version:'school-v2'});
  reference.guide.version=reference.final.guideVersion='foreign-v1';
  reference.metadata.source=' \t ';
  const imported=record=>get('candidates/'+load(record).id).candidate;
  const direct=imported(reference);
  assert.equal(direct.source,'回导定稿 '+reference.caseId);
  const edit={sourceReference:reference,title:'改题',type:reference.type,text:'新案情。',instructions:' \n ',sourceUrl:'  '};
  const renamed={...edit,text:reference.text,metadata:{source:'新出处'}};
  const frozen=imported({...renamed,guideVersion:guide.version});
  assert.deepEqual(frozen.guide,reference.guide);
  assert.deepEqual(frozen.props,reference.final.props);
  assert.deepEqual(frozen.rels,reference.final.rels);
  assert.equal(imported(renamed).id,frozen.id);
  const retained=imported(edit);
  assert.deepEqual(retained.guide,reference.guide);
  assert.deepEqual(retained.props,[]);
  assert.equal(retained.instructions,'');
  const selected=imported({...edit,guideVersion:guide.version});
  assert.deepEqual(selected.guide,guide);
  const batch=post('import',{records:[reference,renamed,edit],guideVersion:guide.version});
  assert.deepEqual(batch.candidates.map(c=>c.id),[direct.id,frozen.id,selected.id]);
  assert.throws(()=>load({...edit,guideVersion:'unpublished'}),{status:400});
});

test('旧库启动补齐公开、定向标准来源，保留已交答卷和反馈',t=>{
  const {db,store,load,publish,assign,claim}=setup(t);
  const c=finalize();
  const id=publish(load(legacy(c)));
  assign(id,'creator');assign(id,'student');
  const draft=claim(id,'student').attempt;
  const path=['standards',id];
  const {attempt}=teachingRequest(db,'POST',[...path,'attempt'],{revision:draft.revision,submit:true,props,rels},user('student'));
  store(c);
  const publicId=publishStandard(db,c,teacher,{access:'open',confirmed:true,revision:c.revision}).standard.id;
  db.prepare("UPDATE teaching_standards SET data=json_set(data,'$.sourceMembers',json(?)) WHERE id=?")
    .run('["teacher","author"]',publicId);
  db.exec('DROP TABLE classroom_migrations');
  initializeClassroom(db);initializeClassroom(db);
  for (const standardId of [id,publicId]) assert.throws(()=>claim(standardId,'creator'),/已参与原案/);
  assert.deepEqual(teachingRequest(db,'GET',path,{},user('student')).attempt,attempt);
});

test('试标定稿可直接发布或回导核校，教师可辨来源，学生不读取来源人数和校准记录',t=>{
  const {db,store,get,load,publish,assign,claim}=setup(t);
  const pilot=newCase({title:'校准',type:'参考案例',text:'甲。乙。',purpose:'team-pilot',
    annotatorIds:['author','editor'],reviewerId:teacher.id},user('creator'),new Set(actors));
  const act=(id,action,input)=>apply(pilot,action,{revision:pilot.revision,submit:true,...input},user(id));
  act('author','cuts',{spans:props});
  act('editor','cuts',{spans:[{start:0,end:4}]});
  act('creator','calibrate',{reason:'标点处理'});
  act('teacher','unify',{spans:props});
  for(const id of pilot.annotatorIds)act(id,'elements',{props});
  act('teacher','approve-elements');
  for(const id of pilot.annotatorIds)act(id,'annotations',{props,rels});
  act('teacher','finalize',{sourceUserId:'author',reason:'人工复核'});
  store(pilot);
  const direct=publishStandard(db,pilot,teacher,{access:'open',confirmed:true,revision:pilot.revision}).standard;
  assert.equal(direct.sourceResult.outcome,'team-pilot');
  const candidate=load(finalRecord(pilot));
  assert.deepEqual(candidate.sourceResult,direct.sourceResult);
  const id=publish(candidate);
  assert.deepEqual(get('candidates/'+candidate.id+'/versions/'+id).version.sourceResult,direct.sourceResult);
  assert.throws(()=>assign(id,'editor'),/原案参与人/);
  assign(id,'student');
  for(const privateId of [direct.id,id]){
    const item=claim(privateId,'student').standard;
    assert.equal(item.sourceResult,undefined);
    assert.equal(item.calibrations,undefined);
    assert.equal(item.final,undefined);
  }
  const old=legacy(finalize());
  for(const key of ['outcome','submissionCount','purpose'])delete old[key];
  delete old.boundaryDecision.purpose;
  assert.equal(load(old).sourceResult.outcome,'solo-pilot');
});

test('两个来源都能独立选择领取范围，定向分派会接续自领草稿',t=>{
  const {db,store,load,post,assign,claim}=setup(t);
  const list=actor=>teachingRequest(db,'GET',['standards'],{},actor).standards;
  const mine=id=>list(teacher).find(s=>s.id===id);
  for(const origin of ['case','candidate'])for(const access of ['assigned','open']){
    const c=finalize();
    c.title=origin+access;
    store(c);
    const source=origin==='case'?c:load({...finalRecord(c),title:c.title});
    const publish=value=>{
      const input={confirmed:true,revision:source.revision,access:value};
      return (origin==='case'?publishStandard(db,c,teacher,input):post('candidates/'+source.id+'/publish',input)).standard;
    };
    assert.throws(()=>publish('all'),/领取范围/);
    const {id}=publish(access==='open'?access:undefined);
    assert.equal(mine(id).access,access);
    assert.equal(mine(id).origin,origin);
    assert.equal(list(user('student')).some(s=>s.id===id),access==='open');
    if(access==='assigned')assert.throws(()=>claim(id,'student'),/不存在/);
    else {
      assert.throws(()=>claim(id,'author'),/参与原案/);
      const result=claim(id,'student');
      assert.equal(result.standard.final,undefined);
      assert.equal(mine(id).selfClaims,1);
      assert.equal(mine(id).progress.total,0);
    }
    assign(id,'student');
    assert.equal(claim(id,'student').attempt.revision,1);
    assert.equal(mine(id).selfClaims,0);
    assert.equal(mine(id).progress.total,1);
    initializeClassroom(db);
    assert.equal(mine(id).access,access);
  }
});

test('缺少范围的旧版本按历史行为回填，重复启动不会改写新范围',t=>{
  const {db,store,load,publish}=setup(t);
  const c=finalize();store(c);
  const direct=publishStandard(db,c,teacher,{confirmed:true,revision:c.revision}).standard.id;
  const sample=publish(load(finalRecord(c)));
  db.exec("UPDATE teaching_standards SET data=json_remove(data,'$.access')");
  initializeClassroom(db);
  const access=id=>JSON.parse(db.prepare('SELECT data FROM teaching_standards WHERE id=?').get(id).data).access;
  assert.equal(access(direct),'open');
  assert.equal(access(sample),'assigned');
});

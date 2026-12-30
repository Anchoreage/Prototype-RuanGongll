import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { createCaseApi } from '../server/api.js';
import { apply, newCase, view } from '../server/cases.js';
import {finalRecord} from '../src/caseExport.js';
import {validateCaseReference} from '../src/caseReference.js';
import { reviewModel, resolveReview } from '../src/reviewConsensus.js';

function client(api) {
  return async function request(path, {method='GET', token, data, status=200}={}) {
    const req = Readable.from(data === undefined ? [] : [Buffer.from(JSON.stringify(data))]);
    req.method = method;
    req.url = '/api' + path;
    req.headers = {'content-type':'application/json'};
    if (token) req.headers.authorization='Bearer '+token;
    let code, json;
    await api(req,{
      writeHead(value) {code=value;},
      end(body) {json=JSON.parse(body);}
    });
    if (Array.isArray(status)) {
      assert.ok(status.includes(code),method+' '+path+' '+code);
      return {code,...json};
    }
    assert.equal(code,status,method+' '+path+' '+JSON.stringify(json));
    return json;
  };
}

const password='password-for-local-test';
async function newAccount(request,username) {
  await request('/register',{method:'POST',data:{username,password,displayName:username}});
  const {token,user}=await request('/login',{method:'POST',data:{username,password}});
  return {...user,token};
}

const text = '甲乙'.repeat(10);
const spans = Array.from({length:10},(_,i)=>({start:2*i,end:2*i+2}));
const revised = [{start:0,end:1},{start:1,end:4},...spans.slice(2)];
const props = spans.map((r,i)=>({...r,label:'SF',id:'p'+(i+1)}));
const rels = [
  {id:'i',type:'I',sources:['p2','p1'],target:null},
  {id:'s',type:'S',sources:['p1'],target:'p3'}
];

function exportedReference() {
  const reviewer={id:'prior-reviewer',displayName:'裁定人',canCreate:true};
  const author={id:'prior-annotator',displayName:'标注人'};
  const c=newCase({title:'先前案例',type:'参考案例',text,reviewerId:reviewer.id,annotatorIds:[author.id]},reviewer,new Set([reviewer.id,author.id]));
  const act=(user,action,input)=>apply(c,action,{revision:c.revision,...input},user);
  act(author,'cuts',{spans,submit:true});
  act(reviewer,'unify',{spans});
  act(author,'elements',{props,submit:true});
  act(reviewer,'approve-elements',{});
  act(author,'annotations',{props,rels,submit:true});
  act(reviewer,'finalize',{sourceUserId:author.id,reason:'前次核对'});
  return {schema:'legal-argument.final/v1',offsetEncoding:'UTF-16',interval:'[start,end)',caseId:c.id,
    title:c.title,type:c.type,text,metadata:c.metadata,guide:c.guide,unified:c.unified,boundaryDecision:c.boundaryDecision,final:c.final};
}

test('authenticated two-person case survives concurrent edits and restart, including agreement, privacy and audit', async t=>{
  const dataDir=mkdtempSync(join(tmpdir(),'case-api-test-'));
  const handles=[];
  function connect() {const api=createCaseApi({dataDir});handles.push(api);return client(api);}
  t.after(()=>{handles.forEach(api=>api.close());rmSync(dataDir,{recursive:true,force:true});});
  let request=connect();
  const other=connect();
  const account=username=>newAccount(request,username);
  assert.deepEqual(await request('/status'),{initialized:false});
  const reviewer=await account('reviewer'), a=await account('annotatorA'), b=await account('annotatorB'), outsider=await account('outsider');
  assert.equal(reviewer.isAdmin,true);
  assert.equal(a.canCreate,false);
  assert.deepEqual(await request('/status'),{initialized:true});
  await request('/login',{method:'POST',data:{username:a.username,password:'incorrect-password'},status:401});
  const relogin=await request('/login',{method:'POST',data:{username:a.username,password}});
  await request('/logout',{method:'POST',token:relogin.token});
  await request('/me',{token:relogin.token,status:401});
  await request('/users',{token:a.token,status:403});
  await request('/users/'+a.id,{method:'PATCH',token:b.token,data:{canCreate:true},status:403});
  await request('/users/'+a.id,{method:'PATCH',token:reviewer.token,data:{canCreate:true}});
  const reference={...exportedReference(),participants:[{userId:'prior-annotator',username:'prior-private'}]};
  const input={title:'案件',type:'普通裁判文书',text,metadata:{source:'测试文书'},annotatorIds:[a.id,b.id],reviewerId:reviewer.id,reference};
  await request('/cases',{method:'POST',token:b.token,data:input,status:403});
  await request('/cases',{method:'POST',token:a.token,data:{...input,reviewerId:a.id},status:400});
  await request('/cases',{method:'POST',token:a.token,data:{...input,text:text+'新正文'},status:400});
  await request('/cases',{method:'POST',token:a.token,data:{...input,reference:{...reference,final:null}},status:400});
  let c=(await request('/cases',{method:'POST',token:a.token,data:input})).case;
  assert.equal(c.reference,undefined);
  const path='/cases/'+c.id;
  const read=async user=>(await request(path,{token:user.token})).case;
  const listed=async user=>(await request('/cases',{token:user.token})).cases[0];
  async function progress(...flags){
    const item=await listed(a);
    assert.equal(item.guideVersion,'v1.2');
    assert.deepEqual(item.participantProgress,{
      annotators:[a,b].map(({id,displayName},i)=>({userId:id,displayName,submitted:flags[i]})),
      reviewers:[{userId:reviewer.id,displayName:reviewer.displayName}]
    });
    assert.equal(item.participantDirectory,undefined);
  }
  await progress(false,false);
  for(const user of [b,reviewer])assert.equal((await listed(user)).participantProgress,undefined);
  async function change(user,action,payload={},status=200) {
    const result=await request(path+'/'+action,{method:'POST',token:user.token,data:{revision:c.revision,...payload},status});
    if(result.case)c=result.case;
  }
  assert.deepEqual((await request('/cases',{token:outsider.token})).cases,[]);
  await request(path,{token:outsider.token,status:404});
  await request(path,{status:401});
  await change(reviewer,'cuts',{spans},403);
  await change(a,'cuts',{spans:[],submit:true},400);
  await change(a,'downloads',{filename:'early.json',format:'JSON'},409);

  // Two independent SQLite connections receive edits from the same starting revision.
  const data={revision:c.revision,spans,submit:false};
  const responses=await Promise.all([
    request(path+'/cuts',{method:'POST',token:a.token,data,status:[200,409]}),
    other(path+'/cuts',{method:'POST',token:b.token,data,status:[200,409]})
  ]);
  assert.deepEqual(responses.map(result=>result.code).sort(),[200,409]);
  c=responses.find(result=>result.code===200).case;
  const savedBy=responses[0].code===200?a:b;
  const peer=savedBy===a?b:a;
  assert.deepEqual(c.cuts[savedBy.id].spans,spans);
  assert.deepEqual((await read(reviewer)).cuts,{});
  assert.deepEqual((await read(peer)).cuts,{});
  await change(a,'cuts',{spans,submit:true});
  await progress(true,false);
  assert.equal((await request('/me',{token:a.token})).user.pending.research,0);
  await change(b,'cuts',{spans:revised,submit:true});
  assert.equal((await request('/me',{token:reviewer.token})).user.pending.research,1);
  assert.equal(c.stage,'unify');
  await progress(true,true);
  assert.equal(c.agreement,0.8);
  await change(a,'unify',{spans},403);
  await change(reviewer,'unify',{spans},409);
  await change(reviewer,'return-cuts',{reason:'核对第一段边界'});
  assert.equal(c.history[0].agreement,0.8);
  assert.equal(c.round,2);
  assert.deepEqual((await read(a)).history[0].cuts[a.id].spans,spans);
  assert.equal((await read(a)).history[0].cuts[b.id],undefined);

  // An initial cut may omit text. Only the reviewer's unified version must cover it.
  const incomplete=spans.slice(1);
  await change(a,'cuts',{spans:incomplete,submit:true});
  await change(b,'cuts',{spans:incomplete,submit:true});
  assert.equal(c.agreement,1);
  await change(reviewer,'unify',{spans:incomplete},400);
  await change(reviewer,'unify',{spans,reason:'补录遗漏的首段'});
  assert.equal(c.boundaryDecision.round,2);
  assert.equal(c.stage,'elements');
  await progress(false,false);
  await change(a,'annotations',{props,rels,submit:true},409);
  await change(a,'elements',{props,rels,submit:true},400);
  await change(a,'elements',{props:props.slice(0,2),submit:true},400);
  await change(a,'elements',{props:props.slice(0,2),submit:false});
  assert.deepEqual((await read(reviewer)).elements,{});
  await change(a,'elements',{props,submit:true});
  assert.deepEqual((await read(b)).elements,{});
  await change(reviewer,'approve-elements',{},409);
  const bProps=[{...props[0],label:'SM'},...props.slice(1)];
  await change(b,'elements',{props:bProps,submit:true});
  assert.equal(c.stage,'elementReview');
  await progress(true,true);
  await change(b,'approve-elements',{},403);
  await change(reviewer,'return-elements',{targets:[a.id],reason:''},400);
  await change(reviewer,'return-elements',{targets:[a.id],reason:'核对第一个要素'});
  const returned=await read(a);
  assert.equal(returned.elements[a.id].feedback,'核对第一个要素');
  assert.equal(returned.elementHistory[0].elements[b.id],undefined);
  assert.deepEqual((await read(b)).elementHistory,[]);
  assert.equal((await read(reviewer)).elements[a.id],undefined);
  await change(b,'elements',{props,submit:true},409);
  await change(a,'elements',{props,submit:true});
  await change(reviewer,'approve-elements',{reason:'两稿均已核对'});
  assert.equal(c.elementDecision.round,2);
  assert.equal(c.elementDecision.submittedVersions.length,2);
  assert.equal(c.stage,'annotate');
  await progress(false,false);
  await change(a,'annotations',{props:bProps,rels:[],submit:false},400);
  await change(a,'annotations',{props:props.slice(1),rels:[],submit:true},400);
  await change(a,'annotations',{props:[{...props[0],label:'AS'},...props.slice(1)],rels,submit:true},400);
  await change(a,'annotations',{props,rels,submit:false});
  assert.deepEqual((await read(reviewer)).annotations,{});
  assert.deepEqual((await read(b)).annotations,{});
  await change(a,'annotations',{props,rels,submit:true});
  assert.deepEqual(c.annotations[a.id].rels[0].sources,['p1','p2']);
  assert.deepEqual(c.annotations[a.id].rels[1].sources,['p2']);
  await change(b,'annotations',{props:[{...props[0],label:'SM'},...props.slice(1)],rels:[],submit:true});
  assert.equal(c.stage,'review');
  await progress(true,true);
  assert.equal((await read(a)).participantDirectory,undefined);
  assert.equal((await read(a)).annotations[b.id],undefined);
  await change(reviewer,'return-annotations',{targets:[b.id],reason:'检查关系方向'});
  assert.equal(c.stage,'annotate');
  assert.equal((await read(b)).annotations[b.id].feedback,'检查关系方向');
  assert.deepEqual((await read(a)).annotationHistory,[]);
  await change(a,'annotations',{props,rels,submit:true},409);
  await change(b,'annotations',{props:bProps,rels:[],submit:true});
  assert.equal(c.stage,'review');
  const before=(await read(reviewer));
  assert.equal(before.reference,undefined);
  assert.equal(Object.keys(before.annotations).length,2);
  await change(a,'finalize',{sourceUserId:a.id,reason:'采用'},403);
  await change(reviewer,'finalize',{sourceUserId:a.id,reason:''},400);
  await change(reviewer,'finalize',{sourceUserId:a.id,reason:'核对指代与支持链，采用 A 稿'});
  const final=structuredClone(c.final);
  assert.equal(final.choice,'accept');
  assert.equal(final.reviewerName,reviewer.displayName);
  assert.deepEqual(final.rels,before.annotations[a.id].rels);
  assert.equal(final.submittedVersions.length,2);
  await progress(true,true);
  const leadView=await read(a);
  assert.deepEqual(leadView.annotations[b.id].props,bProps);
  assert.equal(leadView.annotations[b.id].feedback,undefined);
  assert.equal((await read(b)).annotations[a.id],undefined);
  assert.deepEqual(leadView.participantDirectory,[
    {userId:a.id,displayName:a.displayName,username:a.username,roles:['creator','annotator']},
    {userId:b.id,displayName:b.displayName,username:b.username,roles:['annotator']},
    {userId:reviewer.id,displayName:reviewer.displayName,username:reviewer.username,roles:['reviewer']}
  ]);
  const report=await request('/quality',{token:a.token});
  assert.deepEqual(report.memberStats.map(m=>m.displayName),[a.displayName,b.displayName]);
  assert.ok(report.ruleDisputes.some(r=>r.code==='SM'));
  const self=await request('/quality/self',{token:reviewer.token});
  assert.equal(self.cases[0].scope,'review');
  assert.equal(self.peer.pairs,1);
  assert.equal(self.memberStats,undefined);
  assert.ok(!JSON.stringify(self).includes(a.id));
  for(const who of [b,reviewer]){
    const ordinary=await read(who);
    assert.equal(ordinary.participantDirectory,undefined);
    assert.equal(ordinary.sourceMembers,undefined);
    const record=finalRecord(ordinary);
    assert.equal(record.anonymous,true);
    assert.equal(record.sourceMembers.length,3);
    assert.equal(validateCaseReference(record),null);
    for(const id of [a.id,b.id,reviewer.id,'prior-private']) assert.ok(!JSON.stringify(record).includes(id));
  }
  assert.equal(c.reference.participants,undefined);
  assert.deepEqual(c.reference.final.props,reference.final.props);
  assert.equal(validateCaseReference(c.reference),null);
  assert.ok(!JSON.stringify(c.reference).includes('prior-'));
  assert.equal((await read(b)).reference,undefined);
  assert.deepEqual((await read(b)).final,final);
  await change(reviewer,'finalize',{sourceUserId:b.id,reason:'替换'},409);
  await change(b,'annotations',{props,rels:[]},409);
  await change(b,'downloads',{format:'JSON',filename:'裁定.json'});
  await change(a,'downloads',{format:'ZIP',filename:'档案.zip'});
  handles.forEach(api=>api.close());
  request=connect();
  const persisted=await read(reviewer);
  assert.deepEqual(persisted.final,final);
  assert.equal(persisted.history.length,1);
  assert.deepEqual(persisted.downloads.map(d=>d.userId),[b.id,a.id]);
  assert.deepEqual((await read(b)).downloads.map(d=>d.userId),[b.id]);
  await request('/users/'+a.id,{method:'PATCH',token:reviewer.token,data:{canCreate:false}});
  const downgraded=await read(a);
  assert.equal(downgraded.participantDirectory,undefined);
  assert.equal(downgraded.sourceMembers,undefined);
  assert.equal(finalRecord(downgraded).anonymous,true);
});

test('裁定草稿按裁定者和轮次私有保存，人员变更、退回和定稿均清除所有草稿',async t=>{
  const dataDir=mkdtempSync(join(tmpdir(),'review-draft-'));
  const api=createCaseApi({dataDir}),request=client(api);
  let db;
  t.after(()=>{db?.close();api.close();rmSync(dataDir,{recursive:true,force:true});});
  const lead=await newAccount(request,'lead'),peer=await newAccount(request,'peer');
  const former=await newAccount(request,'former-reviewer');
  const a=await newAccount(request,'author-a'),b=await newAccount(request,'author-b');
  await request('/users/'+lead.id,{method:'PATCH',token:lead.token,data:{canCreate:true}});
  const post=(path,user,data,status=200)=>request(path,{method:'POST',token:user.token,data,status});
  let c=(await post('/cases',lead,{title:'裁定草稿',type:'普通文书',text,
    annotatorIds:[a.id,b.id],reviewerIds:[lead.id,peer.id,former.id]})).case;
  const path='/cases/'+c.id;
  const read=async user=>(await request(path,{token:user.token})).case;
  db=new DatabaseSync(join(dataDir,'workspace.sqlite'),{readOnly:true});
  const stored=()=>JSON.parse(db.prepare('SELECT data FROM cases WHERE id=?').get(c.id).data);
  async function change(user,action,data={},status=200){
    const result=await post(path+'/'+action,user,{revision:c.revision,...data},status);
    if(result.case){
      assert.equal(result.case.revision,c.revision+1);
      assert.ok(!Object.hasOwn(result.case,'reviewDrafts'));
      c=result.case;
    }
  }
  const save=(user,data,status)=>change(user,'save-review-draft',data,status);
  await save(lead,{},409);
  for(const author of [a,b])await change(author,'cuts',{spans,submit:true});
  await change(lead,'unify',{spans});
  for(const author of [a,b])await change(author,'elements',{props,submit:true});
  await change(lead,'approve-elements');
  await change(a,'annotations',{props,rels,submit:true});
  await change(b,'annotations',{props,rels:[],submit:true});
  await save(a,{},403);

  const model=reviewModel(await read(lead));
  const itemReview=resolveReview(model,{[model.disputes[0].key]:{author:a.id}}).record;
  const customDraft={props:[{...props[0],label:''}],rels:[]};
  const draft={source:'itemized',itemReview,customDraft,reason:'核对关系',expertOpinion:'待讨论',
    returnMode:true,targets:[a.id],returnReason:'请检查',locations:[{authorId:a.id,ids:['s']}]};
  await save(lead,{...draft,reason:' 核对关系 ',round:99,savedAt:'伪造',extra:'忽略'});
  const saved=c.reviewDraft;
  assert.ok(Number.isFinite(Date.parse(saved.savedAt)));
  assert.deepEqual(saved,{...draft,round:1,savedAt:saved.savedAt});
  for(const user of [a,b,peer]){
    const other=await read(user);
    assert.ok(!Object.hasOwn(other,'reviewDrafts') && !Object.hasOwn(other,'reviewDraft'));
  }
  await save(peer,{source:b.id,reason:'另一份意见'});
  assert.equal((await read(peer)).reviewDraft.reason,'另一份意见');
  assert.deepEqual((await read(lead)).reviewDraft,saved);
  assert.equal(view({...stored(),annotationRound:2},lead).reviewDraft,undefined);
  await save(lead,{revision:c.revision-1},409);
  for(const bad of [{source:peer.id},{itemReview:{...itemReview,versions:[]}},{customDraft:null},
    {customDraft:{props:[],rels}},{reason:1},{expertOpinion:'文'.repeat(5001)},{returnReason:{}},
    {returnMode:1},{targets:'all'},{targets:[lead.id]},{locations:{}}])await save(lead,bad,400);
  assert.deepEqual((await read(lead)).reviewDraft,saved);

  await change(lead,'members',{reviewerIds:[peer.id,lead.id],reason:'调整裁定顺序'});
  assert.equal(stored().reviewDrafts,undefined);
  await save(lead,{source:'custom',customDraft});
  await save(peer,{source:''});
  await change(lead,'return-annotations',{targets:[b.id],reason:'检查关系'});
  assert.equal(stored().reviewDrafts,undefined);
  await change(b,'annotations',{props,rels:[],submit:true});
  assert.equal((await read(lead)).reviewDraft,undefined);
  await save(peer,{reason:'新一轮'});
  assert.equal(c.reviewDraft.round,2);
  await save(lead,{source:a.id});
  await change(lead,'finalize',{sourceUserId:a.id,reason:'核对通过'});
  assert.equal(stored().reviewDrafts,undefined);
  assert.equal((await read(peer)).reviewDraft,undefined);
  const directory=new Map(c.participantDirectory.map(p=>[p.userId,p]));
  assert.equal(directory.size,5);
  assert.deepEqual(directory.get(lead.id).roles,['creator','reviewer']);
  assert.deepEqual(directory.get(peer.id).roles,['reviewer']);
  assert.deepEqual(directory.get(former.id).roles,['former']);
  assert.deepEqual((await request('/quality/self',{token:former.token})).cases,[]);
});

test('single version is reviewed manually and the reviewer may create an independent final annotation',()=>{
  const reviewer={id:'r',displayName:'审核',canCreate:true};
  const author={id:'a',displayName:'标注'};
  const c=newCase({title:'单个版本',type:'参考案例',text:'甲乙',annotatorIds:['a'],reviewerId:'r'},reviewer,new Set(['a','r']));
  const act=(user,action,input)=>apply(c,action,{revision:c.revision,...input},user);
  const span={start:0,end:2};
  act(author,'cuts',{spans:[span],submit:true});
  assert.equal(c.agreement,null);
  act(reviewer,'unify',{spans:[span],reason:' \n '});
  assert.equal(c.boundaryDecision.method,'单版本人工审查');
  assert.equal(c.boundaryDecision.reason,'');
  const original={...span,id:'P1',label:'SF'};
  act(author,'elements',{props:[original],submit:true});
  act(reviewer,'approve-elements',{reason:'  '});
  assert.equal(c.elementDecision.reason,'');
  act(author,'annotations',{props:[original],rels:[],submit:true});
  assert.equal(c.stage,'review');
  act(reviewer,'finalize',{props:[{...original,label:'SM-C'}],rels:[],reason:'合同及合同解释',expertOpinion:' \t '});
  assert.equal(c.final.expertOpinion,'');
  assert.equal(c.annotations.a.props[0].label,'SF');
  assert.equal(c.final.props[0].label,'SM-C');
  assert.equal(c.final.choice,'relabel');
  assert.equal(c.final.sourceUserId,null);
});

test('教师冻结真实定稿，两个独立学生各自领取、保存、提交后取得逐项反馈', async t=>{
  const dataDir=mkdtempSync(join(tmpdir(),'teaching-api-'));
  const connections=[];
  function connect() {const api=createCaseApi({dataDir});connections.push(api);return client(api);}
  t.after(()=>{connections.forEach(api=>api.close());rmSync(dataDir,{recursive:true,force:true});});
  let request=connect();
  const post=(path,user,data={},status=200)=>request(path,{method:'POST',token:user.token,data,status});
  const get=(path,user)=>request(path,{token:user.token});
  const account=username=>newAccount(request,username);
  const teacher=await account('teacher'), author=await account('original-annotator');
  const one=await account('student-one'), two=await account('student-two'), visitor=await account('another-creator');
  await request('/users/'+teacher.id,{method:'PATCH',token:teacher.token,data:{canCreate:true}});
  await request('/users/'+teacher.id,{method:'PATCH',token:teacher.token,data:{isTeacher:true}});
  await request('/users/'+visitor.id,{method:'PATCH',token:teacher.token,data:{canCreate:true}});
  let c=(await post('/cases',teacher,{title:'测试标准来源',text,type:'普通裁判文书',metadata:{},annotatorIds:[author.id],reviewerId:teacher.id})).case;
  const base='/cases/'+c.id;
  const change=async (user,action,payload)=>{c=(await post(base+'/'+action,user,{revision:c.revision,...payload})).case;};
  const publish=(user,input,status=200)=>post(base+'/publish-standard',user,{revision:c.revision,...input},status);
  await publish(teacher,{confirmed:true},409);
  await change(author,'cuts',{spans,submit:true});
  await change(teacher,'unify',{spans});
  await change(author,'elements',{props,submit:true});
  await change(teacher,'approve-elements',{});
  await change(author,'annotations',{props,rels,submit:true});
  await change(teacher,'finalize',{sourceUserId:author.id,reason:'审核通过'});
  await publish(teacher,{confirmed:false},400);
  await publish(teacher,{confirmed:true,revision:c.revision-1},409);
  await publish(author,{confirmed:true},403);
  await request('/users/'+author.id,{method:'PATCH',token:teacher.token,data:{isTeacher:true}});
  await publish(author,{confirmed:true},403);
  await publish(visitor,{confirmed:true},404);
  const {standard}=await publish(teacher,{confirmed:true,access:'open',title:'独立作业',instructions:'请自行框选裁判理由'});
  assert.equal(standard.managedByMe,true);
  const again=await publish(teacher,{confirmed:true});
  assert.equal(again.standard.id,standard.id);
  const published=(await get(base,teacher)).case.teachingStandard;
  assert.equal(published.id,standard.id);
  assert.equal(published.managedByMe,true);
  assert.equal((await get(base,author)).case.teachingStandard.managedByMe,false);
  const task='/standards/'+standard.id;
  assert.equal((await get('/standards',one)).standards.length,1);
  await request('/users/'+visitor.id,{method:'PATCH',token:teacher.token,data:{isTeacher:true}});
  assert.deepEqual((await get('/standards',visitor)).standards,[]);
  await post(task+'/claim',visitor,{},403);
  assert.equal((await get(task,teacher)).standard.canClaim,false);
  await post(task+'/claim',author,{},403);
  await post(task+'/claim',teacher,{},403);
  await request('/standards',{status:401});
  const pristine=await get(task,one);
  assert.equal(pristine.attempt,null);
  for(const key of ['final','unified','sourceCaseId','sourceMembers','boundaryDecision','answer','feedback','props','rels']) {
    assert.equal(pristine.standard[key],undefined,key+' should remain private');
  }
  await post(task+'/attempt',one,{props,rels,submit:true,revision:1},409);
  let a=(await post(task+'/claim',one)).attempt;
  await request('/users/'+one.id,{method:'PATCH',token:teacher.token,data:{isTeacher:true},status:409});
  await request('/users/'+teacher.id,{method:'PATCH',token:teacher.token,data:{isTeacher:false},status:409});
  assert.deepEqual((await post(task+'/claim',one)).attempt,a);
  const draft={props:[{...props[0],label:''}],rels:[],phase:'annotate',revision:a.revision,submit:false};
  a=(await post(task+'/attempt',one,draft)).attempt;
  assert.equal(a.feedback,undefined);
  assert.equal(a.phase,'annotate');
  assert.equal((await get(task,two)).attempt,null);
  await post(task+'/attempt',one,draft,409);
  await post(task+'/attempt',one,{...draft,revision:a.revision,submit:true},400);
  const other=(await post(task+'/claim',two)).attempt;
  assert.deepEqual(other.props,[]);
  assert.equal(other.revision,1);
  assert.equal((await get('/standards',one)).standards[0].attemptStatus,'draft');
  const answer={...props[0],id:'student-unit'};
  a=(await post(task+'/attempt',one,{props:[answer],rels:[],revision:a.revision,submit:true})).attempt;
  assert.equal(a.status,'submitted');
  assert.equal(a.standardVersion,1);
  assert.equal(a.feedback.summary.elements.expected,props.length);
  assert.equal(a.feedback.summary.elements.boundaryCorrect,1);
  assert.equal(a.feedback.summary.elements.missing,props.length-1);
  assert.equal(a.feedback.summary.relations.missing,rels.length);
  assert.equal((await get(task,two)).attempt.feedback,undefined);
  await post(task+'/attempt',one,{props,rels,submit:false,revision:a.revision},409);
  connections.forEach(api=>api.close());
  request=connect();
  const reopened=await get(task,one);
  assert.deepEqual(reopened.attempt,a);
  assert.equal((await get('/standards',one)).standards[0].attemptStatus,'submitted');
});

test('批量案件导入原子分派，重试使用同一回执，追加案件保留已有提交',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'case-batch-test-'));
  const api=createCaseApi({dataDir:dir}), request=client(api);
  t.after(()=>{api.close();rmSync(dir,{recursive:true,force:true});});
  const account=username=>newAccount(request,username);
  const teacher=await account('负责人'),a=await account('甲'),b=await account('乙');
  await request('/users/'+teacher.id,{method:'PATCH',token:teacher.token,data:{canCreate:true}});
  const doc=title=>({title,type:'普通裁判文书',text:'本案存在给付义务。',metadata:{source:'测试文书'}});
  const input={documents:[doc('首件'),doc('次件')],annotatorIds:[a.id,b.id],reviewerId:teacher.id,requestId:'batch-a'};
  const send=(actor,data,status=200)=>request('/case-batches',{method:'POST',token:actor.token,data,status});
  await send(a,input,403);
  const missing={guideVersion:'未发布'};
  await send(a,{...input,...missing},403);
  await request('/cases',{method:'POST',token:a.token,data:missing,status:403});
  const oversized={...doc('过长参考'),reference:{text:'字'.repeat(1024*1024)}};
  const rejected=await send(teacher,{...input,documents:[doc('首件'),oversized]},400);
  assert.match(rejected.error,/第 2 份文书.*3 MB/);
  await send(teacher,{...input,documents:[doc('首件'),{...doc('坏件'),text:''}]},400);
  assert.equal((await request('/cases',{token:teacher.token})).cases.length,0);
  const first=await send(teacher,input);
  assert.equal(first.ids.length,2);
  const roles=async actor=>(await request('/me',{token:actor.token})).user;
  assert.equal((await roles(teacher)).pending.research,0);
  assert.equal((await roles(a)).pending.research,2);
  assert.deepEqual((await send(teacher,input)).ids,first.ids);
  await send(teacher,{...input,documents:[doc('变更')]},409);
  const path='/cases/'+first.ids[0];
  const {case:before}=await request(path,{token:a.token});
  await request(path+'/cuts',{method:'POST',token:a.token,data:{revision:before.revision,spans:[{start:0,end:2}],submit:false}});
  await send(teacher,{...input,requestId:'batch-b',documents:[doc('追加')]});
  const {case:after}=await request(path,{token:a.token});
  assert.deepEqual(after.cuts[a.id].spans,[{start:0,end:2}]);
  assert.equal((await request('/cases',{token:b.token})).cases.length,3);
});

test('候选导入逐案核校，按版本分派，学生只能看到自己被分派的标准，追加与修订保留旧提交',async t=>{
  const dataDir=mkdtempSync(join(tmpdir(),'teaching-batch-'));
  const api=createCaseApi({dataDir});t.after(()=>{api.close();rmSync(dataDir,{recursive:true,force:true});});
  const request=client(api);
  const post=(path,user,data={},status=200)=>request(path,{method:'POST',token:user.token,data,status});
  const get=(path,user,status=200)=>request(path,{token:user.token,status});
  const account=username=>newAccount(request,username);
  const teacher=await account('owner'), a=await account('first'), b=await account('second'), other=await account('other');
  const lead=await account('lead');
  await request('/users/'+teacher.id,{method:'PATCH',token:teacher.token,data:{isTeacher:true}});
  await request('/users/'+other.id,{method:'PATCH',token:teacher.token,data:{isTeacher:true}});
  await request('/users/'+lead.id,{method:'PATCH',token:teacher.token,data:{canCreate:true}});
  await get('/teaching/catalog',a,403);
  const {items}=await get('/teaching/catalog',teacher);
  assert.equal(items.length,10);
  assert.ok(items.every(c=>!Object.hasOwn(c,'props') && c.source));
  const all=await post('/teaching/import',teacher,{catalogIds:items.map(s=>s.id)});
  assert.equal(all.created,10);
  assert.equal((await post('/teaching/import',teacher,{catalogIds:[items[0].id]})).existing,1);
  const input={title:'文件候选',type:'普通文书',source:'测试输入.txt',text,props,rels};
  await post('/teaching/import',teacher,{records:[input,{...input,title:'错误项',sourceUrl:'bad://source'}]},400);
  assert.equal((await get('/teaching/candidates',teacher)).candidates.length,10);
  const record=exportedReference();
  const imported=await post('/teaching/import',teacher,{records:[input,record,input]});
  assert.deepEqual([imported.created,imported.existing],[2,1]);
  assert.deepEqual((await get('/teaching/candidates',other)).candidates,[]);
  const cPath='/teaching/candidates/'+imported.candidates[0].id;
  await get(cPath,other,404);
  let c=(await get(cPath,teacher)).candidate;
  const original=c.props.map(p=>({...p}));
  assert.equal((await get('/standards',a)).standards.length,0);
  let pub=async (status=200)=>post(cPath+'/publish',teacher,{revision:c.revision,confirmed:true},status);
  await post(cPath+'/publish',teacher,{revision:c.revision,confirmed:false},400);
  c=(await post(cPath+'/save',teacher,{revision:c.revision,props:props.slice(1),rels:[]})).candidate;
  await pub(400);
  c=(await post(cPath+'/save',teacher,{revision:c.revision,title:'独立标准',instructions:'仔细审阅',props,rels})).candidate;
  const v1result=await pub(), v1=v1result.standard.id; c=v1result.candidate;
  assert.equal((await get('/standards',a)).standards.length,0);
  await get('/standards/'+v1,a,404);
  await post('/standards/'+v1+'/claim',b,{},404);
  const dispatch=(ids,users,status=200)=>post('/teaching/assign',teacher,{standardIds:ids,userIds:users},status);
  await dispatch([v1],[a.id,teacher.id],400);
  await dispatch([v1],[a.id,other.id],400);
  assert.equal((await get('/teaching/progress',teacher)).assignments.length,0);
  assert.deepEqual(await dispatch([v1],[a.id,b.id]),{created:2,existing:0});
  assert.deepEqual(await dispatch([v1],[a.id,b.id]),{created:0,existing:2});
  const s1=(await get('/standards',a)).standards[0];
  assert.equal(s1.assigned,true);
  assert.equal(s1.managedByMe,false);
  assert.equal(s1.progress,undefined);
  const path='/standards/'+v1;
  const draft=(await post(path+'/claim',a)).attempt;
  const first=(await post(path+'/attempt',a,{revision:draft.revision,props:original,rels,submit:true})).attempt;
  assert.equal(first.feedback.summary.elements.labelCorrect,10);
  const managed=(await get('/standards',teacher)).standards.find(s=>s.id===v1);
  assert.equal(managed.managedByMe,true);
  assert.deepEqual(managed.progress,{submitted:1,total:2});
  const newProps=props.map((p,i)=>i===2?{...p,label:'SM'}:p);
  c=(await post(cPath+'/save',teacher,{revision:c.revision,title:'独立标准第二版',props:newProps,rels})).candidate;
  const latest=await pub(), v2=latest.standard.id;
  assert.equal(latest.standard.version,2);assert.notEqual(v1,v2);
  assert.equal((await get(cPath+'/versions/'+v1,teacher)).version.props[2].label,'SF');
  assert.equal((await get(cPath+'/versions/'+v2,teacher)).version.props[2].label,'SM');
  assert.equal((await get('/standards',a)).standards.length,1);
  await dispatch([v2],[a.id]);
  assert.equal((await get('/standards',b)).standards.length,1);
  assert.equal((await get('/standards',a)).standards.length,2);
  assert.deepEqual((await get(path,a)).attempt,first);
  assert.equal((await get('/standards/'+v2,a)).attempt,null);
  const matrix=await get('/teaching/progress',teacher);
  assert.equal(matrix.students.some(person=>person.id===other.id),false);
  assert.equal(matrix.students.find(person=>person.id===lead.id).canCreate,true);
  assert.equal(matrix.students.find(person=>person.id===a.id).canCreate,false);
  assert.deepEqual(matrix.assignments.map(x=>x.status),['submitted','assigned','assigned']);
  const nextCandidatePath='/teaching/candidates/'+all.candidates[0].id;
  const next=(await get(nextCandidatePath,teacher)).candidate;
  assert.ok(next.provenance.title && Object.keys(next.elementReasons).length);
  const additional=(await post(nextCandidatePath+'/publish',teacher,{revision:next.revision,confirmed:true})).standard;
  await dispatch([additional.id],[a.id]);
  const nextTask=(await get('/standards/'+additional.id,a)).standard;
  assert.equal(nextTask.assigned,true);
  for(const field of ['final','props','rels','elementReasons','relationReasons','approach','provenance','metadata']) {
    assert.equal(nextTask[field],undefined);
  }
  assert.deepEqual((await get(path,a)).attempt,first);
  await get('/standards/'+additional.id,b,404);
  assert.deepEqual((await get('/teaching/progress',other)).assignments,[]);
  await get('/standards/'+v1,other,404);
  await get(cPath+'/versions/'+v1,other,404);
});

async function teachingReview(t) {
  const dataDir=mkdtempSync(join(tmpdir(),'teaching-review-'));
  const api=createCaseApi({dataDir});
  t.after(()=>{api.close();rmSync(dataDir,{recursive:true,force:true});});
  const request=client(api);
  const teacher=await newAccount(request,'publisher');
  const student=await newAccount(request,'student');
  const grant=user=>request('/users/'+user.id,{method:'PATCH',token:teacher.token,data:{isTeacher:true}});
  await grant(teacher);
  const post=(path,user,data,status=200)=>request(path,{method:'POST',token:user.token,data,status});
  const get=(path,user=teacher,status=200)=>request(path,{token:user.token,status});
  const links=[{id:'first',type:'S',sources:['p1'],target:'p3'},{id:'second',type:'S',sources:['p2'],target:'p4'}];
  const record={title:'课堂练习',type:'普通文书',source:'自编',text,props,rels:links};
  const {candidates}=await post('/teaching/import',teacher,{records:[record]});
  const candidate='/teaching/candidates/'+candidates[0].id;
  const save=(revision,data,status)=>post(candidate+'/save',teacher,{revision,...data},status);
  const publish=revision=>post(candidate+'/publish',teacher,{revision,confirmed:true,access:'open'});
  return {teacher,student,account:name=>newAccount(request,name),get,post,grant,save,publish,candidate,links};
}

test('学情汇总包含自领提交，分派进度只计定向作业，答卷与讲解限发布教师且绝不读取草稿',async t=>{
  const {teacher,student,account,get,post,grant,publish,links}=await teachingReview(t);
  const other=await account('otherTeacher'),writer=await account('writer'),self=await account('selfClaim');
  await grant(other);
  const {standard:{id}}=await publish(1);
  const task='/standards/'+id,manage='/teaching'+task;
  await post('/teaching/assign',teacher,{standardIds:[id],userIds:[student.id,writer.id]});
  const claim=async who=>(await post(task+'/claim',who,{})).attempt.revision;
  const draft=await post(task+'/attempt',writer,{revision:await claim(writer),text:'私密草稿'+text,
    props:[{id:'private-cut',start:0,end:4,label:'SF'}],rels:[],submit:false});
  assert.equal(draft.attempt.status,'draft');
  for (const userId of [writer.id,student.id,'unknown']) {
    assert.deepEqual(await get(manage+'/attempts/'+userId,teacher,404),{error:'该学生尚未提交答卷'});
  }
  assert.deepEqual(await get(manage+'/analytics'),{submittedCount:0,averages:{boundary:null,label:null,relation:null},topMistakes:[]});
  const mine=props.map((p,i)=>i===9?{...p,label:'SM'}:p);
  const submitted=await post(task+'/attempt',student,{revision:await claim(student),props:mine,rels:links.slice(0,1),submit:true});
  await post(task+'/attempt',self,{revision:await claim(self),props:[props[0]],rels:[],submit:true});
  for (const route of ['/analytics','/attempts/'+student.id,'/lesson']) {
    await get(manage+route,student,403);
    await get(manage+route,other,404);
  }
  const report=await get(manage+'/analytics');
  assert.equal(report.submittedCount,2);
  assert.deepEqual(report.averages,{boundary:.55,label:.5,relation:.25});
  assert.equal(report.topMistakes.length,8);
  assert.deepEqual(report.topMistakes.slice(0,2).map(m=>[m.kind,m.key,m.wrongCount,m.totalSubmitted]),
    [['element','p10',2,2],['relation','r2',2,2]]);
  assert.equal(report.topMistakes[1].expression,'S(p2, p4)');
  assert.ok(report.topMistakes.every(m=>m.excerpt && m.sampleError));
  const {assignments}=await get('/teaching/progress');
  assert.equal(assignments.length,2);
  assert.deepEqual(assignments[0].score,{boundary:1,label:.9,relation:.5});
  assert.ok(!Object.hasOwn(assignments[1],'score'));
  assert.doesNotMatch(JSON.stringify({report,assignments}),/私密草稿|private-cut/);
  const review=await get(manage+'/attempts/'+student.id);
  assert.deepEqual(review.student,{id:student.id,username:student.username,displayName:student.displayName});
  assert.deepEqual(review.attempt,submitted.attempt);
  assert.deepEqual(review.standardAnswer,submitted.standardAnswer);
  assert.deepEqual(Object.keys(review.standard).sort(),['guide','id','text','title','version']);
  assert.equal((await get(manage+'/attempts/'+self.id)).attempt.status,'submitted');
  await get(manage+'/attempts/'+writer.id,teacher,404);
});

test('教学解析逐项校验并随版本冻结，提交后才显示标准条目的讲评提示',async t=>{
  const {teacher,student,get,post,save,publish,candidate}=await teachingReview(t);
  for (const elementReasons of [null,[],{p1:false},{p1:'字'.repeat(1001)},{absent:'错误节点'}]) {
    await save(1,{elementReasons},400);
  }
  await save(1,{relationReasons:{first:123}},400);
  const notes={elementReasons:{p1:'事实说明',p2:'待核对的依据'},relationReasons:{first:'支持方向'}};
  const {candidate:saved}=await save(1,notes);
  assert.equal(saved.revision,2);
  assert.deepEqual((await get(candidate)).candidate.relationReasons,notes.relationReasons);
  const released=await publish(saved.revision);
  const task='/standards/'+released.standard.id,lessonPath='/teaching'+task+'/lesson';
  const {lesson}=await get(lessonPath);
  assert.equal(lesson.stored,true);
  assert.equal(lesson.version,1);
  assert.deepEqual(lesson.elementReasons,notes.elementReasons);
  assert.deepEqual(lesson.relationReasons,notes.relationReasons);
  assert.deepEqual(lesson.props,props);
  assert.deepEqual(lesson.rels,saved.rels);
  const updated=await save(released.candidate.revision,{elementReasons:{p1:'新版讲评'}});
  const next=await publish(updated.candidate.revision);
  assert.deepEqual((await get(lessonPath)).lesson,lesson);
  assert.deepEqual((await get(candidate+'/versions/'+lesson.id)).version.elementReasons,notes.elementReasons);
  assert.equal((await get('/teaching/standards/'+next.standard.id+'/lesson')).lesson.elementReasons.p1,'新版讲评');
  const claimed=await post(task+'/claim',student,{});
  const answer={props:[{...props[0],id:'mine'}],rels:[]};
  const draft=await post(task+'/attempt',student,{...answer,revision:claimed.attempt.revision,submit:false});
  for (const response of [claimed,draft,await get(task,student),await get('/standards',student)]) {
    assert.doesNotMatch(JSON.stringify(response),/事实说明|支持方向|standardAnswer|elementReasons|relationReasons/);
  }
  const submitted=await post(task+'/attempt',student,{...answer,revision:draft.attempt.revision,submit:true});
  const feedback=submitted.attempt.feedback;
  assert.equal(feedback.elements[0].hint,'事实说明');
  assert.equal(feedback.elements[1].hint,'待核对的依据');
  assert.equal(feedback.relations[0].hint,'支持方向');
  assert.equal((await get(task,student)).attempt.feedback.relations[0].hint,'支持方向');
  assert.doesNotMatch(JSON.stringify(submitted),/新版讲评|elementReasons|relationReasons/);
});

test('同一组解析完整保留，题面无关系时不虚构准确率，多标按原文位置汇总',async t=>{
  const {student,account,get,post,save,publish,links}=await teachingReview(t);
  const same=[{id:'left',type:'I',sources:['p1','p2']},{id:'right',type:'I',sources:['p2','p3']}];
  const {candidate}=await save(1,{rels:same,relationReasons:{r1:'第一组',r2:'第二组'},elementReasons:{p1:'字'.repeat(1000)}});
  const first=await publish(candidate.revision);
  async function submit(id,answer,actor=student) {
    const task='/standards/'+id;
    const {attempt}=await post(task+'/claim',actor,{});
    return (await post(task+'/attempt',actor,{...answer,revision:attempt.revision,submit:true})).attempt.feedback;
  }
  const feedback=await submit(first.standard.id,{props,rels:same});
  assert.equal(feedback.relations.length,1);
  assert.equal(feedback.relations[0].hint,'第一组\n第二组');
  const revised=await save(first.candidate.revision,{rels:[]});
  assert.deepEqual(revised.candidate.relationReasons,{});
  assert.deepEqual(revised.candidate.elementReasons,candidate.elementReasons);
  const {standard:{id}}=await publish(revised.candidate.revision);
  await submit(id,{props:[props[0],{...props[1],end:3},{id:'extra',start:3,end:4,label:'SM'},...props.slice(2)],rels:[links[0]]});
  await submit(id,{props,rels:[links[0]]},await account('anotherStudent'));
  const report=await get('/teaching/standards/'+id+'/analytics');
  assert.deepEqual(report.averages,{boundary:.95,label:.95,relation:null});
  assert.deepEqual(report.topMistakes.map(m=>[m.kind,m.sampleError,m.wrongCount]),
    [['relation','extra',2],['element','boundary',1],['element','extra',1]]);
  assert.equal(new Set(report.topMistakes.map(m=>m.key)).size,3);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createCaseApi } from '../server/api.js';
import { apply, newCase } from '../server/cases.js';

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
  const password='password-for-local-test';
  async function register(username) {
    const {token,user}=await request('/register',{method:'POST',data:{username,password,displayName:username}});
    return {...user,token};
  }
  assert.deepEqual(await request('/status'),{initialized:false});
  const reviewer=await register('reviewer'), a=await register('annotatorA'), b=await register('annotatorB'), outsider=await register('outsider');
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
  const reference=exportedReference();
  const input={title:'案件',type:'普通裁判文书',text,metadata:{source:'测试文书'},annotatorIds:[a.id,b.id],reviewerId:reviewer.id,reference};
  await request('/cases',{method:'POST',token:b.token,data:input,status:403});
  await request('/cases',{method:'POST',token:a.token,data:{...input,reviewerId:a.id},status:400});
  await request('/cases',{method:'POST',token:a.token,data:{...input,text:text+'新正文'},status:400});
  await request('/cases',{method:'POST',token:a.token,data:{...input,reference:{...reference,final:null}},status:400});
  let c=(await request('/cases',{method:'POST',token:a.token,data:input})).case;
  assert.equal(c.reference,undefined);
  const path='/cases/'+c.id;
  const read=async user=>(await request(path,{token:user.token})).case;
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
  await change(b,'cuts',{spans:revised,submit:true});
  assert.equal(c.stage,'unify');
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
  assert.equal(c.stage,'annotate');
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
  assert.deepEqual(c.reference,reference);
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
});

test('single version is reviewed manually and the reviewer may create an independent final annotation',()=>{
  const reviewer={id:'r',displayName:'审核',canCreate:true};
  const author={id:'a',displayName:'标注'};
  const c=newCase({title:'单个版本',type:'参考案例',text:'甲乙',annotatorIds:['a'],reviewerId:'r'},reviewer,new Set(['a','r']));
  const act=(user,action,input)=>apply(c,action,{revision:c.revision,...input},user);
  const span={start:0,end:2};
  act(author,'cuts',{spans:[span],submit:true});
  assert.equal(c.agreement,null);
  act(reviewer,'unify',{spans:[span]});
  assert.equal(c.boundaryDecision.method,'单版本人工审查');
  const original={...span,id:'P1',label:'SF'};
  act(author,'annotations',{props:[original],rels:[],submit:true});
  assert.equal(c.stage,'review');
  act(reviewer,'finalize',{props:[{...original,label:'SM-C'}],rels:[],reason:'合同及合同解释'});
  assert.equal(c.annotations.a.props[0].label,'SF');
  assert.equal(c.final.props[0].label,'SM-C');
  assert.equal(c.final.choice,'relabel');
  assert.equal(c.final.sourceUserId,null);
});

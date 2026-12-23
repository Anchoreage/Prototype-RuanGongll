import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {createCaseApi} from '../server/api.js';
import {finalRecord} from '../src/caseExport.js';

const original='甲𠀀。乙。';
async function workspace(t) {
  const dataDir=mkdtempSync(join(tmpdir(),'case-source-'));
  const api=createCaseApi({dataDir});
  t.after(()=>{api.close();rmSync(dataDir,{recursive:true,force:true});});
  async function request(path,actor,data,status=200,method=data?'POST':'GET'){
    const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
    req.method=method;
    req.url='/api'+path;
    req.headers={'content-type':'application/json',authorization:'Bearer '+actor?.token};
    let code,result;
    await api(req,{writeHead:s=>{code=s;},end:body=>{result=JSON.parse(body);}});
    assert.equal(code,status,method+' '+path+' '+(result.error||''));
    return result;
  }
  async function account(username){
    const creds={username,password:'test-password'};
    await request('/register',null,creds);
    const {user,token}=await request('/login',null,creds);
    return {...user,token};
  }
  const owner=await account('owner'),a=await account('author'),b=await account('peer'),visitor=await account('visitor');
  const update=(actor,patch,status)=>request('/users/'+actor.id,owner,patch,status,'PATCH');
  await update(owner,{canCreate:true});
  const create=async(data={})=>(await request('/cases',owner,{title:'纠错测试',type:'普通裁判文书',text:original,
    metadata:{source:'导入文书'},annotatorIds:[a.id,b.id],reviewerId:owner.id,...data})).case;
  const read=async(id,user=owner,status)=>(await request('/cases/'+id,user,null,status)).case;
  const act=async(c,user,action,payload,status)=>(await request('/cases/'+c.id+'/'+action,user,
    {revision:c.revision,sourceVersion:c.sourceVersion??1,...payload},status)).case;
  const list=async user=>(await request('/cases',user)).cases;
  const pending=async user=>(await request('/me',user)).user.pending.research;
  const finalize=async c=>{
    const props=[{id:'p1',label:'SF',start:0,end:c.text.length}];
    c=await act(c,a,'cuts',{spans:props,submit:true});
    c=await act(c,owner,'unify',{spans:props});
    c=await act(c,a,'elements',{props,submit:true});
    c=await act(c,owner,'approve-elements',{});
    c=await act(c,a,'annotations',{props,rels:[],submit:true});
    return act(c,owner,'finalize',{sourceUserId:a.id,reason:'核对通过'});
  };
  return {request,create,act,read,update,list,pending,owner,a,b,visitor,finalize};
}

const head={requestId:'head',position:'start',reason:'文首缺段'};
const range={requestId:'range',position:'range',start:1,end:3,reason:'文中有错字'};
const revision=(c,text)=>({reportId:c.sourceReports[0].id,decision:'revise',confirmed:true,text,
  reason:'据文书第 2 页补录',pendingIds:c.sourceReports.filter(r=>!r.resolution).map(r=>r.id)});

test('反馈只传原文位置和说明，核对可驳回，成员、版本、坐标和重试均在服务端校验',async t=>{
  const {create,act,read,list,pending,owner,a,b,visitor}=await workspace(t);
  let c=await create();
  await read(c.id,visitor,404);
  await act(c,visitor,'source-report',head,404);
  await act(c,owner,'source-report',head,403);
  await act(c,a,'source-report',{...head,sourceVersion:0},409);
  for(const patch of [{reason:' '},{position:'unknown'},{start:2},{end:2},{end:99},{start:3},{requestId:''}])
    await act(c,a,'source-report',{...range,...patch},400);
  c=await act(c,a,'cuts',{spans:[{start:0,end:3}]});
  const reported=await act(c,a,'source-report',{...range,reporterId:visitor.id,props:['他人答案'],text:'伪造原文'});
  const [item]=reported.sourceReports;
  assert.equal(item.reporterId,a.id);
  assert.deepEqual(item.location,{position:'range',start:1,end:3});
  assert.equal(item.props,undefined);
  assert.equal(item.text,undefined);
  assert.equal(item.sourceVersion,1);
  assert.equal(reported.revision,c.revision);
  assert.deepEqual((await act(c,a,'source-report',range)).sourceReports,[item]);
  assert.deepEqual((await act(c,a,'source-report',{...range,requestId:'retry'})).sourceReports,[item]);
  await act(c,a,'source-report',{...range,reason:'内容有变'},409);
  assert.deepEqual((await read(c.id,b)).sourceReports,[]);
  assert.deepEqual((await read(c.id,owner)).cuts,{});
  assert.equal((await list(b))[0].pendingSourceReports,undefined);
  assert.equal((await list(owner))[0].todo,'核对原文');
  assert.equal(await pending(owner),1);
  const decision={reportId:item.id,decision:'dismiss',reason:'核对来源，原文无误'};
  await act(c,b,'resolve-source',decision,403);
  await act(c,visitor,'resolve-source',decision,404);
  await act(c,owner,'resolve-source',{...decision,reason:''},400);
  // The unresolved feedback does not invalidate another member's saved base.
  c=await act(c,b,'cuts',{spans:[{start:3,end:6}]});
  await act(reported,owner,'resolve-source',decision,409);
  const handled=await act(c,owner,'resolve-source',decision);
  const result=handled.sourceReports[0].resolution;
  assert.equal(result.actorId,owner.id);
  assert.ok(Date.parse(result.at)>=Date.parse(item.at));
  assert.deepEqual((await act(c,owner,'resolve-source',decision)).sourceReports,handled.sourceReports);
  await act(c,owner,'resolve-source',{...decision,decision:'revise',confirmed:true,text:'另一版'},409);
  assert.equal((await read(c.id,a)).sourceReports[0].resolution.reason,decision.reason);
  assert.equal(await pending(owner),0);
  assert.equal((await list(owner)).length,1);
  c=await act(c,owner,'members',{annotatorIds:[a.id],reason:'更换参与人'});
  await act(c,b,'source-report',head,404);
});

test('核对后原子另建，旧案迟交、停用成员、并发反馈及重复决定不会新建第二份',async t=>{
  const {create,act,read,list,update,pending,owner,a,b}=await workspace(t);
  let c=await create({purpose:'team-pilot'});
  c=await act(c,a,'cuts',{spans:[{start:0,end:4}]});
  c=await act(c,a,'source-report',head);
  const nextText='  补录。\n'+original;
  const old=revision(c,nextText);
  await act(c,b,'source-report',range);
  await act(c,owner,'resolve-source',old,409);
  c=await read(c.id);
  const data=revision(c,nextText);
  for(const patch of [{text:original},{text:' '},{text:'\ud800'},{confirmed:false}])
    await act(c,owner,'resolve-source',{...data,...patch},400);
  await update(b,{disabled:true});
  await act(c,owner,'resolve-source',data,400);
  assert.equal((await read(c.id)).supersededBy,undefined);
  await update(b,{disabled:false});
  const archived=await act(c,owner,'resolve-source',data);
  assert.equal(archived.sourceReports[1].resolution.decision,'archived');
  assert.equal(archived.text,original);
  assert.equal(archived.revision,c.revision+1);
  assert.deepEqual((await read(c.id,a)).cuts[a.id].spans,[{start:0,end:4}]);
  assert.equal((await act(c,owner,'resolve-source',data)).supersededBy,archived.supersededBy);
  await act(c,owner,'resolve-source',{...data,text:'又一版'},409);
  await act(c,a,'cuts',{spans:[{start:0,end:4}],submit:true},409);
  await act(archived,a,'cuts',{spans:[{start:0,end:4}],submit:true},409);
  await act(archived,a,'source-report',range,409);
  const next=await read(archived.supersededBy);
  assert.deepEqual(next.sourceOrigin,{caseId:c.id,version:1});
  assert.equal(next.sourceVersion,2);
  assert.equal(next.text,nextText);
  assert.equal(next.purpose,'team-pilot');
  for(const key of ['guide','metadata','annotatorIds','reviewerIds'])assert.deepEqual(next[key],c[key]);
  for(const key of ['cuts','elements','annotations'])assert.deepEqual(next[key],{});
  assert.deepEqual(next.unified,[]);
  assert.deepEqual(next.sourceReports,[]);
  assert.equal(next.stage,'cut');
  assert.equal(next.reference,undefined);
  assert.equal(next.final,null);
  assert.deepEqual((await list(a)).map(r=>r.todo),['独立切割','']);
  assert.equal(await pending(a),1);
  assert.equal(await pending(owner),0);
});

test('修正版换人后，前后版本的入口分别按目标案当前成员资格显示',async t=>{
  const {create,act,read,owner,a,b,visitor}=await workspace(t);
  const report=await act(await create(),a,'source-report',head);
  const first=await act(report,owner,'resolve-source',revision(report,'补录。'+original));
  const second=await read(first.supersededBy,a);
  assert.equal(first.sourceAccess.next,true);
  assert.equal(second.sourceAccess.previous,true);
  await act(second,owner,'members',{annotatorIds:[b.id,visitor.id],reason:'修正版换人'});
  assert.deepEqual((await read(first.id,a)).sourceAccess,{previous:false,next:false});
  assert.deepEqual((await read(second.id,visitor)).sourceAccess,{previous:false,next:false});
  await read(second.id,a,404);
  await read(first.id,visitor,404);
  for(const user of [b,owner]){
    assert.equal((await read(first.id,user)).sourceAccess.next,true);
    assert.equal((await read(second.id,user)).sourceAccess.previous,true);
  }
  const again=await act(await read(second.id,visitor),visitor,'source-report',head);
  const middle=await act(again,owner,'resolve-source',revision(again,'再次补录。'+original));
  assert.deepEqual((await read(middle.id,visitor)).sourceAccess,{previous:false,next:true});
  assert.deepEqual((await read(middle.id,b)).sourceAccess,{previous:true,next:true});
});

test('修订链保留旧定稿、教学答卷和回导前历史成员，未定稿的旧版也纳入作业避嫌',async t=>{
  const {create,act,read,pending,owner,a,b,visitor,request,finalize,update}=await workspace(t);
  await update(owner,{isTeacher:true});
  let c=await create();
  c=await act(c,owner,'members',{annotatorIds:[a.id],reason:'减员'});
  c=await finalize(c);
  const frozen=finalRecord(c);
  const publish=async source=>'/standards/'+(await request('/cases/'+source.id+'/publish-standard',
    owner,{revision:source.revision,access:'open',confirmed:true})).standard.id;
  const path=await publish(c);
  const {attempt}=await request(path+'/claim',visitor,{});
  await request(path+'/attempt',visitor,{revision:attempt.revision,submit:true,props:frozen.final.props,rels:[]});
  const oldSubmission=await request(path,visitor);
  const report=await act(c,a,'source-report',{...head,position:'end',reason:'结论漏段'});
  assert.equal(await pending(owner),1);
  const archived=await act(c,owner,'resolve-source',revision(report,original+'补充结论。'));
  assert.deepEqual(finalRecord(archived),frozen);
  assert.deepEqual(await request(path,visitor),oldSubmission);
  assert.equal(archived.teachingStandard.id,path.split('/').at(-1));
  const revised=await finalize(await read(archived.supersededBy));
  assert.ok(revised.sourceMembers.includes(b.id));
  await request(await publish(revised)+'/claim',b,{},403);
  // A re-import can be corrected while its own annotations are unfinished.
  let imported=await create({text:revised.text,reference:finalRecord(revised),annotatorIds:[a.id,visitor.id]});
  imported=await act(imported,owner,'members',{annotatorIds:[a.id],reason:'原案成员退出'});
  imported=await act(imported,a,'source-report',head);
  const linked=await act(imported,owner,'resolve-source',revision(imported,'文首补录。'+imported.text));
  const latest=await finalize(await read(linked.supersededBy));
  assert.equal(latest.reference,undefined);
  const record=finalRecord(latest);
  assert.deepEqual(new Set(record.sourceMembers),new Set([owner.id,a.id,b.id,visitor.id]));
  assert.equal(record.sourceReports,undefined);
  const id=await publish(latest);
  for(const user of [b,visitor])await request(id+'/claim',user,{},403);
  assert.deepEqual(await request(path,visitor),oldSubmission);
  await update(owner,{canCreate:false});
});

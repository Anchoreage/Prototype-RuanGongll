import {randomUUID} from 'node:crypto';
import {fail,member,newCase,ranges,reviewers,string} from './cases.js';
import {activeUserIds} from './userDirectory.js';
import {purposeError} from '../src/casePurpose.js';

const now=()=>new Date().toISOString();

function checkVersion(c,input) {
  if(c.supersededBy)fail(409,'原案已归档，请在修正版核对原文。');
  if(input.revision!==c.revision || input.sourceVersion!==(c.sourceVersion??1))
    fail(409,'案件或原文版本已变化，请刷新并重新核对。');
}

function reportSource(c,input,user) {
  if(!c.annotatorIds.includes(user.id))fail(403,'仅本案标注员可反馈原文范围');
  const {requestId,position,start,end,sourceVersion}=input;
  if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(requestId))fail(400,'反馈请求标识无效');
  if(!['start','end','range'].includes(position))fail(400,'请选择文首、文末或原文选区');
  const reason=string(input.reason,'问题说明');
  const location={position};
  if(position==='range'){
    const [span]=ranges([{start,end}],c.text,false);
    if(!c.text.slice(start,end).isWellFormed())fail(400,'选区必须包含完整字符');
    Object.assign(location,span);
  }
  // Accept only a location in the stored text. Never merge arbitrary draft
  // fields, quoted text, proposed identities or timestamps into the report.
  const matches=r=>r.sourceVersion===sourceVersion && r.reason===reason && r.location.position===position &&
    r.location.start===location.start && r.location.end===location.end;
  const existing=c.sourceReports?.find(r=>r.reporterId===user.id && r.requestId===requestId);
  if(existing){
    if(!matches(existing))fail(409,'此反馈请求已提交，内容不能改变。');
    return;
  }
  checkVersion(c,input);
  if(c.sourceReports?.some(r=>r.reporterId===user.id && !r.resolution && matches(r)))return;
  (c.sourceReports??=[]).push({id:randomUUID(),requestId,sourceVersion,location,reason,
    reporterId:user.id,reporterName:user.displayName,at:now()});
}

function createRevision(db,c,input,user) {
  const {title,type,metadata,annotatorIds,guide}=c;
  const {text}=input;
  string(text,'修正后原文',1_000_000);
  if(!text.isWellFormed() || text===c.text)fail(400,'请补录完整且有变化的修正后原文。');
  const pending=c.sourceReports.filter(r=>!r.resolution);
  if(!Array.isArray(input.pendingIds) || input.pendingIds.length!==pending.length ||
    pending.some((r,i)=>r.id!==input.pendingIds[i]))fail(409,'待核对的反馈有变化，请刷新后核对全部问题。');
  const purpose=purposeError(c.purpose,annotatorIds.length)?undefined:c.purpose;
  // Only copy the assignment, metadata and frozen guide. A reference is
  // tied to its exact text, as are every cut, calibration and decision.
  const next=newCase({title,type,metadata,text,annotatorIds,reviewerIds:reviewers(c),purpose},
    user,activeUserIds(db),guide);
  next.sourceVersion=input.sourceVersion+1;
  next.sourceOrigin={caseId:c.id,version:input.sourceVersion};
  db.prepare('INSERT INTO cases(id,data) VALUES(?,?)').run(next.id,JSON.stringify(next));
  c.supersededBy=next.id;
  if(c.stage!=='final')c.revision++;
}

function resolveSource(db,c,input,user) {
  if(!user.canCreate || user.id!==c.creatorId)fail(403,'仅有创建权限的本案创建者可核对原文');
  const report=c.sourceReports?.find(r=>r.id===input.reportId);
  if(!report)fail(404,'原文反馈不存在');
  const {decision,sourceVersion}=input;
  if(!['dismiss','revise'].includes(decision))fail(400,'请选择原文处理方式');
  const reason=string(input.reason,'核对依据与结论');
  if(decision==='revise' && input.confirmed!==true)fail(400,'请确认已核对来源并了解修订影响');
  const prior=report.resolution;
  if(prior){
    if(prior.decision===decision && prior.reason===reason && report.sourceVersion===sourceVersion &&
      (decision==='dismiss' || db.prepare("SELECT json_extract(data,'$.text') AS text FROM cases WHERE id=?")
        .get(c.supersededBy)?.text===input.text))return;
    fail(409,'此反馈已有处理结果，请刷新查看。');
  }
  checkVersion(c,input);
  const actor={actorId:user.id,actorName:user.displayName,at:now()};
  if(decision==='revise'){
    createRevision(db,c,input,user);
    // A different open report may describe an unrelated issue. Never
    // attribute this decision or the reporter's comments to those authors.
    for(const other of c.sourceReports)if(other!==report && !other.resolution)
      other.resolution={...actor,decision:'archived',reason:'本版已归档，请对照修正版核实此问题。'};
  }
  report.resolution={...actor,decision,reason};
}

// The API transaction saves the old case together with any new one. Reports
// and dismissals alone leave a concurrent annotator's draft version intact.
export function applySourceRevision(db,c,action,input,user) {
  if(!member(c,user.id))fail(404,'案件不存在');
  if(action==='source-report')return reportSource(c,input,user);
  if(action==='resolve-source')return resolveSource(db,c,input,user);
  fail(404,'操作不存在');
}

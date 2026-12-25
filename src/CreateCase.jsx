import {useUnsavedChanges} from './SharedUI';
import {makeId} from './makeId.js';
import React,{useState} from 'react';
import CaseTeam,{assignment,emptyTeam} from './CaseTeam';
import {purposeNames} from './casePurpose';
import {GuideSelector} from './GuideLibrary';
import {COURSE_CASE} from './courseCase';
import {metadataFields,readCaseDocument,readDocumentBatch,reviewedBatch} from './caseDocument';
import {DocumentFields,DocumentPreviewList} from './DocumentReview';
import Icon from './Icon';

const defaultType='普通裁判文书';
const stages=['核对文书','选择指南与人员','确认分派'];

function hasDetails(doc) {
  return doc.source?.trim() || Object.values(doc.metadata||{}).some(value=>value?.trim());
}

// Keep the warning local to each edited document. Reverting the text or
// loading a fresh file with its own metadata clears the warning.
export function trackDocumentEdit(previous,next) {
  if(previous===next)return next;
  if(!hasDetails(next) || next.text===next.metadataText){
    return next.metadataText===undefined?next:{...next,metadataText:undefined};
  }
  // Extracting a range from a replacement judgment must not acknowledge
  // the previous source. Only a fresh range selection can skip the notice.
  if(next.metadataText!==undefined || !previous?.text || previous.text===next.text || !hasDetails(previous))return next;
  if(next.text && next.original?.includes(next.text))return next;
  return {...next,metadataText:previous.text};
}

function Confirmation({docs,users,groups,guideVersion}){
  const names=new Map(users.map(u=>[u.id,(u.displayName||u.username)+'（'+u.username+'）']));
  return <>
    <h2>确认分派 {docs.length} 份文书</h2>
    <p>采用指南 {guideVersion}。创建后，所有标注员将按当前原文的字符位置独立切割。</p>
    {groups.map(([key,team])=><div key={key} className="case-subpanel">
      <h3>{key||'全部文书'}</h3>
      <dl className="case-meta">
        <dt>任务用途</dt><dd>{purposeNames[team.purpose]}</dd>
        <dt>标注员</dt><dd>{team.annotatorIds.map(id=>names.get(id)).join('、')}</dd>
        <dt>裁定者</dt><dd>{team.reviewerIds.map(id=>names.get(id)).join('、')||'暂不指定，稍后分配'}</dd>
      </dl>
      <ul className="case-list">{docs.filter(d=>!key||key===d.type).map((d,i)=>
        <li key={i}><span>{d.title}</span><small>{d.type} · {d.text.length} 字符</small></li>)}</ul>
    </div>)}
  </>;
}

export default function CreateCase({users,token,batch,onCreate,onCancel,onExpired}) {
  const [docs,setDocs]=useState(batch?[]:[{title:'',text:'',source:'',metadata:{},type:defaultType}]);
  const [changed,setChanged]=useState(false);
  const allowBack=useUnsavedChanges(changed,'还有未提交的文书与分派设置，确认放弃并离开吗？');
  const [requestId,setRequestId]=useState(makeId);
  const [type,setType]=useState(defaultType);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [step,setStep]=useState(0);
  const [team,setTeam]=useState(emptyTeam);
  const [groups,setGroups]=useState(new Map());
  const [byType,setByType]=useState(false);
  const [guideVersion,setGuideVersion]=useState('v1.2');
  const counts=new Map();
  for(const doc of docs)counts.set(doc.type,(counts.get(doc.type)||0)+1);
  // Keep the idempotency key for retries and back/forward navigation.
  const change=set=>next=>{setChanged(true);set(next);setRequestId(makeId());setError('');};
  const update=change(setDocs);
  function editDocuments(next){
    const previous=new Map(docs.map(doc=>[doc.key,doc]));
    update(next.map(doc=>trackDocumentEdit(previous.get(doc.key),doc)));
  }
  function resolveDetails(doc,clear){
    update(docs.map(d=>d===doc?{...d,metadataText:undefined,...(clear?{metadata:{},source:''}:{})}:d));
  }
  const teams=byType?[...counts.keys()].map(key=>[key,groups.get(key)||team]):[['',team]];
  async function read(files) {
    setBusy(true);setError('');
    try {
      update(batch ? [...docs,...await readDocumentBatch(files,type)] : [await readCaseDocument(files[0],docs[0].type)]);
    } catch(e){setError(e.message);}finally{setBusy(false);}
  }
  function move(to){setStep(to);setError('');window.scrollTo(0,0);}
  async function submit(event) {
    event.preventDefault();
    if(busy || !docs.length)return;
    try {
      const documents=reviewedBatch(docs);
      if(step===0){move(1);return;}
      const roles=byType ? {assignments:teams.map(([type,group])=>({type,...assignment(group,type+' · ')}))} : assignment(team);
      if(step===1){move(2);return;}
      setBusy(true);setError('');
      await onCreate({...(batch?{requestId,documents}:documents[0]),...roles,guideVersion});
    } catch(e){if(e.status===401)onExpired();else setError(e.message);}finally{setBusy(false);}
  }
  const input=<input aria-label={batch?'选择多份文书':'从文书导入'} type="file" multiple={batch} accept=".txt,.docx,.pdf,.zip,.json"
    onChange={e=>{const files=Array.from(e.target.files);e.target.value='';if(files.length)read(files);}}/>;
  return <section className="panel case-box case-wizard">
    <div className="case-bar"><h1>{batch?'批量导入与分派':'创建案件'}</h1>
      <button className="plain-action" disabled={busy} onClick={()=>{if(allowBack())onCancel();}}><Icon name="back"/>返回案件列表</button>
    </div>
    <ol className="workflow-steps" aria-label="建案步骤">
      {stages.map((name,i)=><li key={name} aria-current={i===step?'step':undefined} className={i<step?'complete':''}><b>{i<step?<Icon name="check"/>:i+1}</b>{name}</li>)}
    </ol>
    <form onSubmit={submit} noValidate>
      <fieldset className="teaching-editor" disabled={busy}>
        {step===0 && (batch ? <>
          <div className="case-columns">
            <label>新导入文书的默认类型<select aria-label="默认案例类型" value={type} onChange={e=>setType(e.target.value)}>
              {Object.keys(metadataFields).map(v=><option key={v}>{v}</option>)}</select></label>
            <div className="case-actions"><label className="button case-file"><Icon name="upload"/>选择多份文书{input}</label><span className="case-hint">支持 TXT、DOCX、文字版 PDF、定稿 JSON 或 ZIP。</span></div>
          </div>
          <p className="case-hint">已选 {docs.length} 份文书。可继续添加，展开文书核对类型与裁判理由。</p>
          <DocumentPreviewList docs={docs} onChange={editDocuments}/>
        </> : <>
          <div className="case-actions">
            <label className="button case-file"><Icon name="upload"/>从文书导入{input}</label>
            <button type="button" className="button" onClick={()=>update([{...COURSE_CASE,type:defaultType}])}>使用课程真实案例</button>
            <span className="case-hint">支持 TXT、DOCX、PDF、定稿 ZIP 和 JSON，也可直接粘贴原文。</span>
          </div>
          <DocumentFields doc={docs[0]} onChange={next=>editDocuments([next])} single/>
        </>)}
        {step===0 && docs.filter(doc=>doc.metadataText!==undefined).map(doc=>
          <div key={doc.key||'single'} className="case-warning" role="status">
            {batch && <strong>{doc.title}　</strong>}裁判理由已更改，文书来源与基本信息可能仍属于旧文书，请核对。
            <div className="case-actions">
              <button type="button" className="button" onClick={()=>resolveDetails(doc,true)}>清空旧文书来源与基本信息</button>
              <button type="button" className="case-link" onClick={()=>resolveDetails(doc,false)}>已核对，保留信息</button>
            </div>
          </div>)}
        {step===1 && <>
          <GuideSelector token={token} onExpired={onExpired} value={guideVersion} onChange={change(setGuideVersion)}/>
          {batch && <label className="teaching-confirm"><input type="checkbox" checked={byType} onChange={e=>change(setByType)(e.target.checked)}/>按案例类型分派</label>}
          {byType ? teams.map(([key,group])=><fieldset className="case-subpanel" key={key}>
            <legend>{key} · {counts.get(key)} 份</legend>
            <CaseTeam prefix={key} users={users} team={group} onChange={next=>change(setGroups)(new Map(groups).set(key,next))}/>
          </fieldset>) : <CaseTeam users={users} prefix={batch?'批量':''} team={team} onChange={change(setTeam)}/>}
        </>}
        {step===2 && <Confirmation docs={docs} users={users} groups={teams} guideVersion={guideVersion}/>}
        {error && <p role="alert" className="case-error">{error}</p>}
        <div className="case-actions">
          {step>0 && <button className="button" type="button" onClick={()=>move(step-1)}>上一步</button>}
          <button className="button primary" disabled={!docs.length} key={step}>
            {step===0?'下一步，分派人员':step===1?'下一步，核对分派':batch?'分派全部 '+docs.length+' 份文书':'创建并分配'}
          </button>
          {busy && <span role="status">{step===0?'正在读取文书…':'正在创建案件…'}</span>}
        </div>
      </fieldset>
    </form>
  </section>;
}

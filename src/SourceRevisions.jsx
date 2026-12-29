import React,{useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {caseRequest,STAGES} from './CaseApi';
import {Drawer,useUnsavedChanges} from './SharedUI';
import {MarkedText} from './MarkedText';
import {VersionView} from './VersionEditor';
import {authorName} from './CaseTeam';
import {makeId} from './makeId';
import {purposeError,purposeNames} from './casePurpose';
import {sourceDifference,sourceRange} from './sourceRanges';

const positions={range:'文中错段或漏段',start:'文首遗漏',end:'文末遗漏'};
const results={dismiss:'保留原文',revise:'已创建修正版',archived:'随原案归档'};
const date=at=>new Date(at).toLocaleString('zh-CN');

function Location({text,location}){
  const {start,end,position}=location;
  if(position!=='range')return <span>{positions[position]}</span>;
  if(start==null || start===end)return <span>请在上方原文中选中问题段落或遗漏处的相邻文字。</span>;
  return <span className="source-excerpt">[{start}, {end})　<mark>{text.slice(start,end)}</mark></span>;
}

function Report({report,text,children}){
  const {resolution}=report;
  return <section className="case-subpanel">
    <h3>{resolution?results[resolution.decision]:'待核对'} · 原文 v{report.sourceVersion}</h3>
    <small>{report.reporterName} · {date(report.at)}</small>
    <Location text={text} location={report.location}/>
    <p>{report.reason}</p>
    {resolution && <div>
      <small>{resolution.actorName} · {date(resolution.at)}</small>
      <p>{resolution.reason}</p>
    </div>}
    {children}
  </section>;
}

function ReferenceDocument(){
  const [file,setFile]=useState(null),[error,setError]=useState(''),[reading,setReading]=useState(false);
  async function read(event){
    const selected=event.target.files[0];
    if(!selected)return;
    event.target.value='';
    setReading(true);setError('');setFile(null);
    try{
      const {readCaseDocument}=await import('./caseDocument');
      setFile(await readCaseDocument(selected));
    }catch(e){setError(e.message);}
    finally{setReading(false);}
  }
  return <details>
    <summary>重新打开源文书核对</summary>
    <p className="case-hint">支持 TXT、DOCX 和文字版 PDF。全文只在本机显示，可将核实的段落复制到修正后原文。</p>
    <input aria-label="选择核对文书" type="file" accept=".txt,.docx,.pdf" disabled={reading} onChange={read}/>
    {reading && <p role="status">正在读取文书…</p>}
    {error && <p role="alert" className="case-error">{error}</p>}
    {file && <label>{file.source}<textarea aria-label={file.source} readOnly className="case-source" rows={7} value={file.original}/></label>}
  </details>;
}

function RevisionImpact({item,text,others}){
  const count=item.annotatorIds.length;
  const purpose=purposeError(item.purpose,count)?(count===1?'solo-pilot':'formal'):item.purpose;
  const diff=useMemo(()=>text===item.text?null:sourceDifference(item.text,text),[item.text,text]);
  return <>
    {diff && <div>
      <h3>改动范围 · 从位置 {diff.start} 起</h3>
      <dl className="case-meta">
        <dt>修正前</dt><dd className="source-excerpt">{diff.removed||'（无）'}</dd>
        <dt>修正后</dt><dd className="source-excerpt">{diff.added||'（无）'}</dd>
      </dl>
    </div>}
    <div className="case-warning">
      <h3>原案 · {STAGES[item.stage]}{item.unified?.length>0 && ' · 已统一 '+item.unified.length+' 个片段'}</h3>
      {item.final ? <p>保留原定稿的 {item.final.props.length} 个要素和 {item.final.rels.length} 条关系。
        {item.teachingStandard && '已发布的教学标准和学生答卷继续对应原文。'}</p>
        : <p>已保存的稿件将只读留档。未保存的修改不能再提交到原案。</p>}
      <h3>修正版 v{(item.sourceVersion??1)+1} · {purposeNames[purpose]}</h3>
      <p>沿用指南 {item.guide.version} 和现有分派，{count} 名标注员重新独立切割。旧坐标、要素、关系和定稿均不迁移。</p>
      {others.length>0 && <details><summary>另有 {others.length} 条待核对反馈将随原案归档</summary>
        {others.map(r=><Report key={r.id} report={r} text={item.text}/>)}
      </details>}
    </div>
  </>;
}

function SourcePanel({item,token,dirty,reporting,manage,onExpired,onChange,close}){
  const [base,setBase]=useState(item);
  const [draft,setDraft]=useState(()=>reporting?{requestId:makeId(),position:'range',reason:''}:null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(null);
  const submitting=useRef(false);
  const reports=base.sourceReports||[];
  const pending=reports.filter(r=>!r.resolution);
  const active=reports.find(r=>r.id===draft?.reportId);
  const revise=draft?.decision==='revise';
  const sourceVersion=base.sourceVersion??1;
  const changed=!!(draft?.reason || draft?.confirmed || (draft?.text!=null && draft.text!==base.text));
  const warning='原文反馈或处理意见尚未保存，确认放弃修改吗？';
  const canClose=useUnsavedChanges(changed,warning);
  function leave(back=false){
    if(busy || !canClose())return;
    if(back){setDraft(null);setError(null);}
    else close();
  }
  function edit(patch){
    setDraft({...draft,...(!reporting && {confirmed:false}),...patch});
  }
  async function save(refresh=false){
    if(submitting.current)return;
    if(!refresh && revise && dirty && !window.confirm('你在原案还有未保存的修改。修订后将放弃这些修改，确认继续吗？'))return;
    submitting.current=true;
    setBusy(true);setError(null);
    const path='/cases/'+encodeURIComponent(item.id);
    try{
      if(refresh){
        const latest=(await caseRequest(path,token)).case;
        setBase(latest);edit({});
        if(!dirty)onChange(latest);
        return;
      }
      const action=reporting?'source-report':'resolve-source';
      const payload=reporting?draft:{reportId:draft.reportId,reason:draft.reason,decision:draft.decision,
        ...(revise?{text:draft.text,confirmed:draft.confirmed,pendingIds:pending.map(r=>r.id)}:{})};
      const result=await caseRequest(path+'/'+action,token,'POST',{...payload,revision:base.revision,sourceVersion});
      // Feedback doesn't save an annotation. A retry may return a newer case,
      // so keep the editor's exact draft base until it is saved or discarded.
      onChange(dirty && !revise?{...item,sourceReports:result.case.sourceReports}:result.case);
      close(reporting?'原文反馈已提交。':revise?'已创建修正版，原案只读留档。':'核对结论已记录。');
    }catch(e){
      if(e.status===401)onExpired();
      else setError(e);
    }finally{submitting.current=false;setBusy(false);}
  }
  const stale=!!base.supersededBy || (!reporting && (!active || active.resolution));
  const ready=draft?.reason.trim() && !stale &&
    (!reporting || draft.position!=='range' || base.text.slice(draft.start??0,draft.end??0).trim()) &&
    (!revise || (draft.confirmed && draft.text.trim() && draft.text!==base.text));
  return <Drawer title={reporting?'反馈原文范围':manage?'核对原文':'原文反馈记录'} onClose={()=>leave()}>
    <p>{base.title} · 原文 v{sourceVersion}{base.metadata?.source?' · '+base.metadata.source:''}</p>
    {!draft ? [...pending,...reports.filter(r=>r.resolution)].map(r=>
      <Report key={r.id} report={r} text={base.text}>
        {manage && !r.resolution && <button className="button" type="button" onClick={()=>
          setDraft({reportId:r.id,decision:'dismiss',reason:'',text:base.text})}>核对并处理</button>}
      </Report>) : <fieldset className="teaching-editor source-editor" disabled={busy}>
        {active && <Report report={active} text={base.text}/>}
        <label>{reporting?'选取原文范围':'原案裁判理由'}
          <textarea aria-label={reporting?'选取原文范围':'原案裁判理由'} readOnly value={base.text} rows={6} className="case-source" onSelect={reporting?e=>{
            const {selectionStart,selectionEnd}=e.currentTarget;
            edit({position:'range',...sourceRange(base.text,selectionStart,selectionEnd)});
          }:undefined}/>
        </label>
        {reporting ? <>
          <label>问题位置<select aria-label="问题位置" value={draft.position} onChange={e=>edit({position:e.target.value,start:undefined,end:undefined})}>
            {Object.entries(positions).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select></label>
          {draft.position==='range' && <Location text={base.text} location={draft}/>}
          <p className="case-hint">只向案件创建者反馈原文问题。请勿填写个人标注、标签或关系。</p>
        </> : <>
          <ReferenceDocument/>
          <label>处理方式<select aria-label="处理方式" value={draft.decision} onChange={e=>edit({decision:e.target.value})}>
            <option value="dismiss">保留原文并记录结论</option>
            <option value="revise">补录原文并创建修正版</option>
          </select></label>
          {revise && <label>修正后原文<textarea aria-label="修正后原文" className="case-source" rows={7} value={draft.text} maxLength={1_000_000}
            onChange={e=>edit({text:e.target.value})}/></label>}
        </>}
        <label>{reporting?'问题说明':'核对依据与结论'}
          <textarea aria-label={reporting?'问题说明':'核对依据与结论'} rows={3} maxLength={5000} value={draft.reason} onChange={e=>edit({reason:e.target.value})}/>
        </label>
        {revise && <>
          <RevisionImpact item={base} text={draft.text} others={pending.filter(r=>r.id!==draft.reportId)}/>
          <label className="teaching-confirm"><input type="checkbox" checked={!!draft.confirmed}
            onChange={e=>edit({confirmed:e.target.checked})}/>已核对来源和修订影响，确认另建案件重新标注</label>
        </>}
        {stale && <p className="case-warning">原案已修订或该反馈已处理。可复制本地内容后关闭。</p>}
        {error && <p role="alert" className="case-error">{error.message}
          {error.status===409 && <button className="case-link" type="button" onClick={()=>save(true)}>保留输入并刷新核对信息</button>}
        </p>}
        <div className="case-actions teach-drawer-actions">
          <button className="button" type="button" onClick={()=>leave(!reporting)}>{reporting?'取消':'返回记录'}</button>
          <button className="button primary" type="button" disabled={!ready} onClick={()=>save()}>
            {reporting?'提交原文反馈':revise?'创建修正版':'记录结论'}
          </button>
        </div>
      </fieldset>}
  </Drawer>;
}

export default function SourceRevisions({item,user,busy,slot,onNotice,...context}){
  const [mode,setMode]=useState(''),[message,setMessage]=useState('');
  const reports=item.sourceReports||[],origin=item.sourceOrigin;
  const manage=user.canCreate && user.id===item.creatorId;
  const pending=manage?reports.filter(r=>!r.resolution).length:0;
  const canReport=!item.supersededBy && item.annotatorIds.includes(user.id);
  function open(next){setMode(next);setMessage('');}
  if(!canReport && !reports.length && !origin && !item.supersededBy)return null;
  const previous='上一版 v'+origin?.version,next='修正版 v'+((item.sourceVersion??1)+1);
  const actions=<div className="case-actions source-actions">
    {origin && <span>原文 v{item.sourceVersion} · {item.sourceAccess?.previous
      ? <a href={'#cases/'+origin.caseId}>查看{previous}</a> : previous}</span>}
    {item.supersededBy && <span>原案只读 · {item.sourceAccess?.next
      ? <a href={'#cases/'+item.supersededBy}>打开{next}</a> : next}</span>}
    {canReport && <button type="button" className="case-link" disabled={busy} onClick={()=>open('report')}>反馈原文范围</button>}
    {!!reports.length && <button type="button" className="case-link" disabled={busy} onClick={()=>open('records')}>
      {pending?'核对原文（'+pending+'）':'原文反馈记录（'+reports.length+'）'}
    </button>}
    {message && <span role="status">{message}</span>}
  </div>;
  // Keep the form alive when the originating options menu closes.
  return <>
    {slot===undefined?actions:slot && createPortal(actions,slot)}
    {mode && <div className="source-actions"><SourcePanel {...context} item={item} manage={manage} reporting={mode==='report'}
      close={notice=>{setMode('');(slot===undefined?setMessage:onNotice)(notice||'');}}/></div>}
  </>;
}

export function SourceArchive({item,user}){
  return <section className="panel case-box">
    <h2>原案留档 · {STAGES[item.stage]}</h2>
    <MarkedText text={item.text} spans={item.unified||[]}/>
    {item.annotatorIds.map((id,i)=>{
      const cut=item.cuts[id],labels=item.elements?.[id],graph=item.annotations[id];
      if(!cut&&!labels&&!graph)return null;
      return <details key={id}>
        <summary>{id===user.id?'我的稿件':authorName(i)+' 的提交'}</summary>
        {cut && <MarkedText text={item.text} spans={cut.spans}/>}
        {labels && <VersionView guide={item.guide} text={item.text} version={labels}/>}
        {graph && <VersionView guide={item.guide} text={item.text} version={graph}/>}
      </details>;
    })}
  </section>;
}

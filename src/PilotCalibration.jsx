import React,{useEffect,useRef,useState} from 'react';
import {caseRequest,STAGES} from './CaseApi';
import {calibrationStages,inspectsPilot,retryGuideVersion} from './casePurpose';
import {authorName} from './CaseTeam';
import {Drawer,LeaveScope,canLeave,useUnsavedChanges} from './SharedUI';
import {GuideContents,GuideLibrary,GuideSelection,useGuides} from './GuideLibrary';
import CaseComparison from './CaseComparison';
import {spanKey} from './reviewComparison';
import {SpanList} from './MarkedText';

function CutDifferences({cuts,item,round,agreement,annotatorIds}){
  const authors=annotatorIds??Object.keys(cuts);
  if(authors.length<2)return null;
  if(authors.some(id=>!cuts[id]?.submitted))return <p className="case-warning">
    第 {round} 轮切割缺少原始提交，无法完整对照。</p>;
  const ranges=new Map();
  for(const [index,id] of authors.entries())for(const span of cuts[id].spans){
    const key=spanKey(span);
    if(!ranges.has(key))ranges.set(key,{...span,authors:[]});
    ranges.get(key).authors.push(authorName(index));
  }
  const differences=[...ranges.values()].filter(span=>span.authors.length!==authors.length)
    .sort((a,b)=>a.start-b.start||a.end-b.end);
  return <details className="case-subpanel">
    <summary>第 {round} 轮切割 · 最低一致率 {(agreement*100).toFixed(1)}% · {differences.length} 个区间不一致</summary>
    {differences.length?<ul className="case-list">{differences.map(span=><li key={spanKey(span)}>
      <span>{item.text.slice(span.start,span.end)}</span>
      <small>[{span.start}, {span.end}) · {span.authors.join('、')}</small>
    </li>)}</ul>:<p>各稿的切割区间完全一致。</p>}
    {authors.map((id,index)=><details key={id}>
      <summary>当轮{authorName(index)} · v{cuts[id].version} · {cuts[id].spans.length} 个片段</summary>
      <SpanList text={item.text} spans={cuts[id].spans}/>
    </details>)}
  </details>;
}

function CompareDrafts({item,versions,title,authors=item.annotatorIds}){
  const [left,setLeft]=useState(authors[0]),[right,setRight]=useState(authors[1]);
  const name=id=>authorName(authors.indexOf(id))+' · v'+versions[id].version;
  if(authors.length<2)return null;
  return <details className="case-subpanel">
    <summary>{title}</summary>
    {authors.length>2 && <div className="case-columns">
      {[[left,setLeft,right],[right,setRight,left]].map(([id,setId,other],index)=>
        <label key={index}>{index?'右侧稿件':'左侧稿件'}<select value={id} onChange={e=>setId(e.target.value)}>
          {authors.map(a=><option key={a} value={a} disabled={a===other}>{name(a)}</option>)}
        </select></label>)}
    </div>}
    <CaseComparison key={left+'-'+right} text={item.text} guide={item.guide} title={title}
      reference={versions[left]} submitted={versions[right]} referenceTitle={name(left)} submittedTitle={name(right)}/>
  </details>;
}

function AdoptedRules({id,version,token,onExpired}){
  const [guide,setGuide]=useState(null),[error,setError]=useState('');
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest('/cases/'+id+'/adopted-guide?version='+encodeURIComponent(version),token,'GET',undefined,ctrl.signal)
      .then(result=>{if(!ctrl.signal.aborted)setGuide(result.guide);})
      .catch(e=>{if(ctrl.signal.aborted)return;if(e.status===401)onExpired();else setError(e.message);});
    return ()=>ctrl.abort();
  },[id,version,token]);
  if(error)return <p role="alert" className="case-error">{error}</p>;
  return guide?<GuideContents guide={guide}/>:<p role="status">正在读取指南…</p>;
}

function Notes({item,token,onExpired}){
  const [version,setVersion]=useState('');
  return <>
    <ul className="case-list">{item.calibrations.map(note=>{
      const adopted=item.adoptedGuides?.filter(link=>link.revision===note.revision);
      return <li key={note.revision}>
        <div><small>{note.authorName} · {new Date(note.at).toLocaleString('zh-CN')} · 指南 {note.guideVersion} · {STAGES[note.stage]} · 第 {note.round} 轮</small>
          <p className="case-original">{note.reason}</p>
        </div>
        {adopted?.length?<div className="case-actions">{adopted.map(a=>
          <button type="button" className="case-link" key={a.version} onClick={()=>setVersion(a.version)}>{a.version} 已采纳</button>
        )}</div>:<small>暂无采纳记录</small>}
      </li>;
    })}</ul>
    {version && <Drawer title={'采纳指南 · '+version} onClose={()=>setVersion('')}>
      <AdoptedRules id={item.id} version={version} token={token} onExpired={onExpired}/>
    </Drawer>}
  </>;
}

function RetryPilot({item,token,onExpired,busy,recent,create}){
  const {guides,ready,error}=useGuides(token,onExpired);
  const [choice,setChoice]=useState('');
  if(error)return <p role="alert" className="case-error">{error}</p>;
  if(!ready)return <p role="status">正在读取可用指南…</p>;
  const version=choice || retryGuideVersion(item,guides,recent);
  return <>
    <p>{item.title} · {item.annotatorIds.length} 名原标注员</p>
    <p>另建团队试标，沿用本案原文、标注员和裁定者。从空白切割开始，原案和校准意见保留。</p>
    <GuideSelection guides={guides} value={version} onChange={setChoice} disabled={busy}/>
    <button type="button" className="button primary" disabled={busy||!version} onClick={()=>create(version)}>创建新一轮团队试标</button>
  </>;
}

function RecordNote({item,save,busy}){
  const [reason,setReason]=useState('');
  useUnsavedChanges(!!reason,'校准意见尚未保存，确认放弃吗？',busy&&'正在保存校准意见，请稍候。');
  return <>
    <p>{item.title} · {STAGES[item.stage]} · 指南 {item.guide.version}</p>
    <label>校准意见<textarea aria-label="校准意见" rows={5} maxLength={5000} disabled={busy} value={reason}
      placeholder="记录分歧位置、处理依据和建议补充的指南示例" onChange={e=>setReason(e.target.value)}/></label>
    <p className="case-hint">意见会记录本轮各稿版本，定稿后供成员查看。原始提交、人工裁定和已有指南均保持不变。</p>
    <button type="button" className="button primary" disabled={busy||!reason.trim()} onClick={()=>save(reason)}>保存校准意见</button>
  </>;
}

export default function PilotCalibration({item,user,token,busy,memberDirty,onChange,onOpen,onExpired}){
  const [panel,setPanel]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState('');
  const [saving,setSaving]=useState(false),[recent,setRecent]=useState('');
  const drawer=useRef(null);
  const inspect=inspectsPilot(item,user),final=item.stage==='final';
  const lead=user.canCreate && item.creatorId===user.id;
  const notes=item.calibrations||[];
  const canRecord=inspect && !item.supersededBy && calibrationStages[item.stage];
  function open(mode){
    setPanel(mode);setError('');setMessage('');
  }
  function close(){if(!saving && canLeave(drawer.current))setPanel('');}
  async function send({reason,guideVersion}){
    if(saving || busy)return;
    setSaving(true);setError('');
    try{
      if(panel==='note'){
        const {case:updated}=await caseRequest('/cases/'+item.id+'/calibrate',token,'POST',{revision:item.revision,reason});
        // A note advances the case revision, not the review session or its working copies.
        const {revision,calibrations,adoptedGuides}=updated;
        onChange({revision,calibrations,adoptedGuides});
        setMessage('已保存校准意见。');setPanel('');
      }else{
        const {finalRecord}=await import('./caseExport');
        const {text,type,metadata,purpose,annotatorIds,reviewerIds}=item;
        const {case:next}=await caseRequest('/cases',token,'POST',{
          title:item.title,text,type,metadata,purpose,annotatorIds,reviewerIds,guideVersion,reference:finalRecord(item)
        });
        onOpen(next.id);
      }
    }catch(e){if(e.status===401)onExpired();else setError(e.message);}
    finally{setSaving(false);}
  }
  if(!inspect && !notes.length && (item.stage==='elements'||item.stage==='annotate'))return null;
  if(!inspect && !notes.length)return <p className="case-hint">团队试标 · 各人独立提交。定稿后可查看校准意见。</p>;
  const titles={note:'记录校准意见',guide:'修订试标指南',retry:'再次试标'};
  return <section className="panel case-box">
    <div className="case-bar">
      <h2>团队试标 · 分歧与校准</h2>
      {!item.supersededBy && <div className="case-actions">
        {Object.entries(titles).map(([key,title])=>{
          if(key==='note'?!canRecord:!lead || (key==='retry'&&!final))return null;
          return <button key={key} type="button" className="button" disabled={busy||(key==='note'&&memberDirty)} onClick={()=>open(key)}>{title}</button>;
        })}
      </div>}
    </div>
    {message && <p role="status" className="case-success">{message}</p>}
    {inspect && <>
      <p className="case-hint">{memberDirty && canRecord?'保存人员变更或还原分派后可记录校准意见。':''}各阶段交齐后可核对原始分歧。校准意见随本案留存，定稿后可另建任务再试。</p>
      {[...item.history,...item.pilotCutRounds].sort((a,b)=>a.round-b.round).map(h=><CutDifferences key={h.round} item={item} {...h}/>)}
      {item.elementHistory.map(h=><CompareDrafts key={'e'+h.round} item={item} authors={h.annotatorIds??Object.keys(h.elements)}
        versions={h.elements} title={'第 '+h.round+' 轮要素退回前对照'}/>)}
      {item.annotationHistory.map(h=><CompareDrafts key={'a'+h.round} item={item} authors={h.annotatorIds??Object.keys(h.annotations)}
        versions={h.annotations} title={'第 '+h.round+' 轮关系退回前对照'}/>)}
      {!item.reviewerIds.includes(user.id) && item.stage==='elementReview' &&
        <CompareDrafts key={'elements-'+item.elementRound} item={item} versions={item.elements} title="独立要素对照"/>}
      {(final || (!item.reviewerIds.includes(user.id) && item.stage==='review')) &&
        <CompareDrafts key={'annotations-'+item.annotationRound} item={item} versions={item.annotations} title="独立提交对照"/>}
    </>}
    {!!notes.length && <details><summary>校准意见（{notes.length}）</summary><Notes item={item} token={token} onExpired={onExpired}/></details>}
    {panel && <Drawer title={titles[panel]} onClose={close}><LeaveScope scopeRef={drawer}>
      {panel==='note'?<RecordNote item={item} save={reason=>send({reason})} busy={saving}/>:panel==='guide'?<>
        <GuideLibrary token={token} pilot={item} initialGuide={item.guide} onExpired={onExpired} onBack={close} backLabel="返回试标"
          onPublished={(guide,selected)=>{
            if(selected.length)onChange({adoptedGuides:[...(item.adoptedGuides||[]),
              ...selected.map(revision=>({revision,version:guide.version,notes:guide.notes}))]});
            setRecent(guide.version);setMessage('已发布 '+guide.version+'。本次试标仍使用 '+item.guide.version+'。');setPanel('');
          }}/>
      </>:<RetryPilot item={item} token={token} onExpired={onExpired} busy={saving} recent={recent}
        create={guideVersion=>send({guideVersion})}/>}
      {error && <p className="case-error" role="alert">{error}</p>}
    </LeaveScope></Drawer>}
  </section>;
}

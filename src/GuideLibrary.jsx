import {useUnsavedChanges} from './SharedUI';
import React,{useEffect,useRef,useState} from 'react';
import {caseRequest,STAGES} from './CaseApi';
import {DEFAULT_GUIDE,tagDescription} from './data';
import {guideSnapshot} from './guideSchema';
import {downloadJSON} from './downloadJSON.js';
import Dialog from './Dialog';

export function useGuides(token,onExpired){
  const [published,setGuides]=useState(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest('/guides',token,'GET',undefined,ctrl.signal).then(result=>setGuides(result.guides))
      .catch(e=>{if(ctrl.signal.aborted)return;if(e.status===401)onExpired();else setError(e.message);});
    return ()=>ctrl.abort();
  },[token]);
  return {guides:published??[DEFAULT_GUIDE],ready:!!published,setGuides,error,setError};
}

export function GuideRules({guide}){
  return <details><summary>查看标注指南 · {guide.version}</summary><GuideContents guide={guide}/></details>;
}

export function GuideContents({guide}){
  return <>
    <h3>{guide.name}</h3>
    {guide.publishedBy ? <p>{guide.publishedBy} · {new Date(guide.publishedAt).toLocaleString('zh-CN')} · 基于 {guide.basedOn}</p>
      : <p className="case-hint">版本 {guide.version} · 来源 {guide.sourceName||'内置课程指南'}</p>}
    {guide.notes && <p className="case-original">{guide.notes}</p>}
    <dl className="case-meta">
      {[...guide.tags,...(guide.subtypes??[]),...guide.relations].map((t,i)=><React.Fragment key={i}>
        <dt>{t.code}</dt><dd><strong>{t.name}</strong>　{t.parent?'上级 '+t.parent:t.base?'基础关系 '+t.base:''}
          {t.description && <div>{tagDescription(t)}</div>}{t.example && <small>{t.example}</small>}</dd>
      </React.Fragment>)}
    </dl>
    <button className="case-link" type="button" onClick={()=>downloadJSON(guide,'指南-'+guide.version+'.json')}>下载规则快照</button>
  </>;
}

function Select({guides,value,onChange,title,placeholder,disabled}){
  return <label>{title}<select aria-label={title} disabled={disabled} value={value} onChange={e=>onChange(e.target.value)}>
    {placeholder && <option value="">{placeholder}</option>}
    {guides.map(g=><option key={g.version} value={g.version}>{g.version} · {g.name}</option>)}
  </select></label>;
}

export function GuideSelector({token,onExpired,...props}){
  const {guides,error}=useGuides(token,onExpired);
  return <GuideSelection {...props} guides={guides} error={error}/>;
}

export function GuideSelection({guides,error,value,onChange,teaching=false,disabled}){
  const selected=guides.find(g=>g.version===value);
  return <div className="case-detail">
    <Select guides={guides} disabled={disabled} title={teaching?'导入文书的指南':'指南版本'} value={value} onChange={onChange}
      placeholder={teaching?'自动选择 · 回导沿用原指南，新文书使用 '+DEFAULT_GUIDE.version:selected?undefined:'请选择指南版本'}/>
    {teaching && <p className="case-hint">指定版本仅适用于新文书和修改过的回导文件。完整定稿和内置样例保留各自指南。</p>}
    {selected && <GuideRules guide={selected}/>}
    {error && <p role="alert" className="case-error">{error}</p>}
  </div>;
}

function Definition({entry,group,guide,change,remove}){
  const sub=group==='subtypes',relation=group==='relations';
  const fixed=!sub && DEFAULT_GUIDE[group].some(t=>t.code===entry.code);
  const title=entry.code+' · '+entry.name;
  const hasChildren=guide.subtypes.some(t=>t.parent===entry.code);
  const parents=hasChildren?guide.tags:[...guide.tags,...guide.subtypes.filter(t=>t.code!==entry.code && guide.tags.some(p=>p.code===t.parent))];
  return <details className="case-subpanel">
    <summary>{title}{sub?'　上级 '+entry.parent:entry.base?'　沿用 '+entry.base:''}</summary>
    <div className="case-people">
      <label>名称<input value={entry.name} maxLength={100} onChange={e=>change({name:e.target.value})}/></label>
      {sub && <label>上级标签<select value={entry.parent} disabled={DEFAULT_GUIDE.subtypes.some(t=>t.code===entry.code)} onChange={e=>change({parent:e.target.value})}>
        {parents.map(t=><option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}</select></label>}
      {relation && !fixed && <label>基础关系<select value={entry.base} onChange={e=>change({base:e.target.value})}>
        {DEFAULT_GUIDE.relations.map(t=><option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}</select></label>}
    </div>
    <label>定义<textarea rows={2} maxLength={1000} value={entry.description||''} onChange={e=>change({description:e.target.value})}/></label>
    <label>示例<input maxLength={1000} value={entry.example||''} onChange={e=>change({example:e.target.value})}/></label>
    {!fixed && <button type="button" className="case-link" onClick={remove}>从新版本移除 {entry.code}</button>}
  </details>;
}

function blank(guide){return {...guideSnapshot(guide),basedOn:guide.version,version:'',notes:''};}

const ruleGroups={tags:'一级标签',subtypes:'子标签',relations:'关系'};
const ruleFields={name:'名称',parent:'上级标签',base:'基础规则',description:'定义',example:'示例',symbol:'图元'};

export function guideDiff(base,next){
  const previous=guideSnapshot(base),current=guideSnapshot(next);
  const added=[],modified=[],removed=[];
  for(const group of Object.keys(ruleGroups)){
    const before=new Map(previous[group].map(entry=>[entry.code,entry]));
    for(const entry of current[group]){
      const old=before.get(entry.code);
      if(!old)added.push({group,entry});
      else{
        const fields=Object.keys(ruleFields).filter(key=>old[key]!==entry[key]);
        if(fields.length)modified.push({group,entry,old,fields});
        before.delete(entry.code);
      }
    }
    for(const entry of before.values())removed.push({group,entry});
  }
  return {added,modified,removed};
}

function ChangeSummary({base,snapshot,diff}){
  return <div className="case-detail" style={{overflowWrap:'anywhere'}}>
    <h3>变更摘要</h3>
    <p>{base.version} → <strong>{snapshot.version}</strong> · {base.name!==snapshot.name && base.name+' → '}{snapshot.name}</p>
    <p className="case-original">版本说明　{snapshot.notes||'未填写'}</p>
    {Object.entries({added:'新增项',modified:'修改项',removed:'移除项'}).map(([key,title])=>
      <section key={key}>
        <h3>{title}（{diff[key].length}）</h3>
        {!!diff[key].length && <ul>{diff[key].map(({group,entry,old,fields})=>
          <li key={group+entry.code}>{ruleGroups[group]} <strong>{entry.code}</strong> · {entry.name}
            {fields?fields.map(field=><div key={field}>{ruleFields[field]}　{old[field]||'空'} → {entry[field]||'空'}</div>)
              : <div className="case-hint">{[entry.parent?'上级 '+entry.parent:entry.base?'沿用 '+entry.base:'',entry.description,entry.example].filter(Boolean).join(' · ')}</div>}
          </li>)}</ul>}
      </section>)}
  </div>;
}

export function GuideLibrary({token,pilot,onBack,backLabel='返回案件列表',onExpired,initialGuide=DEFAULT_GUIDE,onPublished}){
  const {guides,setGuides,error,setError}=useGuides(token,onExpired);
  // Keep the exact editing baseline. The published v1.2 JSON omits the
  // built-in subtype notes, so replacing it after GET /guides creates false edits.
  const [base,setBase]=useState(initialGuide);
  const [draft,setDraft]=useState(()=>blank(initialGuide));
  const [sources,setSources]=useState([]);
  const [selected,setSelected]=useState([]);
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest('/guide-adoptions',token,'GET',undefined,ctrl.signal).then(result=>setSources(result.sources))
      .catch(e=>{if(!ctrl.signal.aborted)setError(e.message);});
    return ()=>ctrl.abort();
  },[token]);
  const notes=pilot?.calibrations?.filter(n=>n.guideVersion===draft.basedOn)||[];
  const history=sources.filter(s=>s.version===draft.basedOn);
  const [code,setCode]=useState(''),[name,setName]=useState(''),[parent,setParent]=useState('SF');
  const [description,setDescription]=useState(''),[example,setExample]=useState('');
  const [removal,setRemoval]=useState(null),[preview,setPreview]=useState(null);
  const [relation,setRelation]=useState(false);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const parents=[...draft.tags,...draft.subtypes.filter(t=>draft.tags.some(p=>p.code===t.parent))];
  const selectedParent=relation||parents.some(t=>t.code===parent)?parent:'SF';
  const alertRef=useRef(null);
  const adding=Boolean(code||name||description||example);
  const dirty=adding||selected.length>0||JSON.stringify(draft)!==JSON.stringify(blank(base));
  const allowDiscard=useUnsavedChanges(dirty,'新指南尚未发布，确定放弃未保存的修改吗？',busy&&'正在发布新指南，请稍候。');
  useEffect(()=>{
    if(error){
      alertRef.current?.focus({preventScroll:true});
      alertRef.current?.scrollIntoView({block:'nearest'});
    }
  },[error]);
  function edit(patch){
    if(patch.subtypes && !relation && !draft.tags.some(t=>t.code===parent) &&
       !patch.subtypes.some(t=>t.code===parent && draft.tags.some(p=>p.code===t.parent)))setParent('SF');
    setError('');setMessage('');setDraft({...draft,...patch});
  }
  function clearEntry(){
    setCode('');setName('');setDescription('');setExample('');
  }
  function add(){
    const group=relation?'relations':'subtypes';
    setError('');
    const entry={code:code.trim(),name:name.trim(),description:description.trim(),example:example.trim(),
      ...(relation?{base:selectedParent}:{parent:selectedParent})};
    const list=[...draft[group],entry];
    try{
      guideSnapshot({...draft,[group]:list,version:'preview'});
      edit({[group]:list});clearEntry();setMessage('已加入 '+entry.code+' · '+entry.name+'。发布后可用于新任务。');
    }catch(e){setError(e.message);}
  }
  function remove(group,entry){
    if(group==='subtypes' && draft.subtypes.some(t=>t.parent===entry.code)){
      setError('请先调整此标签的下级标签。');return;
    }
    setRemoval({group,entry});
  }
  function confirmRemoval(){
    const {group,entry}=removal;
    edit({[group]:draft[group].filter(t=>t!==entry)});
    setRemoval(null);
  }
  function reviewPublication(){
    if(adding){setError('请先加入正在编辑的扩展项，或清空新增项的内容。');return;}
    setError('');setMessage('');
    try{
      const snapshot=guideSnapshot(draft);
      setPreview({snapshot,diff:guideDiff(base,snapshot)});
    }catch(e){setError(e.message);}
  }
  async function publish(){
    if(!preview||busy)return;
    setError('');setMessage('');setBusy(true);
    try{
      const adoption=selected.length?{caseId:pilot.id,revision:pilot.revision,revisions:selected}:undefined;
      const {guide}=await caseRequest('/guides',token,'POST',{...preview.snapshot,basedOn:draft.basedOn,adoption});
      setGuides([guides[0],guide,...guides.slice(1)]);
      setBase(guide);setDraft(blank(guide));setMessage('已发布 '+guide.version+'，可在创建案件或批量分派时选用。');
      onPublished?.(guide,selected);setSelected([]);
    }catch(e){if(e.status===401)onExpired();else setError(e.message);}finally{setBusy(false);setPreview(null);}
  }
  return <section className="panel case-box">
    <div className="case-bar"><h1>案件标注指南</h1><button className="button" disabled={busy} onClick={onBack}>{backLabel}</button></div>
    <p>已发布版本只读。选择基础版本后修改副本，发布新版本供后续任务使用。已有案件及教学标准保留创建时的快照。</p>
    <fieldset className="teaching-editor" disabled={busy}>
      <div className="case-people">
        <Select guides={guides} title="基础版本" value={draft.basedOn} onChange={v=>{
          if(!allowDiscard())return;
          clearEntry();setSelected([]);
          const next=v===initialGuide.version?initialGuide:guides.find(g=>g.version===v);
          setBase(next);edit(blank(next));setParent(relation?'S':'SF');
        }}/>
        <label>新版本号<input aria-label="新版本号" placeholder="例如 v1.3" maxLength={60} value={draft.version} onChange={e=>edit({version:e.target.value})}/></label>
      </div>
      <GuideRules guide={base}/>
      {!!history.length && <details className="case-subpanel"><summary>{base.version} 采纳的校准意见（{history.length}）</summary>
        {history.map(s=><div key={s.caseId+'-'+s.revision}>
          <small>{s.title} · {STAGES[s.stage]} · 第 {s.round} 轮</small><p className="case-original">{s.reason}</p>
        </div>)}
      </details>}
      {!!notes.length && <fieldset className="case-subpanel">
        <legend>采纳校准意见（{selected.length}/{notes.length}）</legend>
        {notes.map(note=>{
          const adopted=pilot.adoptedGuides?.filter(link=>link.revision===note.revision).map(link=>link.version);
          return <label key={note.revision} className="teaching-confirm">
            <input type="checkbox" checked={selected.includes(note.revision)} onChange={e=>setSelected(e.target.checked?
              [...selected,note.revision]:selected.filter(n=>n!==note.revision))}/>
            <span><small>{STAGES[note.stage]} · 第 {note.round} 轮 · {note.authorName}</small>
              <br/><span className="case-original">{note.reason}</span>
              {!!adopted?.length && <small>　已采纳于 {adopted.join('、')}</small>}</span>
          </label>;
        })}
      </fieldset>}
      <label>指南名称<input maxLength={200} value={draft.name} onChange={e=>edit({name:e.target.value})}/></label>
      <label>版本说明<textarea maxLength={10000} rows={2} value={draft.notes} onChange={e=>edit({notes:e.target.value})}/></label>
      <div className="case-subpanel">
        <h3>扩展标签与关系</h3>
        <p>子标签继承一级性质，最多三级。扩展关系沿用基础关系的端点限制和图元，按各自代码评分。</p>
        <div className="case-people">
          <label>类别<select aria-label="扩展类别" value={relation?'relation':'label'} onChange={e=>{
            const r=e.target.value==='relation';setRelation(r);setParent(r?'S':'SF');
          }}><option value="label">子标签</option><option value="relation">关系</option></select></label>
          <label>{relation?'基础关系':'上级标签'}<select aria-label="继承规则" value={selectedParent} onChange={e=>setParent(e.target.value)}>
            {(relation?DEFAULT_GUIDE.relations:parents).map(t=><option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}</select></label>
          <label>新增代码<input maxLength={20} value={code} placeholder={relation?'例如 E':'例如 SF-E'} onChange={e=>{setError('');setCode(e.target.value.toUpperCase());}}/></label>
          <label>新增名称<input value={name} maxLength={100} onChange={e=>{setError('');setName(e.target.value);}}/></label>
        </div>
        <div className="case-columns">
          <label>定义<input placeholder="可选" maxLength={1000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
          <label>示例<input placeholder="可选" maxLength={1000} value={example} onChange={e=>setExample(e.target.value)}/></label>
        </div>
        <div className="case-actions"><button className="button" disabled={!code||!name} onClick={add}>加入新版本</button></div>
      </div>
      {[['tags','一级标签'],['subtypes','二级与三级标签'],['relations','论证关系']].map(([group,title])=>
        <details key={group} className="guide-group"><summary>{title} · {draft[group].length} 项，<span>展开编辑</span><span>收起编辑</span></summary>
          {draft[group].map(entry=><Definition key={entry.code} entry={entry} guide={draft} group={group}
            change={patch=>edit({[group]:draft[group].map(t=>t===entry?{...entry,...patch}:t)})}
            remove={()=>remove(group,entry)}/>)}
        </details>)}
      {error && <p className="case-error" ref={alertRef} tabIndex={-1} role="alert">{error}</p>}
      {message && <p className="case-success" role="status">{message}</p>}
      <div className="case-actions"><button type="button" className="button primary" disabled={busy||!draft.version} onClick={reviewPublication}>发布新版本</button></div>
    </fieldset>
    {removal && <Dialog title="确认移除规则项" onClose={()=>setRemoval(null)}>
      <p>从新版本移除 {removal.entry.code} · {removal.entry.name}？已发布版本及已有案件不受影响。</p>
      <div className="dialog-actions">
        <button type="button" className="button" onClick={()=>setRemoval(null)}>取消</button>
        <button type="button" className="button primary" onClick={confirmRemoval}>确认移除</button>
      </div>
    </Dialog>}
    {preview && <Dialog title="确认发布新版本指南" busy={busy} onClose={()=>setPreview(null)}>
      <ChangeSummary base={base} {...preview}/>
      {!!selected.length && <p>采纳 {selected.length} 条校准意见。</p>}
      <div className="dialog-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>setPreview(null)}>取消</button>
        <button type="button" className="button primary" disabled={busy} onClick={publish}>{busy?'发布中…':'确认发布'}</button>
      </div>
    </Dialog>}
  </section>;
}

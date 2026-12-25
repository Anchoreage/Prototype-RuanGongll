import React,{useEffect,useRef,useState} from 'react';
import {releaseLabel} from './PublicationControls';
import {caseRequest} from './CaseApi';
import {Completion,Drawer,Pages,Status} from './TeachingUI';
import TeachingFeedback from './TeachingFeedback';
import {containsTerm,pageOf,progressGroups,progressNames,progressRows,progressTotals} from './teachingProgress';

export function SelectMany({title,items,selected,setSelected,label,placeholder}) {
  const [term,setTerm]=useState('');
  const searchable=items.length>10;
  const filtered=searchable?items.filter(x=>containsTerm(term,label(x))):items;
  const visible=new Set(filtered.map(x=>x.id));
  const every=filtered.length>0 && filtered.every(x=>selected.includes(x.id));
  const toggleAll=()=>setSelected(every ? selected.filter(id=>!visible.has(id)) : [...new Set([...selected,...visible])]);
  return <fieldset className="teaching-picks"><legend>{title}（已选 {selected.length}）</legend>
    {placeholder||items.length ? <>
      <div className="teach-pick-bar">
        {searchable && <input type="search" aria-label={'搜索'+title} placeholder={'搜索'+title} value={term} onChange={e=>setTerm(e.target.value)}/>}
        <button type="button" className="button" disabled={!visible.size} onClick={toggleAll}>{every?'取消全选':'全选'}{searchable && term?'当前结果':title}</button>
      </div>
      <div className="teach-pick-list">{filtered.map(x=><label className="teaching-confirm" key={x.id}><input type="checkbox" checked={selected.includes(x.id)}
        onChange={e=>setSelected(e.target.checked?[...selected,x.id]:selected.filter(id=>id!==x.id))}/>{label(x)}</label>)}
        {placeholder || (!visible.size && <p className="case-hint">没有匹配项。</p>)}
      </div>
    </> : <p className="case-hint">暂无条目。</p>}
  </fieldset>;
}

const views={standardId:'按作业汇总',userId:'按学生汇总',details:'分派明细'};
const studentName=a=>(a.student?.displayName || a.student?.username || a.userId)+(a.student?.disabled?' · 已停用':a.student?.isTeacher?' · 已转教师':'');
const standardName=a=>a.standard?[a.standard.title,'版本 '+a.standard.version,releaseLabel(a.standard),new Date(a.standard.publishedAt).toLocaleString('zh-CN')].join(' · '):a.standardId;
const recorded=a=>new Date(a.latest).toLocaleString('zh-CN',{hour12:false});

function ProgressSummary({rows}) {
  const totals=progressTotals(rows);
  return <div className="teach-summary" aria-label="定向分派概览">
    <div><span>作业完成率</span><Completion totals={totals}/><small>{totals.submitted} / {totals.total} 项已提交</small></div>
    <div><span>已分派学生</span><strong>{totals.students}</strong><small>{totals.standards} 个作业版本</small></div>
    <div><span>待领取</span><strong>{totals.assigned}</strong><small>项定向分派</small></div>
    <div><span>作答中</span><strong>{totals.draft}</strong><small>项已领取作业</small></div>
  </div>;
}

const accuracy={boundary:'边界',label:'要素',relation:'关系'};
const errorLabels={boundary:'边界差异',label:'标签差异',missing:'漏标',extra:'多标'};
const percent=value=>value==null?'—':Number((value*100).toFixed(1))+'%';

function Score({score}) {
  return score && <small className="teach-score">{Object.entries(accuracy).map(([key,name])=>
    <span key={key}>{name} <b>{percent(score[key])}</b></span>)}</small>;
}

function useTeacherReport(standardId,resource,token,onExit) {
  const [result,setResult]=useState({});
  const path='/teaching/standards/'+encodeURIComponent(standardId)+'/'+resource;
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest(path,token,'GET',undefined,ctrl.signal).then(data=>{
      if(!ctrl.signal.aborted)setResult({data});
    }).catch(e=>{
      if(ctrl.signal.aborted)return;
      if(e.status===401)onExit();else setResult({error:e.message});
    });
    return ()=>ctrl.abort();
  },[path,token]);
  return result;
}

function ClassAnalytics({standardId,token,onExit}) {
  const {data,error}=useTeacherReport(standardId,'analytics',token,onExit);
  return <section className="case-subpanel teach-analytics">
    <h3>班级学情与高频错题</h3>
    {error?<p className="case-error" role="alert">{error}</p>:!data?<p role="status">正在读取学情…</p>:
      !data.submittedCount?<p className="case-hint">暂无已提交的答卷。</p>:<>
        <small>共 {data.submittedCount} 份已提交答卷，含定向分派与自行领取。</small>
        {Object.entries(accuracy).map(([key,name])=><div className="teach-completion" key={key}>
          <span>{name}平均准确率</span>
          <progress aria-label={name+'平均准确率'} aria-valuetext={data.averages[key]==null?'无对应标准条目':undefined}
            max="1" value={data.averages[key]??0}/>
          <strong>{percent(data.averages[key])}</strong>
        </div>)}
        {data.topMistakes.length?<ol>{data.topMistakes.map(m=><li key={m.key}>
          <div><b>{m.sampleError==='extra'?(m.kind==='element'?'多标要素':'多标关系'):m.key} · {m.label||m.expression}</b>
            <small title={m.excerpt}>{m.excerpt}</small></div>
          <div><strong>{percent(m.wrongCount/m.totalSubmitted)}</strong>
            <small>{m.wrongCount} 人{m.sampleError!=='extra' && <> · {m.wrongCount>1?'如':''}{errorLabels[m.sampleError]}</>}</small></div>
        </li>)}</ol>:<p className="case-hint">所有答卷均与标准一致。</p>}
      </>}
  </section>;
}

function AnswerDrawer({row,token,onExit,onClose}) {
  const {data,error}=useTeacherReport(row.standardId,'attempts/'+encodeURIComponent(row.userId),token,onExit);
  const {standard,attempt,standardAnswer}=data||{};
  return <Drawer title={'查看答卷 · '+studentName(row)} onClose={onClose}>
    <div className="case-detail teach-answer-review">
      {error?<p className="case-error" role="alert">{error}</p>:!data?<p role="status">正在读取答卷…</p>:<>
        <h3>{standard.title} · 版本 {standard.version}</h3>
        <TeachingFeedback subjectLabel="学生提交" guide={standard.guide} feedback={attempt.feedback}
          text={standard.text} answerText={attempt.text??standard.text} expectedGraph={standardAnswer} actualGraph={attempt}/>
      </>}
    </div>
  </Drawer>;
}

function ProgressDrawer({group,field,token,onExit,onReview,onClose}) {
  const [page,setPage]=useState(1);
  const byVersion=field==='standardId',first=group.items[0];
  const info=pageOf(group.items,page);
  return <Drawer title={byVersion?'作业提交详情':'学生进度详情'} onClose={onClose}>
    <div>
      <h3>{byVersion?standardName(first):studentName(first)}</h3>
      {!byVersion && <small>账号　{first.student?.username}</small>}
    </div>
    <div className="teach-progress-line"><Completion totals={group.totals}/>
      <p>已提交 {group.totals.submitted} / {group.totals.total} 项</p></div>
    {byVersion && <ClassAnalytics standardId={first.standardId} token={token} onExit={onExit}/>}
    <h3>定向分派明细</h3>
    <ul className="case-list">{info.items.map(a=><li key={a.standardId+a.userId}>
      <div><strong>{byVersion?studentName(a):standardName(a)}</strong>
      <small>分派于 {new Date(a.assignedAt).toLocaleString('zh-CN',{hour12:false})}</small>
      {a.status!=='assigned' && <small>{a.status==='submitted'?'提交于':'更新于'} {recorded(a)}</small>}
      <Score score={a.score}/></div>
      <div className="case-actions"><Status value={a.status}/>
        {a.status==='submitted' && <button className="teach-link" onClick={()=>onReview(a)}>查看答卷</button>}
      </div>
    </li>)}</ul>
    <Pages name="进度详情" info={info} onPage={setPage}/>
  </Drawer>;
}

function ProgressList({rows,actorId,token,onExit}) {
  const preference='teaching-progress-view:'+actorId;
  const [view,setView]=useState(()=>{
    try{
      const saved=localStorage.getItem(preference);
      if(Object.hasOwn(views,saved))return saved;
    }catch{/* Preferences may be blocked. */}
    return 'standardId';
  });
  const [page,setPage]=useState(1),[opened,setOpened]=useState(null);
  const [review,setReview]=useState(null);
  const [term,setTerm]=useState(''),[status,setStatus]=useState('');
  const detail=view==='details',byVersion=view==='standardId';
  const matched=rows.filter(a=>(!status || status===a.status) &&
    containsTerm(term,a.standard?.title,a.student?.displayName,a.student?.username));
  const ids=new Set(matched.map(a=>a[view]));
  // Status filters select groups. Keep every assignment in the denominator.
  const info=pageOf(detail?matched:progressGroups(rows,view).filter(group=>ids.has(group.id)),page);
  const drawer=opened && progressGroups(rows,opened.field).find(g=>g.id===opened.id);
  const change=(set,value)=>{set(value);setPage(1);};
  function chooseView(key){
    change(setView,key);
    try{localStorage.setItem(preference,key);}catch{/* Keep the in-memory choice. */}
  }
  return <section className="panel case-box teach-progress">
    <h2>学生作业进度</h2>
    <div className="teach-controls">
      <div className="teach-switch">{Object.entries(views).map(([key,name])=>
        <button type="button" key={key} aria-pressed={view===key} onClick={()=>chooseView(key)}>{name}</button>)}</div>
      <div className="case-actions">
        <input type="search" aria-label="筛选姓名或题目" placeholder="筛选姓名或题目" value={term} onChange={e=>change(setTerm,e.target.value)}/>
        <select aria-label="作业状态" value={status} onChange={e=>change(setStatus,e.target.value)}>
          <option value="">全部状态</option>
          {['assigned','draft','submitted'].map(k=><option value={k} key={k}>{progressNames[k]}</option>)}
        </select>
        {(status || term) && <button className="button" onClick={()=>{setTerm('');change(setStatus,'');}}>清空筛选</button>}
      </div>
    </div>
    {!detail && (status || term) && <p className="case-hint">列出包含匹配记录的分组。完成率按该组全部定向分派计算。</p>}
    {info.total ? <div className="teaching-table"><table aria-label={views[view]}>
      <thead><tr>{(detail ? ['学生','教学任务','进度','最近记录','操作'] :
        [byVersion?'教学任务':'学生','已提交 / 分派','作答中','待领取','完成率','操作']).map(t=><th scope="col" key={t}>{t}</th>)}</tr></thead>
      <tbody>{detail ? info.items.map(a=><tr key={a.standardId+a.userId}>
        <td data-label="学生"><b>{studentName(a)}</b>{a.student?.username!==studentName(a) && <small>　{a.student?.username}</small>}</td>
        <td data-label="教学任务">{standardName(a)}</td>
        <td data-label="进度"><Status value={a.status}/><Score score={a.score}/></td>
        <td data-label="最近记录">{recorded(a)}</td>
        <td><button className="teach-link" onClick={()=>setOpened({field:'userId',id:a.userId})}>学生详情</button>
          {a.status==='submitted' && <button className="teach-link" onClick={()=>setReview(a)}>查看答卷</button>}</td>
      </tr>) : info.items.map(({id,items,totals})=><tr key={id}>
        <td data-label={byVersion?'教学任务':'学生'}><b>{byVersion?standardName(items[0]):studentName(items[0])}</b>
          {!byVersion && items[0].student?.username!==studentName(items[0]) && <small>　{items[0].student?.username}</small>}</td>
        <td data-label="已提交 / 分派">{totals.submitted} / {totals.total}</td>
        <td data-label="作答中">{totals.draft}</td><td data-label="待领取">{totals.assigned}</td>
        <td data-label="完成率"><Completion totals={totals}/></td>
        <td><button className="teach-link" onClick={()=>setOpened({field:view,id})}>查看明细</button></td>
      </tr>)}</tbody>
    </table></div> : <p className="teach-empty">暂无符合条件的分派记录。</p>}
    <Pages name="学生作业进度" info={info} onPage={setPage}/>
    {drawer && <ProgressDrawer group={drawer} field={opened.field} token={token} onExit={onExit}
      onReview={setReview} onClose={()=>setOpened(null)}/>}
    {review && <AnswerDrawer row={review} token={token} onExit={onExit} onClose={()=>setReview(null)}/>}
  </section>;
}

export default function TeacherAssignments({actorId,token,onExit,initialStandardId,progressId}) {
  const [data,setData]=useState(null),[userIds,setUserIds]=useState([]);
  const [standardIds,setStandardIds]=useState(()=>initialStandardId?[initialStandardId]:[]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [picking,setPicking]=useState(initialStandardId?true:null);
  const pickerTitle=useRef(null);
  const ready=!!data;
  useEffect(()=>{
    if(initialStandardId && ready){
      pickerTitle.current.focus({preventScroll:true});
      pickerTitle.current.scrollIntoView({block:'start'});
    }
  },[initialStandardId,ready]);
  const lock=useRef(false);
  const path='/teaching/progress';
  function report(e){if(e.status===401)onExit();else setError(e.message);}
  async function load(signal){
    const next=await caseRequest(path,token,'GET',undefined,signal);
    if(signal?.aborted)return;
    const active=new Set(next.students.map(s=>s.id));
    const available=new Set(next.standards.map(s=>s.id));
    if(initialStandardId && !available.has(initialStandardId))setError('找不到可分派的标准版本。请返回教学管理重新选择。');
    setStandardIds(previous=>previous.filter(id=>available.has(id)));
    setUserIds(previous=>previous.filter(id=>active.has(id)));
    setData(next);
  }
  useEffect(()=>{
    const ctrl=new AbortController();
    load(ctrl.signal).catch(e=>{if(!ctrl.signal.aborted)report(e);});
    return ()=>ctrl.abort();
  },[token]);
  async function run(assign) {
    if(lock.current)return;
    lock.current=true;setBusy(true);setMessage('');setError('');
    try{
      if(assign) {
        const r=await caseRequest('/teaching/assign',token,'POST',{standardIds,userIds});
        setMessage('新增 '+r.created+' 项分派，已有 '+r.existing+' 项。');
        setPicking(false);setStandardIds([]);setUserIds([]);
      }
      await load();
    }catch(e){report(e);}
    finally{lock.current=false;setBusy(false);}
  }
  const standards=new Map(data?.standards.map(s=>[s.id,s]));
  const selectedVersion=standardIds.length===1 && standards.get(standardIds[0]);
  const excluded=ids=>new Set(ids.flatMap(id=>standards.get(id)?.excludedUserIds || []));
  const ineligible=excluded(standardIds);
  // Keep historical assignments visible even after a student becomes a teacher.
  const students=data?.students||[];
  const eligibleStudents=students.filter(u=>!ineligible.has(u.id));
  function chooseVersions(ids){
    const blocked=excluded(ids);
    setStandardIds(ids);setUserIds(previous=>previous.filter(id=>!blocked.has(id)));
  }
  const focus=standards.get(progressId);
  const rows=data?progressRows(data).filter(row=>!progressId||row.standardId===progressId):[];
  const selfClaims=[...standards.values()].reduce((n,s)=>n+(!progressId||s.id===progressId?s.selfClaims:0),0);
  const showPicker=picking??(!rows.length&&!progressId);
  return <div className="case-detail">
    {error && <p className="case-error" role="alert">{error}</p>}
    {message && <p className="case-success" role="status">{message}</p>}
    <section className="panel case-box">
      <div className="case-bar"><h2>班级作业</h2>
        <div className="case-actions">
          <button className="button" disabled={busy} onClick={()=>run(false)}>刷新分派与进度</button>
          {data && <button className="button primary" aria-expanded={showPicker} disabled={busy}
            onClick={()=>setPicking(!showPicker)}>{showPicker?'收起分派':'批量分派'}</button>}
        </div>
      </div>
      {!data && !error && <p role="status">正在读取分派进度…</p>}
      {data && progressId && (focus?<p>{focus.title} · 版本 {focus.version} · {releaseLabel(focus)}</p>:<p role="alert">找不到该版本的分派记录。</p>)}
      {data && <><ProgressSummary rows={rows}/>
        <p className="case-hint">完成率仅统计定向分派。另有 {selfClaims} 人次自行领取。</p></>}
      {data && showPicker && <fieldset disabled={busy} className="teaching-editor">
        <h3 ref={pickerTitle} tabIndex={-1}>批量分派</h3>
        {selectedVersion && <p className="case-hint">已选《{selectedVersion.title}》版本 {selectedVersion.version}</p>}
        {!data.standards.length && <p>请先在“备课中”中核校并发布作业。</p>}
        <div className="case-columns"><SelectMany title="标准版本" items={data.standards} selected={standardIds} setSelected={chooseVersions} label={s=>s.title+' · 版本 '+s.version+' · '+releaseLabel(s)+' · '+new Date(s.publishedAt).toLocaleString('zh-CN')}/>
          <SelectMany key={eligibleStudents.length} title="学生" items={eligibleStudents} selected={userIds} setSelected={setUserIds} label={u=>u.displayName+'（'+u.username+'）'}/></div>
        {eligibleStudents.length<students.length && <p className="case-hint">已参与所选源案的账号无法独立作答，已从可选学生中移除。</p>}
        <div className="case-actions"><button className="button primary" disabled={!standardIds.length || !userIds.length} onClick={()=>run(true)}>确认批量分派</button>
          <span className="case-hint">{standardIds.length} 个标准版本 × {userIds.length} 名学生</span></div>
      </fieldset>}
    </section>
    {focus && !rows.length && <ClassAnalytics key={focus.id} standardId={focus.id} token={token} onExit={onExit}/>}
    {data && <ProgressList key={actorId} actorId={actorId} rows={rows} token={token} onExit={onExit}/>}
  </div>;
}

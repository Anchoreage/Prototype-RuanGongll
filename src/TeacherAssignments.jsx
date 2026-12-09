import React,{useEffect,useRef,useState} from 'react';
import {caseRequest} from './CaseApi';

export function SelectMany({title,items,selected,setSelected,label}) {
  const every=items.length>0 && items.every(x=>selected.includes(x.id));
  return <fieldset className="teaching-picks"><legend>{title}（已选 {selected.length}）</legend>
    {items.length ? <><button type="button" className="case-link" onClick={()=>setSelected(every?[]:items.map(x=>x.id))}>{every?'取消全选':'全选'}{title}</button>
      <div>{items.map(x=><label className="teaching-confirm" key={x.id}><input type="checkbox" checked={selected.includes(x.id)}
        onChange={e=>setSelected(e.target.checked?[...selected,x.id]:selected.filter(id=>id!==x.id))}/>{label(x)}</label>)}</div></> : <p className="case-hint">暂无条目。</p>}
  </fieldset>;
}
const statuses={assigned:'待领取',draft:'作答中',submitted:'已提交'};

export default function TeacherAssignments({token,onExit}) {
  const [data,setData]=useState(null),[standardIds,setStandardIds]=useState([]),[userIds,setUserIds]=useState([]);
  const [filter,setFilter]=useState(''),[status,setStatus]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const lock=useRef(false);
  const path='/teaching/progress';
  function report(e){if(e.status===401)onExit();else setError(e.message);}
  async function load(signal){
    const next=await caseRequest(path,token,'GET',undefined,signal);
    if(!signal?.aborted)setData(next);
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
      }
      await load();
    }catch(e){report(e);}
    finally{lock.current=false;setBusy(false);}
  }
  const standards=new Map(data?.standards.map(s=>[s.id,s]));
  const students=new Map(data?.students.map(s=>[s.id,s]));
  const excluded=ids=>new Set(ids.flatMap(id=>standards.get(id)?.excludedUserIds || []));
  const ineligible=excluded(standardIds);
  const eligibleStudents=(data?.students||[]).filter(u=>!ineligible.has(u.id));
  function chooseVersions(ids){
    const blocked=excluded(ids);
    setStandardIds(ids);setUserIds(previous=>previous.filter(id=>!blocked.has(id)));
  }
  const rows=(data?.assignments || []).filter(a=>(!status||a.status===status) && [standards.get(a.standardId)?.title,students.get(a.userId)?.displayName,students.get(a.userId)?.username].some(x=>x?.includes(filter)));
  return <div className="case-detail">
    {error && <p className="case-error" role="alert">{error}</p>}
    {message && <p className="case-success" role="status">{message}</p>}
    <section className="panel case-box"><div className="case-bar"><h2>批量分派</h2><button className="button" disabled={busy} onClick={()=>run(false)}>刷新分派与进度</button></div>
      {data && <fieldset disabled={busy} className="teaching-editor">
        <div className="case-columns"><SelectMany title="标准版本" items={data.standards} selected={standardIds} setSelected={chooseVersions} label={s=>s.title+' · 版本 '+s.version}/>
          <SelectMany title="学生" items={eligibleStudents} selected={userIds} setSelected={setUserIds} label={u=>u.displayName+'（'+u.username+'）'}/></div>
        {eligibleStudents.length<data.students.length && <p className="case-hint">已参与所选源案的账号无法独立作答，已从可选学生中移除。</p>}
        <div className="case-actions"><button className="button primary" disabled={!standardIds.length || !userIds.length} onClick={()=>run(true)}>确认批量分派</button>
          <span className="case-hint">{standardIds.length} 个标准版本 × {userIds.length} 名学生</span></div>
      </fieldset>}
    </section>
    {data && <section className="panel case-box"><h2>学生作业进度</h2>
      <div className="case-columns"><label>筛选姓名或题目<input aria-label="筛选姓名或题目" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
        <label>作业状态<select aria-label="作业状态" value={status} onChange={e=>setStatus(e.target.value)}><option value="">全部状态</option>{Object.entries(statuses).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label></div>
      {rows.length?<div className="teaching-table"><table><thead><tr><th scope="col">学生</th><th scope="col">教学任务</th><th scope="col">进度</th><th scope="col">最近记录</th></tr></thead><tbody>{rows.map(a=><tr key={a.standardId+a.userId}>
        <td>{students.get(a.userId)?.displayName || a.userId}<small>　{students.get(a.userId)?.username}</small></td>
        <td>{standards.get(a.standardId)?.title || a.standardId} · 版本 {standards.get(a.standardId)?.version}</td><td>{statuses[a.status]}</td>
        <td>{new Date(a.submittedAt || a.updatedAt || a.assignedAt).toLocaleString('zh-CN')}</td></tr>)}</tbody></table></div>:<p>暂无符合条件的分派记录。</p>}
    </section>}
  </div>;
}

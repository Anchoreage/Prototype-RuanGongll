import React,{useState} from 'react';
import {caseForAttempt,FLOW_STAGES} from './data';
import {Drawer,Pages} from './SharedUI';
import {pageOf} from './teachingProgress';
import {practiceStore} from './practiceStore';
import './practiceRecords.css';

export function PracticeTime({value,compact=false}){
  const date=new Date(value);
  const full=date.toLocaleString('zh-CN',{hour12:false});
  return <time dateTime={date.toISOString()} title={full}>
    {compact && date.toDateString()===new Date().toDateString()?date.toLocaleTimeString('zh-CN',{hour12:false}):full}
  </time>;
}

function loadRecords(ownerId){
  try{
    const store=practiceStore(localStorage,ownerId);
    return {records:store.list(),legacy:store.hasLegacy()};
  }catch{return {records:null};}
}

export default function PracticeRecords({ownerId,currentId,onClose,onOpen,onNew,error}){
  const [{records,legacy}]=useState(()=>loadRecords(ownerId));
  const [filter,setFilter]=useState('all');
  const [page,setPage]=useState(1);
  const rows=(records||[]).filter(({attempt})=>filter==='all'||!!attempt.submitted===(filter==='submitted'));
  const info=pageOf(rows,page,6);
  return <Drawer title="练习记录" onClose={onClose}>
    <p>这里只显示当前账号在此浏览器保存的练习。记录不会跨设备同步，清理浏览器数据前请导出标注。</p>
    <p>续做时可回到上次的页签和选中项。刷新页面、切换练习或退出登录后，撤销和重做历史会清空。</p>
    {legacy && <p className="muted">旧版练习没有账号归属，仍保留在浏览器中，此处不显示。</p>}
    <div className="practice-record-actions">
      <div className="teach-switch" role="group" aria-label="按练习状态筛选">
        {[['all','全部'],['draft','草稿'],['submitted','已提交']].map(([key,name])=>
          <button key={key} aria-pressed={filter===key} onClick={()=>{setFilter(key);setPage(1);}}>{name}</button>)}
      </div>
      <button className="button primary" onClick={onNew}>新建练习</button>
    </div>
    {(error || !records) && <p className="error" role="alert">{error||'无法读取本机练习记录。'}</p>}
    {records && !info.total && <p>暂无符合条件的记录。</p>}
    <ul className="practice-records">{info.items.map(({id,name,attempt,updatedAt})=>{
      const {submitted,stage,guide,props,rels}=attempt;
      const phase=FLOW_STAGES.find(s=>s.code===stage).name;
      return <li key={id} aria-current={id===currentId?'true':undefined}>
        <div><strong>{name||caseForAttempt(attempt).title}</strong>
          {name && <p>{caseForAttempt(attempt).title}</p>}
          <p>{id===currentId && <b>当前 · </b>}{submitted?'已提交':'草稿 · '+phase} · 指南 {guide.version}</p>
          <p>{props.length} 个要素 · {rels.length} 条关系</p>
          <PracticeTime value={updatedAt}/>
        </div>
        <div className="record-options">
          <button className="button" onClick={()=>onOpen(id)}>{submitted?'查看反馈':'继续练习'}</button>
          {!!props.length&&<button className="plain-action" onClick={()=>onOpen(id,true)}>另存副本</button>}
        </div>
      </li>;
    })}</ul>
    <Pages name="练习记录" info={info} onPage={setPage}/>
  </Drawer>;
}

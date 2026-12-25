import {reviewSessionKey} from './reviewFocus';
import {useEditHistory} from './EditHistory';
import {useAnnotationKeys} from './useAnnotationKeys';
import React,{useMemo,useState} from 'react';
import {VersionEditor,VersionView,versionFromSpans} from './VersionEditor';
import {DraftActions,useCaseChanges} from './CaseControls';
import Dialog from './Dialog';
import {labelChildren} from './labelGuidance';
import {authorName as authorAt} from './CaseTeam';
import {ReviewNavigation,useReviewNavigation} from './CaseComparison';
import {ReviewOriginal} from './ReviewEvidence';
import ReviewRecheck from './ReviewRecheck';
import {CorrectionFeedback,useReturnLocations} from './CorrectionFeedback';
import {spanKey} from './reviewComparison';
import './adjudicate.css';

const isReviewer=(item,user)=>item.reviewerId===user.id || item.reviewerIds?.includes(user.id);
function authorName(item,id) {
  return authorAt(item.annotatorIds.indexOf(id));
}

function Comparison({item,versions,history=false,selection}) {
  const authors=useMemo(()=>item.annotatorIds.filter(id=>versions[id]),[item.annotatorIds,versions]);
  // The same span may have a different node ID in each submitted version.
  // Compare by original offsets, preserving the displayed p-number even when filtered.
  const rows=useMemo(()=>{
    const byAuthor=authors.map(id=>new Map(versions[id].props.map(p=>[spanKey(p),p.label])));
    return item.unified.map((span,i)=>{
      const key=spanKey(span),labels=byAuthor.map(bySpan=>bySpan.get(key));
      return {...span,key,number:i+1,labels,kind:new Set(labels).size>1?'label':'same',ranges:[key]};
    });
  },[authors,item.unified,versions]);
  const nav=useReviewNavigation(rows,selection);
  if (!authors.length) return null;
  return <div className="rv-review">
    {authors.length>1 && <div className="rv-line">
      <strong>共 {rows.length} 个要素，{nav.changes.length} 处标签不同</strong>
      <ReviewNavigation nav={nav} history={history}/>
    </div>}
    <div className="rv-table rv-element-table" ref={nav.table}>
      <table aria-label={history?'历史要素标签对照':'要素标签对照'}>
        <thead><tr><th scope="col">编号</th><th scope="col">统一片段</th>
          {authors.map(id=><th scope="col" key={id}>{authorName(item,id)}<br/><small>版本 {versions[id].version}</small></th>)}
        </tr></thead>
        <tbody>{nav.shown.map(row=><tr key={row.start} aria-current={nav.active===row?'true':undefined} onClick={()=>nav.select(row.key)}>
          <th scope="row"><button type="button" aria-label={'定位要素 p'+row.number}>
            <b>p{row.number}</b> {row.kind==='label' && <span className="rv-kind">有差异</span>}</button></th>
          <td>{item.text.slice(row.start,row.end)}</td>
          {authors.map((id,i)=><td key={id}>{row.kind==='label'?<mark>{row.labels[i]}</mark>:row.labels[i]}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {nav.active && <ReviewOriginal text={item.text} spans={item.unified} ranges={nav.active.ranges}/>}
  </div>;
}

export function ElementHistory({item,user}) {
  const reviewer=isReviewer(item,user);
  const entries=(item.elementHistory||[]).filter(h=>reviewer || h.elements?.[user.id]);
  if (!entries.length) return null;
  return <details className="panel case-box">
    <summary>要素退回记录（{entries.length}）</summary>
    {entries.map(h=><details className="case-subpanel" key={h.round}>
      <summary>第 {h.round} 轮 · {h.reviewerName} · {new Date(h.at).toLocaleString('zh-CN')}</summary>
      <p>{reviewer ? '退回给'+h.targets.map(id=>authorAt((h.annotatorIds??Object.keys(h.elements)).indexOf(id))).join('、') : '退回意见'}　{h.reason}</p>
      {reviewer ? <Comparison item={{...item,annotatorIds:h.annotatorIds??Object.keys(h.elements)}} versions={h.elements} history/> :
        <VersionView version={h.elements[user.id]} text={item.text} guide={item.guide}/>}
    </details>)}
  </details>;
}

function ElementEditor({item,previous,busy,act,draftRef,user}) {
  const [focusRequest,setFocusRequest]=useState(null);
  const history=useEditHistory(()=>versionFromSpans(item.unified,previous),busy,()=>setError(''));
  useCaseChanges(history.dirty);
  const {value:version,change:setVersion}=history;
  React.useImperativeHandle(draftRef,()=>version,[version]);
  const [error,setError]=useState('');
  const [confirming,setConfirming]=useState(false);
  const labeled=version.props.filter(p=>p.label);
  function save(submit) {
    if (submit && labeled.length<version.props.length) {
      setError('请先为 p'+(version.props.findIndex(p=>!p.label)+1)+' 等未标注片段选择标签。');
      return;
    }
    setError('');
    if(submit)setConfirming(true);
    else act('elements',{props:labeled,submit:false},history);
  }
  useAnnotationKeys({onSave:()=>{if(!busy)save(false);}});
  return <section className="panel case-box annotation-session">
    <h2>要素标注 · 第 {item.elementRound||1} 轮</h2>
    <CorrectionFeedback item={item} version={version} kind="elements" userId={user.id} reason={previous?.feedback} onLocate={setFocusRequest}/>
    <VersionEditor item={item} focusRequest={focusRequest} version={version} setVersion={setVersion} elementsOnly busy={busy}/>
    {error && <p className="case-error" role="alert">{error}</p>}
    <DraftActions history={history} busy={busy} saveLabel="保存要素草稿" submitLabel="提交要素标注"
      save={()=>save(false)} submit={()=>save(true)}/>
    {confirming && <Dialog title="确认提交要素标注" busy={busy} onClose={()=>setConfirming(false)}>
      <p>已标注 <strong>{labeled.length}/{version.props.length}</strong> 个要素</p>
      {['GM','SM'].map(code=>{
        const count=labeled.filter(p=>p.label===code).length;
        if(!count)return null;
        const children=labelChildren(code,item.guide);
        return children.length?<p key={code} className="case-hint">
          {count} 个要素使用了 {code}。可按指南细分为 {children.map(t=>t.code).join('、')}，也可保留当前标签直接提交。
        </p>:null;
      })}
      <div className="dialog-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>setConfirming(false)}>取消</button>
        <button type="button" className="button primary" disabled={busy} onClick={()=>{
          setConfirming(false);
          act('elements',{props:labeled,submit:true},history);
        }}>确认提交</button>
      </div>
    </Dialog>}
  </section>;
}

function ElementReview({item,busy,act,draftRef}) {
  const [targets,setTargets]=useState([]);
  const [reason,setReason]=useState('');
  const refs=useReturnLocations(item,'elements',targets);
  useCaseChanges(!!(reason || targets.length || refs.attached));
  React.useImperativeHandle(draftRef,()=>({targets,reason,locations:refs.locations}),[targets,reason,refs.locations]);
  const submitted=item.annotatorIds.filter(id=>item.elements?.[id]?.submitted);
  const ready=item.stage==='elementReview' && submitted.length===item.annotatorIds.length;
  return <section className="panel case-box rv-panel">
    <h2>要素复核 · 第 {item.elementRound||1} 轮</h2>
    {!ready ? <>
      <p>已提交 {submitted.length} / {item.annotatorIds.length} 份。全部提交后，请刷新案件并复核。</p>
      {submitted.map(id=><details key={id}><summary>{authorName(item,id)} 的提交</summary>
        <VersionView version={item.elements[id]} text={item.text} guide={item.guide}/></details>)}
    </> : <>
      <details><summary>查看完整裁判理由</summary><p className="case-original">{item.text}</p></details>
      <ReviewRecheck item={item} kind="elements" selection={refs.selection}>
        <Comparison item={item} versions={item.elements} selection={refs.selection}/>
      </ReviewRecheck>
      <fieldset className="rv-return" disabled={busy}>
        <legend>需要修正的标注员</legend>
        <p className="case-hint">仅退回勾选的版本，其余提交保持锁定。通过复核时请清空勾选。</p>
        <div className="case-actions">{submitted.map(id=><label key={id} className="teaching-confirm">
          <input type="checkbox" checked={targets.includes(id)}
            onChange={e=>{if(e.target.checked && !targets.length)refs.attach();setTargets(e.target.checked?[...targets,id]:targets.filter(x=>x!==id));}}/>退回{authorName(item,id)}
        </label>)}</div>
        {!!targets.length && refs.chips}
      </fieldset>
      <label>要素复核意见<textarea rows={3} aria-label="要素复核意见" maxLength={5000} value={reason}
        placeholder="退回时请写明要素编号和修正理由，通过时可留空" onChange={e=>setReason(e.target.value)}/></label>
      <div className="case-actions rv-footer">
        <button className="button" disabled={busy||!targets.length||!reason.trim()}
          onClick={()=>act('return-elements',{targets,reason:reason.trim(),locations:refs.locations})}>退回要素并反馈</button>
        <button className="button primary" disabled={busy||!!targets.length}
          onClick={()=>act('approve-elements',{reason:reason.trim()})}>确认要素，进入关系标注</button>
      </div>
    </>}
  </section>;
}

export default function CaseElements({item,user,act,busy,draftRef}) {
  const own=item.elements?.[user.id];
  const annotator=item.annotatorIds.includes(user.id);
  return <>
    {isReviewer(item,user) ? <ElementReview key={reviewSessionKey(item,'elements')} item={item} busy={busy} act={act} draftRef={draftRef}/>
      : annotator && item.stage==='elements' && !own?.submitted ?
        <ElementEditor user={user} key={[item.round,item.elementRound].join('-')} item={item} previous={own} busy={busy} act={act} draftRef={draftRef}/>
      : <section className="panel case-box">
        <h2>{annotator && own?.submitted?'你的要素已提交':'等待要素复核'}</h2>
        <p>完成要素复核后，刷新案件查看下一步。</p>
        {annotator && own?.submitted && <VersionView version={own} text={item.text} guide={item.guide}/>}
      </section>}
    <ElementHistory item={item} user={user}/>
  </>;
}

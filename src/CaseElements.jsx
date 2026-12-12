import React,{useState} from 'react';
import {VersionEditor,VersionView,versionFromSpans} from './CaseAnnotation';

const isReviewer=(item,user)=>item.reviewerId===user.id || item.reviewerIds?.includes(user.id);
function authorName(item,id) {
  const i=item.annotatorIds.indexOf(id);
  if (i<0) return '原标注员';
  return '标注员 '+(i<26?String.fromCharCode(65+i):i+1);
}

function Comparison({item,versions}) {
  const [onlyDifferences,setOnlyDifferences]=useState(false);
  const authors=item.annotatorIds.filter(id=>versions[id]);
  // The same span may have a different node ID in each submitted version.
  // Compare by original offsets, preserving the displayed p-number even when filtered.
  const byAuthor=authors.map(id=>new Map(versions[id].props.map(p=>[p.start+':'+p.end,p.label])));
  const rows=item.unified.map(({start,end},i)=>{
    const labels=byAuthor.map(bySpan=>bySpan.get(start+':'+end));
    return {number:i+1,start,end,labels,different:new Set(labels).size>1};
  });
  const differences=rows.filter(r=>r.different);
  const filtered=onlyDifferences && differences.length>0;
  if (!authors.length) return null;
  return <div className="case-detail">
    {authors.length>1 && <div className="case-bar">
      <strong>共 {rows.length} 个要素，{differences.length} 处标签不同</strong>
      <label className="teaching-confirm">
        <input type="checkbox" checked={filtered} disabled={!differences.length}
          onChange={e=>setOnlyDifferences(e.target.checked)}/>只看差异
      </label>
    </div>}
    <div className="teaching-table">
      <table aria-label="要素标签对照">
        <thead><tr><th scope="col">编号</th><th scope="col">统一片段</th>
          {authors.map(id=><th scope="col" key={id}>{authorName(item,id)}<br/><small>版本 {versions[id].version}</small></th>)}
        </tr></thead>
        <tbody>{(filtered?differences:rows).map(row=><tr key={row.start}>
          <th scope="row">p{row.number} {row.different && <span className="teaching-status">有差异</span>}</th>
          <td>{item.text.slice(row.start,row.end)}</td>
          {authors.map((id,i)=><td key={id}>{row.different?<mark>{row.labels[i]}</mark>:row.labels[i]}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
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
      <p>{reviewer ? '退回给'+h.targets.map(id=>authorName(item,id)).join('、') : '退回意见'}　{h.reason}</p>
      {reviewer ? <Comparison item={item} versions={h.elements}/> :
        <VersionView version={h.elements[user.id]} text={item.text}/>}
    </details>)}
  </details>;
}

function ElementEditor({item,previous,busy,act,draftRef}) {
  const [version,setVersion]=useState(()=>versionFromSpans(item.unified,previous));
  React.useImperativeHandle(draftRef,()=>version,[version]);
  const [error,setError]=useState('');
  const labeled=version.props.filter(p=>p.label);
  function save(submit) {
    if (submit && labeled.length<version.props.length) {
      setError('请先为 p'+(version.props.findIndex(p=>!p.label)+1)+' 等未标注片段选择标签。');
      return;
    }
    setError('');
    act('elements',{props:labeled,submit});
  }
  return <section className="panel case-box">
    <h2>要素标注 · 第 {item.elementRound||1} 轮</h2>
    {previous?.feedback && <p className="case-warning">裁定者反馈　{previous.feedback}</p>}
    <p>已标注 {labeled.length} / {version.props.length}。依据统一边界选择标签，复核通过后再建立关系。</p>
    <VersionEditor item={item} version={version} setVersion={v=>{setVersion(v);setError('');}} elementsOnly/>
    {error && <p className="case-error" role="alert">{error}</p>}
    <div className="case-actions">
      <button className="button" disabled={busy} onClick={()=>save(false)}>保存要素草稿</button>
      <button className="button primary" disabled={busy} onClick={()=>save(true)}>提交要素标注</button>
    </div>
  </section>;
}

function ElementReview({item,busy,act}) {
  const [targets,setTargets]=useState([]);
  const [reason,setReason]=useState('');
  const submitted=item.annotatorIds.filter(id=>item.elements?.[id]?.submitted);
  const ready=item.stage==='elementReview' && submitted.length===item.annotatorIds.length;
  return <section className="panel case-box">
    <h2>要素复核 · 第 {item.elementRound||1} 轮</h2>
    {!ready ? <>
      <p>已提交 {submitted.length} / {item.annotatorIds.length} 份。全部提交后，请刷新案件并复核。</p>
      {submitted.map(id=><details key={id}><summary>{authorName(item,id)}的提交</summary>
        <VersionView version={item.elements[id]} text={item.text}/></details>)}
    </> : <>
      <details><summary>查看完整裁判理由</summary><p className="case-original">{item.text}</p></details>
      <Comparison item={item} versions={item.elements}/>
      <fieldset className="teaching-picks" disabled={busy}>
        <legend>需要修正的标注员</legend>
        <p className="case-hint">仅退回勾选的版本，其余提交保持锁定。通过复核时请清空勾选。</p>
        {submitted.map(id=><label key={id} className="teaching-confirm">
          <input type="checkbox" checked={targets.includes(id)}
            onChange={e=>setTargets(e.target.checked?[...targets,id]:targets.filter(x=>x!==id))}/>退回{authorName(item,id)}
        </label>)}
      </fieldset>
      <label>要素复核意见<textarea rows={3} aria-label="要素复核意见" maxLength={5000} value={reason}
        placeholder="退回时请写明要素编号和修正理由，通过时可留空" onChange={e=>setReason(e.target.value)}/></label>
      <div className="case-actions">
        <button className="button" disabled={busy||!targets.length||!reason.trim()}
          onClick={()=>act('return-elements',{targets,reason:reason.trim()})}>退回要素并反馈</button>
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
    {isReviewer(item,user) ? <ElementReview key={item.elementRound} item={item} busy={busy} act={act}/>
      : annotator && item.stage==='elements' && !own?.submitted ?
        <ElementEditor key={own?.version||0} item={item} previous={own} busy={busy} act={act} draftRef={draftRef}/>
      : <section className="panel case-box">
        <h2>{annotator && own?.submitted?'你的要素已提交':'等待要素复核'}</h2>
        <p>完成要素复核后，刷新案件查看下一步。</p>
        {annotator && own?.submitted && <VersionView version={own} text={item.text}/>}
      </section>}
    <ElementHistory item={item} user={user}/>
  </>;
}

import React from 'react';
import {expressionFormatter} from './annotationRules';
import {downloadJSON} from './downloadJSON.js';
import {STAGES} from './caseQueue';

function DraftEntries({guide,draft,text}) {
  if(!draft?.props && !draft?.spans)return null;
  const spans=[...(draft?.spans || draft?.props || [])].sort((a,b)=>a.start-b.start||a.end-b.end);
  const rels=draft?.rels || [];
  const formula=expressionFormatter(spans,rels,{guide});
  return <>
    <p>{spans.length} 段 · {rels.length} 条关系</p>
    <ol>{spans.map(s=><li key={s.start}><b>{s.label}</b> {text.slice(s.start,s.end)} <small>[{s.start}, {s.end})</small></li>)}</ol>
    {!!rels.length && <ul>{rels.map(r=><li key={r.id}>{formula(r.id)}</li>)}</ul>}
  </>;
}

function DraftPreview({guide,title,draft,text}) {
  return <section className="case-subpanel">
    <h3>{title}{draft?.stage && ' · '+STAGES[draft.stage]+' · 版本 '+draft.revision}</h3>
    <div className="case-version">
      {draft?.sourceLabel && <p>{draft.sourceLabel}</p>}
      <DraftEntries draft={draft} guide={guide} text={text}/>
      {draft?.relabelDraft && <details>
        <summary>{title}的重标稿</summary>
        <DraftEntries draft={draft.relabelDraft} guide={guide} text={text}/>
      </details>}
      {draft?.reason && <p>意见　{draft.reason}</p>}
      {draft?.expertOpinion && <p>专家复核意见　{draft.expertOpinion}</p>}
      {!!draft?.targets?.length && <p>退回对象　{draft.targets.join('、')}</p>}
      {draft?.returnReason && <p>退回意见　{draft.returnReason}</p>}
      {draft?.members && <>
        <p>标注员　{draft.members.annotatorIds.join('、')||'未选择'}</p>
        <p>裁定者　{draft.members.reviewerIds.join('、')||'未分配'}</p>
        {draft.members.reason && <p>人员变更原因　{draft.members.reason}</p>}
      </>}
    </div>
  </section>;
}

// The caller keeps the stale editor mounted and write-locked. Never pair its
// contents with a fresh revision until the user explicitly reloads.
export default function DraftConflict({guide,title,text,local,remote,onReload}) {
  const panel=React.useRef(null);
  React.useLayoutEffect(()=>{
    const el=panel.current;
    el.focus({preventScroll:true});
    const top=el.getBoundingClientRect().top;
    if(top<60 || top>window.innerHeight-100)el.scrollIntoView({block:'start'});
  },[]);
  return <section className="panel case-box draft-conflict" role="alert" tabIndex={-1} ref={panel}>
    <h2>草稿版本冲突</h2>
    <p>{onReload?'其他窗口已更新这份记录，当前内容尚未写入。请先对照两份内容，必要时下载本地副本。载入服务器版本会替换本窗口的编辑。'
      :'当前账号已无法访问此记录。请在离开前下载本地副本。'}</p>
    <div className="case-columns">
      <DraftPreview guide={guide} title="本窗口" draft={local} text={local?.text ?? text}/>
      {onReload && <DraftPreview guide={guide} title="服务器" draft={remote} text={remote?.text ?? text}/>}
    </div>
    <div className="case-actions">
      <button type="button" className="button" onClick={()=>downloadJSON({guide,title,text,...local},'冲突草稿.json')}>下载本地副本</button>
      {onReload && <button type="button" className="button primary" onClick={onReload}>载入服务器版本</button>}
    </div>
  </section>;
}

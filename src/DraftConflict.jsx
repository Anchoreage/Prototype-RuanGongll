import React from 'react';
import {expressionFormatter} from './annotationRules';
import {downloadJSON} from './downloadJSON.js';

function DraftPreview({guide,title,draft,text}) {
  const spans=draft?.spans || draft?.props || [];
  const rels=draft?.rels || [];
  const formula=expressionFormatter(spans,rels,{guide});
  return <section className="case-subpanel">
    <h3>{title} · {spans.length} 段 · {rels.length} 条关系</h3>
    <div className="case-version">
      <ol>{spans.map(s=><li key={s.start}><b>{s.label}</b> {text.slice(s.start,s.end)} <small>[{s.start}, {s.end})</small></li>)}</ol>
      {!!rels.length && <ul>{rels.map(r=><li key={r.id}>{formula(r.id)}</li>)}</ul>}
      {draft?.reason && <p>{draft.reason}</p>}
    </div>
  </section>;
}

// The caller keeps the stale editor mounted and write-locked. Never pair its
// contents with a fresh revision until the user explicitly reloads.
export default function DraftConflict({guide,title,text,local,remote,onReload}) {
  const panel=React.useRef(null);
  React.useEffect(()=>{panel.current?.focus();},[]);
  return <section className="panel case-box" role="alert" tabIndex={-1} ref={panel}>
    <h2>草稿版本冲突</h2>
    <p>其他窗口已更新这份记录，当前内容尚未写入。请先对照两份内容，必要时下载本地副本。载入服务器版本会替换本窗口的编辑。</p>
    <div className="case-columns">
      <DraftPreview guide={guide} title="本窗口" draft={local} text={local?.text ?? text}/>
      <DraftPreview guide={guide} title="服务器" draft={remote} text={remote?.text ?? text}/>
    </div>
    <div className="case-actions">
      <button type="button" className="button" onClick={()=>downloadJSON({guide,title,text,...local},'冲突草稿.json')}>下载本地副本</button>
      <button type="button" className="button primary" onClick={onReload}>载入服务器版本</button>
    </div>
  </section>;
}

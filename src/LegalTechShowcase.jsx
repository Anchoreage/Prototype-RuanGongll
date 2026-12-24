import React,{useCallback,useLayoutEffect,useRef,useState} from 'react';
import Icon from './Icon';
import ShowcaseIntro from './ShowcaseIntro';
import EntryRegistration from './EntryRegistration';
import useEntryScroll from './useEntryScroll';
import {useTheme} from './ThemeSwitch';
import {SLIDE_INTERVAL,useShowcaseSlides} from './useShowcaseSlides';
import {STAGES} from './caseQueue';
import {GUIDE_EXAMPLE,TAGS,expression} from './data';
import {labelBase} from './annotationRules';
import {LABEL_KEYS} from './useAnnotationKeys';
import './legalTechShowcase.css';
import './showcaseDeck.css';

const LABELS=LABEL_KEYS.map((code,i)=>({...TAGS.find(t=>t.code===code),key:String(i+1)}));

// The sandbox works in excerpt coordinates. Keep the guide's original IDs so
// the visible relation matches the complete case in the workspace.
function excerpt(first,last){
  const entries=GUIDE_EXAMPLE.props.slice(first-1,last);
  const offset=entries[0].start;
  return {
    text:GUIDE_EXAMPLE.text.slice(offset,entries.at(-1).end),
    spans:entries.map(({id,label,start,end})=>({id,label,start:start-offset,end:end-offset}))
  };
}
const {text:SAMPLE_TEXT,spans:INITIAL_SPANS}=excerpt(7,9);
const SUPPORT=GUIDE_EXAMPLE.rels.find(r=>r.type==='S' && r.sources[0]===INITIAL_SPANS[0].id && r.target===INITIAL_SPANS[1].id);
const FORMULA=expression(SUPPORT.id,GUIDE_EXAMPLE.props,GUIDE_EXAMPLE.rels);

const STAGE_NOTES={
  cut:'两名标注员分别划分命题，系统记录每段文字在原文中的起止位置。',
  unify:'裁定者对照两稿的切割差异，补齐遗漏，确定后续标注共用的边界。',
  elements:'标注员根据案件指南，独立判断每个命题的要素类型。',
  elementReview:'裁定者核对双方标签，可以将需要修改的要素退回给指定标注员。',
  annotate:'在论证图上连接命题，标明支持、反对、组合、匹配或同一关系。',
  review:'逐项对照分歧，选择整稿或重新标注，填写裁定理由并确认定稿。',
  final:'锁定定稿，按需下载案件数据、表格、论证图和本案指南。'
};

const examples=LABELS.map(t=>t.example).join('');
const PREVIEW_DOCS=[
  {
    id:'labels',title:'四类命题示例',source:'标注指南 · 类型示例',text:examples,
    spans:LABELS.map(({code,example})=>{
      const start=examples.indexOf(example);
      return {id:code,label:code,start,end:start+example.length};
    })
  },
  {id:'rules',title:'合同义务',source:'余某、徐某案 · p1–p6',...excerpt(1,6)},
  {id:'claim',title:'11,000 元欠款',source:'余某、徐某案 · p7–p9',...excerpt(7,9)},
  {id:'rejection',title:'600 元争议',source:'余某、徐某案 · p10–p13',...excerpt(10,13)}
];

function shortcut(e){
  if(e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || e.repeat)return;
  return LABELS.find(t=>t.key===e.key);
}

function renderMarkedText(text,spans,activeTag,draft,onPick){
  const boundaries=[...new Set([
    0,text.length,
    ...spans.flatMap(s=>[s.start,s.end]),
    ...(draft?[draft.start,draft.end]:[])
  ])].sort((a,b)=>a-b);

  return boundaries.slice(0,-1).map((start,i)=>{
    const end=boundaries[i+1];
    const span=spans.find(s=>s.start<=start && s.end>=end);
    const isDraft=draft && draft.start<=start && draft.end>=end;
    const chunk=text.slice(start,end);
    if(!span && !isDraft)return chunk;
    if(isDraft && (span?.start!==draft.start||span?.end!==draft.end))return <mark key={start+'-d'} className="lt-hl lt-draft">{chunk}</mark>;
    const code=labelBase(span.label);
    const tag=LABELS.find(t=>t.code===code);
    const dimmed=activeTag!=='ALL' && activeTag!==code;
    // Keep the last few characters and the badge together without changing
    // textContent or the UTF-16 offsets used by the selection range.
    const number=/^P\d+$/.test(span.id)?span.id.toLowerCase()+' ':'';
    const badge=onPick && end===span.end?number+span.label:undefined;
    const tail=chunk.length>7?chunk.length-3:0;
    return <mark
      key={span.id+'-'+start}
      data-label-base={code}
      className={'lt-hl'+(dimmed?' is-dim':'')}
      title={onPick?'点击改标 · '+tag.name:tag.name}
      {...(onPick && {role:'button',tabIndex:0,'aria-pressed':Boolean(isDraft),onClick:e=>onPick(span,e.detail),
        onKeyDown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onPick(span);}}})}>
      {tail>0 && <><span className="lt-tag-head">{chunk.slice(0,4)}</span>{chunk.slice(4,tail)}</>}
      <span className="lt-tag-tail" data-badge={badge}>{chunk.slice(tail)}</span>
    </mark>;
  });
}

// Keep the identifiers and offsets together, with long values on the next line.
function previewRows(items){
  if(!items.length)return '[]';
  const rows=items.map(item=>JSON.stringify(item)
    .replace(/,"(start|target)":/, ', "$1":')
    .replace(/,"(text|sources)":/, ',\n   "$1":'));
  return '[\n  '+rows.join(',\n  ')+'\n ]';
}

function WindowBar({title,children}){
  return <div className="lt-window-bar">
    <div className="lt-dots" aria-hidden="true"><i/><i/><i/></div>
    <span className="lt-window-title">{title}</span>
    {children && <div className="lt-window-actions">{children}</div>}
  </div>;
}

function CaseSandbox(){
  const [showJson,setShowJson]=useState(false);
  const [spans,setSpans]=useState(INITIAL_SPANS);
  const [selected,setSelected]=useState(null);
  const [syncTick,setSyncTick]=useState(0);
  const [hint,setHint]=useState('');
  const [history,setHistory]=useState([]);
  const serial=useRef(10);
  function update(next){
    setHistory(previous=>[...previous.slice(-19),spans]);
    setSpans(next);
    setSyncTick(n=>n+1);
  }
  function undo(){
    setSpans(history.at(-1));
    setHistory(history.slice(0,-1));
    setSyncTick(n=>n+1);
    clearSelection();
  }
  const linked=INITIAL_SPANS.slice(0,2).every(p=>spans.some(s=>s.id===p.id && s.label===p.label));
  const textRef=useRef(null);
  const justDragged=useRef(false);

  function pick(start,end){
    setSelected({start,end});
    setHint('按 1–4 键试标');
    textRef.current.focus({preventScroll:true});
  }
  function captureSelection(){
    const sel=window.getSelection();
    if(!sel || sel.isCollapsed || !textRef.current?.contains(sel.anchorNode) || !textRef.current?.contains(sel.focusNode))return;
    const range=sel.getRangeAt(0);
    const before=range.cloneRange();
    before.selectNodeContents(textRef.current);
    before.setEnd(range.startContainer,range.startOffset);
    let start=before.toString().length;
    let end=start+range.toString().length;
    while(start<end && /\s/.test(SAMPLE_TEXT[start]))start++;
    while(end>start && /\s/.test(SAMPLE_TEXT[end-1]))end--;
    if(start>=end || end>SAMPLE_TEXT.length)return;
    justDragged.current=true;
    pick(start,end);
    sel.removeAllRanges();
  }

  function applyTag(label){
    if(!selected){
      setHint('请先点选一个命题，或拖选上方原文。');
      return;
    }
    const {start,end}=selected;
    const sameRange=s=>s.start===start && s.end===end;
    const previous=spans.find(sameRange);
    const cleaned=spans.filter(s=>s.start>=end || s.end<=start);
    const replaced=spans.length-cleaned.length;
    if(!previous && replaced && !window.confirm('此选区会替换 '+replaced+' 个已有标注，确定继续吗？'))return;
    const id=previous?.id||INITIAL_SPANS.find(sameRange)?.id||'P'+serial.current++;
    if(previous?.label!==label)update([...cleaned,{id,start,end,label}].sort((a,b)=>a.start-b.start));
    setHint(id.toLowerCase()+' · '+label+' 已选，可按 1–4 继续改标。');
  }

  function clearSelection(){
    setSelected(null);
    setHint('');
  }
  function removeSelected(){
    update(spans.filter(s=>s.start!==selected.start || s.end!==selected.end));
    setSelected(null);
    setHint('已移除标注，可重新拖选原文。');
  }

  function onKeyDown(e){
    if(e.key==='Escape' && selected)clearSelection();
    const tag=shortcut(e);
    if(tag && selected){
      e.preventDefault();
      applyTag(tag.code);
    }
  }

  const props=spans.map(({id,label,start,end})=>({id,label,start,end,text:SAMPLE_TEXT.slice(start,end)}));
  const selectedProp=selected && props.find(p=>p.start===selected.start && p.end===selected.end);
  const outputTitle=selected
    ? (selectedProp?selectedProp.id.toLowerCase()+' 对应 '+selectedProp.id:'已选原文 · 按 1–4 试标')
    : (props[0]?props[0].id.toLowerCase()+' 对应 '+props[0].id:'暂无命题');
  const rels=linked?[SUPPORT]:[];
  const jsonPreview=`{
 "props": ${previewRows(props)},
 "rels": ${previewRows(rels)}
}`;

  return <div className="lt-app lt-sandbox" role="group" onKeyDown={onKeyDown} aria-label="裁判理由试标">
    <WindowBar title="余某、徐某案 · 裁判理由节选">
      {history.length>0 && <button type="button" className="lt-reset" onClick={undo}>撤销</button>}
      <button type="button" className="lt-reset" onClick={()=>{setHistory([]);serial.current=10;setSpans(INITIAL_SPANS);setSelected(null);setSyncTick(n=>n+1);setHint('');}}>重置</button>
    </WindowBar>
    <div className="lt-sandbox-grid">
      <div className="lt-sandbox-left">
        <div ref={textRef} className="lt-statute-prose" tabIndex={0}
          onPointerDown={()=>{justDragged.current=false;}} onMouseUp={captureSelection} onTouchEnd={captureSelection}>
          {renderMarkedText(SAMPLE_TEXT,spans,'ALL',selected,(span,clicks)=>{
            if(!clicks || !justDragged.current)pick(span.start,span.end);
          })}
        </div>
        <div className="lt-support" aria-live="polite">
          {linked?<code>{FORMULA}</code>:<span>已移除 {FORMULA}，恢复原标注后可重新显示。</span>}
        </div>
        <div className="lt-tag-bar" role="group" aria-label="选择标注类型">
          {LABELS.map(t=><button key={t.code} type="button" className="lt-tag-btn" aria-keyshortcuts={t.key}
            title={t.description} onClick={()=>applyTag(t.code)}>
            <kbd data-label-base={t.code}>{t.key}</kbd><b>{t.code}</b>{t.name.slice(0,-2)}
          </button>)}
        </div>
        <div className="lt-sandbox-hint" role="status">
          {hint||'点选命题或拖选原文，按 1–4 试标。'}
          {selected && <div>
            {spans.some(s=>s.start===selected.start && s.end===selected.end) &&
              <button type="button" className="lt-reset" onClick={removeSelected}>移除标注</button>}
            <button type="button" className="lt-reset" onClick={clearSelection}>取消</button>
          </div>}
        </div>
      </div>
      <div className="lt-sandbox-json" data-expanded={showJson}>
        <div className="lt-json-head">
          <span>结构化输出 · {outputTitle}</span>
          <span className="lt-json-sync"><span>原文标注与示例 <code>JSON</code> 已同步</span></span>
          <button className="json-disclosure" type="button" aria-expanded={showJson} onClick={()=>setShowJson(!showJson)}>
            {showJson?'收起 JSON':'展开 JSON'}</button>
        </div>
        <pre key={syncTick} className={syncTick?'lt-json-pulse':undefined}><code>{jsonPreview}</code></pre>
      </div>
    </div>
  </div>;
}

function PropositionPreview({activeTag,setActiveTag,toggleFilter}){
  const [activeDoc,setActiveDoc]=useState(PREVIEW_DOCS[0].id);
  const currentDoc=PREVIEW_DOCS.find(d=>d.id===activeDoc) || PREVIEW_DOCS[0];
  return <div className="lt-app lt-window">
    <WindowBar title={currentDoc.source}>
      {[{code:'ALL'},...LABELS].map(t=>
        <button key={t.code} type="button" aria-pressed={activeTag===t.code} className={'lt-filter-pill'+(activeTag===t.code?' active':'')}
          onClick={()=>setActiveTag(t.code)}>{t.code==='ALL'?'全部':t.code}</button>)}
    </WindowBar>
    <div className="lt-tri-grid">
      <aside className="lt-tri-tree">
        <h3>指南与案卷</h3>
        {PREVIEW_DOCS.map(d=><button key={d.id} type="button" aria-current={activeDoc===d.id?'true':undefined}
          className={activeDoc===d.id?'active':''} onClick={()=>setActiveDoc(d.id)}>
          <span>{d.title}</span><small>{d.spans.length}</small>
        </button>)}
      </aside>
      <div className="lt-tri-prose">
        <h3>{currentDoc.id==='labels'?'指南例句':'裁判理由节选'}</h3>
        <p key={currentDoc.id} className="lt-serif-body">
          {renderMarkedText(currentDoc.text,currentDoc.spans,activeTag)}
        </p>
        {activeTag!=='ALL' && <div className="lt-tri-foot">{currentDoc.spans.filter(s=>labelBase(s.label)===activeTag).length} 处匹配 · {LABELS.find(t=>t.code===activeTag).name}</div>}
      </div>
      <aside className="lt-tri-panel">
        <h3>按 1–4 键筛选命题</h3>
        <ul>
          {LABELS.map(t=><li key={t.code} className={activeTag===t.code?'active':''}>
            <button type="button" aria-pressed={activeTag===t.code} aria-keyshortcuts={t.key} onClick={()=>toggleFilter(t.code)}>
              <kbd>{t.key}</kbd>
              <span className="lt-chip" data-label-base={t.code}>{t.name}</span>
              <code>{t.code}</code>
            </button>
          </li>)}
        </ul>
      </aside>
    </div>
  </div>;
}

function Workflow(){
  const [activeStage,setActiveStage]=useState('cut');
  return <div className="lt-app">
    <WindowBar title="论证研习 · 案件协作"/>
    <div className="lt-workflow-compact">
      <div className="lt-bento-card">
        <div className="lt-wf-head">
          <span className="lt-card-tag">协作流程</span>
          <h3>双人独立标注 · 第三人裁定定稿</h3>
        </div>
        <ol className="lt-flow">
          {Object.keys(STAGE_NOTES).map((code,i)=><li key={code} className={activeStage===code?'is-accent':undefined}>
            <button type="button" aria-pressed={activeStage===code} onClick={()=>setActiveStage(code)}>
              <b>0{i+1}</b><span>{STAGES[code]}</span>
            </button>
          </li>)}
        </ol>
        <p className="lt-flow-detail" role="status"><strong>{STAGES[activeStage]}</strong>　{STAGE_NOTES[activeStage]}</p>
      </div>
      <div className="lt-wf-subgrid">
        <article className="lt-bento-card">
          <span className="lt-card-tag">切割一致性</span>
          <div className="lt-dice">
            <strong>96%</strong><span>Dice 2×12÷25</span>
          </div>
          <div className="lt-bars">
            <div><span>甲切割</span><i><em style={{width:'100%'}}/></i><b>13 段</b></div>
            <div><span>乙切割</span><i><em style={{width:(12/13)*100+'%'}}/></i><b>12 段</b></div>
          </div>
        </article>
        <article className="lt-bento-card">
          <span className="lt-card-tag">版本保护 · 成果导出</span>
          <p>多窗口并发防覆盖；定稿导出完整成果包并支持回导复标。</p>
          <div className="lt-export-row">
            <div><code>JSON</code><span>标注数据</span></div>
            <div><code>Excel</code><span>关系矩阵</span></div>
            <div><code>SVG / PNG</code><span>论证图</span></div>
          </div>
        </article>
      </div>
    </div>
  </div>;
}

function ShowcaseSummary(){
  return <div className="lt-metrics-card">
    <div className="lt-case-title">
      <span className="lt-kicker">CASE STUDY · 课程样例</span>
      <h2>余某、徐某劳务合同纠纷</h2>
    </div>
    <div className="lt-metrics-row">
      <div>
        <strong>13</strong>
        <b>命题要素</b>
      </div>
      <div>
        <strong>10</strong>
        <b>论证关系</b>
      </div>
      <div>
        <strong>2</strong>
        <b>独立论证图</b>
      </div>
    </div>
  </div>;
}

const TITLES=['互动试标','四类命题示例','七步协作流程'];
function ShowcaseDeck({stage,paused}){
  const [hoverPaused,setHoverPaused]=useState(false);
  const stacked=useTheme().theme==='legaltech';
  const {index,step,track,playback,areaProps}=useShowcaseSlides(stage,TITLES.length,paused||hoverPaused,stacked);
  const playbackLabel=playback.enabled?'暂停自动播放':'开始自动播放';
  const [activeTag,setActiveTag]=useState('ALL');
  function toggleFilter(code){
    setActiveTag(previous=>previous===code?'ALL':code);
  }
  function keyDown(e){
    if(e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing)return;
    const tag=index===1 && shortcut(e);
    if(tag){
      e.preventDefault();
      playback.setEnabled(false);
      toggleFilter(tag.code);
      return;
    }
    const move={ArrowLeft:-1,ArrowRight:1,Home:-index,End:TITLES.length-1-index}[e.key];
    if(move===undefined)return;
    e.preventDefault();
    step(move);
  }
  const windows=[<CaseSandbox/>,<PropositionPreview {...{activeTag,setActiveTag,toggleFilter}}/>,<Workflow/>];
  return <div {...areaProps} className="lt-demo-area">
    <ShowcaseSummary/>
    <div className="lt-stage-panel" role="group" aria-roledescription="轮播" aria-label="示例窗口"
      tabIndex={0} ref={stage} onKeyDown={keyDown} data-playing={playback.playing}
      onPointerEnter={e=>setHoverPaused(e.pointerType==='mouse')} onPointerLeave={()=>setHoverPaused(false)}>
      <div className="lt-paging" onFocus={e=>{
        if(!e.target.closest('.lt-play-toggle'))playback.setEnabled(false);
      }}>
        <span className="lt-page-count">{index+1} / {TITLES.length}</span>
        <button type="button" className="lt-prev" aria-label="上一张" onClick={()=>step(-1)}><Icon name="chevron" size={21}/></button>
        <div aria-live={playback.playing?'off':'polite'} aria-atomic="true">
          <h2 className="lt-caption" key={index}>{TITLES[index]}</h2>
        </div>
        <button type="button" className="lt-next" aria-label="下一张" onClick={()=>step(1)}><Icon name="chevron" size={21}/></button>
        <div className="lt-playback">
          <div className="lt-indicators" style={{'--interval':SLIDE_INTERVAL+'ms'}}>
            {TITLES.map((title,i)=><button key={title} type="button" aria-label={'查看'+title}
              aria-current={index===i?'true':undefined} onClick={()=>step(i-index)}><span/></button>)}
          </div>
          <button className="lt-play-toggle" type="button" aria-label={playbackLabel} title={playbackLabel}
            onClick={()=>{setHoverPaused(false);playback.setEnabled(value=>!value);}}>
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
              {playback.enabled?<><rect x="3" y="2" width="3.5" height="12" rx="1.2"/><rect x="9.5" y="2" width="3.5" height="12" rx="1.2"/></>
                :<path d="M3 2.5Q3 .9 4.5 1.7L14 7.2Q15.3 8 14 8.8L4.5 14.3Q3 15.1 3 13.5Z"/>}
            </svg>
          </button>
        </div>
      </div>
      <div className="lt-deck" ref={track} onFocus={()=>playback.setEnabled(false)}
        onClick={e=>{if(e.target.closest('button,[role=button],.lt-statute-prose,.lt-tri-prose'))playback.setEnabled(false);}}>
        {windows.map((card,i)=><div className="lt-slide" key={TITLES[i]} role="group" aria-label={TITLES[i]} inert={i!==index}>
          {card}
        </div>)}
      </div>
    </div>
  </div>;
}

export default function LegalTechShowcase({registerRequested,onRegistered,onLogin,loginButton,loginHint,paused,gathering,departing}){
  const root=useRef(null);
  const stage=useRef(null);
  const form=useRef(null);
  const [busy,setBusy]=useState(false);
  const [editing,setEditing]=useState(false);
  const scrollToPage=useEntryScroll(root,paused);
  function explore(){
    scrollToPage(1,()=>stage.current?.focus({preventScroll:true}));
  }
  const register=useCallback(()=>{
    scrollToPage(1,()=>form.current?.elements.namedItem('username').focus({preventScroll:true}),form.current);
  },[scrollToPage]);
  // The dialog has released focus and useEntryScroll has reattached.
  useLayoutEffect(()=>{if(registerRequested)register();},[registerRequested,register]);
  return <div className="case-ui lt-showcase" ref={root}>
    <ShowcaseIntro {...{onLogin,loginButton,loginHint,gathering,departing,busy}} onExplore={explore} onRegister={register}/>
    <section className="lt-trial-grid" aria-label="交互体验与注册">
      <ShowcaseDeck stage={stage} paused={paused||editing||busy}/>
      <div className="lt-registration-panel" onFocus={()=>setEditing(true)} onBlur={e=>{
        if(!e.currentTarget.contains(e.relatedTarget))setEditing(false);
      }}>
        <EntryRegistration formRef={form} {...{onRegistered,onLogin,busy,setBusy}}/>
      </div>
    </section>
  </div>;
}

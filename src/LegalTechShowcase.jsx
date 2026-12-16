import React,{useRef,useState} from 'react';
import Icon from './Icon';
import {STAGES} from './caseQueue';
import {GUIDE_EXAMPLE,TAGS,expression} from './data';
import {labelBase} from './annotationRules';
import {LABEL_KEYS} from './useAnnotationKeys';
import './legalTechShowcase.css';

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
    if(isDraft)return <mark key={start+'-d'} className="lt-hl lt-draft">{chunk}</mark>;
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
      {...(onPick && {role:'button',tabIndex:0,onClick:e=>onPick(span,e.detail),
        onKeyDown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onPick(span);}}})}>
      {tail>0 && <><span className="lt-tag-head">{chunk.slice(0,4)}</span>{chunk.slice(4,tail)}</>}
      <span className="lt-tag-tail" data-badge={badge}>{chunk.slice(tail)}</span>
    </mark>;
  });
}

function CaseSandbox(){
  const [spans,setSpans]=useState(INITIAL_SPANS);
  const [selected,setSelected]=useState(null);
  const [syncTick,setSyncTick]=useState(0);
  const [hint,setHint]=useState('');
  const help='点选命题或拖选原文，按 1–4 键试标。';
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
    const original=INITIAL_SPANS.find(s=>s.start===start && s.end===end);
    const id=original?.id||'trial-'+start+'-'+end;
    const cleaned=spans.filter(s=>s.start>=end || s.end<=start);
    setSpans([...cleaned,{id,start,end,label}].sort((a,b)=>a.start-b.start));
    setSelected(null);
    setSyncTick(n=>n+1);
    setHint(label+' · '+LABELS.find(t=>t.code===label).name+'，已更新。');
  }

  function clearSelection(){
    setSelected(null);
    setHint('');
  }
  function removeSelected(){
    setSpans(spans.filter(s=>s.start!==selected.start || s.end!==selected.end));
    setSyncTick(n=>n+1);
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

  const jsonPreview=JSON.stringify({
    props:spans.map(({id,label,start,end})=>({id,label,start,end,text:SAMPLE_TEXT.slice(start,end)})),
    rels:linked?[SUPPORT]:[]
  },null,2).replace(/\n +"(label|end)":/g,' "$1":');

  return <div className="lt-sandbox" role="group" onKeyDown={onKeyDown} aria-label="裁判理由试标">
    <div className="lt-sandbox-bar">
      <div className="lt-dots" aria-hidden="true"><i/><i/><i/></div>
      <span>余某、徐某案 · 裁判理由节选</span>
      <button type="button" className="lt-reset" onClick={()=>{setSpans(INITIAL_SPANS);setSelected(null);setSyncTick(n=>n+1);setHint('');}}>重置</button>
    </div>
    <div className="lt-sandbox-grid">
      <div className="lt-sandbox-left">
        <div ref={textRef} className="lt-statute-prose" tabIndex={0}
          onPointerDown={()=>{justDragged.current=false;}} onMouseUp={captureSelection} onTouchEnd={captureSelection}>
          {renderMarkedText(SAMPLE_TEXT,spans,'ALL',selected,(span,clicks)=>{
            if(!clicks || !justDragged.current)pick(span.start,span.end);
          })}
        </div>
        <div className="lt-support" aria-live="polite">
          {linked?<><code>{FORMULA}</code><span>欠条与转账记录支持欠款事实。</span></>
            :<span>原命题已改动。重置可恢复示例关系。</span>}
        </div>
        <div className="lt-tag-bar" role="group" aria-label="选择标注类型">
          {LABELS.map(t=><button key={t.code} type="button" className="lt-tag-btn" aria-keyshortcuts={t.key}
            title={t.description} onClick={()=>applyTag(t.code)}>
            <kbd data-label-base={t.code}>{t.key}</kbd><b>{t.code}</b>{t.name.slice(0,-2)}
          </button>)}
        </div>
        <div className="lt-sandbox-hint" role="status">
          {hint||help}
          {selected && <div>
            {spans.some(s=>s.start===selected.start && s.end===selected.end) &&
              <button type="button" className="lt-reset" onClick={removeSelected}>移除标注</button>}
            <button type="button" className="lt-reset" onClick={clearSelection}>取消</button>
          </div>}
        </div>
      </div>
      <div className="lt-sandbox-json">
        <div className="lt-json-head">
          <span>实时结构化输出</span>
          <span className="lt-json-sync">已同步</span>
          <code>JSON</code>
        </div>
        <pre tabIndex={0} aria-label="结构化输出，可上下滚动" key={syncTick} className={syncTick?'lt-json-pulse':undefined}><code>{jsonPreview}</code></pre>
        <small className="lt-json-foot">{spans.length} 个命题 · {linked?1:0} 条关系 · 可滚动查看</small>
      </div>
    </div>
  </div>;
}

export function ShowcaseIntro({onLecture,onTrial}){
  return <div className="lt-hero-copy">
    <span className="lt-eyebrow">论证研习 · 法律论证标注系统</span>
    <h1>从裁判理由到论证图</h1>
    <p>劳务报酬纠纷中，法院为何<span>支持 11,000 元</span>，却<span>驳回 600 元</span>？<br/>标出事实与规范，还原法院的推理。</p>
    <div className="lt-hero-actions">
      <button type="button" className="button" onClick={onTrial}>
        试标裁判理由<Icon name="arrow"/>
      </button>
      <button type="button" className="button" onClick={onLecture}>
        <Icon name="projector"/>查看课堂推演
      </button>
    </div>
    <div className="lt-hero-meta">
      <span>双人独立标注</span>
      <span>1–4 键划词试标</span>
      <span>JSON · Excel · SVG</span>
    </div>
  </div>;
}

export default function LegalTechShowcase({onPractice,trialRef}){
  const [activeTag,setActiveTag]=useState('ALL');
  const [activeDoc,setActiveDoc]=useState(PREVIEW_DOCS[0].id);
  const [activeStage,setActiveStage]=useState('cut');
  const currentDoc=PREVIEW_DOCS.find(d=>d.id===activeDoc) || PREVIEW_DOCS[0];
  function toggleFilter(code){
    setActiveTag(previous=>previous===code?'ALL':code);
  }
  function filterShortcut(e){
    const tag=shortcut(e);
    if(tag){e.preventDefault();toggleFilter(tag.code);}
  }

  return <>
    <section ref={trialRef} className="lt-trial-grid" aria-label="课程案例试标">
      <CaseSandbox/>
      <ShowcaseSummary/>
    </section>

    {/* 2. 核心工作台预览：三栏沉浸框 */}
    <section className="lt-section">
      <div className="lt-section-head">
        <div>
          <span className="lt-kicker">WORKSPACE PREVIEW</span>
          <h2>辨认事实与规范</h2>
        </div>
        <button type="button" className="button" onClick={onPractice}>
          <Icon name="pen" size={16}/>免登录独立练习
        </button>
      </div>
      <div className="lt-window" onKeyDown={filterShortcut}>
        <div className="lt-window-bar">
          <div className="lt-dots" aria-hidden="true"><i/><i/><i/></div>
          <span>论证研习 · {currentDoc.source}</span>
          <div className="lt-window-pills">
            {[{code:'ALL'},...LABELS].map(t=>
              <button key={t.code} type="button" aria-pressed={activeTag===t.code} className={'lt-filter-pill'+(activeTag===t.code?' active':'')}
                onClick={()=>setActiveTag(t.code)}>{t.code==='ALL'?'全部':t.code}</button>)}
          </div>
        </div>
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
            <div className="lt-tri-foot">{activeTag==='ALL'?'个别判断针对本案，一般判断适用于同类情形。':
                currentDoc.spans.filter(s=>labelBase(s.label)===activeTag).length+' 处匹配 · '+LABELS.find(t=>t.code===activeTag).description}</div>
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
      </div>
    </section>

    <section className="lt-section">
      <div className="lt-section-head">
        <div>
          <span className="lt-kicker">CASE WORKFLOW</span>
          <h2>从独立标注到裁定定稿</h2>
        </div>
        <p>以余某、徐某劳务合同纠纷为例，查看两份标注如何形成一份定稿。</p>
      </div>
      <div className="lt-bento">
        <article className="lt-bento-card lt-bento-wide">
          <span className="lt-card-tag">协作流程</span>
          <h3>双人标注，第三人裁定</h3>
          <p>选择一个阶段，了解标注员与裁定者分别要完成什么。</p>
          <ol className="lt-flow">
            {Object.keys(STAGE_NOTES).map((code,i)=><li key={code} className={activeStage===code?'is-accent':undefined}>
              <button type="button" aria-pressed={activeStage===code} onClick={()=>setActiveStage(code)}>
                <b>0{i+1}</b><span>{STAGES[code]}</span>
              </button>
            </li>)}
          </ol>
          <p className="lt-flow-detail" role="status"><strong>{STAGES[activeStage]}</strong>　{STAGE_NOTES[activeStage]}</p>
        </article>

        <article className="lt-bento-card">
          <span className="lt-card-tag">切割一致性</span>
          <h3>两份切割稿有多接近？</h3>
          <div className="lt-dice">
            <strong>96%</strong><span>Dice 系数 · 2 × 12 ÷ 25</span>
          </div>
          <div className="lt-bars">
            <div><span>甲切割</span><i><em style={{width:'100%'}}/></i><b>13 段</b></div>
            <div><span>乙切割</span><i><em style={{width:(12/13)*100+'%'}}/></i><b>12 段</b></div>
          </div>
          <p>两稿有 12 段边界完全相同。乙漏切了末段，裁定者补齐后统一为 13 段。</p>
        </article>

        <article className="lt-bento-card">
          <span className="lt-card-tag">版本保护</span>
          <h3>同一份草稿在两个窗口里编辑</h3>
          <p>如果另一个窗口已保存更新，系统会拦截旧稿覆盖。可以对照最新版本，先下载本地副本再继续。</p>
        </article>

        <article className="lt-bento-card lt-bento-wide">
          <span className="lt-card-tag">成果复用</span>
          <h3>下载定稿成果包</h3>
          <p>定稿后可下载包含数据、表格、图示和指南的 ZIP。要复标时，可以用成果包另建案件。</p>
          <div className="lt-export-row">
            <div><code>JSON</code><span>原文坐标与标注数据</span></div>
            <div><code>Excel (.xlsx)</code><span>要素清单与关系矩阵</span></div>
            <div><code>SVG · PNG · JPG</code><span>论证图与演示插图</span></div>
          </div>
        </article>
      </div>
    </section>
  </>;
}

function ShowcaseSummary(){
  return <div className="lt-metrics-card">
    <span className="lt-kicker">CASE STUDY · 课程样例</span>
    <h2>余某、徐某劳务合同纠纷</h2>
    <div className="lt-metrics-row">
      <div>
        <strong>13</strong>
        <b>命题要素</b>
        <small>从合同义务到个案判断</small>
      </div>
      <div>
        <strong>10</strong>
        <b>论证关系</b>
        <small>支持、反对、组合与匹配</small>
      </div>
      <div>
        <strong>2</strong>
        <b>独立论证图</b>
        <small>分别说明两笔报酬的裁判理由</small>
      </div>
    </div>
    <p className="lt-benchmark-note">以上为课程样例定稿数据。登录后可在「一致性分析」查看自己参与的案件。</p>
  </div>;
}

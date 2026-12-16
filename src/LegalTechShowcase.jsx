import React,{useRef,useState} from 'react';
import Icon from './Icon';
import {useTheme} from './ThemeSwitch';
import {STAGES} from './caseQueue';
import {COURSE_CASE} from './courseCase';
import './legalTechShowcase.css';

const STATUTE_TEXT='当事人一方不履行合同义务或者履行合同义务不符合约定的，应当承担继续履行、采取补救措施或者赔偿损失等违约责任。';

const TAGS=[
  {code:'ENTITY',key:'1',label:'法律主体',cls:'lt-tag-entity'},
  {code:'OBLIG',key:'2',label:'义务 / 规范',cls:'lt-tag-oblig'},
  {code:'COND',key:'3',label:'适用条件',cls:'lt-tag-cond'},
  {code:'CONSEQ',key:'4',label:'法律后果',cls:'lt-tag-conseq'}
];

const INITIAL_SPANS=[
  {id:'s1',start:0,end:5,code:'ENTITY'},
  {id:'s2',start:5,end:26,code:'COND'},
  {id:'s3',start:27,end:31,code:'OBLIG'},
  {id:'s4',start:31,end:53,code:'CONSEQ'}
];

const STAGE_NOTES={
  cut:'两名标注员分别划分命题，系统记录每段文字在原文中的起止位置。',
  unify:'裁定者对照两稿的切割差异，补齐遗漏，确定后续标注共用的边界。',
  elements:'标注员根据案件指南，独立判断每个命题的要素类型。',
  elementReview:'裁定者核对双方标签，可以将需要修改的要素退回给指定标注员。',
  annotate:'在论证图上连接命题，标明支持、反对、组合、匹配或同一关系。',
  review:'逐项对照分歧，选择整稿或重新标注，填写裁定理由并确认定稿。',
  final:'锁定定稿，按需下载案件数据、表格、论证图和本案指南。'
};

const PREVIEW_DOCS=[
  {
    id:'c577',
    title:'民法典第 577 条 · 违约责任',
    source:'《中华人民共和国民法典》合同编 · 第 577 条',
    text:STATUTE_TEXT,
    spans:INITIAL_SPANS
  },
  {
    id:'rules',
    title:'课程案例 · 合同履行依据',
    source:'裁判理由节选 · 合同履行依据',
    text:COURSE_CASE.text.slice(0,77),
    spans:[
      {start:15,end:18,code:'ENTITY'},
      {start:18,end:33,code:'OBLIG'},
      {start:34,end:66,code:'COND'},
      {start:67,end:76,code:'CONSEQ'}
    ]
  },
  {
    id:'case1',
    title:'余某、徐某劳务合同纠纷',
    source:'裁判理由节选 · 劳务报酬',
    text:COURSE_CASE.text.slice(77,180),
    spans:[
      {start:4,end:9,code:'ENTITY'},
      {start:18,end:27,code:'COND'},
      {start:28,end:48,code:'OBLIG'},
      {start:87,end:102,code:'CONSEQ'}
    ]
  }
];

function shortcut(e){
  if(e.altKey || e.ctrlKey || e.metaKey)return;
  return TAGS.find(t=>t.key===e.key);
}

function renderMarkedText(text,spans,activeTag,draft,onRemove){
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
    if(isDraft){
      return <mark key={start+'-d'} className="lt-hl lt-draft">{chunk}</mark>;
    }
    const tag=TAGS.find(t=>t.code===span.code) || TAGS[0];
    const dimmed=activeTag && activeTag!=='ALL' && activeTag!==span.code;
    // Keep the last few characters and the badge together without changing
    // textContent or the UTF-16 offsets used by the selection range.
    const badge=onRemove && end===span.end?tag.label:undefined;
    const tail=chunk.length>7?chunk.length-3:0;
    return <mark
      key={span.id+'-'+start}
      className={'lt-hl '+tag.cls+(dimmed?' is-dim':'')}
      title={onRemove?'点击移除「'+tag.label+'」':tag.label}
      onClick={onRemove?()=>onRemove(span.id):undefined}>
      {tail>0 && <><span className="lt-tag-head">{chunk.slice(0,4)}</span>{chunk.slice(4,tail)}</>}
      <span className="lt-tag-tail" data-badge={badge}>{chunk.slice(tail)}</span>
    </mark>;
  });
}

function StatuteSandbox({framed}){
  const [spans,setSpans]=useState(INITIAL_SPANS);
  const [selected,setSelected]=useState(null);
  const [syncTick,setSyncTick]=useState(0);
  const [hint,setHint]=useState('');
  const help='拖选上方条文，选'+(framed?'语义色框':'荧光笔')+'或按 1–4 键。';
  const textRef=useRef(null);
  const justDragged=useRef(false);

  function captureSelection(){
    const sel=window.getSelection();
    if(!sel || sel.isCollapsed || !textRef.current?.contains(sel.anchorNode) || !textRef.current?.contains(sel.focusNode))return;
    const range=sel.getRangeAt(0);
    const before=range.cloneRange();
    before.selectNodeContents(textRef.current);
    before.setEnd(range.startContainer,range.startOffset);
    let start=before.toString().length;
    let end=start+range.toString().length;
    while(start<end && /\s/.test(STATUTE_TEXT[start]))start++;
    while(end>start && /\s/.test(STATUTE_TEXT[end-1]))end--;
    if(start>=end || end>STATUTE_TEXT.length)return;
    const picked=STATUTE_TEXT.slice(start,end);
    justDragged.current=true;
    setSelected({start,end});
    setHint('已选「'+picked.slice(0,12)+(picked.length>12?'…':'')+'」['+start+', '+end+')，选择标签或按 1–4 键。');
    textRef.current.focus({preventScroll:true});
    sel.removeAllRanges();
  }

  function applyTag(code){
    if(!selected){
      setHint('请先拖选上方条文，再选择标签。');
      return;
    }
    const cleaned=spans.filter(s=>!(s.start<selected.end && s.end>selected.start));
    const next=[...cleaned,{id:'s-'+Date.now(),start:selected.start,end:selected.end,code}]
      .sort((a,b)=>a.start-b.start);
    setSpans(next);
    setSelected(null);
    setSyncTick(n=>n+1);
    const tag=TAGS.find(t=>t.code===code);
    setHint('已标为「'+tag.label+'」，JSON 已更新。');
  }

  function removeSpan(id){
    if(justDragged.current){justDragged.current=false;return;}
    setSpans(prev=>prev.filter(s=>s.id!==id));
    setSelected(null);
    setSyncTick(n=>n+1);
    setHint('已移除标注，可重新拖选上方条文。');
  }

  function onKeyDown(e){
    const tag=shortcut(e);
    if(tag && selected){
      e.preventDefault();
      applyTag(tag.code);
    }
  }

  const jsonPreview=JSON.stringify({
    statute:'民法典 第577条',
    annotations:spans.map(s=>({
      label:s.code,
      span:[s.start,s.end],
      text:STATUTE_TEXT.slice(s.start,s.end)
    }))
  },null,2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g,'[$1, $2]');

  return <div className="lt-sandbox" role="group" onKeyDown={onKeyDown} aria-label="法条标注沙盒">
    <div className="lt-sandbox-bar">
      <div className="lt-dots" aria-hidden="true"><i/><i/><i/></div>
      <span>《民法典》第 577 条 · {framed?'语义框选沙盒':'荧光笔划词沙盒'}</span>
      <button type="button" className="lt-reset" onClick={()=>{setSpans(INITIAL_SPANS);setSelected(null);setSyncTick(n=>n+1);setHint('');}}>重置</button>
    </div>
    <div className="lt-sandbox-grid">
      <div className="lt-sandbox-left">
        <div ref={textRef} className="lt-statute-prose" tabIndex={0}
          onPointerDown={()=>{justDragged.current=false;}} onMouseUp={captureSelection} onTouchEnd={captureSelection}>
          {renderMarkedText(STATUTE_TEXT,spans,'ALL',selected,removeSpan)}
        </div>
        <div className="lt-tag-bar" role="group" aria-label="选择标注类型">
          {TAGS.map(t=><button key={t.code} type="button" className="lt-tag-btn" aria-keyshortcuts={t.key} onClick={()=>applyTag(t.code)}>
            <kbd className={t.cls}>{t.key}</kbd>{t.label}
          </button>)}
        </div>
        <p className="lt-sandbox-hint" role="status">{hint||help}</p>
      </div>
      <div className="lt-sandbox-json">
        <div className="lt-json-head">
          <span>实时结构化输出</span>
          <span className="lt-json-sync">已同步</span>
          <code>JSON</code>
        </div>
        <pre tabIndex={0} aria-label="结构化输出，可上下滚动" key={syncTick} className={syncTick?'lt-json-pulse':undefined}><code>{jsonPreview}</code></pre>
        <small className="lt-json-foot">可上下滚动查看全部 {spans.length} 条标注</small>
      </div>
    </div>
  </div>;
}

export default function LegalTechShowcase({onPractice,onLogin}){
  const {theme}=useTheme();
  const framed=theme==='avantgarde';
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
    {/* 1. Hero: 左文右交互（划词沙盒） */}
    <section className="lt-hero">
      <div className="lt-hero-copy">
        <span className="lt-eyebrow">论证研习 · 法律论证标注系统</span>
        <h1>让法律条文与裁判说理<br/>结构清晰、可核验</h1>
        <p>从原文中标出事实和判断，连接论证关系。两人独立标注后，裁定者可对照差异、锁定结果并导出论证图。</p>
        <div className="lt-hero-actions">
          <button type="button" className="button primary" onClick={onLogin}>
            进入协作工作台<Icon name="arrow"/>
          </button>
          <button type="button" className="button" onClick={onPractice}>
            <Icon name="pen"/>免登录独立练习
          </button>
        </div>
        <div className="lt-hero-meta">
          <span>双人独立标注</span>
          <span>1–4 键{framed?'框选':'划词'}试标</span>
          <span>JSON · Excel · SVG</span>
        </div>
      </div>
      <StatuteSandbox framed={framed}/>
    </section>

    {/* 2. 核心工作台预览：三栏沉浸框 */}
    <section className="lt-section">
      <div className="lt-section-head">
        <div>
          <span className="lt-kicker">WORKSPACE PREVIEW</span>
          <h2>法条与裁判理由对照阅读</h2>
        </div>
        <p>切换条文或案例，选一个标签，查看它在原文中的位置。</p>
      </div>
      <div className="lt-window" onKeyDown={filterShortcut}>
        <div className="lt-window-bar">
          <div className="lt-dots" aria-hidden="true"><i/><i/><i/></div>
          <span>论证研习 · {currentDoc.source}</span>
          <div className="lt-window-pills">
            {[{code:'ALL',label:'全部'},...TAGS].map(t=>
              <button key={t.code} type="button" aria-pressed={activeTag===t.code} className={'lt-filter-pill'+(activeTag===t.code?' active':'')}
                onClick={()=>setActiveTag(t.code)}>{t.label}</button>)}
          </div>
        </div>
        <div className="lt-tri-grid">
          <aside className="lt-tri-tree">
            <h3>法规与案卷目录</h3>
            {PREVIEW_DOCS.map(d=><button key={d.id} type="button" aria-current={activeDoc===d.id?'true':undefined}
              className={activeDoc===d.id?'active':''} onClick={()=>setActiveDoc(d.id)}>
              <span>{d.title}</span><small>{d.spans.length}</small>
            </button>)}
          </aside>
          <div className="lt-tri-prose">
            <h3>正文 · {framed?'档案纸衬线阅读':'棉纸衬线阅读'}</h3>
            <p key={currentDoc.id} className="lt-serif-body">
              {renderMarkedText(currentDoc.text,currentDoc.spans.map((s,i)=>({...s,id:currentDoc.id+'-'+i})),activeTag)}
            </p>
            <div className="lt-tri-foot">此处用四类标签演示划词，正式标注按案件指南区分事实判断和规范判断等要素。</div>
          </div>
          <aside className="lt-tri-panel">
            <h3>{framed?'语义色框':'荧光笔色系'}与快捷键</h3>
            <ul>
              {TAGS.map(t=><li key={t.code} className={activeTag===t.code?'active':''}>
                <button type="button" aria-pressed={activeTag===t.code} aria-keyshortcuts={t.key} onClick={()=>toggleFilter(t.code)}>
                  <kbd>{t.key}</kbd>
                  <span className={'lt-chip '+t.cls}>{t.label}</span>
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

export function ShowcaseSummary(){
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

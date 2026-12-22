import React,{useLayoutEffect,useMemo,useState} from 'react';
import {Drawer,Pages} from './SharedUI';
import {pageOf} from './teachingProgress';
import Icon from './Icon';

const evidencePattern=/(?:证据|证物)\s*(?:编号\s*[：:]?\s*([0-9A-Za-z一二三四五六七八九十百千零〇]+)|([0-9A-Za-z一二三四五六七八九十百千零〇]+)\s*号)/g;
const citationPattern=/《[^》]{2,40}》\s*第[0-9一二三四五六七八九十百千零〇两]+条(?:之[0-9一二三四五六七八九十]+)?(?:第[0-9一二三四五六七八九十百千零〇两]+款)?/g;

function unique(values){
  return [...new Set(values.map(value=>value.trim()).filter(Boolean))];
}

function dateLabel(value){
  if(!value)return '';
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'':date.toLocaleDateString('zh-CN');
}

function evidenceLabels(text){
  const labels=[];
  for(const match of String(text||'').matchAll(evidencePattern)){
    const kind=match[0].trim().startsWith('证物')?'证物':'证据';
    labels.push(kind+' '+(match[1]||match[2])+'号');
  }
  return unique(labels);
}

function clauseLabels(metadata,text){
  const listed=[metadata?.['相关法条'],metadata?.['法律依据'],metadata?.['法条']]
    .filter(Boolean)
    .flatMap(value=>String(value).split(/[；;、,\n]+/))
    .map(value=>value.trim())
    .filter(Boolean);
  const cited=Array.from(String(text||'').matchAll(citationPattern),match=>match[0].trim());
  return unique([...listed,...cited]);
}

function annotationSource(item,user){
  if(item.final)return {version:item.final,status:'定稿批注'};
  const submitted=Object.values(item.annotations||{}).filter(version=>version?.props?.length);
  const own=item.annotations?.[user?.id];
  if(own?.props?.length)return {version:own,status:own.submitted?'已提交':'当前草稿'};
  if(submitted.length)return {version:submitted.at(-1),status:submitted.at(-1).submitted?'已提交':'当前草稿'};
  const elements=Object.values(item.elements||{}).filter(version=>version?.props?.length);
  const ownElement=item.elements?.[user?.id];
  if(ownElement?.props?.length)return {version:ownElement,status:'要素批注'};
  if(elements.length)return {version:elements.at(-1),status:'要素批注'};
  return {version:null,status:'待生成批注'};
}

const NOTES_PER_PAGE=8;

function ReadingProgress({sources,text}){
  const [percent,setPercent]=useState(null);
  const length=useMemo(()=>Array.from(text).length,[text]);
  useLayoutEffect(()=>{
    // Boundary review can show multiple originals. Follow the last one used.
    let active;
    function measure(){
      if(!active?.clientHeight)active=sources.find(p=>p.clientHeight);
      if(!active)return setPercent(null);
      const max=active.scrollHeight-active.clientHeight;
      const top=Math.max(0,active.scrollTop);
      setPercent(max<=0 || max-top<1?100:Math.floor(top/max*100));
    }
    function follow(event){
      active=event.currentTarget;
      measure();
    }
    const observer=new ResizeObserver(measure);
    for(const pane of sources){
      pane.addEventListener('scroll',follow);
      pane.addEventListener('focusin',follow);
      observer.observe(pane);
    }
    measure();
    return ()=>{
      observer.disconnect();
      for(const pane of sources){
        pane.removeEventListener('scroll',follow);
        pane.removeEventListener('focusin',follow);
      }
    };
  },[sources,text]);
  return <div className="classic-dossier-spine">
    {percent===null ? <><span>原文长度</span><strong className="dossier-length">{length}</strong><small>字</small></>
      : <><span>阅读进度</span><strong>{percent}%</strong><small>{length} 字</small></>}
  </div>;
}

export default function ClassicDossier({item,user,sources}){
  const [open,setOpen]=useState(false);
  const [page,setPage]=useState(1);
  if(!item)return null;
  const metadata=item.metadata||{};
  const text=item.text||'';
  const evidence=evidenceLabels(text);
  const clauses=clauseLabels(metadata,text);
  const annotation=annotationSource(item,user);
  const props=annotation.version?.props||[];
  const labelsLocked=props.filter(prop=>prop.label).length;
  const norms=props.filter(prop=>String(prop.label||'').startsWith('GM-L'));
  const notes=props.length?props:item.unified||[];
  const info=pageOf(notes,page,NOTES_PER_PAGE);
  const caseNumber=metadata['案号']||metadata['入库编号']||(item.id?'内部记录 #'+item.id.slice(0,8):'未编号');
  const court=[metadata['裁判法院'],metadata['审级'],metadata['案由']].filter(Boolean).join(' · ');
  const source=metadata.source||item.source||'案件创建记录';
  const created=dateLabel(item.createdAt);
  const clauseValue=clauses.join('、')||(norms.length?'GM-L 规范 × '+norms.length:'未记录条文号');
  const clauseHint=clauses.length
    ? '共 '+clauses.length+' 项'
    : norms.length?'可定位 '+norms.length+' 条规范命题':'可在案件信息中补录';
  const revision='r'+(item.revision||1);
  const revisionHint=['第 '+(item.round||1)+' 轮切割','要素 '+(item.elementRound||1),'关系 '+(item.annotationRound||1)].join(' · ');
  return <section className="classic-dossier" aria-label="经典原版卷宗索引" data-note-count={notes.length}>
    <ReadingProgress sources={sources} text={text}/>
    <div className="classic-brief">
      <span title={source}>来源　{source}</span>
      <span>{evidence.length?'证据编号 '+evidence.length+' 项':'未编证据号'}</span>
      <span>{clauses.length?'条款 '+clauses.length+' 项':clauseValue}</span>
      <span>{revision}</span>
    </div>
    <button className="plain-action" aria-haspopup="dialog" aria-label="卷宗索引与页边批注" onClick={()=>setOpen(true)}>
      <Icon name="book" size={16}/>卷宗与批注{notes.length?' · '+notes.length:''}
    </button>
    {open && <Drawer title="卷宗索引与页边批注" onClose={()=>setOpen(false)}>
    <dl className="classic-dossier-facts">
      <div data-record="source">
        <dt>来源</dt>
        <dd><b title={source}>{source}</b><small>{created?'录入于 '+created:'系统留痕'}</small></dd>
      </div>
      <div data-record="case-number">
        <dt>案号 / 文书编号</dt>
        <dd><b title={caseNumber}>{caseNumber}</b><small title={court}>{court||'法院与案由未录入'}</small></dd>
      </div>
      <div data-record="evidence">
        <dt>证据编号</dt>
        <dd><b title={evidence.join('、')}>{evidence.join(' · ')||'未编证据号'}</b>
          <small>{evidence.length?'从原文识别':'以原文材料名称为准'}</small></dd>
      </div>
      <div data-record="clause">
        <dt>条款索引</dt>
        <dd><b title={clauses.join('；')}>{clauseValue}</b><small>{clauseHint}</small></dd>
      </div>
      <div data-record="revision">
        <dt>修改记录</dt>
        <dd><b>{revision}</b><small>{revisionHint}</small></dd>
      </div>
    </dl>
    <section className="classic-dossier-margin" aria-label="页边批注">
      <header><strong>页边批注</strong><span>{annotation.status}{labelsLocked?' · 已标 '+labelsLocked:''}</span></header>
      {notes.length?<ol>
        {info.items.map((note,index)=>{
          const number=(info.page-1)*NOTES_PER_PAGE+index+1;
          return <li key={number}><b>p{number} · {note.label||'待标注'}</b>
            <p>{text.slice(note.start,note.end)}</p></li>;
        })}
      </ol>:<p>原文进入标注后，批注会按命题编号显示在这里。</p>}
      <Pages name="页边批注" info={info} onPage={setPage}/>
    </section>
    </Drawer>}
  </section>;
}

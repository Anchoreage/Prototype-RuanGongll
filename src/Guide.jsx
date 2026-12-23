import React,{useState,useRef} from 'react';
import Icon from './Icon';
import {readDocumentText} from './caseDocument.js';
import {DEFAULT_GUIDE,validateGuide,isPropositionLabel,tagDescription} from './data';
import {exampleHint,labelPath} from './labelGuidance';
import {downloadJSON} from './downloadJSON.js';
export default function Guide({guide,canImport,onActivate,notify,onTutorial}){
 const [candidate,setCandidate]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[fileName,setFileName]=useState('');const fileRef=useRef(null);
 async function importFile(file){if(!file)return;setError('');setCandidate(null);setFileName(file.name);if(file.size>8*1024*1024){setError('文件超过8 MB，请使用较小文件。');return;}setBusy(true);try{
  const ext=file.name.split('.').at(-1).toLowerCase();let g;
  if(ext==='json'){try{g=JSON.parse(await file.text());}catch{throw Error('无法解析指南 JSON，请检查文件格式。');}const err=validateGuide(g);if(err)throw Error(err);g={...g,sourceName:file.name,sourceText:typeof g.sourceText==='string'?g.sourceText:''};}
  else {
    const text=await readDocumentText(file);
    if(!text.trim())throw Error('未提取到文字。扫描版 PDF 请先进行文字识别。');
    const detected=(file.name+' '+text.slice(0,2000)).match(/v\d+(?:\.\d+)+/i)?.[0];
    const tags=/^v1\.[01]$/i.test(detected||'')?DEFAULT_GUIDE.tags.filter(t=>isPropositionLabel(t.code)):DEFAULT_GUIDE.tags;
    g={...DEFAULT_GUIDE,tags,name:file.name.replace(/\.[^.]+$/,''),version:detected||'待核对',sourceName:file.name,sourceText:text,referenceOnly:true};
  }
  setCandidate(g);
 }catch(e){setError(e.message||'导入失败，请检查文件。');}finally{setBusy(false);if(fileRef.current)fileRef.current.value='';}}
 const current=candidate||guide;
 const coreTags=current.tags.filter(t=>isPropositionLabel(t.code));
 const auxTags=current.tags.filter(t=>!isPropositionLabel(t.code));
 function renderTagCard(tag){
   const i=current.tags.indexOf(tag);
   const hint=exampleHint(tag,current);
   return <section data-label-base={tag.code} className={'guide-type type-'+tag.code} key={tag.code}>
     <div className="type-heading"><span>{tag.code}</span><h3>{tag.name}</h3></div>
     {candidate?<textarea aria-label={tag.code+' 定义'} value={tag.description} onChange={e=>setCandidate({...candidate,tags:candidate.tags.map((t,j)=>j===i?{...t,description:e.target.value}:t)})}/>:<p>{tagDescription(tag)}</p>}
     <small>示例：{tag.example||'请结合正文核对规则。'}</small>
   {hint && <small>{hint}</small>}
   </section>;
 }
 return <>
 <div className="page-heading"><div><h1>标注指南</h1></div><div className="case-actions">
 {onTutorial && <button className="button primary" onClick={onTutorial}><Icon name="projector"/>互动教程</button>}
 {canImport&&<button className="button" onClick={()=>downloadJSON(DEFAULT_GUIDE,'标注指南模板.json')}><Icon name="download"/>下载 JSON 模板</button>}</div></div>
 {canImport ? <section className="import-area" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();importFile(e.dataTransfer.files[0]);}}><Icon name="upload" size={32}/><div><h2>导入本机练习指南</h2><p>JSON / PDF / DOCX / TXT · ≤ 8 MB</p></div><input ref={fileRef} type="file" accept=".json,.pdf,.docx,.txt" hidden onChange={e=>importFile(e.target.files[0])}/><button className="button primary" disabled={busy} onClick={()=>fileRef.current.click()}>{busy?'正在读取…':'选择文件'}</button></section>
   : <p className="muted" role="note">这里展示本机练习指南。案件与教学作业使用各自锁定的指南版本。</p>}
 {error&&<p className="error" role="alert">{error}</p>}
 {candidate&&<section className="preview-banner"><div><h2>导入预览 · {fileName}</h2><p>{candidate.referenceOnly?'已提取参考正文。下方规则候选来自课程框架，请对照正文核对版本及下方可编辑的定义后启用。':'名称、版本、代码、定义校验通过，请核对内容后启用。'}</p><p>启用将创建新练习并锁定此指南版本。原草稿会保留在“练习记录”中。</p></div><div className="row"><button className="button" onClick={()=>{setCandidate(null);setError('');}}>取消导入</button><button className="button primary" disabled={!canImport} onClick={()=>{if(candidate.version==='待核对'){setError('请根据导入的指南正文填写版本。');return;}const err=validateGuide(candidate);if(err){setError(err);return;}if(onActivate({...candidate,importedAt:new Date().toISOString()})===false)return;setCandidate(null);notify('指南已启用，新的独立练习已创建。');}}>确认规则并新建练习</button></div></section>}
 <div className="guide-heading" onChange={()=>setError('')}><div><h2>{current.name}</h2><p>版本 {current.version} · 来源 {current.sourceName}</p></div>{candidate&&<div className="row"><label>名称<input aria-label="指南名称" value={current.name} onChange={e=>setCandidate({...candidate,name:e.target.value})}/></label><label>版本<input aria-label="指南版本" value={current.version} onChange={e=>setCandidate({...candidate,version:e.target.value})}/></label></div>}</div>
 <p><a href="./guides/法律论证结构标注与图示指南-v1.2.docx" download>下载课程修订版指南原文（DOCX）</a></p>
 <h2 className="section-label">核心命题要素（{coreTags.length} 类）</h2>
 <div className="guide-grid" onChange={()=>setError('')}>{coreTags.map(renderTagCard)}</div>
 {auxTags.length>0 && <>
   <h2 className="section-label">辅助与非论证文本（{auxTags.length} 类）</h2>
   <div className="guide-grid guide-grid-aux" onChange={()=>setError('')}>{auxTags.map(renderTagCard)}</div>
 </>}
 {!!current.subtypes?.length && <p className="rule-note">{current.subtypes.map(t=>labelPath(t.code,current)).join('、')}。根据原文明确表达的内容选择子类。</p>}
 {auxTags.length>0 && <p className="rule-note">{auxTags.map(t=>t.code).join('、')} 仅标注文本，不进入论证关系。</p>}
 <h2 className="section-label">五种关系</h2><div className="relation-guide" onChange={()=>setError('')}>{current.relations.map((r,i)=><div key={r.code}><span className="relation-symbol">{['J','M'].includes(r.code)?r.code:r.symbol||r.code}</span><strong>{r.name} {r.code}</strong>{candidate?<input aria-label={r.code+' 关系定义'} value={r.description} onChange={e=>setCandidate({...candidate,relations:candidate.relations.map((t,j)=>j===i?{...t,description:e.target.value}:t)})}/>:<p>{r.description}</p>}<code>{r.example||''}</code></div>)}</div>
 {current.sourceText&&<details className="source-text"><summary>查看导入的指南正文</summary><pre>{current.sourceText}</pre></details>}
 </>;
}

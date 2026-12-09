import React,{useState,useRef} from 'react';
import Icon from './Icon';
import {readDocumentText} from './caseDocument.js';
import {DEFAULT_GUIDE,validateGuide,isPropositionLabel} from './data';
export function downloadJSON(value,name){const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export default function Guide({guide,teacher,onActivate,notify}){
 const [candidate,setCandidate]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[fileName,setFileName]=useState('');const fileRef=useRef(null);
 async function importFile(file){if(!file)return;setError('');setCandidate(null);setFileName(file.name);if(file.size>8*1024*1024){setError('文件超过8 MB，请使用较小文件。');return;}setBusy(true);try{
  const ext=file.name.split('.').at(-1).toLowerCase();let g;
  if(ext==='json'){g=JSON.parse(await file.text());const err=validateGuide(g);if(err)throw Error(err);g={...g,sourceName:file.name,sourceText:typeof g.sourceText==='string'?g.sourceText:''};}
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
 return <>
 <div className="page-heading"><div><h1>标注指南</h1><p>统一概念与规则，让每一次标注都有依据。</p></div><button className="button" onClick={()=>downloadJSON(DEFAULT_GUIDE,'标注指南模板.json')}><Icon name="download"/>下载 JSON 模板</button></div>
 <section className="import-area" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(teacher)importFile(e.dataTransfer.files[0]);}}><Icon name="upload" size={32}/><div><h2>从文件导入标注指南</h2><p>拖入文件，或选择 JSON、PDF、DOCX、TXT · 最大 8 MB</p><small>JSON 导入结构化规则；其他格式提取参考正文，需人工确认规则候选。</small></div><input ref={fileRef} type="file" accept=".json,.pdf,.docx,.txt" hidden onChange={e=>importFile(e.target.files[0])}/><button className="button primary" disabled={!teacher||busy} onClick={()=>fileRef.current.click()}>{busy?'正在读取…':'选择文件'}</button></section>
 {!teacher&&<p className="muted">学生可阅读指南。导入与启用指南请切换到“教师 / 裁定者”演示角色。</p>}
 {error&&<p className="error" role="alert">{error}</p>}
 {candidate&&<section className="preview-banner"><div><h2>导入预览 · {fileName}</h2><p>{candidate.referenceOnly?'已提取参考正文。下方规则候选来自课程框架，请对照正文核对版本及下方可编辑的定义后启用。':'名称、版本、代码、定义校验通过，请核对内容后启用。'}</p><p>启用将创建新练习并锁定此指南版本。当前草稿会重置，可先回工作台导出备份。</p></div><div className="row"><button className="button" onClick={()=>setCandidate(null)}>取消导入</button><button className="button primary" disabled={!teacher} onClick={()=>{if(candidate.version==='待核对'){setError('请根据导入的指南正文填写版本。');return;}const err=validateGuide(candidate);if(err){setError(err);return;}if(onActivate({...candidate,importedAt:new Date().toISOString()})===false)return;setCandidate(null);notify('指南已启用，新的独立练习已创建。');}}>确认规则并新建练习</button></div></section>}
 <div className="guide-heading"><div><h2>{current.name}</h2><p>版本 {current.version} · 来源 {current.sourceName}</p></div>{candidate&&<div className="row"><label>名称<input aria-label="指南名称" value={current.name} onChange={e=>setCandidate({...candidate,name:e.target.value})}/></label><label>版本<input aria-label="指南版本" value={current.version} onChange={e=>setCandidate({...candidate,version:e.target.value})}/></label></div>}</div>
 <p><a href="./guides/法律论证结构标注与图示指南-v1.2.docx" download>下载课程修订版指南原文（DOCX）</a></p>
 <h2 className="section-label">要素类型</h2><div className="guide-grid">{current.tags.map((tag,i)=><section className={'guide-type type-'+tag.code} key={tag.code}><div className="type-heading"><span>{tag.code}</span><h3>{tag.name}</h3></div>{candidate?<textarea aria-label={tag.code+' 定义'} value={tag.description} onChange={e=>setCandidate({...candidate,tags:candidate.tags.map((t,j)=>j===i?{...t,description:e.target.value}:t)})}/>:<p>{tag.description}</p>}<small>示例：{tag.example||'请结合正文核对规则。'}</small></section>)}</div>
 <p className="rule-note">合同及合同解释使用 SM-C。一般规范子类型为 GM-L、GM-I、GM-U、GM-M、GM-O，按显性表达选择一个子类型。{current.tags.some(t=>t.code==='Non-O')&&'IS、AS、SS、JG、JD 与 Non-O 仅标注文本，不进入论证关系。'}</p>
 <h2 className="section-label">五种关系</h2><div className="relation-guide">{current.relations.map((r,i)=><div key={r.code}><span className="relation-symbol">{r.symbol||r.code}</span><strong>{r.name} {r.code}</strong>{candidate?<input aria-label={r.code+' 关系定义'} value={r.description} onChange={e=>setCandidate({...candidate,relations:candidate.relations.map((t,j)=>j===i?{...t,description:e.target.value}:t)})}/>:<p>{r.description}</p>}<code>{r.example||''}</code></div>)}</div>
 {current.sourceText&&<details className="source-text"><summary>查看导入的指南正文</summary><pre>{current.sourceText}</pre></details>}
 <p className="muted">原则：优先匹配、不重复标注、以文本显性表达为准。指南配置在练习开始后锁定，变更规则需创建新任务。</p>
 </>;
}

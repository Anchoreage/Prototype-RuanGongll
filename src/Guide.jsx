import React,{useEffect,useState,useRef} from 'react';
import Dialog from './Dialog';
import Icon from './Icon';
import {readDocumentText} from './caseDocument.js';
import {DEFAULT_GUIDE,validateGuide,isPropositionLabel,tagDescription} from './data';
import {exampleHint,labelPath} from './labelGuidance';
import {downloadJSON} from './downloadJSON.js';
import './guideImport.css';

async function readGuide(file){
  if(file.size>8*1024*1024)throw Error('文件超过 8 MB，请使用较小文件。');
  if(file.name.toLowerCase().endsWith('.json')){
    let g;
    try{g=JSON.parse(await file.text());}catch{throw Error('无法解析指南 JSON，请检查文件格式。');}
    const err=validateGuide(g);
    if(err)throw Error(err);
    return {...g,sourceName:file.name,sourceText:typeof g.sourceText==='string'?g.sourceText:''};
  }
  const text=await readDocumentText(file);
  if(!text.trim())throw Error('未提取到文字。扫描版 PDF 请先进行文字识别。');
  const detected=(file.name+' '+text.slice(0,2000)).match(/v\d+(?:\.\d+)+/i)?.[0];
  const tags=/^v1\.[01]$/i.test(detected||'')?DEFAULT_GUIDE.tags.filter(t=>isPropositionLabel(t.code)):DEFAULT_GUIDE.tags;
  return {...DEFAULT_GUIDE,tags,name:file.name.replace(/\.[^.]+$/,''),version:detected||'待核对',sourceName:file.name,sourceText:text,referenceOnly:true};
}

export default function Guide({guide,canImport,onActivate,notify,onTutorial}){
  const [file,setFile]=useState(null);
  const fileRef=useRef(null),trigger=useRef(null);
  function open(selected){
    if(!selected)return;
    // Native dialog.close() restores this control even for a drag-and-drop import.
    trigger.current.focus({preventScroll:true});
    setFile(selected);
  }
  return <>
    <div className="page-heading"><div><h1>标注指南</h1></div><div className="case-actions">
      {onTutorial && <button className="button primary" onClick={onTutorial}><Icon name="projector"/>互动教程</button>}
      {canImport && <button className="button" onClick={()=>downloadJSON(DEFAULT_GUIDE,'标注指南模板.json')}><Icon name="download"/>下载 JSON 模板</button>}
    </div></div>
    {canImport ? <section className="import-area" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();open(e.dataTransfer.files[0]);}}>
      <Icon name="upload" size={32}/><div><h2>导入本机练习指南</h2><p>JSON / PDF / DOCX / TXT · ≤ 8 MB</p></div>
      <input ref={fileRef} type="file" accept=".json,.pdf,.docx,.txt" hidden onChange={e=>{open(e.target.files[0]);e.target.value='';}}/>
      <button ref={trigger} className="button primary" aria-haspopup="dialog" onClick={()=>fileRef.current.click()}>选择文件</button>
    </section> : <p className="muted" role="note">这里展示本机练习指南。案件与教学作业使用各自锁定的指南版本。</p>}
    <div className="guide-heading"><div><h2>{guide.name}</h2><p>版本 {guide.version} · 来源 {guide.sourceName}</p></div></div>
    <p><a href="./guides/法律论证结构标注与图示指南-v1.2.docx" download>下载课程修订版指南原文（DOCX）</a></p>
    <GuideRules current={guide}/>
    {canImport && file && <ImportPreview file={file} onClose={()=>setFile(null)} onActivate={onActivate} notify={notify}/>}
  </>;
}

function ImportPreview({file,onClose,onActivate,notify}){
  const [candidate,setCandidate]=useState(null),[error,setError]=useState('');
  useEffect(()=>{
    let closed=false;
    readGuide(file).then(g=>{if(!closed)setCandidate(g);},e=>{if(!closed)setError(e.message||'导入失败，请检查文件。');});
    return ()=>{closed=true;};
  },[file]);

  function activate(){
    const problem=candidate.version==='待核对'?'请根据导入的指南正文填写版本。':validateGuide(candidate);
    if(problem){setError(problem);return;}
    if(onActivate({...candidate,importedAt:new Date().toISOString()})===false){
      setError('无法保存练习，请检查浏览器存储空间后重试。');
      return;
    }
    onClose();
    notify('指南已启用，新的独立练习已创建。');
  }

  return <Dialog title="导入预览" className="guide-import" onClose={onClose}
    tools={<span title={file.name}>{file.name}</span>}>
    <div className="guide-import-content" onChange={()=>setError('')}>
      {candidate ? <>
        <section className="preview-banner">
          <p>{candidate.referenceOnly?'已提取参考正文。规则来自课程框架，请对照正文核对版本与定义。':'名称、版本、代码与定义已通过校验，请核对内容后启用。'}</p>
        </section>
        <div className="guide-heading">
          <label>名称<input aria-label="指南名称" value={candidate.name} onChange={e=>setCandidate({...candidate,name:e.target.value})}/></label>
          <label>版本<input aria-label="指南版本" value={candidate.version} onChange={e=>setCandidate({...candidate,version:e.target.value})}/></label>
        </div>
        <GuideRules current={candidate} setCandidate={setCandidate}/>
      </> : error ? <p role="alert">{error}</p> : <p role="status">正在读取指南…</p>}
    </div>
    <div className="guide-import-actions">
      <div>{candidate && (error ? <span role="alert">{error}</span> : '启用后锁定指南版本，保留原草稿。练习仅存当前浏览器，按账号分别显示。')}</div>
      <button className="button" onClick={onClose}>取消导入</button>
      <button className="button primary" disabled={!candidate} onClick={activate}>确认规则并新建练习</button>
    </div>
  </Dialog>;
}

function GuideRules({current,setCandidate}){
  const coreTags=current.tags.filter(t=>isPropositionLabel(t.code));
  const auxTags=current.tags.filter(t=>!isPropositionLabel(t.code));

  function edit(key,item,value){
    setCandidate({...current,[key]:current[key].map(t=>t===item?{...t,description:value}:t)});
  }
  function renderTagCard(tag){
    const hint=exampleHint(tag,current);
    return <section data-label-base={tag.code} className={'guide-type type-'+tag.code} key={tag.code}>
      <div className="type-heading"><span>{tag.code}</span><h3>{tag.name}</h3></div>
      {setCandidate ? <textarea aria-label={tag.code+' 定义'} value={tag.description} onChange={e=>edit('tags',tag,e.target.value)}/> : <p>{tagDescription(tag)}</p>}
      <small>示例：{tag.example||'请结合正文核对规则。'}</small>
      {hint && <small>{hint}</small>}
    </section>;
  }
  return <>
    <h2 className="section-label">核心命题要素（{coreTags.length} 类）</h2>
    <div className="guide-grid">{coreTags.map(renderTagCard)}</div>
    {auxTags.length>0 && <>
      <h2 className="section-label">辅助与非论证文本（{auxTags.length} 类）</h2>
      <div className="guide-grid guide-grid-aux">{auxTags.map(renderTagCard)}</div>
    </>}
    {!!current.subtypes?.length && <p className="rule-note">{current.subtypes.map(t=>labelPath(t.code,current)).join('、')}。根据原文明确表达的内容选择子类。</p>}
    {auxTags.length>0 && <p className="rule-note">{auxTags.map(t=>t.code).join('、')} 仅标注文本，不进入论证关系。</p>}
    <h2 className="section-label">五种关系</h2>
    <div className="relation-guide">{current.relations.map(r=><div key={r.code}>
      <span className="relation-symbol">{['J','M'].includes(r.code)?r.code:r.symbol||r.code}</span>
      <strong>{r.name} {r.code}</strong>
      {setCandidate ? <input aria-label={r.code+' 关系定义'} value={r.description} onChange={e=>edit('relations',r,e.target.value)}/> : <p>{r.description}</p>}
      <code>{r.example||''}</code>
    </div>)}</div>
    {current.sourceText && <details className="source-text"><summary>查看导入的指南正文</summary><pre>{current.sourceText}</pre></details>}
  </>;
}

import React,{useRef,useState} from 'react';
import {documentProblem,fieldsFor,metadataFields,missingMetadata,prepareDocument} from './caseDocument';
import {resultLabel} from './casePurpose';

function OriginalText({doc,onChange}) {
  const ref=useRef(null);
  const [error,setError]=useState('');
  function useSelection() {
    const {selectionStart,selectionEnd}=ref.current;
    const text=doc.original.slice(selectionStart,selectionEnd);
    if (!text.trim()) {setError('请先在文书全文中选择裁判理由。');return;}
    setError('');onChange({...doc,text});
  }
  return <>
    <p className={doc.marker?'case-hint':'case-warning'}>
      {doc.marker ? '按“'+doc.marker+'”识别，请核对提取范围。' : '未识别裁判理由标题，已保留全文。请核对范围。'}
    </p>
    <details className="case-permissions">
      <summary>查看文书全文并调整范围</summary>
      <div className="case-detail">
        <label>文书全文<textarea ref={ref} aria-label="文书全文" className="case-source" readOnly rows="10" value={doc.original}/></label>
        <div className="case-actions">
          <button type="button" className="button" onClick={useSelection}>使用所选文字</button>
          <button type="button" className="case-link" onClick={()=>{setError('');onChange({...doc,text:doc.initialText});}}>恢复初始范围</button>
        </div>
        {error && <p role="alert" className="case-error">{error}</p>}
        {!doc.reference && <p className="case-hint">全文仅在此处供你核对，提交时只保存下方的裁判理由和案件信息。</p>}
      </div>
    </details>
  </>;
}

export function DocumentFields({doc,onChange,single=false,teaching=false}) {
  const missing=missingMetadata(doc);
  const fields=fieldsFor(doc.type);
  const titleLabel=single?'案件名称':'文书名称';
  const change=patch=>onChange({...doc,...patch});
  function extractPastedText() {
    const next=prepareDocument(doc.text,doc.title,doc.source,doc.type);
    const filled=Object.fromEntries(Object.entries(doc.metadata||{}).filter(([,v])=>v?.trim()));
    onChange({...doc,...next,metadata:{...next.metadata,...filled}});
  }
  return <>
    <div className="case-columns">
      <label>{titleLabel}<input aria-label={titleLabel} required maxLength={500} value={doc.title} onChange={e=>change({title:e.target.value})}/></label>
      <label>案例类型<select aria-label="案例类型" value={doc.type} onChange={e=>change({type:e.target.value})}>
        {[...new Set([...Object.keys(metadataFields),doc.type])].map(type=><option key={type}>{type}</option>)}
      </select></label>
    </div>
    {doc.original && <OriginalText doc={doc} onChange={onChange}/>}
    {doc.reference && <p className="case-hint">历史定稿 · {resultLabel(doc.reference)} · 指南 {doc.reference.guide.version}</p>}
    <label>裁判理由<textarea aria-label="裁判理由" required rows={single?6:5} className="case-source"
      value={doc.text} onChange={e=>change({text:e.target.value.replace(/\r\n?/g,'\n')})}/></label>
    {!doc.original && single && <div className="case-actions"><button type="button" className="button" disabled={!doc.text.trim()} onClick={extractPastedText}>从粘贴全文提取裁判理由</button></div>}
    {doc.reference && doc.reference.text!==doc.text && <p className="case-warning">
      {teaching?'原文已修改，候选需重新切割和标注。':'原文已修改，新任务将不附带历史定稿。'}原字符索引仅适用于旧原文。
    </p>}
    <label>文书来源<input aria-label="文书来源" value={doc.source || ''} maxLength={8000} required={teaching} onChange={e=>change({source:e.target.value})}/></label>
    <details className="case-permissions"><summary>案件基本信息{missing.length>0?' · '+missing.length+' 项待补充':''}</summary>
      <div className="case-detail">
        <p className="case-hint">请核对自动识别的字段。原文未载明的信息可留空。{missing.length>0 && '待补充 '+missing.join('、')}</p>
        <div className="case-columns">{fields.map(key=>{
          const props={'aria-label':key,maxLength:8000,value:doc.metadata?.[key]||'',
            onChange:e=>change({metadata:{...doc.metadata,[key]:e.target.value}})};
          return <label key={key}>{key}{['裁判要点','裁判要旨','相关法条'].includes(key)
            ? <textarea {...props} rows={4}/> : <input {...props}/>}</label>;
        })}</div>
      </div>
    </details>
  </>;
}

export function DocumentPreviewList({docs,onChange,teaching=false}) {
  return docs.map((doc,i)=>{
    const problem=documentProblem(doc,{teaching});
    const changed=doc.reference && doc.reference.text!==doc.text;
    return <details key={doc.key} className="case-subpanel">
      <summary>{i+1}. {doc.title} · {doc.type} · {doc.text.length} 字符
        {problem ? ' · '+problem : changed ? ' · 已更改历史原文' : !doc.marker ? ' · 请核对全文范围' : ''}
      </summary>
      <div className="case-detail">
        <DocumentFields doc={doc} teaching={teaching} onChange={next=>onChange(docs.map((d,n)=>i===n?next:d))}/>
        <div className="case-actions">
          <button type="button" className="case-link" onClick={()=>onChange(docs.filter(d=>d.key!==doc.key))}>移除此文书</button>
        </div>
      </div>
    </details>;
  });
}

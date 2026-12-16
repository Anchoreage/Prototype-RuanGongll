import {useAnnotationKeys} from './useAnnotationKeys';
import React, {useRef, useState} from 'react';
import {HeaderActions,useMarkDirty} from './CaseControls';
import {AdjustableWorkspace,SelectableText,MarkedText} from './MarkedText';

export function SpanList({spans,text,onRemove,onMerge,onLocate,current}) {
  if (!spans?.length) return <p className="case-hint">暂无已框选片段。</p>;
  return <ol className="case-spans">{spans.map(({start,end},index)=>
    <li key={start+'-'+end} aria-current={start===current?'true':undefined}>
      <span>{text.slice(start,end)}</span>
      <div>
        <small>[{start}, {end})</small>
        {onLocate && <button type="button" className="button" onClick={()=>onLocate(index)}
          aria-label={'定位片段 '+(index+1)}>定位</button>}
        {onMerge && index+1<spans.length && !text.slice(end,spans[index+1].start).trim() &&
          <button type="button" className="button" onClick={()=>onMerge(index)}
            aria-label={'合并片段 '+(index+1)+' 与 '+(index+2)}>与下段合并</button>}
        {onRemove && <button type="button" className="button span-remove" onClick={()=>onRemove(index)}
          aria-label={'移除片段 '+(index+1)}>移除</button>}
      </div>
    </li>)}</ol>;
}

function splitsSurrogate(text,index) {
  return index>0 && index<text.length && text.charCodeAt(index-1)>=0xD800 &&
    text.charCodeAt(index-1)<=0xDBFF && text.charCodeAt(index)>=0xDC00 && text.charCodeAt(index)<=0xDFFF;
}

export function SpanEditor({text,spans,onChange}) {
  const ref=useRef(null),mirror=useRef(null),list=useRef(null);
  const [error,setError]=useState('');
  const [current,setCurrent]=useState(null);
  function add() {
    const {selectionStart:start,selectionEnd:end}=ref.current;
    if(start===end || !text.slice(start,end).trim()){setError('请先在原文中选中一个完整片段。');return;}
    if(splitsSurrogate(text,start)||splitsSurrogate(text,end)){setError('请选中完整字符。');return;}
    if(spans.some(s=>start<s.end && end>s.start)){setError('选区与已有片段重叠，可先移除原片段再重新框选。');return;}
    setError('');setCurrent(start);
    onChange([...spans,{start,end}].sort((a,b)=>a.start-b.start));
  }
  function locate(index,fromText=false) {
    const {start,end}=spans[index];
    setCurrent(start);setError('');
    const field=ref.current;
    field.focus({preventScroll:true});
    field.setSelectionRange(start,end);
    const mark=mirror.current.querySelector('[data-start="'+start+'"]');
    const top=mark.getBoundingClientRect().top-field.getBoundingClientRect().top;
    if(top<16 || top>field.clientHeight-36)field.scrollTop+=top-field.clientHeight/3;
    if (fromText) {
      const entry=list.current.querySelectorAll('li')[index];
      const box=entry.parentElement;
      box.scrollTop+=entry.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientHeight/3;
    } else field.scrollIntoView({block:'nearest'});
  }
  function merge(index) {
    const {start}=spans[index],{end}=spans[index+1];
    setError('');setCurrent(start);
    onChange([...spans.slice(0,index),{start,end},...spans.slice(index+2)]);
  }
  function remove(index) {
    setError('');setCurrent(null);
    onChange(spans.filter((_,i)=>i!==index));
  }
  return <AdjustableWorkspace cut original={<>
    <SelectableText text={text} spans={spans} current={current} inputRef={ref} mirrorRef={mirror} onLocate={index=>locate(index,true)}/>
    <p className="case-hint">拖选文字或用 Shift 配合方向键。点击已标记文字可定位片段。</p>
    <button className="button" type="button" onClick={add}>加入所选片段</button>
    {error && <p className="case-error" role="alert">{error}</p>}
  </>} annotations={<div className="case-detail" ref={list}>
    <h3>切割片段（{spans.length}）</h3>
    <SpanList spans={spans} text={text} current={current} onRemove={remove} onMerge={merge} onLocate={locate}/>
  </div>}/>;
}

export default function CaseCut({item,user,act,busy,draftRef}) {
  const isReviewer=item.reviewerId===user.id || item.reviewerIds?.includes(user.id);
  const isAnnotator=item.annotatorIds.includes(user.id);
  const own=item.cuts?.[user.id];
  const markDirty=useMarkDirty();
  const [spans,update]=useState(()=>own?.spans || []);
  function setSpans(next){markDirty();update(next);}
  const [reason,setReason]=useState('');
  React.useImperativeHandle(draftRef,()=>({spans,reason}),[spans,reason]);
  const save=()=>{if(!busy)act('cuts',{spans,submit:false});};
  useAnnotationKeys({onSave:item.stage==='cut' && isAnnotator && !own?.submitted ? save:null});
  const entries=item.annotatorIds.map((id,index)=>({id,name:'标注员 '+String.fromCharCode(65+index),cut:item.cuts?.[id]}));
  if (item.stage==='cut' && isAnnotator) return <section className="panel case-box">
    <h2>独立切割</h2>
    {item.feedback && <p className="case-warning">裁定者反馈　{item.feedback}</p>}
    {own?.submitted ? <><p>你的切割已提交。待其余参与者完成后，裁定者将审查边界。</p><MarkedText text={item.text} spans={own.spans}/></>
    : <><SpanEditor text={item.text} spans={spans} onChange={setSpans}/>
      <p className="case-hint">请独立框选并检查遗漏。保存草稿后可继续修改，提交后由裁定者审查。</p>
      <HeaderActions><button disabled={busy} className="button" onClick={save} aria-keyshortcuts="Control+s Meta+s" title="保存草稿 (Ctrl / ⌘ + S)">保存切割草稿</button>
      <button disabled={busy||!spans.length} className="button primary" onClick={()=>act('cuts',{spans,submit:true})}>提交独立切割</button></HeaderActions></>}
  </section>;
  if (!isReviewer) return <section className="panel case-box"><h2>等待边界裁定</h2><p>完成统一后，标注者可以在相同的文本边界上独立标注。请刷新案件查看进展。</p></section>;
  const ready=item.stage==='unify';
  const eligible=item.annotatorIds.length===1 || (item.agreement!==null && item.agreement>0.8);
  return <section className="panel case-box"><h2>审查切割结果</h2>
    {ready && <p>{item.agreement==null?'单人案例由裁定者审查切割。':'切割一致性 '+(item.agreement*100).toFixed(1)+'%。任意两人一致性须超过 80% 才可统一。'}</p>}
    <div className="case-columns">{entries.map(({id,name,cut})=><div className="case-subpanel" key={id}><h3>{name}</h3>
      {cut?.submitted?<><MarkedText spans={cut.spans} text={item.text}/>{ready&&eligible && <button disabled={busy} className="button" onClick={()=>setSpans(cut.spans.map(s=>({...s})))}>采用{name}的切割</button>}</>:<p>等待提交。</p>}
    </div>)}</div>
    {ready && <><label>边界审查意见<textarea aria-label="边界审查意见" rows="2" value={reason} onChange={e=>setReason(e.target.value)} placeholder="记录分歧、遗漏或需要重切的位置"/></label>
      {eligible && <><h3>统一边界</h3><p className="case-hint">沿用一致的边界，分歧处择一，遗漏处补切，违背指南处纠正。统一稿须覆盖全部非空白原文。</p><SpanEditor text={item.text} spans={spans} onChange={setSpans}/></>}
      <div className="case-actions"><button disabled={busy||!reason.trim()} className="button" onClick={()=>act('return-cuts',{reason})}>退回切割并反馈</button>
      {eligible && <button disabled={busy||!spans.length} className="button primary" onClick={()=>act('unify',{spans,reason})}>确认统一边界</button>}</div></>}
  </section>;
}

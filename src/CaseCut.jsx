import {useEditHistory} from './EditHistory';
import {useAnnotationKeys} from './useAnnotationKeys';
import React, {useMemo, useRef, useState} from 'react';
import {useCaseChanges} from './CaseControls';
import CaseStudio,{caseRecord} from './CaseStudio';
import AnnotationEditor from './AnnotationEditor';
import {versionFromSpans} from './VersionEditor';
import {CutOptions,StudioMenu} from './StudioToolbar';
import {authorName} from './CaseTeam';
import {canUnify} from './casePurpose';
import {cutGaps} from './textEdits';
import {validateRelations} from './annotationRules';
import {autoSplitByPunctuation,pick} from './cutSelection';
import {makeId} from './makeId';
import {previewEdit,rangeError} from './editSession';
import {selectionOffsets} from './textPointer';
import BoundaryControls from './BoundaryControls';
import Dialog from './Dialog';
import SegmentDialog from './SegmentDialog';
import {AdjustableWorkspace,MarkedText} from './MarkedText';
import PracticePaper,{PaperText} from './PracticePaper';

export function SpanList({spans,text,onRemove,onMerge,onLocate,onAdjust,onSegment,current,rels=[],onInspect,saveOnInspect,More}) {
  if (!spans?.length) return <p className="case-hint">暂无已框选片段。</p>;
  const references=new Map();
  rels.forEach((r,i)=>{
    for(const id of [...r.sources,r.target]){
      if(id==null)continue;
      if(!references.has(id))references.set(id,[]);
      references.get(id).push({id:r.id,name:'r'+(i+1)});
    }
  });
  return <ol className="case-spans">{spans.map(({start,end,id},index)=>{
    const next=spans[index+1];
    const adjacent=next && !text.slice(end,next.start).trim();
    const own=references.get(id);
    const blocked=own || (adjacent && references.get(next.id));
    const edits=<>
      {onSegment && (More || start===current) && <>
        {next?.start===end && <button type="button" className="button" onClick={()=>onSegment(index,'divide')}>移动共享分界</button>}
        <button type="button" className="button" onClick={()=>onSegment(index,'split')} disabled={!!own || end-start<2}>拆分片段</button>
      </>}
      {onMerge && adjacent &&
        <button type="button" className="button" disabled={!!blocked} onClick={()=>onMerge(index)}
          aria-label={'合并片段 '+(index+1)+' 与 '+(index+2)}>与下段合并</button>}
      {onRemove && <button type="button" className="button span-remove" disabled={!!own} onClick={()=>onRemove(index)}
        aria-label={'移除片段 '+(index+1)}>移除</button>}
    </>;
    const offsets=<small>[{start}, {end})</small>;
    return <li key={start+'-'+end} aria-current={start===current?'true':undefined}>
      {More && <b>p{index+1}</b>}
      <span>{text.slice(start,end)}</span>
      {More && offsets}
      <div>
        {!More && offsets}
        {onLocate && <button type="button" className="button" onClick={()=>onLocate(index)}
          aria-label={'定位片段 '+(index+1)}>定位</button>}
        {onAdjust && <button type="button" className="button" onClick={()=>onAdjust(index)}
          aria-label={'调整片段 '+(index+1)+' 的边界'}>调整边界</button>}
        {More?<More number={index+1}>{edits}</More>:edits}
      </div>
      {blocked && <p className="case-hint">{own?'本段':'下段'}被 {blocked.map(r=>r.name).join('、')} 引用。可直接改界，合并或移除前请先调整关系。
        {onInspect && blocked.map(r=><button key={r.id} type="button" className="case-link" onClick={()=>onInspect(r.id,id)}>{saveOnInspect?'保存并查看':'查看'} {r.name}</button>)}
      </p>}
    </li>;
  })}</ol>;
}

// A modal keeps pending boundary changes out of the parent form until confirmed.
function AdjustCut({session,target,onApply,onCancel}){
  const [range,setRange]=useState({start:target.start,end:target.end});
  return <BoundaryControls modal session={session} target={target} range={range} onRange={setRange} onApply={onApply} onCancel={onCancel}/>;
}

export function SpanEditor({text,guide,spans:cuts,version,onChange,onInspect,saveOnInspect,gaps,unifying=false,returnTo,More,onAnnotate,cutView,allowAutoSplit=false}){
  const content=useRef(null),list=useRef(null),reader=useRef(null),dragged=useRef(false);
  const [error,setError]=useState('');
  const [current,setCurrent]=useState(null);
  const [pending,setPending]=useState(null);
  const [target,setTarget]=useState(null);
  const [segment,setSegment]=useState(null);
  const spans=version?.props??cuts;
  const session={text,guide,props:spans,rels:version?.rels};
  const currentSpan=spans.find(p=>p.start===current)??null;
  const selected=useMemo(()=>new Set(currentSpan?[currentSpan.id??currentSpan.start]:[]),[currentSpan]);
  const additions=useMemo(()=>allowAutoSplit===true?autoSplitByPunctuation(text,spans):[],[allowAutoSplit,text,spans]);
  gaps??=spans.length?cutGaps(text,spans):[];
  const gap=gaps.find(g=>g.index>0 && g.index<spans.length) || gaps[0];
  function reset(){
    setCurrent(null);setPending(null);setError('');
    window.getSelection()?.removeAllRanges();
  }
  function apply(after,start){
    setError('');setCurrent(start??null);setPending(null);setTarget(null);setSegment(null);
    onChange(version?after:after.props);
  }
  function edit(operation,start){
    const {after,error}=previewEdit(session,operation);
    if(error){setError(error);return;}
    apply(after,start);
    return after;
  }
  function autoSplit(){
    if(allowAutoSplit!==true || !additions.length)return;
    // Research cuts store only offsets. Candidate drafts share a single
    // ID namespace with relations and must preserve all existing references.
    const links=new Set(version?.rels?.map(r=>r.id));
    const fresh=additions.map(p=>{
      if(!version)return {start:p.start,end:p.end};
      return links.has(p.id)?{...p,id:makeId()}:p;
    });
    const props=[...spans,...fresh].sort((a,b)=>a.start-b.start);
    const problem=version && validateRelations(props,version.rels??[],{guide});
    if(problem){setError(problem);return;}
    apply({...version,props},fresh[0].start);
  }
  function locate(index,fromText=false){
    const span=spans[index];
    if(!span)return;
    reader.current?.clear();
    reader.current?.collapse();
    setCurrent(span.start);setPending(null);setError('');
    if(fromText){
      const entry=list.current?.querySelectorAll('li')[index];
      if(entry){
        const box=entry.parentElement;
        box.scrollTop+=entry.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientHeight/3;
      }
    }else content.current?.scrollIntoView({block:'nearest'});
  }
  function locateKey(key){
    const index=spans.findIndex(p=>(p.id??p.start)===key);
    if(index!==-1)locate(index,true);
  }
  function pickText(){
    if(reader.current?.expanded)return;
    const offsets=selectionOffsets(content.current);
    if(!offsets)return;
    dragged.current=true;
    window.getSelection()?.removeAllRanges();
    const picked=pick(text,offsets.start,offsets.end-1,spans,true);
    const problem=picked.error || rangeError(text,picked);
    if(problem){setError(problem);setPending(null);return;}
    reader.current?.clear();
    setCurrent(null);setError('');
    setPending({...picked,owner:spans});
  }
  function commitPending(){
    if(!pending || pending.owner!==spans)return;
    edit({kind:'add',id:makeId(),range:pending},pending.start);
  }
  useAnnotationKeys({onClear:()=>{
    if(reader.current?.expanded){reader.current.collapse();return;}
    if(!document.querySelector('.lesson-cut-options:popover-open')){reader.current?.clear();reset();}
  }});
  React.useEffect(()=>{
    if(!returnTo)return;
    const index=spans.findIndex(p=>p.id===returnTo);
    if(index!==-1)locate(index,true);
    else setError('原片段已变更，请重新选择。');
  },[returnTo]);
  function includePunctuation(){
    const piece=spans[Math.max(0,gap.index-1)];
    const range=gap.index?{start:piece.start,end:gap.end}:{start:gap.start,end:piece.end};
    edit({kind:'adjust',target:piece,range},range.start);
  }
  const activePending=pending && pending.owner===spans?pending:null;
  const punctuation=gap && /^\p{P}+$/u.test(gap.value);
  const trailing=gap?.index===spans.length;
  const progress=trailing && !punctuation && !unifying;
  const sample=gap && [...gap.value.slice(0,30)].slice(0,14).join('');
  const notice=gap && <div className="case-actions cut-gap" data-progress={progress||undefined} role="status">
    <span>{progress?'文末仍有原文未切割':gaps.length+' 处未切 · '+(trailing?'文末':gap.index?'第 '+gap.index+'、'+(gap.index+1)+' 段之间':'文首')+
      '「'+sample+(sample.length<gap.value.length?'…':'')+'」'}</span>
    <button type="button" className="case-link" onClick={()=>{
      reader.current?.showGap(gap);
      content.current?.scrollIntoView({block:'center'});
    }}>定位未切原文</button>
    {punctuation && <button type="button" className="button" onClick={includePunctuation}>{gap.index?'并入前段':'并入后段'}</button>}
  </div>;
  return <><AdjustableWorkspace cut original={<PracticePaper ref={reader} content={content} session={session}
    current={currentSpan} selected={selected} editable adjusting={!!target} selecting={!!activePending}
    dragged={dragged} onDrag={pickText} onLocate={locateKey} reset={reset}
    apply={(after,_msg,startOffset)=>apply(after,startOffset)} adjust={()=>setTarget(currentSpan)}
    autoSplit={allowAutoSplit===true?{disabled:!additions.length,onClick:autoSplit}:null}
    actionExtra={activePending?<>
      <span className="cut-preview" role="status">将加入「{text.slice(activePending.start,activePending.end)}」</span>
      <button type="button" onClick={commitPending}>加入所选片段</button>
    </>:null}
    onConfirmSelection={activePending?commitPending:null}
    onAnnotate={onAnnotate} scrollCache={cutView}
    details={<>{error && <p className="case-error" role="alert">{error}</p>}{!unifying && notice}</>}>
    <PaperText session={session} current={currentSpan} selected={selected} preview={activePending} editable/>
  </PracticePaper>} annotations={<div className="case-detail" ref={list}>
    <h3>切割片段（{spans.length}）</h3>
    <SpanList spans={spans} text={text} current={current} onLocate={locate} rels={session.rels} More={More}
      onRemove={i=>edit({kind:'remove',target:spans[i]},null)}
      onSegment={(i,kind)=>setSegment({target:spans[i],kind})}
      onMerge={i=>spans[i].label || spans[i+1].label?setSegment({target:spans[i],kind:'merge'}):
        edit({kind:'merge',target:spans[i],id:makeId()},spans[i].start)}
      onAdjust={i=>setTarget(spans[i])} onInspect={onInspect} saveOnInspect={saveOnInspect}/>
  </div>}/>
    {segment && <SegmentDialog session={session} {...segment} onCancel={()=>setSegment(null)} onApply={apply}/>}
    {target && <AdjustCut session={session} target={target} onCancel={()=>setTarget(null)}
      onApply={apply}/>}
    {unifying && notice}
  </>;
}

export default function CaseCut({item,user,act,busy,draftRef}) {
  const isReviewer=item.reviewerId===user.id || item.reviewerIds?.includes(user.id);
  const isAnnotator=item.annotatorIds.includes(user.id);
  const own=item.cuts?.[user.id];
  // IDs live only in this editor so a moving boundary keeps its selection.
  // Research drafts, conflict copies and decisions contain offsets only.
  const history=useEditHistory(()=>versionFromSpans(own?.spans||[]),
    busy || (item.stage==='cut'?own?.submitted||!isAnnotator:!isReviewer||!canUnify(item)),null,{shortcuts:false});
  const {value:version}=history;
  const spans=useMemo(()=>version.props.map(({start,end})=>({start,end})),[version.props]);
  const editor=useRef(null);
  const gaps=React.useMemo(()=>spans.length?cutGaps(item.text,spans):[],[item.text,spans]);
  const [reason,setReason]=useState('');
  const [confirmation,setConfirmation]=useState(null);
  const cancel=()=>setConfirmation(null);
  useCaseChanges(history.dirty || !!reason);
  React.useImperativeHandle(draftRef,()=>({spans,reason}),[spans,reason]);
  const save=()=>{if(!busy)act('cuts',{spans,submit:false},history);};
  if (isAnnotator && own?.submitted && (item.stage==='cut' || (item.stage==='unify' && !isReviewer))) {
    return <section className="panel case-box">
      <h2>{item.stage==='cut'?'独立切割':'等待边界裁定'}</h2>
      {item.feedback && <p className="case-warning">裁定者反馈　{item.feedback}</p>}
      <p>{item.stage==='cut'?'你的切割已提交。待其余参与者完成后，裁定者将审查边界。':'你的切割已提交。裁定者正在审查边界，请刷新案件查看进展。'}</p>
      <MarkedText text={item.text} spans={own.spans}/>
      <details>
        <summary>查看已提交的切割片段（{own.spans.length} 段）</summary>
        <SpanList spans={own.spans} text={item.text}/>
      </details>
    </section>;
  }
  if (item.stage==='cut' && isAnnotator) return <>
    <CaseStudio {...{item,user,history,busy,save}} canSubmit={!!spans.length} submit={()=>setConfirmation('cuts')}/>
    {confirmation==='cuts' && <Dialog title="确认提交独立切割" busy={busy} onClose={cancel}>
      <p>共切割 <strong>{spans.length} 段</strong></p>
      {gaps.length?<p className="case-warning" style={{color:'var(--amber)'}}>仍有 {gaps.length} 处非空白原文未切割</p>
        :<p className="case-success">原文已全部覆盖</p>}
      <p>提交后本轮独立切割将锁定，等待裁定者审查统一边界。</p>
      <div className="dialog-actions">
        <button type="button" className="button" disabled={busy} onClick={cancel}>取消</button>
        <button type="button" className="button primary" disabled={busy} onClick={()=>{
          cancel();
          act('cuts',{spans,submit:true},history);
        }}>确认提交</button>
      </div>
    </Dialog>}
  </>;
  if (!isReviewer) return <section className="panel case-box"><h2>{item.stage==='cut'?'等待标注员提交切割':'等待边界裁定'}</h2>
    <p>全部标注员提交切割后，裁定者才能统一边界。请刷新案件查看进展。</p></section>;
  const ready=item.stage==='unify';
  const eligible=canUnify(item);
  const entries=item.annotatorIds.map((id,index)=>({id,name:authorName(index),cut:item.cuts?.[id]}));
  return <section className="panel case-box"><h2>审查切割结果</h2>
    {ready && <p>{item.agreement==null?'单稿由裁定者人工审查。':'切割一致性 '+(item.agreement*100).toFixed(1)+'%。'+
      (item.purpose==='team-pilot'?'团队试标保留各人的原始切割。可记录分歧并统一边界，继续比较要素与关系。':'任意两人一致性须超过 80% 才可统一。')}</p>}
    <div className="case-columns">{entries.map(({id,name,cut})=><div className="case-subpanel" key={id}><h3>{name}</h3>
      {cut?.submitted?<><MarkedText spans={cut.spans} text={item.text}/>{ready&&eligible && <button disabled={busy} className="button" onClick={()=>{if(editor.current.ready())history.change(versionFromSpans(cut.spans));}}>采用{name} 的切割</button>}</>:<p>等待提交。</p>}
    </div>)}</div>
    {ready && <><label>边界审查意见<textarea aria-label="边界审查意见" rows="2" maxLength={5000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="记录分歧、遗漏或需要重切的位置"/></label>
      {eligible && <AnnotationEditor ref={editor} title={item.title} text={item.text} guide={item.guide}
        actorId={user.id} recordId={caseRecord(item)} scope="cut" stageTitle="统一边界"
        version={version} disabled={busy} onChange={history.change} undo={history.undo} redo={history.redo}
        status={gaps.length?gaps.length+' 处原文未切割':null}
        options={pending=><StudioMenu label="边界选项">
          <CutOptions editor={editor} text={item.text} props={version.props} pending={pending}/>
        </StudioMenu>}/>}
      <div className="case-actions"><button disabled={busy||!reason.trim()} className="button" onClick={()=>act('return-cuts',{reason})}>退回切割并反馈</button>
      {eligible && <button disabled={busy||!spans.length||!!gaps.length} className="button primary" onClick={()=>{if(editor.current.ready())setConfirmation('unify');}}>确认统一边界</button>}</div>
      {eligible && confirmation==='unify' && <Dialog title="确认统一边界" busy={busy} onClose={cancel}>
        <p>统一稿共 <strong>{spans.length} 段</strong>，确认后将用于要素标注。</p>
        <p className="case-warning" style={{maxHeight:'30vh',overflow:'auto'}}>边界审查意见　{reason.trim() || '未填写'}</p>
        <div className="dialog-actions">
          <button type="button" className="button" disabled={busy} onClick={cancel}>取消</button>
          <button type="button" className="button primary" disabled={busy} onClick={()=>{
            cancel();
            act('unify',{spans,reason});
          }}>确认统一</button>
        </div>
      </Dialog>}</>}
  </section>;
}

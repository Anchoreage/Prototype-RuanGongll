import React,{useRef,useState} from 'react';
import {VersionEditor,VersionView,Figures,versionFromSpans} from './VersionEditor';
import {EditHistory,useEditHistory} from './EditHistory';
import {useCaseChanges} from './CaseControls';
import CaseComparison from './CaseComparison';
import ReviewRecheck from './ReviewRecheck';
import {resumeReview,correctionRounds} from './reviewDelta';
import {reviewFocus} from './reviewFocus';
import {reviewModel,decideReview} from './reviewConsensus';
import ReviewChoices from './ReviewChoices';
import {useReturnLocations} from './CorrectionFeedback';
import {adoptReviewRow} from './reviewComparison';
import {validateRelations} from './annotationRules';
import Icon from './Icon';
import './adjudicate.css';

const letter=i=>i<0?'未知':i<26?String.fromCharCode(65+i):String(i+1);

export default function Adjudicate({item,user,act,busy,draftRef}) {
  const authors=item.annotatorIds;
  const [leftId,setLeft]=useState(authors[0]);
  const [rightId,setRight]=useState(authors[1]);
  const [inspecting,setInspecting]=useState(()=>correctionRounds(item,'annotations')[0]?.id);
  const model=React.useMemo(()=>authors.length>1?reviewModel(item):null,[item,authors]);
  const [resumed]=useState(()=>model && resumeReview(model));
  const [result,setResult]=useState(resumed?.result);
  const initialSource=item.reviewSnapshot && model?'itemized':'';
  const [source,setSource]=useState(initialSource);
  const [last,setLast]=useState(null);
  const [expertOpinion,setExpertOpinion]=useState('');
  const [reason,setReason]=useState('');
  const [pairOnly,setPairOnly]=useState(false);
  const [pendingOnly,setPendingOnly]=useState(false);
  const [detail,setDetail]=useState(null);
  const [returnMode,setReturnMode]=useState(false);
  const [targets,setTargets]=useState([]);
  const [returnReason,setReturnReason]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const top=useRef(null),editor=useRef(null),graph=useRef(null),opinion=useRef(null);
  const name=id=>letter(authors.indexOf(id));
  const left=authors.includes(leftId)?leftId:authors[0];
  const right=authors.includes(rightId)&&rightId!==left?rightId:authors.find(id=>id!==left);
  const visible=right?[left,right]:[left];
  const returning=targets.filter(id=>authors.includes(id));
  const refs=useReturnLocations(item,'annotations',returning);
  const chosen=authors.includes(source)?source:'';
  const history=useEditHistory(()=>null,busy || !!detail || returnMode || source!=='custom',feedback);
  const draft=history.value;
  useCaseChanges(!!(draft || source!==initialSource || result!==resumed?.result ||
    reason || expertOpinion || returnReason || returning.length || refs.attached));
  const editing=source==='custom' && !!draft;
  const itemized=source==='itemized';
  const incomplete=itemized && !!(result.pending.length||result.waiting.length);
  const sourceLabel=itemized?'逐项裁定':editing?'重标稿':chosen?'版本 '+name(chosen):'尚未选择定稿';
  // A hidden relabeling draft and the two sets of opinions are independent.
  // Keep all of them in the recoverable copy, regardless of the current tab.
  React.useImperativeHandle(draftRef,()=>{
    const active=itemized?result.version:editing?draft:item.annotations[chosen];
    return {
      props:active?.props,rels:active?.rels,relabelDraft:editing?undefined:draft??undefined,
      itemReview:result?.record,sourceUserId:chosen||null,sourceLabel,
      expertOpinion,reason,returnMode,targets,returnReason,locations:refs.locations
    };
  });
  function feedback(message='') { setError('');setNotice(message); }
  function decisionMode(sendBack){
    if(sendBack && right && !returnMode)refs.attach();
    setDetail(null);setReturnMode(sendBack);
    feedback();
    requestAnimationFrame(()=>{
      const field=opinion.current;
      const section=field?.closest('.rv-return,.rv-opinions');
      section?.scrollIntoView({block:'center'});
      (section?.querySelector('input')||field)?.focus({preventScroll:true});
    });
  }
  function changeSide(id,index) {
    feedback();
    if(index===0){if(id===right)setRight(left);setLeft(id);}
    else {if(id===left)setLeft(right);setRight(id);}
  }
  function choose(id) {
    setReturnMode(false);setSource(id);setLast(null);feedback();
  }
  function replace(value) {
    if(draft && !window.confirm('重新开始会覆盖当前重标稿，确定继续吗？'))return;
    history.reset(versionFromSpans(item.unified,value));
    choose('custom');
    requestAnimationFrame(()=>editor.current?.scrollIntoView({block:'start'}));
  }
  function locate(key) {
    const entry=model.entries.get(key);
    refs.selection.select(reviewFocus(entry));
    setInspecting(null);
  }
  function inspect(key) {
    if(key)locate(key);
    setDetail(key);
    feedback();
  }
  function startReview() {
    const entry=model.entries.get(refs.selection.focus?.key);
    const first=entry && !entry.agreed?entry:result.pending[0]||model.disputes[0];
    if(first)locate(first.key);
    setPairOnly(false);choose('itemized');
  }
  function decide(key,choice) {
    locate(key);
    try{
      const next=decideReview(model,result,key,choice);
      if(next===result && itemized)return;
      setLast({result,source,key});setResult(next);setSource('itemized');setReturnMode(false);
      feedback(next.pending.length?'':'已处理全部分歧。');
    }catch(e){setNotice('');setError(e.message);}
  }
  function adopt(row,side) {
    if(editing){
      // Only an explicitly started, independent relabeling draft accepts
      // subtree copies. It never becomes a decision for the all-author queue.
      const next=adoptReviewRow(draft,row,side,item.guide);
      if(next.error){setNotice('');setError(next.error);return;}
      if(next.version===draft){feedback('已与重标稿一致。');return;}
      history.change(next.version);
      feedback('已更新自由重标稿。');return;
    }
    const node=row[side];
    const key=node?.key||(row.left||row.right).key;
    if(model.entries.get(key)?.agreed){feedback('全部提交已一致。');return;}
    decide(key,node?{author:side==='left'?left:right}:{skip:true});
  }
  function undo() {
    if(detail && detail!==last.key)inspect(last.key);
    setResult(last.result);setSource(last.source);setLast(null);
    feedback('已撤销上次采纳。');
  }
  function submit() {
    if(!reason.trim()){setError('请填写裁定理由。');return;}
    if(incomplete){setError('请处理剩余分歧。');return;}
    if(!chosen && !editing && !itemized){setError('请选择一个标注版本或重新标注。');return;}
    if(editing) {
      if(!graph.current.ready())return;
      if(draft.props.some(p=>!p.label)){setError('重标版本须为每个片段赋予标签。');return;}
      const problem=validateRelations(draft.props,draft.rels,{guide:item.guide});
      if(problem){setError(problem);return;}
    }
    feedback();
    act('finalize',{...(itemized?{itemReview:result.record}:editing?draft:{sourceUserId:chosen}),reason,expertOpinion});
  }
  const compare=pairOnly || returnMode;
  function side(i) {
    return <select aria-label={i?'右侧版本':'左侧版本'} title={'第 '+item.annotations[visible[i]].version+' 版'} value={visible[i]} onChange={e=>changeSide(e.target.value,i)}>
      {authors.map(uid=><option key={uid} value={uid}>{name(uid)} 稿{compare?' · v'+item.annotations[uid].version:''}</option>)}
    </select>;
  }
  const swap=<button type="button" className="rv-swap" aria-label="互换左右版本" onClick={()=>changeSide(right,0)}>⇄</button>;
  return <section className="panel case-box rv-panel" ref={top} data-detail={detail?true:undefined}>
    <div className="rv-line">
      <h2>独立稿裁定</h2>
    </div>
    <ReviewRecheck item={item} kind="annotations" selection={refs.selection} inspecting={inspecting} onAuthor={setInspecting}>
      {right && <>
        <div className="rv-line rv-scope">
          {compare?<div className="rv-selectors">{side(0)}{swap}{side(1)}</div>:
            <div className="case-actions">
              <button type="button" className={'button'+(pendingOnly?' primary':'')} aria-pressed={pendingOnly}
                onClick={()=>setPendingOnly(!pendingOnly)}>只看待裁 {result.pending.length}</button>
              <span>{authors.length} 份独立稿 · {model.rows.length-model.disputes.length} 项一致</span>
              {!!result.waiting.length && <span>暂缓引用 {result.waiting.length}</span>}
            </div>}
          {!returnMode && <div className="case-actions">
            {!compare && swap}
            <button type="button" className="case-link" onClick={()=>{setPairOnly(!pairOnly);feedback();}}>
              {compare?'全员对照':'两稿细查'}</button>
            {!itemized && (!!source || !model.disputes.length) && <button type="button" className="case-link" onClick={startReview}>
              {Object.keys(result.choices).length?'继续逐项裁定':'逐项裁定'}</button>}
          </div>}
        </div>
        {compare?<CaseComparison key={left+'-'+right} text={item.text} guide={item.guide}
          reference={item.annotations[left]} submitted={item.annotations[right]}
          referenceTitle={'版本 '+name(left)} submittedTitle={'版本 '+name(right)}
          title="独立提交对照" selection={refs.selection} onAdopt={returnMode?undefined:adopt}
          draft={itemized?result.version:editing?draft:null} decisions={itemized?result.choices:null}/>:
          <ReviewChoices model={model} result={result} name={name} visible={visible} side={side}
            pendingOnly={pendingOnly} showAll={()=>setPendingOnly(false)} focus={refs.selection.focus}
            current={model.entries.get(detail)} inspect={inspect} decide={decide} recheck={resumed.recheck}
            undo={last?undo:null} error={error} notice={notice} onReturn={()=>decisionMode(true)}/>}
      </>}
    </ReviewRecheck>
    <details className="rv-complete"><summary>查看完整裁判理由</summary><p className="case-original">{item.text}</p></details>
    {!returnMode && <>
    {itemized && <details className="rv-complete"><summary>查看逐项裁定稿 · {result.version.props.filter(p=>p.label).length}/{result.version.props.length} 个标签 · {result.version.rels.length} 条关系</summary>
      <VersionView version={result.version} text={item.text} guide={item.guide}/>
      <button type="button" className="button" onClick={()=>replace(result.version)}>以当前裁定稿自由重标</button>
    </details>}
    <div className="rv-versions">
      {(inspecting?[inspecting]:visible).map(id=>{
        const v=item.annotations[id];
        return <div className="rv-version" key={id}>
          <div className="rv-line"><h3>标注员 {name(id)}</h3><small>{v.props.length} 个要素 · {v.rels.length} 条关系</small></div>
          {right?<details><summary>完整提交 · 第 {v.version} 版</summary>
            <VersionView version={v} text={item.text} guide={item.guide}/></details>:
            <VersionView version={v} text={item.text} guide={item.guide}/>}
          <details><summary>核对版本 {name(id)} 的论证图</summary>
            <Figures props={v.props} rels={v.rels} guide={item.guide}/></details>
          <div className="case-actions">
            <button type="button" className={'button rv-adopt'+(chosen===id?' primary':'')} aria-pressed={chosen===id}
              onClick={()=>choose(id)}>
              <Icon name={chosen===id?'check':'judge'} size={16}/>采用版本 {name(id)}
            </button>
            <button className="button" type="button" onClick={()=>replace(v)}>以此版本重标</button>
          </div>
        </div>;
      })}
    </div>
    <div className="rv-line rv-restart">
      <div className="case-actions">
        <button type="button" className="button" onClick={()=>replace()}>从空白版本重标</button>
        {draft && !editing && <button className="button" type="button" onClick={()=>choose('custom')}>继续编辑重标稿</button>}
      </div>
    </div>
    {editing && <div ref={editor} className="rv-editor">
      <div className="rv-line">
        <h3>重标稿</h3>
        <span>{draft.props.filter(p=>p.label).length} / {draft.props.length} 个要素已标注 · {draft.rels.length} 条关系</span>
        <EditHistory history={history}/>
      </div>
      <VersionEditor ref={graph} item={item} actorId={user.id} version={draft} busy={busy} setVersion={history.change}/>
    </div>}
    </>}
    {returnMode ? <fieldset className="rv-return" disabled={busy}>
      <legend>退回修正</legend>
      <div className="case-actions">
        {authors.map(id=><label className="teaching-confirm" key={id}>
          <input type="checkbox" checked={returning.includes(id)} onChange={e=>{
            setTargets(e.target.checked?[...returning,id]:returning.filter(x=>x!==id));feedback();
          }}/>退回标注员 {name(id)} 的关系稿</label>)}
      </div>
      {right && refs.chips}
      <label className="rv-return-reason">裁定理由（退回意见）
        <textarea ref={opinion} aria-label="裁定理由" rows={3} maxLength={5000} value={returnReason}
          placeholder="写明需要修改的关系及理由" onChange={e=>setReturnReason(e.target.value)}/>
      </label>
      <div className="rv-line">
        <p className="rv-note" aria-live="polite">{returning.length
          ? '将退回 '+returning.length+' 份关系稿，其余提交保持锁定。'
          : '勾选需修改的关系稿并填写退回意见，再提交反馈。'}</p>
        <button type="button" className={'button'+(returning.length?' primary':'')}
          disabled={!returning.length || !returnReason.trim()}
          onClick={()=>act('return-annotations',{targets:returning,reason:returnReason,locations:refs.locations,
            itemReview:result && Object.keys(result.choices).length?result.record:undefined})}>退回关系并反馈</button>
      </div>
    </fieldset> : <div className="rv-opinions">
      <label>裁定理由<textarea ref={opinion} aria-label="裁定理由" rows={3} maxLength={5000} value={reason}
        placeholder="说明采纳、修订或重标的依据" onChange={e=>setReason(e.target.value)}/></label>
      <label>专家复核意见（选填，随定稿导出）<textarea rows={3} maxLength={5000}
        value={expertOpinion} onChange={e=>setExpertOpinion(e.target.value)}/></label>
    </div>}
    <div className="rv-footer">
      {error && <p className="case-error" role="alert">{error}</p>}
      <div className="rv-line">
        <div className="case-actions">
          <div className="rv-mode" role="group" aria-label="裁定操作">
            <button type="button" aria-pressed={!returnMode} onClick={()=>decisionMode(false)}>定稿提交</button>
            <button type="button" aria-pressed={returnMode} onClick={()=>decisionMode(true)}>退回修正</button>
          </div>
          <strong>{returnMode?'已选 '+returning.length+' 份':sourceLabel}</strong>
          {notice && <span role="status">{notice}</span>}
          {last && !returnMode && <button type="button" className="button" onClick={undo}>撤销上次采纳</button>}
          {editing && !returnMode && <button type="button" className="button"
            onClick={()=>editor.current?.scrollIntoView({block:'start'})}>查看重标稿</button>}
        </div>
        <div className="case-actions">
          {right && <button className="button" type="button" onClick={()=>top.current.scrollIntoView({block:'start'})}>回到顶部</button>}
          {returnMode
            ? <button type="button" className="button" onClick={()=>opinion.current.focus()}>填写退回意见</button>
            : <>
              {!reason.trim() && <button type="button" className="button" onClick={()=>opinion.current.focus()}>填写裁定理由</button>}
              <button type="button" className="button primary" disabled={busy||incomplete||(!chosen&&!editing&&!itemized)||!reason.trim()}
                onClick={submit}>确认定稿并锁定</button>
            </>}
        </div>
      </div>
    </div>
  </section>;
}

import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createDraftWriter} from './draftWriter';
import {useAnnotationKeys} from './useAnnotationKeys';
import {GuideRules} from './GuideLibrary';
import {Drawer,useUnsavedChanges} from './SharedUI';
import {Status} from './TeachingUI';
import {taskAudience,taskStatus} from './teachingProgress';
import {caseRequest} from './CaseApi';
import {identityIndex,isPropositionLabel,labelBase,numbering,relationBase,validateRelations} from './annotationRules';
import {AdjustableWorkspace,orderedSpans} from './MarkedText';
import PracticePaper from './PracticePaper';
import usePracticePosition from './usePracticePosition';
import {showRange} from './AnnotationSource';
import {pick} from './cutSelection';
import {previewEdit,selectedSpan} from './editSession';
import {makeId} from './makeId';
import BoundaryControls from './BoundaryControls';
import SegmentDialog from './SegmentDialog';
import LabelBoard,{useLabelBrush,useLabelSelection} from './LabelBoard';
import {labelChildren} from './labelGuidance';
import {useRelationDraft} from './useRelationDraft';
import RelationPanel from './RelationPanel';
import GraphEditor from './GraphEditor';
import ArgumentRoles from './ArgumentRoles.jsx';
import Icon from './Icon';
import TeachingFeedback from './TeachingFeedback';
import LectureLaunch from './LectureLaunch';
import {Figures,VersionView} from './VersionEditor';
import DraftConflict from './DraftConflict';
import {CopyNotice,TextEditor} from './TemporaryText';
import {cutGaps} from './textEdits';
import {useEditHistory,EditHistory} from './EditHistory';
import Dialog from './Dialog';
import './practice.css';
import './assignment.css';

export default function Assignment({id,token,onExit,onBack,user,identity,onAssign}) {
  const [reload,setReload]=useState(0);
  const [record,setRecord]=useState(null);
  const [conflict,setConflict]=useState(null);
  const [busy,setBusy]=useState(false);
  const submittedDraft=useRef(null);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const lock=useRef(false);
  const path='/standards/'+encodeURIComponent(id);
  function report(e){if(e.status===401)onExit();else setError(e.message);}
  async function load(signal){
    const data=await caseRequest(path,token,'GET',undefined,signal);
    if(!taskAudience(data.standard,identity,user))throw Error('当前身份无法打开这份作业。请先切换身份。');
    if(!signal?.aborted)setRecord(data);
  }
  useEffect(()=>{
    const ctrl=new AbortController();
    load(ctrl.signal).catch(e=>{if(!ctrl.signal.aborted)report(e);});
    return ()=>ctrl.abort();
  },[id,token]);
  async function update(action,data,successMessage,auto=false) {
    if(lock.current || conflict)return false;
    lock.current=true;if(!auto)setBusy(true);setError('');setMessage('');
    try {
      const result=await caseRequest(path+'/'+action,token,'POST',data);
      setRecord(result);
      setMessage(successMessage);return result;
    }catch(e){
      if(e.status===409 && action==='attempt'){
        try{
          const latest=await caseRequest(path,token);
          if(latest.attempt?.revision!==data.revision){
            setConflict({latest,local:auto?submittedDraft.current||data:data});
            return false;
          }
        }catch(reloadError){report(reloadError);return false;}
      }
      report(e);return false;
    }finally{lock.current=false;setBusy(false);}
  }
  const {standard,attempt}=record || {};
  const back=<button className="button" disabled={busy} onClick={onBack}>{identity==='teacher'?'返回教学管理':'返回我的作业'}</button>;
  return <div className="case-detail assignment" data-draft={attempt?.status==='draft'||undefined}>
    {attempt?.status!=='draft' && <div className="case-bar">{back}
      <span className="teach-save-status" role="status">{message}</span>
    </div>}
    {error && <p className="case-error" role="alert">{error}</p>}
    {standard ? <>
      {conflict && <DraftConflict guide={standard.guide} title={standard.title} text={standard.text} local={conflict.local}
        remote={conflict.latest.attempt} onReload={()=>{setRecord(conflict.latest);setReload(n=>n+1);setConflict(null);}}/>}
      <section className="panel case-box teach-detail-title">{attempt?.status==='draft' && back}<div className="case-bar"><h1>{standard.title}</h1>{standard.managedByMe?<span>我发布的任务</span>:<Status value={taskStatus(standard)}/>}</div>
        <Instructions standard={standard}/>
        {standard.managedByMe && <PublishedTask key={standard.id} standard={standard} token={token} onAssign={onAssign} onExit={onExit}/>}
        {!attempt && (standard.canClaim ? <div className="case-actions"><button className="button primary" disabled={busy} onClick={()=>update('claim',{},'已领取作业。')}>领取作业</button></div> : !standard.managedByMe && <p>{standard.claimRestriction}</p>)}
      </section>
      {attempt && <CopyNotice standard={standard} attempt={attempt}/>}
      {attempt?.status==='submitted' ? <><AnswerSteps/><TeachingFeedback guide={standard.guide} feedback={attempt.feedback}
        text={standard.text} answerText={attempt.text || standard.text} expectedGraph={record.standardAnswer} actualGraph={attempt}/></> :
       attempt && <AttemptEditor key={reload} actorId={user.id} record={record} draftRef={submittedDraft}
         busy={busy||!!conflict} save={(data,auto)=>update('attempt',data,data.submit?'作业已提交并锁定。':'',auto)}/>}
    </> : !error && <p role="status">正在读取教学任务…</p>}
  </div>;
}

export function PublishedGraph({lesson}) {
  const {props,rels,guide,text,elementReasons={},relationReasons={}}=lesson;
  const numbers=numbering(props,rels);
  const notes=[...props,...rels].filter(n=>elementReasons[n.id]||relationReasons[n.id]);
  return <>
    <Figures guide={guide} props={props} rels={rels}/>
    <VersionView version={lesson} text={text}/>
    {!!notes.length && <section><h3>教学解析 / 讲评提示</h3>
      <dl className="case-meta">{notes.map(({id})=><React.Fragment key={id}>
        <dt>{numbers[id]}</dt><dd>{elementReasons[id]||relationReasons[id]}</dd>
      </React.Fragment>)}</dl>
    </section>}
  </>;
}

function PublishedTask({standard,token,onAssign,onExit}) {
  const [lesson,setLesson]=useState(null),[error,setError]=useState('');
  const [preview,setPreview]=useState(false);
  const {id}=standard;
  useEffect(()=>{
    const ctrl=new AbortController();
    caseRequest('/teaching/standards/'+encodeURIComponent(id)+'/lesson',token,'GET',undefined,ctrl.signal)
      .then(data=>{if(!ctrl.signal.aborted)setLesson(data.lesson);})
      .catch(e=>{
        if(ctrl.signal.aborted)return;
        if(e.status===401)onExit();else setError(e.message);
      });
    return ()=>ctrl.abort();
  },[id,token]);
  return <>
    <details><summary>查看题面原文</summary><p className="case-original">{standard.text}</p></details>
    <div className="case-actions">
      <button className="button primary" onClick={()=>onAssign(id)}>分派此版本</button>
      {lesson && <LectureLaunch lesson={lesson} token={token} label="演示此图（课堂讲解）"/>}
      <a className="teach-link" href={'#teaching/progress-'+encodeURIComponent(id)}>查看分派进度</a>
      {error?<span className="case-error" role="alert">{error}</span>:!lesson && <span role="status">正在读取标准论证图…</span>}
    </div>
    {lesson && <details onToggle={e=>setPreview(e.currentTarget.open)}>
      <summary>查看标准论证图与要点</summary>
      {preview && <PublishedGraph lesson={lesson}/>}
    </details>}
  </>;
}

function Instructions({standard}){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className="button assignment-instructions" aria-haspopup="dialog" aria-expanded={open}
      onClick={()=>setOpen(true)}>任务要求与指南</button>
    {open && <Drawer title="任务要求与指南" onClose={()=>setOpen(false)}>
      <p>{standard.type} · {standard.teacherName} · 标准版本 {standard.version} · 指南 {standard.guide.version}</p>
      {standard.instructions && <p className="case-original">{standard.instructions}</p>}
      <GuideRules guide={standard.guide}/>
    </Drawer>}
  </>;
}

// Kept for submitted answers and the teacher's local rehearsal.
export function AnswerSteps(){
  return <ol className="teach-steps" aria-label="作答进度">
    <li>作答完成</li><li aria-current="step">反馈</li>
  </ol>;
}

function completion({props,rels},text,guide){
  const used=new Set(rels.flatMap(r=>[...r.sources,r.target]));
  return {
    gaps:cutGaps(text,props),
    missing:props.filter(p=>!p.label),
    isolated:props.filter(p=>isPropositionLabel(p.label,guide) && !used.has(p.id)),
    nums:numbering(props,rels)
  };
}

function AnswerChecklist({version,progress,onGap,onMissing}){
  const {props,rels}=version;
  const {gaps,missing,isolated}=progress;
  const labeled=props.length-missing.length;
  return <div className="answer-checklist" role="group" aria-label="作答进度">
    <span>已切 {props.length} 段
      {!!gaps.length && <button type="button" title="定位下一处未切原文" onClick={()=>onGap()}>{gaps.length} 处未切</button>}
    </span>
    <button type="button" title={missing.length?'定位下一处未标注要素':'没有待标注要素'}
      disabled={!missing.length} onClick={onMissing}>已标 {labeled}/{props.length}</button>
    <span>关系 {rels.length} 条{!!props.length && <small>{isolated.length} 项未连线</small>}</span>
  </div>;
}

function AnswerReview({version,progress,guide,onGap,onProp,onClose,submit,busy,rehearsal}){
  const {props,rels}=version;
  const {gaps,missing,isolated,nums}=progress;
  const invalid=validateRelations(props,rels,{guide});
  // A match to the representative also covers GM-L members of the same identity group.
  const canMatch=guide.relations.some(r=>relationBase(r.code,guide)==='M');
  const {root}=identityIndex(props,rels,guide);
  const matched=new Set(rels.filter(r=>relationBase(r.type,guide)==='M').map(r=>root(r.target)));
  const unmatched=canMatch?props.filter(p=>p.label==='GM-L' && !matched.has(root(p.id))):[];
  function links(items,expand=false){
    return <div className="review-links">{items.map(p=>
      <button key={p.id} className="case-link" onClick={()=>onProp(p,expand)}>{nums[p.id]}</button>)}</div>;
  }
  return <Dialog title="提交复核" className="answer-review" busy={busy} onClose={onClose}>
    <p><strong>{props.length} 个要素 · {rels.length} 条关系</strong>　{rehearsal?'本次试做仅生成预览，不计入进度。':'提交后答卷将锁定。'}</p>
    {!props.length?<p className="case-error" role="alert">请至少切出并标注一个要素。</p>
      :missing.length?<div className="case-error">{missing.length} 个要素尚未标注，点击编号补标
        {links(missing)}
      </div>
      :<p className="case-success">已完成全部标签</p>}
    {invalid && <p className="case-error" role="alert">{invalid}</p>}
    <div className="review-notes">
      <strong>可选检查 · 不影响提交</strong>
      {gaps.length?<div>{gaps.length} 处未切原文，点击定位
        <div className="review-links review-gaps">{gaps.map((gap,i)=>
          <button className="case-link" key={gap.start} onClick={()=>onGap(gap)}>
            {i+1}. {gap.value.slice(0,32)}{gap.value.length>32?'…':''}
          </button>)}</div>
      </div>:<p>原文已切完</p>}
      <div>{isolated.length} 项未连线{isolated.length?'，独立命题可保留':''}
        {!!isolated.length && links(isolated)}
      </div>
      {!!unmatched.length && <div>以下 GM-L 未建立 M（匹配）关系，可核对是否有对应的个别判断。{links(unmatched)}</div>}
      {['GM','SM'].map(code=>{
        const items=props.filter(p=>p.label===code);
        const children=labelChildren(code,guide);
        return items.length && children.length?<div key={code}>
          {code} 可按指南细分为 {children.map(t=>t.code).join('、')}，也可保留父类。{links(items,true)}
        </div>:null;
      })}
    </div>
    <div className="case-actions">
      <button className="button" disabled={busy} onClick={onClose}>继续修改</button>
      <button className="button primary" disabled={busy || !!missing.length || !!invalid || !props.length} onClick={submit}>{rehearsal?'模拟提交并查看反馈':'提交作业并查看反馈'}</button>
    </div>
  </Dialog>;
}

// The server phase describes the saved cuts, independent of the visible pane.
// TextEditor can also remove the final cut or retain several when remapping.
function answerPayload(version){
  return {...version,phase:version.props.length?'annotate':'cut',submit:false};
}

// Only completed edits are queued. One writer owns the revision and an
// explicit action always waits for the preceding automatic save to settle.
export function AttemptEditor({record,busy,save,actorId,draftRef,rehearsal=false}){
  const {standard,attempt}=record;
  const [editing,setEditing]=useState('');
  const [review,setReview]=useState(false);
  const [writer]=useState(()=>createDraftWriter(attempt.revision));
  const [writing,setWriting]=useState('');
  const [status,setStatus]=useState('');
  const [paused,setPaused]=useState(false);
  const text=attempt.text ?? standard.text;
  const latest=useRef(null);
  const disabled=busy || writing==='manual';
  const history=useEditHistory(()=>({props:orderedSpans(attempt.props),rels:attempt.rels}),disabled||!!editing,()=>{
    setStatus('');setPaused(false);
  });
  const {value:version,dirty}=history;
  useUnsavedChanges(!rehearsal && (dirty || !!editing || paused),'作业还有未保存的修改，确认放弃并离开吗？',
    !rehearsal && writing && '正在保存当前作业，保存完成后可离开。');
  const data=useMemo(()=>answerPayload({...version,...(attempt.text?{text}:{})}),[version,attempt.text,text]);
  useLayoutEffect(()=>{
    latest.current={snapshot:version,payload:data};
    return ()=>{latest.current=null;};
  },[version,data]);
  React.useImperativeHandle(draftRef,()=>({...data,revision:writer.revision}));
  async function write(payload,auto=false){
    if(disabled)return false;
    setWriting(auto?'auto':'manual');
    try{
      const result=await writer.write({snapshot:version,payload},auto,{
        send:save,latest:()=>latest.current,confirm:history.confirm
      });
      setPaused(!result);
      setStatus(!result?'保存失败':rehearsal?'本次试做已暂存':auto?'已保存':'作业草稿已保存。');
      return result;
    }finally{setWriting('');}
  }
  useEffect(()=>{
    if(disabled || !dirty || editing || review || paused || writing)return;
    const timer=setTimeout(()=>write(data,true),1000);
    return ()=>clearTimeout(timer);
  },[disabled,dirty,editing,review,paused,data,writing]);

  async function saveText(payload){
    const result=await write(answerPayload(payload));
    if(!result)return;
    history.reset({props:result.attempt.props,rels:result.attempt.rels});
    setEditing('');
  }
  useAnnotationKeys({onSave:editing?null:()=>write(data)});
  const actions=<div className="attempt-tools">
    <span role="status" className="attempt-status">{writing?'保存中…':dirty && !paused?(rehearsal?'试做中':'未保存'):status}</span>
    <button type="button" className="case-link" onClick={()=>setEditing('edit')}>编辑临时文本</button>
    {attempt.text && <button type="button" className="case-link" onClick={()=>setEditing('restore')}>恢复题面原文</button>}
    <EditHistory history={history}/>
  </div>;
  return <section className="panel case-box attempt">
    <h2 className="case-sr">作业答卷</h2>
    <fieldset disabled={disabled} inert={disabled} className="teaching-lock">
      {editing?<TextEditor standard={standard} attempt={attempt} version={version} restore={editing==='restore'}
        cancel={()=>setEditing('')} save={saveText}/>
        :<AnswerWorkspace standard={standard} text={text} version={version} change={history.change} actorId={actorId}
          actions={actions} saveDraft={()=>write(data)} disabled={disabled} rehearsal={rehearsal} review={review} setReview={setReview}
          submit={()=>{setReview(false);write({...data,submit:true});}}/>}
    </fieldset>
  </section>;
}

// PracticePaper delegates clicks and keystrokes from the paper. Keep its text
// nodes in source order so native selections still map to UTF-16 offsets.
function PaperText({session,nums,current,selected,preview,gap,editable}){
  const {text,guide,props}=session;
  function run(start,end){
    if(gap && start<=gap.start && gap.end<=end){
      return <>{text.slice(start,gap.start)}<span data-cut-gap="">{gap.value}</span>{text.slice(gap.end,end)}</>;
    }
    if(!preview || end<=preview.start || start>=preview.end)return text.slice(start,end);
    const left=Math.max(start,preview.start),right=Math.min(end,preview.end);
    return <>{text.slice(start,left)}<span className="draft-selection" data-selection-preview="true">{text.slice(left,right)}</span>{text.slice(right,end)}</>;
  }
  return <>{props.map((p,i)=><React.Fragment key={p.id}>
    {run(props[i-1]?.end??0,p.start)}
    <mark data-proposition-id={p.id} data-number={nums[p.id]} data-start={p.start}
      data-label={p.label} data-label-base={labelBase(p.label,guide)}
      role={editable?'button':undefined} tabIndex={editable?0:undefined}
      aria-current={current===p||undefined} aria-pressed={editable?selected.has(p.id):undefined}
      title={nums[p.id]+' · '+(p.label||'待标')}>{run(p.start,p.end)}</mark>
  </React.Fragment>)}{run(props.at(-1)?.end??0,text.length)}</>;
}

function NodeExcerpts({node,byId,text}){
  return <div className="practice-excerpts" role="status" aria-label={node.number+' 原句'} tabIndex={0}>
    {node.members.map(id=>{
      const item=byId.get(id);
      return item && <p key={id}><b>{id===node.target?'→ ':''}{item.number}</b>
        {item.kind==='prop'?text.slice(item.start,item.end):item.label}</p>;
    })}
  </div>;
}

function AnswerWorkspace({standard,text,version,change,actorId,actions,saveDraft,disabled,rehearsal,review,setReview,submit}){
  const {guide}=standard;
  const {props,rels}=version;
  const session={...version,text,guide};
  const progress=useMemo(()=>completion(version,text,guide),[version,text,guide]);
  const {gaps,nums}=progress;
  const record=rehearsal?null:'assignment:'+standard.id+':'+standard.version;
  const {start,content,tab,setTab,setPane,active,setActive,relationFocus,setRelationFocus}=
    usePracticePosition(actorId,record,version,true);
  const root=useRef(null),paper=useRef(null),pane=useRef(null),dragged=useRef(false);
  const [showMap,setShowMap]=useState(()=>start.tab==='relation' || !!rels.length);
  const [pending,setPending]=useState(null);
  const [located,setLocated]=useState(null);
  const [adjustment,setAdjustment]=useState(null);
  const [segment,setSegment]=useState('');
  const [removal,setRemoval]=useState(null);
  const [error,setError]=useState(null);
  const [notice,setNotice]=useState(null);
  const current=props.find(p=>p.id===active);
  const neighbor=current && props[props.indexOf(current)+1];
  const selection=current || pending;
  const reading=!showMap && tab==='proposition';
  const editable=!disabled && !adjustment;
  const choice=useLabelSelection(props,start.prop?.id);
  const subtypes=choice.value && !choice.more && labelChildren(choice.value,guide);
  const brush=useLabelBrush({guide,choice,enabled:editable && tab==='proposition' && (!!props.length || !!pending),
    hasSelection:!!selection,onLabel:label,onClear:reset});
  const draft=useRelationDraft(guide,props,rels,{onChange:relations,onFocus:focusNode,record});
  const focusId=relationFocus || active;
  const focused=draft.byId.get(focusId);

  function reset(){
    choice.select(null);
    setActive(null);setRelationFocus(null);
    setPending(null);setLocated(null);setAdjustment(null);setSegment('');
    setError(null);setNotice(null);
    window.getSelection()?.removeAllRanges();
  }
  function clear(){
    paper.current?.clear();
    brush.stop();
    reset();
  }
  function switchTab(next){
    if(next==='relation')setShowMap(true);
    if(tab!==next){paper.current?.clear();brush.stop();}
    setTab(next);
    setError(null);
  }
  function select(id,event){
    brush.stop();
    setActive(choice.select(id,event)??null);
    setPending(null);setLocated(null);setRelationFocus(null);
    switchTab('proposition');
  }
  function locate(id,event){
    if(editable && !brush.stamp(id,event))select(id,event);
  }
  function focusNode(id){
    if(props.some(p=>p.id===id)){select(id);return;}
    clear();
    if(id){setRelationFocus(id);switchTab('relation');}
  }
  function relations(next,id){
    if(disabled)return;
    change({...version,rels:next});
    focusNode(id);
  }

  // An undo can invalidate a selection or an in-progress boundary adjustment.
  useLayoutEffect(()=>{
    if((active && !current) || (relationFocus && !focused) || choice.items.length!==choice.selected.size ||
      (adjustment && adjustment.target!==current) || (pending && pending.owner!==props))clear();
  },[props,rels,active,relationFocus]);
  useLayoutEffect(()=>{
    const selected=root.current.querySelector('.practice-assistant [aria-current]');
    if(selected){
      const list=selected.parentElement;
      const top=selected.getBoundingClientRect().top-list.getBoundingClientRect().top;
      if(top<0 || top+selected.offsetHeight>list.clientHeight)list.scrollTop+=top-8;
    }
    const board=root.current.querySelector('.label-board');
    if(!board)return;
    const button=board.querySelector('.label-group [aria-pressed=true]');
    if(!button || button.hasAttribute('aria-keyshortcuts'))board.scrollTop=0;
    else {
      const top=board.firstElementChild.getBoundingClientRect().bottom;
      const rect=button.getBoundingClientRect();
      if(rect.top<top || rect.bottom>board.getBoundingClientRect().bottom)board.scrollTop+=rect.top-top-5;
    }
  },[focusId,choice.value,tab]);

  // Reveal the relevant tab or folded column without remounting either editor.
  function reveal(index){
    const area=root.current;
    area.querySelectorAll('.pane-tabs [role=tab]')[index]?.click();
    const column=area.querySelector(index?'.annotation-pane':'.original-pane');
    column.querySelector('.pane-toggle[aria-expanded=false]')?.click();
    requestAnimationFrame(()=>{
      if(!area.isConnected)return;
      const target=index?column.querySelector('[aria-current] .unit-locate'):content.current;
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'nearest'});
      if(!index)showRange(target,target?.querySelector('[data-cut-gap]'));
    });
  }
  function jumpProp(p,expand=false){
    setReview(false);clear();
    select(p.id);
    if(expand)choice.expand(true);
    reveal(1);
  }
  function jumpMissing(){
    // Unlike the review list, the progress pill advances from the current selection.
    jumpProp(choice.nextUnlabeled(current?.start) || progress.missing[0]);
  }
  function jumpGap(gap){
    setReview(false);
    paper.current.start();
    switchTab('proposition');
    setLocated(gap || gaps[(gaps.findIndex(item=>item.start===located?.start)+1)%gaps.length]);
    reveal(0);
  }
  function check(){
    if(!draft.ready()){
      setShowMap(true);
      pane.current.showGraph();
      return;
    }
    setReview(true);
  }
  useAnnotationKeys({
    onClear:editable && tab==='proposition'?(brush.active?brush.stop:clear):null,
    onLabel:editable && tab==='proposition'?brush.choose:null
  });

  function pickText(){
    if(disabled || paper.current?.expanded)return;
    const selected=window.getSelection();
    if(!selected?.rangeCount || selected.isCollapsed || !content.current.contains(selected.anchorNode) ||
      !content.current.contains(selected.focusNode))return;
    const range=selected.getRangeAt(0);
    const before=range.cloneRange();
    before.selectNodeContents(content.current);
    before.setEnd(range.startContainer,range.startOffset);
    const start=before.toString().length,end=start+range.toString().length;
    dragged.current=true;
    selected.removeAllRanges();
    if(adjustment){
      setAdjustment({target:current,range:selectedSpan(text,{start,end},props,current)});
      return;
    }
    const picked=pick(text,start,end-1,props,paper.current.smart);
    clear();
    switchTab('proposition');
    if(picked.error){setError(picked);return;}
    setPending({...picked,owner:props});
  }
  function label(code,ids){
    if(!editable || (!ids && !selection))return false;
    const adding=pending && !ids;
    const id=adding?makeId():active;
    const result=previewEdit(session,adding?{kind:'add',id,range:pending,label:code}
      :{kind:'labels',ids:ids || choice.selected,label:code});
    if(result.error){setError(result);return;}
    setError(null);
    if(result.unchanged)return;
    change(result.after);
    setNotice({version:result.after,message:code?'已标注 '+code+'。':'已清除标签。'});
    if(ids)return;
    const next=choice.autoAdvance && code && choice.items.length<=1 && choice.nextUnlabeled(selection.start);
    if(next || adding)select(next?.id || id);
  }
  function apply(after,message,start){
    change(after);
    setSegment('');setAdjustment(null);
    if(start!=null)select(after.props.find(p=>p.start===start).id);
    else switchTab('proposition');
    setNotice({version:after,message});
  }
  function remove(result){
    clear();
    change(result.after);
    setRemoval(null);
    setNotice({version:result.after,message:'已删除，可撤销。'});
  }
  function deleteProp(target){
    const result=previewEdit(session,{kind:'remove',target,cascade:true});
    if(result.error){setError(result);return;}
    if(result.removedRelations)setRemoval(result);
    else remove(result);
  }

  const details=adjustment && current?<>
    <div className="practice-segments">
      {neighbor?.start===current.end && <button type="button" className="case-link" onClick={()=>setSegment('divide')}>移动共享分界</button>}
      {current.end-current.start>1 && <button type="button" className="case-link" onClick={()=>setSegment('split')}>拆分片段</button>}
      {neighbor && !text.slice(current.end,neighbor.start).trim() &&
        <button type="button" className="case-link" onClick={()=>setSegment('merge')}>与下段合并</button>}
    </div>
    <BoundaryControls session={session} target={current} range={adjustment.range}
      onRange={range=>setAdjustment({target:current,range})} onCancel={()=>setAdjustment(null)}
      onApply={(after,start)=>apply(after,'已调整边界，标签与关系已保留。',start)}/>
  </>:selection && <details className="practice-selection" key={selection.start+':'+selection.end}>
    <summary><span>已选 {selection.end-selection.start} 字{pending?.extra?' · 已补「'+pending.extra+'」':''}</span>
      <span>精确位置 <Icon name="chevron" size={14}/></span></summary>
    <div>UTF-16 区间 [{selection.start}, {selection.end})，不含终点</div>
  </details>;

  return <div className="teaching-editor" ref={root}>
    <div className="case-bar attempt-bar" inert={!!adjustment}>
      <AnswerChecklist version={version} progress={progress} onGap={jumpGap} onMissing={jumpMissing}/>
      <div className="case-actions">{actions}
        <button type="button" className="button" onClick={saveDraft} aria-keyshortcuts="Control+s Meta+s"
          title="保存草稿 (Ctrl / ⌘ + S)">{rehearsal?'暂存试做':'保存作业草稿'}</button>
        <button type="button" className="button primary" aria-haspopup="dialog" onClick={check}>复核并提交</button>
      </div>
    </div>
    {error && <p className="case-error" role="alert">{error.error}
      {error.relationId && <button className="case-link" onClick={()=>{draft.inspect(error.relationId);reveal(1);}}>查看 {nums[error.relationId]}</button>}
    </p>}
    <div className="practice-area">
      <div className="version-editor workbench" data-multiple={choice.multi||undefined} onPointerDownCapture={e=>{
        if(e.target.closest('[role=tab],.label-board'))pickText();
      }}>
        <AdjustableWorkspace practice reading={reading} initialPane={start.pane} onPaneChange={setPane} paneRef={pane}
          editing={!!adjustment} excerpt={editable && selection && text.slice(selection.start,selection.end)}
          original={<PracticePaper ref={paper} content={content} session={session} brush={brush}
            current={current} selected={choice.selected} editable={editable} adjusting={!!adjustment}
            adjust={()=>{paper.current.clear();setError(null);setAdjustment({target:current,range:{start:current.start,end:current.end}});}}
            selecting={!!selection} dragged={dragged} onDrag={pickText} onLocate={locate} reset={reset} apply={apply} details={details}>
            <PaperText session={session} nums={nums} selected={choice.selected} current={current} editable={editable}
              gap={located && gaps.find(gap=>gap.start===located.start)} preview={adjustment?.range || pending}/>
          </PracticePaper>}
          annotations={<>
            <h3>{reading?'要素标注':'要素与关系'}
              <button type="button" className="map-switch" disabled={draft.pending}
                title={draft.pending?'请先完成或取消当前关系操作':undefined}
                onClick={()=>{if(!reading)switchTab('proposition');setShowMap(reading);}}>
                <Icon name={reading?'graph':'book'} size={16}/>{reading?'显示论证图':'专注标注'}
              </button>
            </h3>
            <div className="version-tabs" role="group" aria-label="标注工具">
              <button aria-pressed={tab==='proposition'} onClick={()=>switchTab('proposition')}>要素标注</button>
              <button aria-pressed={tab==='relation'} onClick={()=>switchTab('relation')}>关系构建</button>
            </div>
            <div className="practice-assistant">
              {tab==='proposition'?<>
                <LabelBoard choice={choice} brush={brush} clearable={!!current} onLabel={label} guide={guide}
                  disabled={!editable || !selection} subject={current?nums[current.id]:pending?'新片段':''} onClear={clear}/>
                <div className="practice-list-head"><strong>要素列表 · {props.length}</strong>
                  {!!subtypes?.length && <button type="button" className="case-link"
                    title={subtypes.map(t=>t.code+' '+t.name).join('、')} onClick={()=>choice.expand(true)}>
                    细分 {choice.value}
                  </button>}
                  <button className="plain-action" onClick={()=>{paper.current.start();reveal(0);}}><Icon name="plus" size={15}/>新建</button>
                </div>
                <div className="practice-props">
                  {props.map(p=><div key={p.id} className="practice-item" aria-current={active===p.id||undefined} data-label-base={labelBase(p.label,guide)}>
                    <button className="unit-locate" aria-pressed={choice.selected.has(p.id)} onClick={event=>locate(p.id,event)} title={text.slice(p.start,p.end)}>
                      <b>{nums[p.id]}</b><span className="unit-label">{p.label||'待标'}</span>
                      <span className="unit-text">{text.slice(p.start,p.end)}</span>
                    </button>
                    <button className="icon-button" aria-label={'删除命题 '+nums[p.id]} onClick={()=>deleteProp(p)}><Icon name="trash" size={15}/></button>
                  </div>)}
                </div>
              </>:<div className="practice-relation-panel">
                <RelationPanel draft={draft} text={text} focusId={relationFocus}/>
              </div>}
            </div>
          </>}
          graph={showAnnotations=><div className="practice-graph">
            <GraphEditor layoutKey={actorId && standard.id?standard.id+':'+actorId+':1':null}
              title={standard.title} props={props} rels={rels} text={text} guide={guide} draft={draft} focusId={focusId}
              excerpt={focused && <NodeExcerpts key={focused.id} node={focused} byId={draft.byId} text={text}/>}
              onOpenForm={()=>{switchTab('relation');showAnnotations();}}/>
          </div>}/>
        <footer className="version-summary">
          {!!rels.length && <ArgumentRoles version={version} guide={guide}/>}
          <span className="practice-notice" role="status">{notice?.version===version && notice.message}</span>
        </footer>
      </div>
    </div>
    {!disabled && segment && current && <SegmentDialog session={session} target={current} kind={segment}
      onApply={(after,start)=>apply(after,'已更新片段。',start)} onCancel={()=>setSegment('')}/>}
    {!disabled && removal && <Dialog title="确认删除及关联影响" onClose={()=>setRemoval(null)}>
      <p>本次将移除 {props.length-removal.after.props.length} 个要素、{removal.removedRelations} 条关系，包含依赖它们的嵌套关系。</p>
      <div className="case-actions">
        <button className="button" onClick={()=>setRemoval(null)}>取消</button>
        <button className="button primary" onClick={()=>remove(removal)}>确认删除</button>
      </div>
    </Dialog>}
    {!disabled && review && <AnswerReview version={version} progress={progress} guide={guide} busy={disabled} rehearsal={rehearsal}
      onGap={jumpGap} onProp={jumpProp} onClose={()=>setReview(false)} submit={submit}/>}
  </div>;
}

import {reviewSessionKey} from './reviewFocus';
import {useEditHistory} from './EditHistory';
import {useAnnotationKeys} from './useAnnotationKeys';
import React, {useState} from 'react';
import {identityIndex,isPropositionLabel,numbering,relationBase,validateRelations} from './annotationRules';
import Dialog from './Dialog';
import {versionFromSpans,VersionEditor,VersionView,Figures} from './VersionEditor';
import {DraftActions,useCaseChanges} from './CaseControls';
import {CorrectionFeedback} from './CorrectionFeedback';
import Adjudicate from './Adjudicate';
export {VersionEditor,VersionView,versionFromSpans} from './VersionEditor';

function AnnotationConfirmation({version,guide,busy,onClose,onConfirm}) {
  const {props,rels}=version;
  const nums=numbering(props,rels);
  const connected=new Set(rels.flatMap(r=>[...r.sources,r.target]));
  const isolated=props.filter(p=>isPropositionLabel(p.label,guide) && !connected.has(p.id));
  // An M relation to the representative covers the whole identity group.
  const {root}=identityIndex(props,rels,guide);
  const matched=new Set(rels.filter(r=>relationBase(r.type,guide)==='M').map(r=>root(r.target)));
  const unmatched=guide.relations.some(r=>relationBase(r.code,guide)==='M')
    ?props.filter(p=>p.label==='GM-L' && !matched.has(root(p.id))):[];
  const numbers=items=>items.map(p=>nums[p.id]).join('、');
  return <Dialog title="确认提交独立标注" busy={busy} onClose={onClose}>
    <p><strong>{props.length} 个要素 · {rels.length} 条关系</strong></p>
    {isolated.length?<p>未连线命题（{isolated.length} 个）　{numbers(isolated)}。独立命题可保留。</p>
      :<p>所有命题均已连线。</p>}
    {!!unmatched.length && <p className="case-warning">以下 GM-L 尚未建立 M（匹配）关系　{numbers(unmatched)}。可核对是否有对应的个别判断。</p>}
    {(!!isolated.length || !!unmatched.length) && <p className="case-hint">以上提示不影响提交。</p>}
    <div className="dialog-actions">
      <button type="button" className="button" disabled={busy} onClick={onClose}>取消</button>
      <button type="button" className="button primary" disabled={busy} onClick={onConfirm}>确认提交</button>
    </div>
  </Dialog>;
}

function Annotation({item,user,act,busy,draftRef}) {
  const previous=item.annotations?.[user.id];
  const history=useEditHistory(()=>versionFromSpans(item.unified,previous||item.elements?.[user.id]),busy||previous?.submitted,()=>setError(''));
  useCaseChanges(history.dirty);
  const {value:version,change:setVersion}=history;
  const editor=React.useRef(null);
  const [focusRequest,setFocusRequest]=useState(null);
  React.useImperativeHandle(draftRef,()=>version,[version]);
  const [error,setError]=useState('');
  const [confirming,setConfirming]=useState(false);
  function submit(final) {
    setError('');
    if(final && !editor.current.ready())return;
    if(final && version.props.some(p=>!p.label)){setError('请先为每一个统一片段选择标签。');return;}
    const props=version.props.filter(p=>p.label);
    const problem=validateRelations(props,version.rels,{guide:item.guide});
    if(problem){setError(problem);return;}
    if(final)setConfirming(true);
    else act('annotations',{props,rels:version.rels,submit:false},history);
  }
  useAnnotationKeys({onSave:previous?.submitted?null:()=>{if(!busy)submit(false);}});
  if(previous?.submitted) return <section className="panel case-box"><h2>你的标注已提交</h2><VersionView guide={item.guide} version={previous} text={item.text}/></section>;
  return <section className="panel case-box annotation-session"><h2 className="case-sr">独立标注</h2>
    <CorrectionFeedback item={item} version={version} kind="annotations" userId={user.id} reason={previous?.feedback} onLocate={setFocusRequest}/>
    {!item.elementDecision && <p className="case-hint">旧版案件可同时编辑标签和关系。</p>}
    <VersionEditor ref={editor} item={item} focusRequest={focusRequest} actorId={user.id} version={version} setVersion={setVersion} busy={busy} labelsLocked={!!item.elementDecision}/>
    {error && <p role="alert" className="case-error">{error}</p>}
    <DraftActions history={history} busy={busy} saveLabel="保存标注草稿" submitLabel="提交独立标注"
      save={()=>submit(false)} submit={()=>submit(true)}/>
    {confirming && <AnnotationConfirmation version={version} guide={item.guide} busy={busy}
      onClose={()=>setConfirming(false)} onConfirm={()=>{
        setConfirming(false);
        act('annotations',{props:version.props,rels:version.rels,submit:true},history);
      }}/>}
  </section>;
}

export default function CaseAnnotation({item,user,act,busy,draftRef}) {
  if(item.stage==='annotate' && item.annotatorIds.includes(user.id)) return <Annotation item={item} user={user} act={act} busy={busy} draftRef={draftRef}/>;
  if(item.stage==='review' && (item.reviewerId===user.id || item.reviewerIds?.includes(user.id))) return <Adjudicate key={reviewSessionKey(item,'annotations')} user={user} item={item} act={act} busy={busy} draftRef={draftRef}/>;
  return <section className="panel case-box"><h2>{item.stage==='review'?'等待裁定者定稿':'等待标注员独立提交'}</h2><p>完成当前阶段后，刷新案件可查看下一步。</p>
    {item.annotations?.[user.id]?.submitted && <VersionView guide={item.guide} text={item.text} version={item.annotations[user.id]}/>}
  </section>;
}
export {Figures};

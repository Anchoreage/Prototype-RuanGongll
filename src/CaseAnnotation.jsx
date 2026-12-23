import {EditHistory,useEditHistory} from './EditHistory';
import {useAnnotationKeys} from './useAnnotationKeys';
import React, {useState} from 'react';
import {validateRelations} from './data';
import {versionFromSpans,VersionEditor,VersionView,Figures} from './VersionEditor';
import {HeaderActions,useMarkDirty} from './CaseControls';
import {CorrectionFeedback} from './CorrectionFeedback';
import Adjudicate from './Adjudicate';
export {VersionEditor,VersionView,versionFromSpans} from './VersionEditor';

function Annotation({item,user,act,busy,draftRef}) {
  const previous=item.annotations?.[user.id];
  const markDirty=useMarkDirty();
  const history=useEditHistory(()=>versionFromSpans(item.unified,previous||item.elements?.[user.id]),busy||previous?.submitted,()=>{setError('');markDirty();});
  const {value:version,change:setVersion}=history;
  const root=React.useRef(null);
  const [focusRequest,setFocusRequest]=useState(null);
  React.useImperativeHandle(draftRef,()=>version,[version]);
  const [error,setError]=useState('');
  function submit(final) {
    setError('');
    if(final && root.current.querySelector('[data-unfinished-relation=true]')){
      root.current.querySelector('[role=tab]:last-child')?.click();
      setError('请先完成或取消正在编辑的关系。');return;
    }
    if(final && version.props.some(p=>!p.label)){setError('请先为每一个统一片段选择标签。');return;}
    const props=version.props.filter(p=>p.label);
    const problem=validateRelations(props,version.rels,{guide:item.guide});
    if(problem){setError(problem);return;}
    act('annotations',{props,rels:version.rels,submit:final});
  }
  useAnnotationKeys({onSave:previous?.submitted?null:()=>{if(!busy)submit(false);}});
  if(previous?.submitted) return <section className="panel case-box"><h2>你的标注已提交</h2><VersionView guide={item.guide} version={previous} text={item.text}/></section>;
  return <section ref={root} className="panel case-box annotation-session"><h2 className="case-sr">独立标注</h2>
    <CorrectionFeedback item={item} version={version} kind="annotations" userId={user.id} reason={previous?.feedback} onLocate={setFocusRequest}/>
    {!item.elementDecision && <p className="case-hint">旧版案件可同时编辑标签和关系。</p>}
    <VersionEditor item={item} focusRequest={focusRequest} actorId={user.id} version={version} setVersion={setVersion} busy={busy} labelsLocked={!!item.elementDecision}/>
    {error && <p role="alert" className="case-error">{error}</p>}
    <HeaderActions><EditHistory history={history}/><button className="button" disabled={busy} onClick={()=>submit(false)} aria-keyshortcuts="Control+s Meta+s" title="保存草稿 (Ctrl / ⌘ + S)">保存标注草稿</button><button className="button primary" disabled={busy} onClick={()=>submit(true)}>提交独立标注</button></HeaderActions>
  </section>;
}

export default function CaseAnnotation({item,user,act,busy,draftRef}) {
  if(item.stage==='annotate' && item.annotatorIds.includes(user.id)) return <Annotation item={item} user={user} act={act} busy={busy} draftRef={draftRef}/>;
  if(item.stage==='review' && (item.reviewerId===user.id || item.reviewerIds?.includes(user.id))) return <Adjudicate key={item.revision} user={user} item={item} act={act} busy={busy} draftRef={draftRef}/>;
  return <section className="panel case-box"><h2>{item.stage==='review'?'等待裁定者定稿':'等待标注员独立提交'}</h2><p>完成当前阶段后，刷新案件可查看下一步。</p>
    {item.annotations?.[user.id]?.submitted && <VersionView guide={item.guide} text={item.text} version={item.annotations[user.id]}/>}
  </section>;
}
export {Figures};

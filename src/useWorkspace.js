import {useState,useLayoutEffect} from 'react';
import {freshAttempt,emptyReviewChecks} from './data.js';
import {canonicalizeRelations} from './annotationRules.js';
import {practiceStore} from './practiceStore.js';
import {openSession,revise} from './editSession.js';
export {restoreAttempt} from './practiceStore.js';

const unavailable='本机存储不可用或空间不足，请先导出标注备份。';

function initialWorkspace(ownerId) {
  let record;
  if(ownerId){
    try{record=practiceStore(localStorage,ownerId).load();}catch{/* Work in memory if storage is blocked. */}
  }
  return {ownerId,record,history:openSession(record?.attempt||freshAttempt()),storageError:''};
}

function invalidateReview(previous,next) {
  if(next.submitted && !previous.submitted){
    const rels=canonicalizeRelations(next.props,next.rels,next.guide);
    return {...next,identityPolicy:'closure-v1',rels};
  }
  // Review checks belong to the content, even when editing from the
  // annotation stage. Navigating between stages is not an edit.
  const changed=(a,b)=>a!==b && JSON.stringify(a)!==JSON.stringify(b);
  if((next.reviewConfirmedAt || Object.values(next.reviewChecks).some(Boolean)) &&
    (changed(previous.props,next.props) || changed(previous.rels,next.rels))){
    return {...next,reviewChecks:emptyReviewChecks(),reviewConfirmedAt:null};
  }
  return next;
}

export function useWorkspace(ownerId) {
  // The app stays mounted across sign-ins. Reset before the next render can
  // expose the old draft, its edit history or its autosave target.
  const [session,setSession]=useState(()=>initialWorkspace(ownerId));
  if(session.ownerId!==ownerId)setSession(initialWorkspace(ownerId));
  const {history,record,storageError}=session;

  function update(patch){
    setSession(prev=>prev.ownerId===ownerId?{...prev,...patch}:prev);
  }
  function failed(error){
    update({storageError:error instanceof DOMException?unavailable:error.message});
  }
  function persist(){
    if(!ownerId)return false;
    if(record?.attempt===history.present)return true;
    try{
      const saved=practiceStore(localStorage,ownerId).save(history.present,record);
      update({record:saved,storageError:''});
      return true;
    }catch(error){
      failed(error);
      return false;
    }
  }
  // Commit the saved ID and revision before another input (e.g. Ctrl+S)
  // can try to create the same draft or write an outdated revision.
  useLayoutEffect(()=>{
    if(record || history.present.props.length)persist();
  },[history.present]);

  function switchPractice({id,guide,name,copy}){
    if(!ownerId || ((record || history.present.props.length) && !persist()))return null;
    try{
      const store=practiceStore(localStorage,ownerId);
      const next=id?(copy?store.copy(id):store.select(id))
        :store.save(freshAttempt(false,guide),null,name);
      update({record:next,history:openSession(next.attempt),storageError:''});
      return next.attempt;
    }catch(error){
      failed(error);
      return null;
    }
  }

  const change=action=>setSession(prev=>prev.ownerId===ownerId?
    {...prev,history:revise(prev.history,action,(before,after)=>
      invalidateReview(before,typeof action==='string'?{...after,stage:before.stage}:after))}:prev);
  // Checks and stage are saved with the exercise, but are not annotation edits.
  // Going back a step must neither dismiss the review nor restore old checks.
  function updateReview(patch){
    setSession(prev=>{
      const {history}=prev;
      if(prev.ownerId!==ownerId || history.present.submitted)return prev;
      return {...prev,history:{...history,present:{...history.present,...patch}}};
    });
  }
  const undo=()=>change('undo');
  const redo=()=>change('redo');
  const unsaved=!!storageError && record?.attempt!==history.present && !!(record || history.present.props.length);

  return {
    state:history.present,recordId:record?.id,recordName:record?.name,savedAt:record?.updatedAt,
    storageError,unsaved,save:persist,switchPractice,
    change,updateReview,undo,redo,canUndo:history.past.length>0,canRedo:history.future.length>0
  };
}

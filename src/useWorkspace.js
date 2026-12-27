import {useState,useLayoutEffect} from 'react';
import {freshAttempt,practiceSubmission} from './data.js';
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

  function submit(){
    const draft=history.present;
    if(!ownerId || !practiceSubmission(draft).canSubmit)return false;
    const now=new Date();
    const attempt={...draft,submitted:true,submittedAt:now.toISOString(),
      elapsedSeconds:Math.floor((now.getTime()-draft.startedAt)/1000),
      identityPolicy:'closure-v1',rels:canonicalizeRelations(draft.props,draft.rels,draft.guide)};
    // A storage failure or competing tab must leave the current draft editable.
    try{
      const saved=practiceStore(localStorage,ownerId).save(attempt,record);
      update({record:saved,history:openSession(attempt),storageError:''});
      return true;
    }catch(error){
      failed(error);
      return false;
    }
  }

  const change=action=>setSession(prev=>prev.ownerId===ownerId?
    {...prev,history:revise(prev.history,action)}:prev);
  const undo=()=>change('undo');
  const redo=()=>change('redo');
  const unsaved=!!storageError && record?.attempt!==history.present && !!(record || history.present.props.length);

  return {
    state:history.present,recordId:record?.id,recordName:record?.name,savedAt:record?.updatedAt,
    storageError,unsaved,save:persist,switchPractice,
    change,submit,undo,redo,canUndo:history.past.length>0,canRedo:history.future.length>0
  };
}

import {useState,useEffect,useRef} from 'react';
import {freshAttempt,emptyReviewChecks} from './data.js';
import {canonicalizeRelations} from './annotationRules.js';
import {loadPractice,savePractice,selectPractice,copyPractice} from './practiceStore.js';
import {openSession,revise} from './editSession.js';
export {restoreAttempt} from './practiceStore.js';

const unavailable='本机存储不可用或空间不足，请先导出标注备份。';

function initialHistory() {
  let record;
  try{record=loadPractice(localStorage);}catch{/* Work in memory if storage is blocked. */}
  return {record,...openSession(record?.attempt||freshAttempt())};
}

function invalidateReview(previous,next) {
  if(next.submitted && !previous.submitted){
    const rels=canonicalizeRelations(next.props,next.rels,next.guide);
    return {...next,identityPolicy:'closure-v1',rels};
  }
  if(next.stage==='revision' && (previous.props!==next.props || previous.rels!==next.rels)){
    return {...next,reviewChecks:emptyReviewChecks(),reviewConfirmedAt:null};
  }
  return next;
}

export function useWorkspace() {
  const [history,setHistory]=useState(initialHistory);
  const saved=useRef(history.record);
  const [recordId,setRecordId]=useState(history.record?.id);
  const [storageError,setStorageError]=useState('');
  function persist(){
    if(saved.current?.revision && saved.current.attempt===history.present)return true;
    try{
      saved.current=savePractice(localStorage,history.present,saved.current);
      setRecordId(saved.current.id);
      setStorageError('');
      return true;
    }catch(error){
      setStorageError(error instanceof DOMException?unavailable:error.message);
      return false;
    }
  }
  useEffect(()=>{
    if(saved.current || history.present.props.length)persist();
  },[history.present]);

  function switchPractice({id,guide,name,copy}){
    if((saved.current || history.present.props.length) && !persist())return null;
    try{
      const record=id?(copy?copyPractice:selectPractice)(localStorage,id)
        :savePractice(localStorage,freshAttempt(false,guide),null,name);
      saved.current=record;
      setRecordId(record.id);
      setHistory(openSession(record.attempt));
      setStorageError('');
      return record.attempt;
    }catch(error){
      setStorageError(error instanceof DOMException?unavailable:error.message);
      return null;
    }
  }

  const change=action=>setHistory(h=>revise(h,action,invalidateReview));
  const undo=()=>change('undo');
  const redo=()=>change('redo');

  return {
    state:history.present,recordId,storageError,save:persist,switchPractice,
    change,undo,redo,canUndo:history.past.length>0,canRedo:history.future.length>0
  };
}

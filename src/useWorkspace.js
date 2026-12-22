import {useState,useEffect,useRef} from 'react';
import {freshAttempt,emptyReviewChecks} from './data.js';
import {canonicalizeRelations} from './annotationRules.js';
import {loadPractice,savePractice,selectPractice} from './practiceStore.js';
export {restoreAttempt} from './practiceStore.js';

const HISTORY_LIMIT=30;
const unavailable='本机存储不可用或空间不足，请先导出标注备份。';

function initialHistory() {
  let record;
  try{record=loadPractice(localStorage);}catch{/* Work in memory if storage is blocked. */}
  return {record,past:[],present:record?.attempt||freshAttempt(),future:[]};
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
    if(history.present.stage!=='training' || saved.current)persist();
  },[history.present]);

  // A phase change clears undo history inside the same attempt. Opening
  // another attempt changes identity and clears both undo and redo stacks.
  function switchPractice({id,guide,name}){
    if((saved.current || history.present.stage!=='training') && !persist())return null;
    try{
      const record=id?selectPractice(localStorage,id):savePractice(localStorage,freshAttempt(false,guide),null,name);
      saved.current=record;
      setRecordId(record.id);
      setHistory({record,past:[],present:record.attempt,future:[]});
      setStorageError('');
      return record.attempt;
    }catch(error){
      setStorageError(error instanceof DOMException?unavailable:error.message);
      return null;
    }
  }

  function change(fn) {
    setHistory(h=>({
      ...h,
      past:[...h.past,h.present].slice(-HISTORY_LIMIT),
      present:invalidateReview(h.present,fn(h.present)),
      future:[]
    }));
  }
  function undo() {
    setHistory(h=>h.past.length ? {
      ...h,
      past:h.past.slice(0,-1),
      present:invalidateReview(h.present,h.past.at(-1)),
      future:[h.present,...h.future]
    } : h);
  }
  function redo() {
    setHistory(h=>h.future.length ? {
      ...h,
      past:[...h.past,h.present],
      present:invalidateReview(h.present,h.future[0]),
      future:h.future.slice(1)
    } : h);
  }
  function replace(present) {
    setHistory(h=>({...h,past:[],present,future:[]}));
  }

  return {
    state:history.present,recordId,storageError,save:persist,switchPractice,
    change,undo,redo,replace,canUndo:history.past.length>0,canRedo:history.future.length>0
  };
}

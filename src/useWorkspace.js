import {useState,useEffect} from 'react';
import {
  freshAttempt,validateGuide,caseForAttempt,validateRelations,FLOW_STAGES,emptyReviewChecks
} from './data.js';
import {canonicalizeRelations} from './annotationRules.js';

const KEY='argument-learning-v1';
const HISTORY_LIMIT=30;

export function restoreAttempt(saved) {
  if(saved?.schemaVersion!==1)return null;
  const {guide,props,rels}=saved;
  const legacy=saved.caseKey!=='guide-v1.2';
  if(validateGuide(guide,{legacy}) || !Array.isArray(props) || !Array.isArray(rels))return null;
  const {text}=caseForAttempt(saved);
  const validSpan=p=>p && Number.isInteger(p.start) && Number.isInteger(p.end)
    && p.start>=0 && p.start<p.end && p.end<=text.length
    && typeof p.id==='string' && typeof p.label==='string';
  if(!props.every(validSpan))return null;
  if(validateRelations(props,rels,{legacy,stored:!saved.identityPolicy,guide}))return null;

  let stage=saved.stage;
  if(!FLOW_STAGES.some(s=>s.code===stage)){
    stage=saved.submitted?'revision':saved.mode==='guided'?'training':'annotation';
  }
  return {...saved,stage,reviewChecks:saved.reviewChecks||emptyReviewChecks()};
}

function initialHistory() {
  let saved=null;
  try {
    saved=restoreAttempt(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    // Storage may be blocked or contain a malformed draft.
  }
  return {past:[],present:saved||freshAttempt(),future:[],restored:Boolean(saved)};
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
  const [storageError,setStorageError]=useState(false);
  useEffect(()=>{
    try {
      localStorage.setItem(KEY,JSON.stringify(history.present));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  },[history.present]);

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
    setHistory({past:[],present,future:[],restored:false});
  }

  return {
    state:history.present,restored:history.restored,storageError,
    change,undo,redo,replace,canUndo:history.past.length>0,canRedo:history.future.length>0
  };
}

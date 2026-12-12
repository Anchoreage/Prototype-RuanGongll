import {useState,useEffect} from 'react';
import {freshAttempt,validateGuide,caseForAttempt,validateRelations,FLOW_STAGES,emptyReviewChecks} from './data';
import {canonicalizeRelations} from './annotationRules';
const KEY='argument-learning-v1';
function load(){try{const x=JSON.parse(localStorage.getItem(KEY));if(x?.schemaVersion===1&&!validateGuide(x.guide,{legacy:x.caseKey!=='guide-v1.2'})&&Array.isArray(x.props)&&Array.isArray(x.rels)&&x.props.every(p=>Number.isInteger(p.start)&&Number.isInteger(p.end)&&p.start>=0&&p.end<=caseForAttempt(x).text.length&&p.start<p.end&&typeof p.id==='string'&&typeof p.label==='string')&&!validateRelations(x.props,x.rels,{legacy:x.caseKey!=='guide-v1.2',stored:!x.identityPolicy}))return {...x,stage:FLOW_STAGES.some(s=>s.code===x.stage)?x.stage:x.submitted?'revision':x.mode==='guided'?'training':'annotation',reviewChecks:x.reviewChecks||emptyReviewChecks()};}catch{}return null;}
function invalidateReview(previous,next){
 if(next.submitted && !previous.submitted) return {...next,identityPolicy:'closure-v1',rels:canonicalizeRelations(next.props,next.rels)};
 return next.stage==='revision'&&(previous.props!==next.props||previous.rels!==next.rels)?{...next,reviewChecks:emptyReviewChecks(),reviewConfirmedAt:null}:next;}
export function useWorkspace(){
 const [history,setHistory]=useState(()=>{const saved=load();return {past:[],present:saved||freshAttempt(),future:[],restored:Boolean(saved)};});
 const [storageError,setStorageError]=useState(false);
 useEffect(()=>{try{localStorage.setItem(KEY,JSON.stringify(history.present));setStorageError(false);}catch{setStorageError(true);}},[history.present]);
 function change(fn){setHistory(h=>({...h,past:[...h.past,h.present].slice(-30),present:invalidateReview(h.present,fn(h.present)),future:[]}));}
 function undo(){setHistory(h=>h.past.length?{...h,past:h.past.slice(0,-1),present:invalidateReview(h.present,h.past.at(-1)),future:[h.present,...h.future]}:h);}
 function redo(){setHistory(h=>h.future.length?{...h,past:[...h.past,h.present],present:invalidateReview(h.present,h.future[0]),future:h.future.slice(1)}:h);}
 function replace(x){setHistory({past:[],present:x,future:[],restored:false});}
 return {state:history.present,restored:history.restored,change,undo,redo,replace,canUndo:history.past.length>0,canRedo:history.future.length>0,storageError};
}

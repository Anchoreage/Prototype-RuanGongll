import {useLayoutEffect,useRef,useState} from 'react';
import {restoreTab} from './studioAccess.js';

// Only persist view coordinates. Never put UI state or an unfinished edit in
// the annotation history, export, or the versioned local draft.
// Keep the existing keys so old assignments and local practice drafts
// reopen at their saved positions. Rehearsals supply neither ID.
function positionKey(ownerId,recordId){
  return ownerId && recordId && 'practice-position-v1:'+encodeURIComponent(ownerId)+':'+encodeURIComponent(recordId);
}

export function initialPosition(saved,{props,rels},scope='full'){
  // The former two-tab editor saved 'proposition' even before the first cut.
  const tab=saved?.tab;
  const initial=props.length?'proposition':'cut';
  const restored=tab==='relation'||tab==='cut'||(tab==='proposition' && saved.pane==null)?tab:initial;
  return {
    tab:restoreTab(restored,scope),
    top:Number.isFinite(saved?.top) && saved.top>0?saved.top:0,
    prop:props.find(p=>p.id===saved?.focusId),
    relationId:rels.find(r=>r.id===saved?.focusId)?.id??null
  };
}

export default function useStudioPosition(ownerId,recordId,state,scope){
  const key=positionKey(ownerId,recordId);
  const [start]=useState(()=>{
    let saved;
    try{if(key)saved=JSON.parse(localStorage.getItem(key));}catch{/* Optional preference. */}
    return initialPosition(saved,state,scope);
  });
  const [selected,setTab]=useState(start.tab);
  const tab=restoreTab(selected,scope);
  const [active,setActive]=useState(start.prop?.id??null);
  const [relationFocus,setRelationFocus]=useState(start.relationId);
  const content=useRef(null);
  const paperHidden=tab==='relation';
  const top=useRef(start.top);
  const lastSaved=useRef(null);
  useLayoutEffect(()=>{
    const el=content.current;
    if(paperHidden)return;
    el.scrollTop=top.current;
    function read(){if(el.clientHeight)top.current=el.scrollTop;}
    el.addEventListener('scroll',read);
    return ()=>el.removeEventListener('scroll',read);
  },[paperHidden]);
  useLayoutEffect(()=>{
    if(!key || state.submitted)return;
    const el=content.current;
    function save(){
      const position=JSON.stringify({tab,focusId:relationFocus||active,top:el?.clientHeight?el.scrollTop:top.current});
      if(lastSaved.current?.key===key && lastSaved.current.position===position)return;
      try{
        localStorage.setItem(key,position);
        lastSaved.current={key,position};
      }catch{/* Draft saving has its own error handling. */}
    }
    save();
    window.addEventListener('pagehide',save);
    return ()=>{
      window.removeEventListener('pagehide',save);
      save();
    };
  },[key,state.submitted,tab,active,relationFocus]);
  return {content,tab,setTab,active,setActive,relationFocus,setRelationFocus};
}

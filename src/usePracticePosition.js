import {useLayoutEffect,useRef,useState} from 'react';

// Only persist view coordinates. Never put UI state or an unfinished edit in
// the annotation history, export, or the versioned local draft.
function positionKey(ownerId,recordId){
  return ownerId && recordId && 'practice-position-v1:'+encodeURIComponent(ownerId)+':'+encodeURIComponent(recordId);
}

export function initialPosition(saved,{props,rels},separateCut=false){
  const cut=separateCut && (saved?.tab==='cut' || (!saved?.tab && !props.length));
  return {
    tab:cut?'cut':saved?.tab==='relation'?'relation':'proposition',
    pane:[1,2].includes(saved?.pane)?saved.pane:0,
    top:Number.isFinite(saved?.top) && saved.top>0?saved.top:0,
    prop:props.find(p=>p.id===saved?.focusId),
    relationId:rels.find(r=>r.id===saved?.focusId)?.id??null
  };
}

export default function usePracticePosition(ownerId,recordId,state,modern,{separateCut=false}={}){
  const key=positionKey(ownerId,recordId);
  const [start]=useState(()=>{
    let saved;
    try{if(key)saved=JSON.parse(localStorage.getItem(key));}catch{/* Optional preference. */}
    return initialPosition(saved,state,separateCut);
  });
  const [tab,setTab]=useState(start.tab);
  const [pane,setPane]=useState(start.pane);
  const [active,setActive]=useState(start.prop?.id??null);
  const [relationFocus,setRelationFocus]=useState(start.relationId);
  const content=useRef(null);
  const paperHidden=separateCut && tab==='relation';
  const top=useRef(start.top);
  const lastSaved=useRef(null);
  useLayoutEffect(()=>{
    const el=content.current;
    if(paperHidden)return;
    el.scrollTop=top.current;
    // The expanded list and original have independent scroll coordinates.
    function read(){if(el.clientHeight && !el.hasAttribute('data-list'))top.current=el.scrollTop;}
    el.addEventListener('scroll',read);
    return ()=>el.removeEventListener('scroll',read);
  },[start,modern,state.submitted,paperHidden]);
  useLayoutEffect(()=>{
    if(!key || state.submitted)return;
    const el=content.current;
    function save(){
      const position=JSON.stringify({tab,pane,focusId:relationFocus||active,top:el?.clientHeight && !el.hasAttribute('data-list')?el.scrollTop:top.current});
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
  },[key,state.submitted,tab,pane,active,relationFocus,modern]);
  return {start,content,tab,setTab,setPane,active,setActive,relationFocus,setRelationFocus};
}

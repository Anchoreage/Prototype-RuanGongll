import React,{createContext,useContext,useLayoutEffect} from 'react';

const Controls=createContext({});
export const CaseControls=Controls.Provider;
export function useCaseControls(){return useContext(Controls);}
// A mounted editor owns the source actions. Outside the editor the case
// detail page renders them alongside the case information.
export function SourceActionsSlot(){
  const {setSourceTarget}=useContext(Controls);
  return setSourceTarget?<div ref={setSourceTarget} className="case-source-actions"/>:null;
}
// Each stage has one active editor. Derive its status from the actual
// draft and opinions. Selecting, searching and undoing are not edits.
export function useCaseChanges(dirty) {
  const {setEditing,setMessage}=useContext(Controls);
  useLayoutEffect(()=>{
    if(!setEditing)return;
    setEditing(dirty);
    if(dirty)setMessage('');
    return ()=>setEditing(false);
  },[dirty,setEditing,setMessage]);
}

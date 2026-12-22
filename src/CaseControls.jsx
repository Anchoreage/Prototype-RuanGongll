import React,{createContext,useContext,useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';

const Controls=createContext({});
export const CaseControls=Controls.Provider;
export function HeaderActions({children}) {
  const {target}=useContext(Controls);
  return target ? createPortal(children,target) : children;
}
// A mounted editor owns the source actions. Outside the editor the case
// detail page renders them alongside the case information.
export function SourceActionsSlot(){
  const {setSourceTarget}=useContext(Controls);
  return setSourceTarget?<div ref={setSourceTarget} className="case-source-actions"/>:null;
}
const noop=()=>{};
export function useMarkDirty() {
  return useContext(Controls).markDirty || noop;
}

// Register only actual reading panes, never the selection preview or its mirror.
export function useReadingSource(ref) {
  const {setReadingSources}=useContext(Controls);
  useLayoutEffect(()=>{
    if(!setReadingSources)return;
    const pane=ref.current;
    setReadingSources(panes=>[...panes,pane]);
    return ()=>setReadingSources(panes=>panes.filter(p=>p!==pane));
  },[setReadingSources,ref]);
}

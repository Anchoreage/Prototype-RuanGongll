import React,{createContext,useContext,useLayoutEffect} from 'react';
import {EditHistory} from './EditHistory';
import {createPortal} from 'react-dom';

const Controls=createContext({});
export const CaseControls=Controls.Provider;
export function DraftActions({history,busy,save,submit,saveLabel,submitLabel,canSubmit=true}) {
  const children=<>
    <EditHistory history={history}/>
    <button className="button" disabled={busy} onClick={save} aria-label={saveLabel}
      aria-keyshortcuts="Control+s Meta+s" title="保存草稿 (Ctrl / ⌘ + S)">
      <span>{saveLabel}</span><span className="draft-short">保存草稿</span>
    </button>
    <button className="button primary" disabled={busy||!canSubmit} onClick={submit} aria-label={submitLabel}>
      <span>{submitLabel}</span><span className="draft-short">提交</span>
    </button>
  </>;
  const {target}=useContext(Controls);
  return target ? createPortal(children,target) : children;
}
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

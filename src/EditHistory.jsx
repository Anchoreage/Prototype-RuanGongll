import React,{useState} from 'react';
import Icon from './Icon';
import {openSession,revise} from './editSession';
import {useAnnotationKeys} from './useAnnotationKeys';

export function useEditHistory(initial,disabled,onChange,{shortcuts=true}={}){
  const [state,set]=useState(()=>openSession(initial()));
  const [saved,confirm]=useState(state.present);
  function reset(value){set(openSession(value));confirm(value);}
  function apply(action){
    if(disabled)return;
    onChange?.();
    set(current=>revise(current,action));
  }
  const undo=disabled || !state.past.length?null:()=>apply('undo');
  const redo=disabled || !state.future.length?null:()=>apply('redo');
  useAnnotationKeys(shortcuts?{onUndo:undo,onRedo:redo}:{});
  return {value:state.present,dirty:state.present!==saved,confirm,change:value=>apply(()=>value),reset,undo,redo};
}

export function EditHistory({history}){
  return <div className="practice-history" role="group" aria-label="编辑历史">
    <button type="button" className="icon-button" title="撤销 (Ctrl / ⌘ + Z)" aria-label="撤销"
      aria-keyshortcuts="Control+z Meta+z" disabled={!history.undo} onClick={history.undo}><Icon name="undo"/></button>
    <button type="button" className="icon-button" title="重做 (Ctrl / ⌘ + Shift + Z)" aria-label="重做"
      aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y" disabled={!history.redo} onClick={history.redo}><Icon name="redo"/></button>
  </div>;
}

import {useState} from 'react';
import {openSession,revise} from './editSession';

export function useEditHistory(initial,disabled,onChange){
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
  return {value:state.present,dirty:state.present!==saved,confirm,change:value=>apply(()=>value),reset,undo,redo,redoValue:state.future[0]};
}

import {useEffect} from 'react';

export const LABEL_KEYS=['SF','SM','GF','GM'];

// Each screen mounts a single active editor. Leave native form navigation,
// IME composition and keys belonging to dialogs and menus alone.
export function useAnnotationKeys({onLabel,onSave,onUndo,onRedo,onClear}) {
  useEffect(()=>{
    if(!onClear && !onLabel && !onSave && !onUndo && !onRedo)return;
    function shortcut(e) {
      if(e.defaultPrevented || e.altKey || e.isComposing ||
        document.hidden || document.querySelector('dialog:modal, [role="menu"]'))return;
      const el=e.target;
      if(e.metaKey || e.ctrlKey) {
        const key=e.key.toLowerCase();
        let action;
        if(key==='s' && !e.shiftKey)action=onSave;
        else if(el.isContentEditable || el.closest?.('input,textarea,select,[role=textbox],fieldset:disabled'))return;
        else if(key==='z')action=e.shiftKey?onRedo:onUndo;
        else if(key==='y' && e.ctrlKey && !e.shiftKey)action=onRedo;
        if(!action)return;
        e.preventDefault();
        if(!e.repeat)action();
        return;
      }
      if(e.key==='Escape' && onClear && !el.closest?.('.graph-editor')){onClear();return;}
      if(!onLabel || e.repeat || e.shiftKey || !/^[1-4]$/.test(e.key))return;
      if(el.isContentEditable || el.closest?.('input,select,textarea,[role=textbox],fieldset:disabled,.graph-editor'))return;
      if(onLabel(LABEL_KEYS[Number(e.key)-1])!==false)e.preventDefault();
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[onLabel,onSave,onUndo,onRedo,onClear]);
}

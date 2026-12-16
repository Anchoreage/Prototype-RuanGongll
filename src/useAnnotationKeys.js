import {useEffect} from 'react';

export const LABEL_KEYS=['SF','SM','GF','GM'];

// Each screen mounts a single active editor. Leave native form navigation,
// IME composition and keys belonging to dialogs and menus alone.
export function useAnnotationKeys({onLabel,onSave}) {
  useEffect(()=>{
    if(!onLabel && !onSave)return;
    function shortcut(e) {
      if(e.defaultPrevented || e.altKey || e.shiftKey || e.isComposing ||
        document.hidden || document.querySelector('dialog:modal, [role="menu"]'))return;
      if(e.metaKey || e.ctrlKey) {
        if(onSave && e.key.toLowerCase()==='s'){
          e.preventDefault();
          if(!e.repeat)onSave();
        }
        return;
      }
      if(!onLabel || e.repeat || !/^[1-4]$/.test(e.key))return;
      const el=e.target;
      if(el.isContentEditable || el.closest?.('input,select,textarea,[role=textbox],fieldset:disabled,.graph-editor'))return;
      if(onLabel(LABEL_KEYS[Number(e.key)-1])!==false)e.preventDefault();
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[onLabel,onSave]);
}

import {useLayoutEffect,useRef,useState} from 'react';

// Shared by the two single-choice menus in the top bar.
export default function useChoiceMenu(){
  const [open,setOpen]=useState(false);
  const wrap=useRef(null);
  const trigger=useRef(null);
  const menu=useRef(null);

  useLayoutEffect(()=>{
    if(!open)return;
    const activeItem=menu.current?.querySelector('[aria-checked=true]') || menu.current?.querySelector('[role=menuitemradio]');
    activeItem?.focus({preventScroll:true});
    activeItem?.scrollIntoView({block:'nearest',inline:'nearest'});
    // A button press can blur the previous item before click without focusing a new one.
    function closeIfOutside(e){
      if(wrap.current && !wrap.current.contains(e.target))setOpen(false);
    }
    document.addEventListener('pointerdown',closeIfOutside);
    document.addEventListener('focusin',closeIfOutside);
    return ()=>{
      document.removeEventListener('pointerdown',closeIfOutside);
      document.removeEventListener('focusin',closeIfOutside);
    };
  },[open]);

  function close(){
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  function onKeyDown(e){
    if(!open){
      if(e.key==='ArrowDown' || e.key==='ArrowUp'){
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if(e.key==='Escape'){
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if(e.key==='ArrowDown' || e.key==='ArrowUp' || e.key==='Home' || e.key==='End'){
      const items=Array.from(menu.current?.querySelectorAll('[role=menuitemradio]') || []);
      if(!items.length)return;
      e.preventDefault();
      e.stopPropagation();
      const idx=items.indexOf(document.activeElement);
      const next=e.key==='Home'?0:e.key==='End'?items.length-1:
        (idx+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
      items[next].focus();
    }
  }

  return {open,wrap,trigger,menu,onKeyDown,toggle:()=>setOpen(value=>!value),close};
}

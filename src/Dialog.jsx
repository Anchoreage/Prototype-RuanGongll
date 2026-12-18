import React,{useLayoutEffect,useRef} from 'react';
import Icon from './Icon';

export default function Dialog({title,children,onClose,drawer=false,busy=false,tools,className=''}) {
  const ref=useRef(null);
  useLayoutEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} className={[(drawer?'navigation-sheet':'dialog'),className].filter(Boolean).join(' ')} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)onClose();}}
    onClick={e=>{if(e.target===ref.current && drawer && !busy)onClose();}}>
    <div className="dialog-heading"><h2>{title}</h2>{tools}
      <button type="button" className="icon-button" aria-label="关闭" disabled={busy} onClick={onClose}><Icon name="close"/></button>
    </div>{children}
  </dialog>;
}

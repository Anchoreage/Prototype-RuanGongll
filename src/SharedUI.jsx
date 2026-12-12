import React,{useId,useLayoutEffect,useRef} from 'react';
import Icon from './Icon';
import './teaching.css';

export function Pages({name,info,onPage}) {
  const {total,page,pages}=info;
  if(pages<=1)return null;
  return <div className="teach-pager" role="group" aria-label={name+'分页'}>
    <span aria-live="polite">共 {total} 条 · 第 {page} / {pages} 页</span>
    <button type="button" className="button" disabled={page<=1} onClick={()=>onPage(page-1)}>上一页</button>
    <button type="button" className="button" disabled={page>=pages} onClick={()=>onPage(page+1)}>下一页</button>
  </div>;
}

export function Drawer({title,onClose,children}) {
  const label=useId(),ref=useRef(null);
  useLayoutEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} className="teach-drawer" aria-labelledby={label}
    onCancel={e=>{e.preventDefault();onClose();}}
    onClick={e=>{if(e.target===ref.current)onClose();}}>
    <div className="teach-drawer-content">
      <div className="case-bar"><h2 id={label}>{title}</h2>
        <button type="button" className="button" aria-label="关闭详情" onClick={onClose}><Icon name="close"/></button>
      </div>
      {children}
    </div>
  </dialog>;
}


// Only the active editor owns the navigation warning. Reading the ref at
// click time also covers toolbar actions outside the editor's React subtree.
export const NavigationGuard=React.createContext(null);

export function canLeave(ref) {
  return !ref?.current || window.confirm(ref.current);
}

export function useCanLeave() {
  const guard=React.useContext(NavigationGuard);
  return ()=>canLeave(guard);
}

export function useUnsavedChanges(dirty,message) {
  const guard=React.useContext(NavigationGuard);
  useLayoutEffect(()=>{
    if(!dirty||!guard)return;
    guard.current=message;
    function warn(event){event.preventDefault();event.returnValue='';}
    window.addEventListener('beforeunload',warn);
    return ()=>{
      guard.current='';
      window.removeEventListener('beforeunload',warn);
    };
  },[dirty,guard,message]);
  return ()=>canLeave(guard);
}

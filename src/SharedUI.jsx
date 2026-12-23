import {createLeaveGuard} from './leaveGuard';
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

export const NavigationGuard=React.createContext(null);

export function useNavigationGuard(notify){
  const [guard]=React.useState(()=>{
    const warn=event=>{event.preventDefault();event.returnValue='';};
    return createLeaveGuard({
      confirm:message=>window.confirm(message),
      blocked:notify,
      watch:active=>active?window.addEventListener('beforeunload',warn):window.removeEventListener('beforeunload',warn)
    });
  });
  return guard;
}

export const canLeave=guard=>guard?.canLeave()??true;

function useChildScope(){
  const parent=React.useContext(NavigationGuard);
  return React.useMemo(()=>parent?.child(),[parent]);
}

export function LeaveScope({scopeRef,children}){
  const scope=useChildScope();
  React.useImperativeHandle(scopeRef,()=>scope,[scope]);
  return <NavigationGuard value={scope}>{children}</NavigationGuard>;
}

export function useCanLeave() {
  const guard=React.useContext(NavigationGuard);
  return ()=>canLeave(guard);
}

// Returning to the parent only discards this editor. Changing the route
// checks the entire page, including any children above a pending import.
export function useUnsavedChanges(dirty,message,blocking){
  const scope=useChildScope();
  useLayoutEffect(()=>{
    if(scope && (dirty || blocking))return scope.register(message,blocking);
  },[dirty,scope,message,blocking]);
  return ()=>canLeave(scope);
}

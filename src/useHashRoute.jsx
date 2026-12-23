import {useEffect,useRef,useState} from 'react';
import {canLeave} from './SharedUI';

const routeFromLocation=titles=>{
  const hash=location.hash.slice(1);
  const [page,id,extra]=hash.split('/');
  if(!Object.hasOwn(titles,page) || extra!==undefined)return 'overview';
  if(!id)return page;
  if(page==='overview' && (id==='lecture'||id==='course'))return hash;
  if((page==='cases'||page==='teaching'||page==='publications') && /^[\w-]+$/.test(id))return hash;
  return page;
};

// Each app history entry has a position so a cancelled Back/Forward restores
// the original entry (including its forward history) without remounting editors.
export function useHashRoute(titles,guard,closeDialog){
  const [entry,setEntry]=useState(()=>({
    route:routeFromLocation(titles),
    position:history.state?.position ?? 0,
    from:history.state?.from,
    view:history.state?.view,
    scope:history.state?.scope
  }));
  const current=useRef(entry);
  function apply(next){
    current.current=next;
    setEntry(next);
    closeDialog(null);
  }
  useEffect(()=>{
    history.replaceState(current.current,'');
    let reverting=false;
    function sync(){
      const prev=current.current;
      const route=routeFromLocation(titles);
      const known=history.state?.route===route && Number.isInteger(history.state.position);
      const next=known?history.state:{route,position:prev.position+1};
      // A manual hash edit can fire both popstate and hashchange.
      if(!known)history.replaceState(next,'');
      if(next.position===prev.position && route===prev.route){
        reverting=false;
        return;
      }
      if(reverting)return;
      if((route!==prev.route || next.scope!==prev.scope) && !canLeave(guard)){
        reverting=true;
        history.go(prev.position-next.position);
        return;
      }
      apply(next);
    }
    window.addEventListener('popstate',sync);
    window.addEventListener('hashchange',sync);
    return ()=>{
      window.removeEventListener('popstate',sync);
      window.removeEventListener('hashchange',sync);
    };
  },[titles,guard,closeDialog]);
  function go(route,{replace=false,confirmed=false,from,scope,returnView}={}){
    const prev=current.current;
    if(route===prev.route && scope===prev.scope){
      if(replace && location.hash!=='#'+route)history.replaceState(prev,'','#'+route);
      closeDialog(null);return;
    }
    if(!confirmed && !canLeave(guard))return;
    // Keep an optional list bookmark on the entry being left. A shared URL
    // contains only the destination, never search strings or application data.
    if(!replace && returnView)history.replaceState({...prev,view:returnView},'');
    const next={route,position:prev.position+(replace?0:1),from,scope};
    if(replace)history.replaceState(next,'','#'+route);
    else history.pushState(next,'','#'+route);
    apply(next);
  }
  return {...entry,go};
}

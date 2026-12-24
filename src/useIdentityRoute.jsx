import {useEffect,useLayoutEffect,useRef} from 'react';
import {homeFor,identitiesFor,menu,resolveSpace,titles} from './identities';
import {useHashRoute} from './useHashRoute';

const key=id=>'workspace.identity.v1.'+id;
function lastIdentity(id){
  try{return localStorage.getItem(key(id));}catch{return null;}
}

// Keep ambiguous pages like #overview and #todo scoped on back/forward, even
// when two different workspaces have exactly the same hash.
export default function useIdentityRoute(user,guard,closeDialog){
  const entry=useHashRoute(titles,guard,closeDialog);
  const previous=useRef(new Map());
  const prefix=user?user.id+'/':'';
  const preferred=user && (entry.scope?.startsWith(prefix)?entry.scope.slice(prefix.length):lastIdentity(user.id));
  const {identity,allowed}=resolveSpace(user,entry.route,preferred);
  const route=entry.route==='todo' && identity==='student'?'teaching/pending':
    entry.route==='adjudication'?'cases/review':
    identity==='admin' && entry.route==='overview'?'users':entry.route;
  const scope=user?prefix+identity:undefined;
  const sameOwner=entry.scope===scope && route===entry.route;
  const from=sameOwner?entry.from:undefined;
  const view=sameOwner?entry.view:undefined;
  function go(next,options={}){
    entry.go(next,{scope,...options});
  }
  function switchTo(next) {
    if(!user||next===identity||!identitiesFor(user).includes(next))return;
    go(previous.current.get(prefix+next)||homeFor(next),{scope:prefix+next});
  }
  useLayoutEffect(()=>{
    if(!user || !allowed || user.mustChangePassword)return;
    if(entry.scope!==scope || route!==entry.route)go(route,{scope,from,replace:true,confirmed:true});
    try{localStorage.setItem(key(user.id),identity);}catch{/* Navigation still works for this tab. */}
    // Only remember stable list entries, never reopen an old draft or an overlay.
    if(route!=='lecture' && menu[identity].some(([, ...items])=>items.some(([path])=>path===route))){
      previous.current.set(scope,route);
    }
  },[user?.id,user?.mustChangePassword,route,scope,allowed,entry.scope,entry.route,from]);
  useEffect(()=>{if(!user)previous.current.clear();},[user?.id]);
  return {identity,allowed,route,go,from,view,switchTo,position:entry.position};
}

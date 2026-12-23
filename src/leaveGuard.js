// A scope contains its own edits and all mounted descendants. Only the root
// manages beforeunload, regardless of how many fields or drawers are dirty.
export function createLeaveGuard({confirm,blocked,watch}){
  const entries=new Set();
  function scope(parent){
    function register(message,blocking){
      const entry={owner:api,message,blocking};
      entries.add(entry);
      if(entries.size===1)watch(true);
      return ()=>{if(entries.delete(entry) && entries.size===0)watch(false);};
    }
    function contains(owner){
      for(let node=owner;node;node=node.parent)if(node===api)return true;
      return false;
    }
    function canLeave(){
      const reasons=[];
      for(const entry of entries){
        if(!contains(entry.owner))continue;
        if(entry.blocking){blocked(entry.blocking);return false;}
        reasons.push(entry.message);
      }
      if(!reasons.length)return true;
      return confirm(reasons.length===1?reasons[0]:
        '有 '+reasons.length+' 处修改尚未保存，确认全部放弃并离开吗？');
    }
    const api={parent,register,canLeave,child:()=>scope(api)};
    return api;
  }
  return scope(null);
}

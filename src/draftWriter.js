// A writer belongs to one attempt. A manual action freezes edits until the
// write completes and takes precedence over a trailing automatic save.
export function createDraftWriter(initialRevision){
  let revision=initialRevision;
  let running=null;
  let explicit=null;

  function write(entry,auto,{send,latest,confirm}){
    if(running){
      if(!auto && !explicit)explicit=entry;
      return running;
    }
    async function flush(){
      let result;
      while(entry){
        result=await send({...entry.payload,revision},auto);
        if(!result)return false;
        revision=result.attempt.revision;
        confirm(entry.snapshot);
        if(!auto)break;
        if(explicit){
          entry=explicit;
          auto=false;
          continue;
        }
        // A slow request may have overlapped an undo back to the former
        // checkpoint. Compare with what actually reached the server.
        const current=latest();
        if(!current || current.snapshot===entry.snapshot)break;
        entry=current;
      }
      return result;
    }
    running=flush().finally(()=>{running=null;explicit=null;});
    return running;
  }

  return {write,get revision(){return revision;}};
}

import {caseDuty,caseQueue,compareCases} from './caseQueue.js';

export const initialFilters={type:'',stage:'',search:'',onlyTodo:false,duty:''};

// The reviewer shortcut is a preset on the personal case list. The results
// library is a different collection, where every item must remain final.
export function baseView(route){
  const filters=route==='cases/review'?{...initialFilters,duty:'review',onlyTodo:true}:
    route==='cases/final'?{...initialFilters,outcome:'formal'}:initialFilters;
  return {filters,sort:{},current:1};
}

export function scopeCases(cases,route,id,lead){
  return cases.filter(item=>{
    const assigned=Boolean(caseDuty(item,id));
    const managed=lead && item.creatorId===id;
    if(route==='manage')return managed;
    if(route==='cases'||route==='cases/review')return assigned;
    if(route==='cases/final')return item.stage==='final' && (assigned||managed);
    return assigned||managed;
  });
}

// Run the same filters on the displayed list and when rotating to the next
// case after submission. The server has already computed each person's todo.
export function matchingCases(items,id,{duty,stage,type,search,outcome}){
  const query=search.trim().toLowerCase();
  return items.filter(c=>(!duty||caseDuty(c,id)===duty) &&
    (!stage||stage===c.stage) && (!type||type===c.type) && (!outcome||outcome===c.outcome) &&
    String(c.title??'').toLowerCase().includes(query));
}

export function studentTasks(standards){
  const rank=s=>s.attemptStatus==='draft'?0:s.attemptStatus==='submitted'?3:s.assigned?1:2;
  return standards.filter(s=>!s.managedByMe && (s.assigned||s.attemptStatus||s.canClaim))
    .sort((a,b)=>rank(a)-rank(b));
}

export function pendingQueue(items,sort,currentId){
  if(!sort.key)return caseQueue(items,'',currentId);
  const ordered=[...items].sort((a,b)=>compareCases(a,b,sort));
  const at=ordered.findIndex(c=>c.id===currentId);
  return ordered.slice(at+1).concat(ordered.slice(0,at+1)).filter(c=>c.id!==currentId && c.todo);
}

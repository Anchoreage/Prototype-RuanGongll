import {identityIndex} from './annotationRules.js';

// Only the canvas combines repeated propositions. Keep the original nodes for
// the navigator, relation editing, undo and export.
export function workspaceIdentity(nodes,text){
  const groups=new Map(),aliases=new Map();
  const canvasId=id=>aliases.get(id)??id;
  const originalId=id=>groups.get(id)?.members.at(-1)??id;
  const identities=nodes.filter(n=>n.kind==='relation' && n.base==='I');
  if(!identities.length)return {nodes,canvasId,originalId,groups};

  const props=nodes.filter(n=>n.kind==='prop');
  // graphEditorNodes already resolved each custom relation code via the guide.
  const {root}=identityIndex(props,identities.map(({sources})=>({type:'I',sources})));
  const byRoot=new Map();
  for(const row of identities){
    const id=root(row.sources[0]);
    if(!byRoot.has(id))byRoot.set(id,{members:[],numbers:[],identity:[]});
    byRoot.get(id).identity.push(row.id);
  }
  const byId=new Map(nodes.map(n=>[n.id,n]));
  for(const prop of props){
    const group=byRoot.get(root(prop.id));
    if(!group)continue;
    const {members,numbers,identity}=group;
    members.push(prop.id);
    numbers.push(prop.number);
    // The representative comes last in the editor's original text order.
    if(!byRoot.has(prop.id))continue;
    // Stored IDs cannot contain '@'. The canvas ID survives renumbering.
    const id='@identity:'+JSON.stringify(members);
    const node={...prop,id,number:numbers.join('/'),members,identity};
    const rows=members.map(key=>byId.get(key));
    node.mixed=rows.some(p=>p.label!==prop.label);
    if(text)node.description=rows.map(p=>p.number+' '+text.slice(p.start,p.end)).join(' / ');
    groups.set(id,node);
    for(const key of [...members,...identity])aliases.set(key,id);
  }

  const projected=[];
  for(const node of nodes){
    if(node.kind==='prop'){
      if(!aliases.has(node.id))projected.push(node);
      else if(byRoot.has(node.id))projected.push(groups.get(canvasId(node.id)));
    }else if(node.base!=='I'){
      // Stored versions may refer to an earlier member on either end.
      projected.push({...node,sources:node.sources.map(canvasId),target:canvasId(node.target),
        members:node.members.map(canvasId)});
    }
  }
  return {nodes:projected,canvasId,originalId,groups};
}

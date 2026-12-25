// A comparison is a lens on two submissions. Decisions are over the entire
// roster, identified by original ranges and recursive relation signatures.
import {indexVersion,spanKey} from './reviewComparison.js';
import {validateRelations} from './annotationRules.js';

const children=node=>node.target?[...node.sources,node.target]:node.sources||[];
const format=n=>n.sources?n.type+'('+children(n).map(format).join(', ')+')':n.number;

export function reviewModel(item){
  const {annotatorIds:authors,annotations,guide}=item;
  if(authors.length<2 || !authors.every(id=>annotations[id]?.submitted))throw Error('逐项裁定需要全部独立提交。');
  const entries=new Map(),rows=[];
  for(const id of authors){
    const index=indexVersion(annotations[id],guide);
    for(const nodes of [index.bySpan,index.relations])for(const [key,node] of nodes){
      if(!entries.has(key))entries.set(key,{key,node,byAuthor:new Map()});
      entries.get(key).byAuthor.set(id,node);
    }
  }
  // Topological order ensures that deciding on a parent can never import
  // another author's unresolved label or relation as a side effect.
  const added=new Set();
  function visit({key}){
    if(added.has(key))return;
    const entry=entries.get(key);
    const {node,byAuthor}=entry;
    const deps=children(node);
    for(const dep of deps)visit(dep);
    entry.deps=deps.map(d=>d.key);
    entry.agreed=byAuthor.size===authors.length && [...byAuthor.values()].every(n=>n.label===node.label);
    entry.title=format(node);
    rows.push(entry);added.add(key);
  }
  for(const span of item.unified)visit({key:spanKey(span)});
  for(const row of entries.values())visit(row);
  const disputes=rows.filter(r=>!r.agreed);
  const labels=new Set([...guide.tags,...guide.subtypes].map(t=>t.code));
  const identity={round:item.annotationRound||1,versions:authors.map(id=>[id,annotations[id].version])};
  return {item,authors,entries,rows,disputes,labels,identity};
}

export function resolveReview(model,choices={}){
  const {item,entries}=model;
  if(!choices || typeof choices!=='object'||Array.isArray(choices))throw Error('逐项决定格式无效。');
  for(const key of Object.keys(choices)){
    const row=entries.get(key),choice=choices[key];
    if(!row || row.agreed || !choice || Object.keys(choice).length!==1 ||
      !(row.byAuthor.has(choice.author) || (row.node.sources?choice.skip===true:model.labels.has(choice.label))))
      throw Error('存在无效的裁定来源或选项。');
  }
  const resolved=new Map(),waiting=[],pending=[],props=[],rels=[];
  for(const row of model.rows){
    const {key,byAuthor,node}=row;
    const choice=choices[key];
    if(!choice && !row.agreed)pending.push(row);
    if(!node.sources){
      const [start,end]=key.split(':').map(Number);
      const label=row.agreed?node.label:choice?.label||byAuthor.get(choice?.author)?.label||'';
      const id='unit-'+start+'-'+end;
      props.push({start,end,id,label});
      if(label)resolved.set(key,id);
      continue;
    }
    if(choice?.skip || !row.agreed && !choice)continue;
    if(row.deps.some(dep=>!resolved.has(dep))){
      if(choice)throw Error('请先处理这条关系引用的标签和下层关系。');
      waiting.push(row);continue;
    }
    const id='relation-'+(rels.length+1);
    rels.push({id,type:node.type,sources:node.sources.map(child=>resolved.get(child.key)),
      target:node.target?resolved.get(node.target.key):null});
    resolved.set(key,id);
  }
  const problem=validateRelations(props,rels,{guide:item.guide});
  if(problem)throw Error(problem);
  // Reject a new identity group if its closure silently changed any accepted endpoint.
  const version={props,rels};
  const normalized=indexVersion(version,item.guide).relations;
  if(model.rows.some(r=>r.node.sources && resolved.has(r.key) && !normalized.has(r.key)))
    throw Error('同一组改变了已选关系的端点，请先核对相关关系。');
  return {version,choices,pending,waiting,record:{...model.identity,choices}};
}

export function decideReview(model,previous,key,choice){
  if(JSON.stringify(previous.choices[key])===JSON.stringify(choice))return previous;
  const choices={...previous.choices,[key]:choice};
  const affected=new Set([key]);
  if(Object.hasOwn(previous.choices,key)){
    for(const row of model.rows){
      if(!row.deps.some(dep=>affected.has(dep)))continue;
      affected.add(row.key);
      if(choices[row.key]?.author)delete choices[row.key];
    }
  }
  return resolveReview(model,choices);
}

export function subchainKeys(model,result,key,authorId){
  const seen=new Set(),keys=[];
  function visit(current){
    if(seen.has(current))return;
    const entry=model.entries.get(current);
    if(!entry?.byAuthor.has(authorId))throw Error('裁定来源无效，所选版本未标注该项。');
    seen.add(current);
    // An agreed relation can still depend on disputed labels.
    for(const dep of entry.deps)visit(dep);
    if(!entry.agreed && result.choices[current]?.author!==authorId)keys.push(current);
  }
  visit(key);
  return keys;
}

export function decideReviewSubchain(model,previous,key,authorId){
  const keys=subchainKeys(model,previous,key,authorId);
  if(!keys.length)return {result:previous,count:0,keys};
  // Validate the entire change together, preserving choices outside this chain.
  const choices={...previous.choices};
  for(const id of keys)choices[id]={author:authorId};
  return {result:resolveReview(model,choices),count:keys.length,keys};
}

export function verifyReview(item,record,complete){
  const model=reviewModel(item);
  if(!record || record.round!==model.identity.round ||
    JSON.stringify(record.versions)!==JSON.stringify(model.identity.versions))throw Error('裁定轮次或提交版本已变化。');
  const result=resolveReview(model,record.choices);
  if(complete && (result.pending.length||result.waiting.length))throw Error('仍有分歧或引用待裁定。');
  return result;
}

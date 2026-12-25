import {DEFAULT_GUIDE} from './data.js';
import {graphEditorNodes} from './graphEditing.js';
import {relationBase} from './annotationRules.js';

// A self-contained teaching exercise, separate from both the practice key
// and any teacher's published assignments.
const lines=[
  ['SF','展览方签收了编号为 A、B 的两箱图册。'],
  ['SF','清点录像显示，A 箱有 95 本，B 箱有 105 本。'],
  ['GF','签收箱号与清点记录相符时，通常可据此认定交付数量。'],
  ['SF','印刷厂实际交付了 200 本图册。'],
  ['SF','双方签字的报价单载明，图册单价为 30 元。'],
  ['SM-C','双方约定每本图册的印制费为 30 元。'],
  ['SM','这批图册的印制费合计为 6,000 元。'],
  ['SF','印刷厂另交付了 10 张海报。'],
  ['SF','展览方还收到了印刷厂送来的 10 张海报。'],
  ['SM','展览方应另行支付海报费用。'],
  ['SF','报价单上注明这 10 张海报为赠品。'],
  ['SM','这 10 张海报不应另行计费。']
];
function example(){
  let text='';
  const props=lines.map(([label,line],i)=>{
    const start=text.length;
    text+=line+'\n';
    return {id:'p'+(i+1),start,end:text.length-1,label};
  });
  const rels=[
    ['J',['p1','p2']],['M',['r1'],'p3'],['S',['r2'],'p4'],
    ['S',['p5'],'p6'],['J',['p4','p6']],['S',['r5'],'p7'],
    ['I',['p8','p9']],['S',['p9'],'p10'],['A',['p11'],'r8'],['S',['p11'],'p12']
  ].map(([type,sources,target=null],i)=>({id:'r'+(i+1),type,sources,target}));
  const notes={
    r1:'签收单说明收了哪两箱，录像说明每箱有多少本。两份证据需要合起来看。',
    r5:'确定总价需要两个条件，一是实际交付的数量，二是约定的单价。',
    r7:'交付和收到从不同角度表达了同一个事实，推理时只计一次。'
  };
  return {notes,title:'摄影展图册印制纠纷 · 虚构教学示例',text,props,rels,guide:DEFAULT_GUIDE};
}
export const classroomExample=example();

function unavailable(message='论证图引用不完整，请退出讲解并检查要素和关系。'){
  return {nodes:[],byId:new Map(),steps:[],indices:new Map(),message};
}

export function lectureModel(lesson) {
  const {props=[],rels=[],guide=DEFAULT_GUIDE,text='',notes,elementReasons,relationReasons,stored=false}=lesson??{};
  const mergedNotes={...elementReasons,...relationReasons,...notes};
  const groups=[guide?.tags,guide?.subtypes??[],guide?.relations];
  if(typeof text!=='string' || groups.some(g=>!Array.isArray(g) || g.some(t=>!t?.code)))return unavailable();
  let nodes=lesson?.nodes;
  if(nodes==null){
    if(!Array.isArray(props) || !Array.isArray(rels) || props.some(p=>!p?.id) ||
      rels.some(r=>!r?.id || !Array.isArray(r.sources)))return unavailable();
    nodes=graphEditorNodes(props,rels,guide,{stored});
  }
  if(!Array.isArray(nodes) || nodes.some(n=>!n?.id || !['prop','relation'].includes(n.kind)))return unavailable();
  const labels=new Map(groups.flat().map(t=>[t.code,t]));
  const byId=new Map(nodes.map(node=>{
    const entry=labels.get(node.type||node.label);
    return [node.id,{...node,name:entry?.name||node.type||node.label,
      content:node.kind==='prop'?text.slice(node.start,node.end):node.label,
      note:mergedNotes[node.id]||'',
      description:mergedNotes[node.id]||entry?.description}];
  }));
  const steps=Array.from(byId.values()).filter(n=>n.kind==='relation');
  if(!steps.length)return unavailable('暂无可讲解的关系。请先在论证图中建立关系。');
  // An incomplete projection must not look like a proof with fewer premises.
  if(byId.size!==nodes.length)return unavailable();
  for(const r of steps){
    if(!r.base || r.base!==relationBase(r.type,guide) || !Array.isArray(r.sources) ||
      !Array.isArray(r.members) || r.members.some(id=>!byId.has(id)) ||
      r.sources.some(id=>!byId.has(id)))return unavailable();
    const grouped=r.base==='J' || r.base==='I';
    if(grouped ? r.sources.length<2 : r.sources.length!==1 || !byId.has(r.target))return unavailable();
  }
  const indices=new Map(steps.map((r,i)=>[r.id,i]));
  // A click on a proposition goes to the first step that uses it.
  steps.forEach((r,i)=>r.members.forEach(id=>{if(!indices.has(id))indices.set(id,i);}));
  return {nodes,byId,steps,indices,text,guide};
}

// Expand a nested reason to readable statements, retaining the formula
// separately. A proposition may occur along several paths.
export function premiseLeaves(step,byId){
  const leaves=[],seen=new Set();
  function visit(id){
    if(seen.has(id))return;
    seen.add(id);
    const node=byId.get(id);
    if(node?.kind==='prop')leaves.push(node);
    else node?.members.forEach(visit);
  }
  step.sources.forEach(visit);
  return leaves;
}

import {DEFAULT_GUIDE} from './data.js';

const sentences=['甲按约交付了样书。','乙尚未支付印刷费。','乙应支付印刷费。'];
const props=sentences.map((sentence,index)=>{
  const start=sentences.slice(0,index).join('').length;
  return {id:'t'+index,start,end:start+sentence.length,label:index===2?'SM':'SF'};
});
const group={id:'t3',type:'J',sources:['t0','t1'],target:null};
const support={id:'t4',type:'S',sources:['t3'],target:'t2'};
export const lesson={title:'样书印刷费争议',text:sentences.join(''),guide:DEFAULT_GUIDE,final:{props,rels:[group,support]}};
export const chapters=['切割','贴标签','组合前提','支持结论','撤销','反馈'];
export function seedChapter(index){
  if(index===0)return {props:[],rels:[]};
  if(index===1)return {props:props.map(p=>({...p,label:''})),rels:[]};
  return {props,rels:lesson.final.rels.slice(0,index-2)};
}

export function lessonState(index,version,removed,canRedo,pointCut=false){
  const {props:actual,rels}=version;
  const next=props.findIndex(p=>!actual.some(a=>a.start===p.start && a.end===p.end));
  if(next>=0)return {instruction:pointCut?'切出“'+sentences[next]+'”。点首尾两字，连续切割时只点末字。':
    '选中“'+sentences[next]+'”，点击「加入所选片段」。每句切为一段。'};
  if(index===0)return {done:true,instruction:'三段原文都已切好。'};
  const wrong=actual.findIndex((p,i)=>p.label!==props[i].label);
  if(wrong!==-1)return {instruction:wrong===2?'选中 p3，再点 SM。它表达的是本案应当如何处理。':
    '点 p'+(wrong+1)+'，再点 SF 标为个别事实。也可多选 p1 和 p2 一起标。'};
  if(index===1)return {done:true,instruction:'前两句陈述事实，第三句给出结论。'};
  const joint=rels.find(r=>r.type==='J' && r.sources.length===2 && actual.slice(0,2).every(p=>r.sources.includes(p.id)));
  if(!joint)return {instruction:rels.length?'先撤销这条关系，再把 p1、p2 组合为共同前提。':'在图中依次点 p1、p2，再选 J 组合。'};
  if(index===2)return {done:rels.length===1,instruction:rels.length===1?'两条事实合成一个共同前提。':'撤销多余的关系，只留下组合。'};
  const complete=rels.length===2 && rels.some(r=>r.type==='S'&&r.sources[0]===joint.id&&r.target===actual[2].id);
  if(index===4){
    if(removed&&canRedo&&complete)return {done:true,instruction:'撤销已恢复支持关系，两个前提都保留了。'};
    if(!complete)return {instruction:'点击上方「撤销」恢复刚才的关系。'};
    return {instruction:'切换到「编辑」，选中 r2，点击删除图标移除这条支持关系。'};
  }
  if(!complete)return {instruction:rels.length>1?'撤销这次连线，再从 r1 指向 p3。':'依次点 r1、p3，选 S 支持。关系也可以作为起点。'};
  return {done:true,instruction:index===3?'两条事实通过组合共同支持结论。':'核对推理链，模拟提交后查看逐项反馈。'};
}

export function readProgress(storage,key){
  try{
    const saved=JSON.parse(storage.getItem(key));
    if(Number.isInteger(saved?.chapter)&&chapters[saved.chapter]&&Array.isArray(saved.done)){
      return {chapter:saved.chapter,done:chapters.map((_,i)=>saved.done[i]===true)};
    }
  }catch{ /* Stale progress is disposable. */ }
  return {chapter:0,done:[]};
}

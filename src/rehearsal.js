import {canonicalizeRelations,validateRelations} from './annotationRules.js';
import {compareWorkingCopy} from './answerComparison.js';
import {copyChanges,cutGaps} from './textEdits.js';

export function rehearsalIssue({text,guide,final}){
  if(!final.props.length || cutGaps(text,final.props).length)return '试做前请完成原文切割。';
  if(final.props.some(p=>!p.label))return '试做前请补齐要素标签。';
  return validateRelations(final.props,final.rels,{guide});
}

export function startRehearsal({title,text,guide,instructions}){
  // Only the task statement reaches the editor. No production attempt or standard identifier.
  return {standard:{title,text,guide,instructions},attempt:{
    revision:1,phase:'cut',status:'draft',props:[],rels:[]
  }};
}

export function saveRehearsal({standard,attempt},input,final){
  if(attempt.status!=='draft'||attempt.revision!==input.revision)return null;
  const copy=copyChanges(standard.text,attempt,input);
  if(!copy)return null;
  const {props,rels,submit,phase}=input;
  if(validateRelations(props,rels,{guide:standard.guide}))return null;
  const next={revision:attempt.revision+1,props,rels,phase,status:'draft',...copy};
  if(submit){
    if(!props.length||props.some(p=>!p.label))return null;
    next.status='submitted';
    next.rels=canonicalizeRelations(props,rels,standard.guide);
    next.feedback=compareWorkingCopy({...standard,final},next,copy);
  }
  return {standard,attempt:next};
}

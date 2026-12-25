import {labelPath as pathCodes} from './guideSchema.js';
import {DEFAULT_GUIDE,tagDescription} from './data.js';

function entry(code,guide){
  return guide.tags.find(t=>t.code===code) || guide.subtypes?.find(t=>t.code===code);
}

function labelName(code,guide){
  const tag=entry(code,guide);
  return tag ? code+' '+tag.name : code;
}

export function labelPath(code,guide=DEFAULT_GUIDE){
  return pathCodes(guide,code).filter(Boolean).map(c=>labelName(c,guide)).join(' → ');
}

export function labelChildren(code,guide){
  return (guide.subtypes||[]).filter(t=>pathCodes(guide,t.code).filter(Boolean).at(-2)===code);
}

export function labelHint(code,guide=DEFAULT_GUIDE){
  const tag=entry(code,guide);
  if(!tag)return code;
  // Saved v1.2 copies predate the display notes. Never substitute an
  // example for a renamed subtype or an author's own definition.
  const builtin=guide.version===DEFAULT_GUIDE.version && !tag.description && !tag.example
    ? DEFAULT_GUIDE.subtypes.find(t=>t.code===code && t.name===tag.name) : null;
  const note=builtin||tag;
  const detail=labelChildren(code,guide).length?'当前为父类，可直接点击子类调整。':'';
  return [labelPath(code,guide),tagDescription(note),note.example && '示例　'+note.example,detail].filter(Boolean).join('　');
}

// Guidance is based only on the published example. A custom example cannot
// inherit a classification from an unrelated sentence in the course guide.
export function exampleHint(tag,guide){
  if(tag.code!=='GM' || tag.example!==entry('GM',DEFAULT_GUIDE).example ||
    !labelChildren('GM',guide).some(t=>t.code==='GM-L'))return '';
  return labelPath('GM-L',guide)+'。这句话直接引用法律条文，规定所有合同当事人的履行义务。按 4 或点 GM 只保存父类，需要细分时可直接点击 GM-L。';
}

// Only call this with two submitted labels. A common ancestor explains a
// difference without changing the exact-code comparison used for grading.
export function labelDifference(expected,actual,guide=DEFAULT_GUIDE){
  if(!expected || !actual || expected===actual)return '';
  if(!entry(expected,guide))return '当前指南不含参考标签 '+expected+'，仍按完整代码核对。';
  const a=pathCodes(guide,actual).filter(Boolean),e=pathCodes(guide,expected).filter(Boolean);
  if(a[0]!==e[0])return '大类不同，应选 '+labelName(e[0],guide)+'。';
  if(e.includes(actual))return '父类正确，缺少子类 '+e.slice(a.length).map(c=>labelName(c,guide)).join(' → ')+'。';
  if(a.includes(expected))return '细分过多，参考标注只到 '+labelName(expected,guide)+'。';
  return '同一大类下的子类不同，应选 '+labelName(expected,guide)+'。';
}

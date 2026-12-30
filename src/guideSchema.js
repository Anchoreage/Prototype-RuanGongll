import {DEFAULT_GUIDE} from './data.js';

const roots=DEFAULT_GUIDE.tags.map(t=>t.code);
const relations=DEFAULT_GUIDE.relations.map(t=>t.code);
const reserved=new Map(DEFAULT_GUIDE.subtypes.map(t=>[t.code,t.code.split('-')[0]]));
const validString=(v,n)=>typeof v==='string' && v.trim() && v.length<=n;
const codePattern=/^[A-Z][A-Z0-9_-]{0,19}$/;

export function labelPath(guide,code){
  const subtypes=guide.subtypes || [];
  const sub=subtypes.find(t=>t.code===code);
  if(!sub)return [code,'',''];
  const parent=sub.parent||code.split('-')[0];
  const middle=subtypes.find(t=>t.code===parent);
  return middle?[middle.parent||middle.code.split('-')[0],parent,code]:[parent,code,''];
}

// Return a clean copy. Do not accept author, publication time, or derived
// semantics from the browser. The same normalization is used for imports.
export function guideSnapshot(input){
  const reject=message=>{throw Object.assign(new Error(message),{status:400});};
  if(!input || !validString(input.name,200))reject('请填写指南名称（最多 200 字）。');
  if(!validString(input.version,60) || !/^[a-zA-Z0-9\u4e00-\u9fff._-]+$/.test(input.version))reject('版本号限 60 字，使用汉字、字母、数字、点、下划线或短横线。');
  function entries(field,allowed){
    const list=input[field];
    if(!Array.isArray(list)||list.length>100)reject('请提供标签、子类型和关系数组，每组最多 100 项。');
    const seen=new Set();
    const result=list.map(x=>{
      const code=x?.code;
      if(typeof code!=='string'||(!codePattern.test(code)&&!roots.includes(code))||seen.has(code))reject('代码重复或格式不正确。请用大写字母开头，限 20 位大写字母、数字、短横线、下划线。');
      seen.add(code);
      if(!validString(x.name,100))reject(code+' 的名称为空或超过 100 字。');
      const entry={code,name:x.name.trim()};
      for(const key of ['description','example','symbol']){
        if(x[key]==null||x[key]==='')continue;
        if(!validString(x[key],key==='symbol'?10:1000))reject(code+' 的说明、示例或图元格式无效。');
        entry[key]=x[key].trim();
      }
      if(field==='tags' && !roots.includes(code))reject('一级类别须遵循课程指南。可为其添加子标签。');
      if(field==='subtypes'){
        if(roots.includes(code))reject('子类型不能与一级标签重名。');
        entry.parent=x.parent??reserved.get(code);
        if(typeof entry.parent!=='string' || (reserved.has(code)&&reserved.get(code)!==entry.parent))reject(code+' 的上级标签无效。');
      }
      if(field==='relations'){
        const base=x.base??code;
        if(!relations.includes(base)||(relations.includes(code)&&base!==code))reject('关系 '+code+' 须沿用有效的基础规则。');
        if(code!==base)entry.base=base;
      }
      return entry;
    });
    if(allowed.some(code=>!seen.has(code)))reject('缺少课程指南的基础代码 '+allowed.filter(code=>!seen.has(code)).join('、')+'。');
    return result;
  }
  const guide={name:input.name.trim(),version:input.version,tags:entries('tags',roots),subtypes:entries('subtypes',[]),
    relations:entries('relations',relations)};
  for(const t of guide.subtypes){
    const middle=guide.subtypes.find(m=>m.code===t.parent);
    const base=middle?.parent??t.parent;
    if(!roots.includes(base))reject(t.code+' 的上级不存在或层级超过三级。');
    t.base=base;
  }
  if(input.notes!=null){
    if(typeof input.notes!=='string'||input.notes.length>10000)reject('版本说明最多 10000 字。');
    guide.notes=input.notes.trim();
  }
  return guide;
}

export function guideText(guide){
  const sections=[guide.name+' · '+guide.version,guide.notes];
  for(const [title,items] of [['一级标签',guide.tags],['子标签',guide.subtypes??[]],['关系',guide.relations]]){
    sections.push(title);
    for(const t of items)sections.push([t.code,t.name,t.parent?'上级 '+t.parent:t.base?'基础关系 '+t.base:'',
      t.description,t.example].filter(Boolean).join('　'));
  }
  return sections.filter(Boolean).join('\n');
}

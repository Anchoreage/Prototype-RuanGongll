import React from 'react';
import {isPropositionLabel,tagDescription} from './data';

export default function GuideLearning({guide}){
 return <section className="panel guide-learning" aria-label="第一阶段指南学习">
  <div className="training-heading"><div><h2>先认识命题，再理解关系</h2></div><span className="training-badge">指南 {guide.version}</span></div>
  <div className="training-content">
   <section aria-label="文本切割"><h3>裁判理由怎样切割</h3><p>先按句号、分号分段，再审查逗号内外的子句。性质相同且没有明显支持或反对关系的连续子句可合并，性质不同或存在明显推理关系时分开编号。</p><p>带双引号的内容整体处理。“因此”“理由如下”等过渡语与后面的第一个要素一起切割。非论证成分通常按句号切割，判决依据和态度声明例外。</p></section>
   <section aria-label="要素类型">{[true,false].map(proposition=>{
    const tags=guide.tags.filter(t=>isPropositionLabel(t.code)===proposition);
    return tags.length>0&&<section key={String(proposition)}><h3>{proposition?'四类命题':'六类非命题'}</h3><div className="training-tags">{tags.map(tag=><article key={tag.code} className="training-tag">
     <div className="training-tag-heading"><span className={'tag type-'+tag.code}>{tag.code}</span><h4>{tag.name}</h4></div>
     <p>{tagDescription(tag)}</p>{tag.example&&<p className="training-example"><span>示例</span>{tag.example}</p>}
    </article>)}</div></section>;
   })}<h3>规范判断子类型</h3><p>{guide.subtypes?.map(s=>s.code+' '+s.name).join('、')}</p></section>
   <section aria-labelledby="training-relations-heading"><h3 id="training-relations-heading">五种关系</h3><ul className="training-relations">{guide.relations.map(relation=><li key={relation.code}>
    <span className="training-relation-code">{relation.code}</span><div><strong>{relation.name}</strong><p>{relation.description}</p></div>
   </li>)}</ul></section>
  </div>
 </section>;
}

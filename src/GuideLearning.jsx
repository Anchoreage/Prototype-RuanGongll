import React from 'react';
import {isPropositionLabel,tagDescription} from './data';
import {exampleHint,labelPath} from './labelGuidance';
import {labelBase} from './annotationRules';
import {useTheme} from './ThemeSwitch';
import {LABEL_KEYS} from './useAnnotationKeys';
import './guideLearning.css';

function Tag({tag,guide}){
  const shortcut=LABEL_KEYS.indexOf(tag.code)+1;
  const example=exampleHint(tag,guide);
  const subtypes=guide.subtypes?.filter(t=>labelBase(t.code,guide)===tag.code);
  return <article className="training-tag" data-label-base={tag.code}>
    <div className="training-tag-heading">
      <span className={'tag type-'+tag.code}>{tag.code}</span><h4>{tag.name}</h4>
      {shortcut>0 && <kbd>按 {shortcut}</kbd>}
    </div>
    <p>{tagDescription(tag)}</p>
    {tag.example && <p className="training-example"><span>示例</span>{tag.example}</p>}
    {example && <p className="example-hint">{example}</p>}
    {!!subtypes?.length && <details>
      <summary>{tag.code} 的子类（{subtypes.length}）</summary>
      {subtypes.map(t=><p key={t.code}><b>{labelPath(t.code,guide)}</b>
        {t.description && <span>{t.description}</span>}{t.example && <span>示例　{t.example}</span>}</p>)}
    </details>}
  </article>;
}

export default function GuideLearning({guide}){
  const modern=useTheme().theme==='legaltech';
  return <section className="guide-learning" aria-label="练习指引">
    <div>
      <h3>怎样标注</h3>
      {modern?<p>依次点首字和末字切割命题，也可以拖选。开启连续切割后，只需点下一段的末字。点命题后选标签或按 1–4 单次标注。先选标签可连续刷标，再点同一标签或按 Esc 停止。展开命题可逐行标注，收回后可重切和拆分。</p>:
        <p>在原文中拖选文字，按 1–4 或点击对应按钮保存一级标签。需要细分时，直接点选子类。点选已标注的文字可以调整边界。</p>}
      <details><summary>裁判理由怎样切割</summary>
        <p>先按句号、分号分段，再审查逗号内外的子句。性质相同且没有明显支持或反对关系的连续子句可合并，性质不同或存在明显推理关系时分开编号。</p>
        <p>带双引号的内容整体处理。“因此”“理由如下”等过渡语与后面的第一个要素一起切割。非论证成分通常按句号切割，判决依据和态度声明例外。</p>
        <p>{modern?'开启智能标点时，切割会':'拖选会'}自动带上紧邻且未被占用的句末标点。请将标点和对应文字标在一起。</p>
      </details>
    </div>
    {[true,false].map(proposition=>{
      const tags=guide.tags.filter(t=>isPropositionLabel(t.code,guide)===proposition);
      return tags.length>0 && <section key={String(proposition)}>
        <h3>{proposition?'命题':'非命题'}</h3>
        {tags.map(tag=><Tag key={tag.code} tag={tag} guide={guide}/>)}
      </section>;
    })}
    <section><h3>关系</h3>
      <ul className="training-relations">{guide.relations.map(r=><li key={r.code}>
        <span className="training-relation-code">{r.code}</span>
        <div><strong>{r.name}</strong>{r.base && ' · 基础关系 '+r.base}<p>{r.description}</p>{r.example && <code>{r.example}</code>}</div>
      </li>)}</ul>
    </section>
  </section>;
}

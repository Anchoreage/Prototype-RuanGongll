import React from 'react';
import Icon from './Icon';

export default function ReviewChoices({model,result,active,name,start,decide,focus,onSelect,recheck=[]}){
  const {disputes,authors,entries,item}=model;
  const {choices,pending,waiting}=result;
  const entry=entries.get(focus?.key);
  const current=entry?.agreed?null:entry;
  const opened=current?.key;
  const decision=choices[opened];
  const labels=new Map();
  if(current)for(const [id,node] of current.byAuthor){
    const value=node.label||'采纳';
    if(!labels.has(value))labels.set(value,[]);
    labels.get(value).push(id);
  }
  function move(){
    const index=disputes.indexOf(current);
    onSelect((pending.find(row=>disputes.indexOf(row)>index)||pending[0]).key);
  }
  const stale=pending.filter(row=>recheck.includes(row.key));
  const text=current && [...current.node.ranges].sort((a,b)=>parseInt(a)-parseInt(b)).map(range=>{
    const [a,b]=range.split(':').map(Number);
    return item.text.slice(a,b);
  }).join(' … ');
  return <section className={'review-choices'+(active?' active':'')} aria-label="全部独立稿的裁定">
    <div className="rv-line">
      <strong>{authors.length} 份独立稿 · {model.rows.length-disputes.length} 项一致</strong>
      <div className="case-actions">
        <span role="status">待裁 {pending.length}{stale.length>0?' · 需复查 '+stale.length:''}
          {waiting.length>0?' · 暂缓引用 '+waiting.length:''}</span>
        {!active?<button type="button" className="button" onClick={start}>{Object.keys(choices).length?'继续逐项裁定':'逐项裁定'}</button>:
          !!pending.length && <button type="button" className="button" onClick={move}>下一待裁项<Icon name="arrow" size={15}/></button>}
      </div>
    </div>
    {active && !!disputes.length && <>
      <div className="rv-line">
        <select data-clean-control="true" aria-label="选择争议项" value={opened||''} onChange={e=>onSelect(e.target.value)}>
          {!current && <option value="" disabled>{entry?entry.title+' · 全员一致':'选择争议项'}</option>}
          {disputes.map(d=><option value={d.key} key={d.key}>{choices[d.key]?'已裁':recheck.includes(d.key)?'需复查':'待裁'} · {d.title}</option>)}
        </select>
        {current && <div className="case-actions">
          {[...labels].map(([label,ids])=><button key={label} type="button" className="button"
            aria-pressed={ids.includes(decision?.author)} onClick={()=>{decide(opened,{author:ids[0]});}}>
            {ids.includes(decision?.author) && <Icon name="check" size={15}/>}{label} · {ids.map(name).join('、')}</button>)}
          {current.node.sources?<button type="button" className="button" aria-pressed={!!decision?.skip}
            onClick={()=>{decide(opened,{skip:true});}}>{decision?.skip && <Icon name="check" size={15}/>}不采纳此关系</button>:
            <select aria-label="另选标签" data-clean-control="true" value={decision?.label||''}
              onChange={e=>{decide(opened,{label:e.target.value});}}>
              <option value="" disabled>另选标签</option>
              {[...item.guide.tags,...item.guide.subtypes].filter(tag=>!labels.has(tag.code)).map(tag=>
                <option key={tag.code} value={tag.code}>{tag.code} · {tag.name}</option>)}
            </select>}
        </div>}
      </div>
      {current && <p className="review-quote">{text}</p>}
    </>}
  </section>;
}

import React, {useEffect, useMemo, useRef} from 'react';
import {buildGraphFigures} from './caseGraph.js';

export default function ArgumentGraph({props,rels,onSelect,selected}) {
  const container=useRef(null);
  const figures=useMemo(()=>buildGraphFigures(props,rels),[props,rels]);
  useEffect(()=>{
    for(const node of container.current.querySelectorAll('[data-prop-id]')) {
      const active=JSON.parse(node.dataset.propIds).includes(selected);
      node.setAttribute('role','button');
      node.setAttribute('tabindex','0');
      node.setAttribute('aria-label','定位命题 '+node.textContent);
      node.setAttribute('aria-pressed',String(active));
      node.style.cursor='pointer';
      node.querySelector('rect').setAttribute('fill',active?'#e4eee9':'white');
    }
  },[figures,selected]);

  function select(event) {
    const id=event.target.closest('[data-prop-id]')?.dataset.propId;
    const p=props.find(item=>item.id===id);
    if(p) onSelect(p);
  }
  function onKeyDown(event) {
    if((event.key==='Enter'||event.key===' ')&&event.target.closest('[data-prop-id]')){
      event.preventDefault();
      select(event);
    }
  }
  return <div className="graph-layout">
    <div ref={container} className="graph-scroll" onClick={select} onKeyDown={onKeyDown}>
      {figures.length ? figures.map((figure,i)=><div key={i} aria-label={'论证图 '+(i+1)}
        dangerouslySetInnerHTML={{__html:figure.svg}}/>) :
        <div className="empty"><span>先创建一个命题</span><p>命题与关系会在这里形成论证结构。</p></div>}
    </div>
    <div className="graph-legend"><strong>从文本到推理结构</strong><p>点击矩形可定位原文，框内斜线表示同一命题组。</p>
      <p>● 支持　○ 反对<br/>⊕ 组合 / 匹配</p><small>箭头指向目标，各个独立论证分别绘制。</small></div>
  </div>;
}

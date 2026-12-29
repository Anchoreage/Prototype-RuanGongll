import React from 'react';
import {orderedSpans} from './annotationRules';
import './markedText.css';

// The original is read-only here. Preserve all uncut text, including spaces.
export function MarkedText({text,spans}) {
  const content=[];
  let last=0;
  for(const [index,{start,end}] of orderedSpans(spans).entries()){
    if(start>last)content.push(text.slice(last,start));
    const number='p'+(index+1);
    content.push(<mark key={start} data-number={number} data-start={start} data-end={end}
      title={number+' ['+start+', '+end+')'}>{text.slice(start,end)}</mark>);
    last=end;
  }
  if(last<text.length)content.push(text.slice(last));
  return <div className="marked-original">
    <h3>裁判理由原文</h3>
    <div className="marked-prose" tabIndex={0} role="region" aria-label="编号原文">{content}</div>
  </div>;
}

export function SpanList({spans,text}) {
  if(!spans?.length)return <p className="case-hint">暂无已框选片段。</p>;
  return <ol className="case-spans">{spans.map(({start,end})=>
    <li key={start}><span>{text.slice(start,end)}</span><small>[{start}, {end})</small></li>)}</ol>;
}

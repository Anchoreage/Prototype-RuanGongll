import React,{useState} from 'react';
import {labelBase} from './annotationRules.js';
import {LABEL_KEYS} from './useAnnotationKeys';
import {labelHint} from './labelGuidance';
import './labelBoard.css';

// Selection follows stable object IDs. Keep the anchor separate from the
// most recently focused item so Shift can extend or shrink a contiguous range.
export function useLabelSelection(props){
  const [ids,setIds]=useState([]);
  const [anchor,setAnchor]=useState(null);
  const [multiple,setMultiple]=useState(false);
  const selected=new Set(ids);
  const items=props.filter(p=>selected.has(p.id));
  const value=items.length && items.every(p=>p.label===items[0].label)?items[0].label:'';
  function select(id,event){
    const from=props.findIndex(p=>p.id===anchor);
    const to=props.findIndex(p=>p.id===id);
    let next=[];
    if(id && event?.shiftKey && from!==-1 && to!==-1){
      next=props.slice(Math.min(from,to),Math.max(from,to)+1).map(p=>p.id);
    }else{
      setAnchor(id);
      if(id && event && (multiple || event.metaKey || event.ctrlKey)){
        next=selected.has(id)?ids.filter(i=>i!==id):[...ids,id];
      }else if(id)next=[id];
    }
    setIds(next);
    if(!id)setMultiple(false);
    return next.includes(id)?id:next.at(-1);
  }
  return {selected,items,select,value,multiple,setMultiple};
}

export default function LabelBoard({guide,choice,onLabel,disabled,subject,clearable=false,onClear}){
  const {items,multiple,setMultiple,value}=choice;
  const tags=new Map(guide.tags.map(t=>[t.code,t]));
  const order=['SM-C','GM-L','GM-I','GM-U','GM-M','GM-O'];
  const subtypes=[...(guide.subtypes||[])].sort((a,b)=>rank(a)-rank(b));
  function rank(tag){const index=order.indexOf(tag.code);return index<0?order.length:index;}
  const groups=[
    ['命题',LABEL_KEYS.map(code=>tags.get(code)).filter(Boolean)],
    ['细分',subtypes],
    ['其他',guide.tags.filter(t=>!LABEL_KEYS.includes(t.code))]
  ];
  const caption=items.length>1?'已选 '+items.length+' 项':subject||'选择片段';
  return <div className="label-board" role="group" aria-label="要素标签">
    <div className="label-board-head">
      <strong aria-live="polite">{caption}</strong>
      <button type="button" aria-pressed={multiple} onClick={()=>setMultiple(!multiple)}>多选</button>
      {(items.length>1 || multiple) && <button type="button" onClick={onClear}>取消选择</button>}
      {clearable && items.some(p=>p.label) && <button type="button" disabled={disabled} onClick={()=>onLabel('')}>清除标签</button>}
    </div>
    {groups.map(([name,options])=>options.length>0 &&
      <div key={name} className="label-group" aria-label={name} role="group">
        {options.map(tag=>{
          const key=LABEL_KEYS.indexOf(tag.code)+1;
          return <button key={tag.code} type="button" data-label={tag.code}
            data-label-base={labelBase(tag.code,guide)} aria-pressed={tag.code===value}
            aria-label={tag.code+' '+tag.name} disabled={disabled} title={labelHint(tag.code,guide)}
            aria-keyshortcuts={key?String(key):undefined} onClick={()=>onLabel(tag.code)}>
            <b>{tag.code}</b><span>{tag.name}</span>{key>0 && <kbd>{key}</kbd>}
          </button>;
        })}
      </div>
    )}
    {value && <details className="label-description"><summary>{value} · 查看释义</summary>
      <p>{labelHint(value,guide)}</p></details>}
  </div>;
}

import React from 'react';
import {isPropositionLabel,labelBase,relationBase} from './annotationRules';
import {labelHint} from './labelGuidance';
import {LABEL_KEYS} from './useAnnotationKeys';
import Icon from './Icon';

const paths={
  select:'M3 2.5 21 11l-8.3 2.1L9 21z',
  erase:'M4 15 15 3l7 7-10 11H8l-5-5z M7 12l8 7M12 21h9',
  cut:'M9 6a3.2 3.2 0 1 1-6.4 0A3.2 3.2 0 0 1 9 6 M9 18a3.2 3.2 0 1 1-6.4 0A3.2 3.2 0 0 1 9 18 M8 8l13 13 M8 16 21 3',
  adjust:'M12 3v18M2 12h7l-3-3m3 3-3 3M22 12h-7l3-3m-3 3 3 3',
  pen:'M3 21l1-5L17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1 M14 6l4 4M4 16l4 4',
  graph:'M9 4.5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0M10 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M6 8v8M9 6l6 3M10 17l5.8-5',
  filter:'M2 4h20l-8 9v8l-4-2v-6L2 4Z',
  dots:'M4 12h.1M12 12h.1M20 12h.1',minus:'M5 12h14'
};
export function ToolIcon({name,size=19}){
  return paths[name]?<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={name==='dots'?3.3:1.7} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]}/>
  </svg>:<Icon name={name} size={size}/>;
}

const names={select:'选择',cut:'切割',cancel:'取消',adjust:'调整边界',erase:'擦除'};
const cutting=['select','cut','cancel','adjust'];
const colors={SF:'#173e82',SM:'#ad2937',GF:'#ac7318',GM:'#55258b'};

export function toolCursor(tool,guide){
  // The paper draws scissors snapped to the actual glyph boundary.
  if(tool==='cut'||tool==='cancel')return 'default';
  if(tool==='select')return 'pointer';
  const pen=!names[tool],path=paths[pen?'pen':tool];
  const color=colors[labelBase(tool,guide)]||'#1a416e';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="25" height="25" fill="none">'+
    '<path stroke="white" stroke-width="4" d="'+path+'"/><path stroke="'+color+'" stroke-width="2" d="'+path+'"/>'+
    '<circle cx="20" cy="20" r="4" stroke="white" fill="'+color+'"/></svg>';
  return 'url("data:image/svg+xml,'+encodeURIComponent(svg)+'") '+(pen?'3 21':'12 12')+', crosshair';
}

function Control({code,tool,onPick,mini}){
  return <button type="button" className="aw-tool" data-tool={code} aria-label={names[code]}
    aria-pressed={tool===code} onClick={()=>onPick(code)}><ToolIcon name={code==='cancel'?'erase':code}/><span>{mini && code==='adjust'?'调界':names[code]}</span></button>;
}

export function CommonTools({tool,onPick,cut=false}){
  return <div className="aw-common">
    {(cut?cutting:['select','erase']).map(code=><Control key={code} {...{code,tool,onPick}}/>)}
  </div>;
}

function labelButtons(guide){
  return LABEL_KEYS.map(code=>guide.tags.find(t=>t.code===code)).filter(Boolean);
}

export function PaperTools({mode,tool,onPick,guide}){
  if(mode==='cut')return <CommonTools cut tool={tool} onPick={onPick}/>;
  const types=guide.subtypes||[];
  const activeBase=labelBase(tool,guide);
  const children=types.filter(t=>labelBase(t.code,guide)===activeBase);
  const others=guide.tags.filter(t=>!isPropositionLabel(t.code,guide));
  function button({code,name},row){
    const n=LABEL_KEYS.indexOf(code)+1;
    const hasChildren=!row && types.some(t=>labelBase(t.code,guide)===code);
    return <button key={code} type="button" data-tool={code} data-ink={labelBase(code,guide)}
      className={'aw-tool'+(row?' aw-row':'')} title={(n?n+' · ':'')+labelHint(code,guide)}
      aria-label={code+' '+name} aria-pressed={tool===code} onClick={()=>onPick(code,{keepOpen:hasChildren})}>
      <span className="aw-code">{code}</span>{row?name:name.replace(/判断$/,'')}
    </button>;
  }
  return <>
    <CommonTools tool={tool} onPick={onPick}/>
    <h3>命题</h3>
    <div className="aw-grid">{labelButtons(guide).map(tag=>button(tag,false))}</div>
    {!!children.length && <><h3>细分类型</h3><div className="aw-section">{children.map(tag=>button(tag,true))}</div></>}
    {!!others.length && <><h3>非命题</h3><div className="aw-section">{others.map(tag=>button(tag,true))}</div></>}
  </>;
}

export function QuickTools({mode,guide,tool,onPick,side,onSide,locked}){
  const codes=mode==='graph'?guide.relations:labelButtons(guide);
  const extra=mode==='cut'?null:codes.some(t=>t.code===tool)?null:names[tool]||tool;
  return <div className="aw-quick" role="group" aria-label="快捷工具">
    <button type="button" aria-label="浏览命题" aria-expanded={side==='browse'} onClick={()=>onSide('browse')}><Icon name="lines"/></button>
    {!locked && (mode==='cut'?cutting.map(code=><Control key={code} mini {...{code,tool,onPick}}/>):
      codes.map(({code,name})=><button key={code} type="button" className="aw-tool" data-tool={code}
        data-ink={mode==='graph'?relationBase(code,guide):labelBase(code,guide)}
        aria-pressed={tool===code} onClick={()=>onPick(code)}>{code}<span>{name.replace(/判断$/,'')}</span></button>))}
    {(!locked||mode==='graph') && <button type="button" aria-label="完整工具板" aria-expanded={side==='tools'}
      onClick={()=>onSide('tools')}>{!locked && extra?extra:'更多'}<Icon name="chevron" size={13}/></button>}
  </div>;
}

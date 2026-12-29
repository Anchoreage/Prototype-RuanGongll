import {workspaceExcerpt} from './workspaceLayout.js';
import {blend} from './workspaceMotion.js';

// Work in the unscaled SVG coordinate system. The old one-line card was
// 94 × 36. Keep the type and number above at most three lines of original text.
// The router needs 6 units on either side of a lane, even at peak rebound.
const maxWidth=188,padding=6,clearance=13;
export const lineHeight=14;
const words=Intl.Segmenter && new Intl.Segmenter('zh',{granularity:'word'});
const halfHeight=count=>18+(count-1)*lineHeight/2;

function wrap(value,width,rows,measure,byWord=false){
  const lines=[];
  let line='';
  // Keep amounts together, and keep a closing mark with its preceding glyph.
  const tokens=/[（《“「]?(?:[0-9０-９]+(?:[.,，．][0-9０-９]+)*[元%％]?|.)[，。！？；：、,.!?;:）》”」]*/gu;
  let parts=value.match(tokens);
  if(byWord){
    const starts=new Set(Array.from(words.segment(value),word=>word.index));
    let index=0;
    const groups=[];
    for(const part of parts){
      if(starts.has(index))groups.push(part);
      else groups[groups.length-1]+=part;
      index+=part.length;
    }
    parts=groups;
  }
  for(const part of parts){
    if(measure(line+part)>width){
      if(!line || lines.length+1>=rows)return null;
      lines.push(line.trimEnd());
      line=part.trimStart();
      if(measure(line)>width)return null;
    }else line+=part;
  }
  if(line)lines.push(line);
  return lines;
}

// Prefer a complete sentence. For the same line count use the narrowest
// width that fits, avoiding a wide card with only one character on its last line.
function fit(value,width,rows,measure){
  let lines=wrap(value,width,rows,measure);
  if(!lines || lines.length===1)return lines;
  let low=0,high=width;
  while(high-low>1){
    const mid=Math.floor((low+high)/2);
    const next=wrap(value,mid,lines.length,measure);
    if(next){lines=next;high=mid;}
    else low=mid;
  }
  // Honour Chinese word boundaries if they fit in exactly the same space.
  return words && wrap(value,high,lines.length,measure,true) || lines;
}

function caption(point,value,boxes,viewWidth,measure){
  const {x,y,hw}=point;
  const inset=viewWidth/2-Math.abs(x)-5;
  const limit=inset>=hw?Math.min(maxWidth/2,inset):maxWidth/2;
  let best;
  for(let rows=1;rows<=3;rows++){
    const hh=halfHeight(rows);
    let room=limit;
    for(const other of boxes.values()){
      if(other===point || Math.abs(y-other.y)>=hh+other.hh+clearance)continue;
      room=Math.min(room,Math.abs(x-other.x)-other.hw-clearance);
    }
    if(room<hw && rows>1)break;
    const width=Math.floor(2*(Math.max(hw,room)-padding));
    const lines=fit(value,width,rows,measure);
    if(lines)return lines;
    if(!best || width*rows>best.width*best.rows)best={width,rows};
  }
  const {width,rows}=best;
  const chars=Array.from(value);
  // Middle elision is the last resort. Preserve the final ruling and avoid
  // presenting a partial amount as the value in the original document.
  for(let n=Math.min(chars.length,Math.ceil(width*rows/4));n>=3;n--){
    const excerpt=workspaceExcerpt(chars,n);
    if(!excerpt)break;
    const lines=wrap(excerpt,width,rows,measure);
    if(lines)return lines;
  }
  return ['…'];
}

export function workspaceCaptions(points,text,measure,viewWidth=Infinity){
  const boxes=new Map(points),captions=new Map();
  const entries=[];
  for(const [id,p] of points){
    if(p.node.kind!=='prop')continue;
    const value=text.slice(p.node.start,p.node.end).trim().replace(/\s+/g,' ');
    if(value)entries.push({id,p,value});
  }
  // The original layout reserves one short caption per card. Allocate spare
  // space to the longest passages first, without changing any saved centres.
  entries.sort((a,b)=>b.value.length-a.value.length);
  for(const {id,p,value} of entries){
    const lines=caption(p,value,boxes,viewWidth,measure);
    const hw=Math.ceil(Math.max(...lines.map(measure)))/2+padding;
    const hh=halfHeight(lines.length);
    boxes.set(id,{...p,hw:Math.max(p.hw,hw),hh});
    captions.set(id,{hw,hh,lines});
  }
  return captions;
}

export function captionFrame(compact,captions,progress){
  if(!captions || !progress)return compact;
  const result=new Map(compact);
  for(const [id,c] of captions){
    const p=compact.get(id);
    result.set(id,{...p,hw:blend(p.hw,Math.max(p.hw,c.hw),progress),hh:blend(p.hh,c.hh,progress)});
  }
  return result;
}

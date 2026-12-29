// Each editor keeps numbering and tag captions out of its text nodes. Use
// native layout, not an assumed cell width, so a wrap, zoom or mixed font
// cannot invalidate offsets. A caret is a boundary, not a glyph: check both
// neighbours, including the second half of a supplementary character.
function glyphAt(node,offset,x,y){
  if(node?.nodeType!==Node.TEXT_NODE)return null;
  const range=document.createRange();
  for(const i of [offset,offset-1]){
    if(i<0 || i>=node.length)continue;
    const from=i-(/[\udc00-\udfff]/.test(node.data[i])?1:0);
    if(from<0)continue;
    const end=from+(node.data.codePointAt(from)>65535?2:1);
    range.setStart(node,from);
    range.setEnd(node,end);
    for(const r of range.getClientRects()){
      if(r.width && x>=r.left && x<=r.right && y>=r.top-3 && y<=r.bottom+3){
        return {index:from,rect:r};
      }
    }
  }
  return null;
}

// Mobile browsers can retarget a tap to a nearby clickable mark. Read the
// original pointer coordinates before the synthesized click is repositioned.
export function paperTarget(event){
  return event.pointerType==='touch'?document.elementFromPoint(event.clientX,event.clientY)??event.target:event.target;
}

export function hitGlyph(root,x,y){
  const caret=document.caretPositionFromPoint?.(x,y);
  const range=caret?null:document.caretRangeFromPoint?.(x,y);
  const node=caret?.offsetNode??range?.startContainer;
  if(!node || !root.contains(node))return null;
  const glyph=glyphAt(node,caret?.offset??range.startOffset,x,y);
  if(!glyph)return null;
  const prefix=document.createRange();
  prefix.selectNodeContents(root);
  prefix.setEnd(node,glyph.index);
  return {offset:prefix.toString().length,rect:glyph.rect};
}

export function hitOffset(root,x,y){
  return hitGlyph(root,x,y)?.offset??null;
}

// Convert offsets back into a native range without wrapping every character.
// The source can be many pages long and can contain adjacent <mark> runs.
export function surfaceRange(root,start,end){
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const range=document.createRange();
  let offset=0;
  for(let n=walk.nextNode();n;n=walk.nextNode()){
    const next=offset+n.length;
    if(offset<=start && start<next)range.setStart(n,start-offset);
    if(offset<end && end<=next){
      range.setEnd(n,end-offset);
      return range;
    }
    offset=next;
  }
  return null;
}

// Follow physical rows, including soft wraps, paragraph indents and inline
// marks. Only visit the remainder of this row and the next one. Retain the
// original x through short rows so moving back returns to the same column.
export function adjacentRow(root,offset,side,direction,column,allowed){
  const range=surfaceRange(root,offset,offset+1);
  const here=range?.getClientRects()[0];
  if(!here)return null;
  const x=column??here[side];
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let node=range.startContainer;
  walk.currentNode=node;
  let base=offset-range.startOffset,i=range.startOffset+direction;
  let row=null,best=null,distance=Infinity;
  while(node){
    for(;i>=0 && i<node.length;i+=direction){
      if(/[\s\uDC00-\uDFFF]/u.test(node.data[i]))continue;
      range.setStart(node,i);
      range.setEnd(node,i+(node.data.codePointAt(i)>65535?2:1));
      const rect=range.getClientRects()[0];
      if(!rect?.width || Math.abs(rect.top-here.top)<here.height/2)continue;
      row??=rect.top;
      if(Math.abs(rect.top-row)>=here.height/2)return best;
      const dx=Math.abs(rect[side]-x);
      if(dx<distance && allowed(base+i)){
        best={offset:base+i,column:x};
        distance=dx;
      }
    }
    if(direction>0){
      base+=node.length;
      node=walk.nextNode();
      i=0;
    }else{
      node=walk.previousNode();
      if(node){base-=node.length;i=node.length-1;}
    }
  }
  return best;
}

export function selectionOffsets(root){
  const selected=window.getSelection();
  if(!selected?.rangeCount || selected.isCollapsed || !root?.contains(selected.anchorNode) ||
    !root.contains(selected.focusNode))return null;
  const range=selected.getRangeAt(0);
  const before=range.cloneRange();
  before.selectNodeContents(root);
  before.setEnd(range.startContainer,range.startOffset);
  const start=before.toString().length;
  return {start,end:start+range.toString().length};
}

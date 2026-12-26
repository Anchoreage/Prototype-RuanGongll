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

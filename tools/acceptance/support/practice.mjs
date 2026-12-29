import assert from 'node:assert/strict';
import {button} from '../session.mjs';

// Offsets in the saved attempt are UTF-16 positions in the original text.
// Read the glyph's rectangle, then send pointer input through the visible UI.
export function glyph(prose,offset,fraction=.5){
  return prose.evaluate((el,[i,part])=>{
    const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for(let n=walk.nextNode();n;n=walk.nextNode()){
      if(i>=n.length){i-=n.length;continue;}
      const range=document.createRange();
      range.setStart(n,i);range.setEnd(n,i+1);
      const rect=range.getBoundingClientRect();
      const x=rect.left+rect.width*part,y=rect.top+rect.height/2;
      if(!el.contains(document.elementFromPoint(x,y)))throw Error('目标字不在可见原文中');
      return [x,y];
    }
    throw Error('目标字超出原文');
  },[offset,fraction]);
}

export function practiceEditor(page){
  const studio=page.locator('.aw-studio');
  const prose=studio.locator('.aw-prose');
  const marks=prose.locator('mark[data-proposition-id]');
  const mode=name=>studio.locator('button[data-mode="'+name+'"]');
  const tool=(name,quick=false)=>studio.locator((quick?'.aw-quick':'.aw-tools')+' button[data-tool="'+name+'"]');
  const row=n=>studio.locator('.aw-list .aw-entry[data-number="p'+n+'"]');
  const node=key=>studio.locator('.aw-center [data-number="'+key.toLowerCase()+'"]');
  async function setCaptions(visible){
    await button(studio,visible?'显示命题文字':'隐藏命题文字').click();
    await studio.locator('.aw-node-excerpt').first().waitFor({state:visible?'visible':'detached'});
    await studio.locator('.aw-graph [data-caption-motion]').first().waitFor({state:'detached'});
  }
  async function choose(code){
    const quick=await studio.locator('.aw-quick').isVisible();
    const parent=code.match(/^(SM|GM)-/)?.[1];
    if(parent && !await tool(code).count())await choose(parent);
    const useBar=quick && await tool(code,true).isVisible();
    if(quick && !useBar && !await tool(code).isVisible())await button(studio,'完整工具板').click();
    const control=tool(code,useBar);
    if(quick)await control.tap();
    else await control.click();
    assert.equal(await control.getAttribute('aria-pressed'),'true',code+' 工具');
  }
  return {studio,prose,marks,mode,tool,row,node,choose,setCaptions};
}

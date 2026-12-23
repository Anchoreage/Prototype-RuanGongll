import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

// Start before navigation. Include late responses and lazy components. Only
// exclude events the browser classifies as following recent input.
export function installLayoutObserver(){
  if(window.readLayout || window.top!==window)return;
  if(!PerformanceObserver.supportedEntryTypes.includes('layout-shift'))throw Error('浏览器不支持 CLS 采集');
  let first=-Infinity,last=-Infinity,total=0,maximum=0;
  const shifts=[];
  function collect(entries){
    for(const event of entries){
      if(event.hadRecentInput)continue;
      if(event.startTime-last>=1000 || event.startTime-first>=5000){
        first=event.startTime;
        total=0;
      }
      last=event.startTime;
      total+=event.value;
      if(maximum<0.1 && total>=0.1)window.reportLayoutFailure?.({
        route:location.hash,width:innerWidth,height:innerHeight,score:total,
        nodes:event.sources.map(({node})=>node?.className?.baseVal??node?.className??node?.nodeName)
      });
      maximum=Math.max(maximum,total);
      shifts.push([event.value,event.sources.map(({node})=>node?.getAttribute?.('class')||node?.nodeName)]);
    }
  }
  const observer=new PerformanceObserver(list=>collect(list.getEntries()));
  observer.observe({type:'layout-shift',buffered:true});
  window.readLayout=()=>{collect(observer.takeRecords());return {maximum,shifts};};
}

export async function observeLayout(page){
  await page.addInitScript(installLayoutObserver);
}

export async function settled(page){
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  });
}

export async function checkLayout(page,label){
  await settled(page);
  assert.match(await page.title(),/论证/);
  assert.equal(await page.locator('vite-error-overlay').count(),0);
  const {maximum,shifts}=await page.evaluate(()=>window.readLayout());
  assert.ok(maximum<0.1,label+' CLS '+maximum+' '+JSON.stringify(shifts));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' 横向溢出');
  console.log(label+' CLS '+maximum.toFixed(5));
  return maximum;
}

export async function screenshot(page,name){
  if(!process.env.QA_EVIDENCE_DIR)return;
  await mkdir(process.env.QA_EVIDENCE_DIR,{recursive:true});
  await settled(page);
  await page.screenshot({path:join(process.env.QA_EVIDENCE_DIR,name+'.png')});
}

export async function controls(locator){
  const boxes=await locator.evaluateAll(els=>els.filter(el=>el.getClientRects().length).map(el=>{
    const {x,y,width,height,right,bottom}=el.getBoundingClientRect();
    const hit=document.elementFromPoint(x+width/2,y+height/2);
    return {name:el.ariaLabel||el.innerText,x,y,width,height,right,bottom,
      visible:x>=0 && y>=0 && right<=innerWidth && bottom<=innerHeight && el.contains(hit)};
  }));
  for(const [i,box] of boxes.entries()){
    assert.ok(box.visible,JSON.stringify(box));
    for(const other of boxes.slice(0,i))assert.ok(box.x>=other.right || other.x>=box.right ||
      box.y>=other.bottom || other.y>=box.bottom,JSON.stringify([other,box]));
  }
  return boxes;
}

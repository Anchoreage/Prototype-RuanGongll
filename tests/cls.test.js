import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {installLayoutObserver} from '../tools/acceptance/support/layout.mjs';

// Exercise the actual function serialized by Playwright, including pending
// records and the early failure signal for documents about to be closed.
function observer(){
  const failures=[],pending=[];
  let deliver,count=0;
  const window={reportLayoutFailure:event=>failures.push(event)};
  window.top=window;
  class PerformanceObserver {
    static supportedEntryTypes=['layout-shift'];
    constructor(callback){
      count++;
      deliver=()=>callback({getEntries:()=>this.takeRecords()});
    }
    observe(options){
      assert.equal(options.type,'layout-shift');
      assert.equal(options.buffered,true);
    }
    takeRecords(){return pending.splice(0);}
  }
  const install='('+installLayoutObserver.toString()+')()';
  const location={hash:'#overview'};
  runInNewContext(install+';'+install,{window,PerformanceObserver,location,innerWidth:390,innerHeight:844});
  assert.equal(count,1);
  const shift=(startTime,value,hadRecentInput=false)=>pending.push({startTime,value,hadRecentInput,sources:[]});
  return {shift,deliver,location,failures,read:window.readLayout};
}

test('CLS 从首次绘制开始，跨页内导航累计，达到 0.1 即报告',()=>{
  const {shift,deliver,location,failures,read}=observer();
  shift(0,0.05);
  shift(250,0.3,true);
  deliver();
  assert.equal(failures.length,0);
  location.hash='#teaching/new';
  shift(999,0.05);
  deliver();
  assert.equal(failures.length,1);
  assert.equal(failures[0].route,location.hash);
  assert.equal(failures[0].score,0.1);
  shift(1050,0.025);
  assert.equal(read().maximum,0.125);
  assert.equal(read().shifts.length,3);
  assert.equal(failures.length,1);
});

test('CLS 间隔恰好 1 秒开新窗口，近期输入不延长窗口',()=>{
  const {shift,read}=observer();
  shift(80,0.03);
  shift(890,0.12,true);
  shift(1080,0.07);
  assert.equal(read().maximum,0.07);
});

test('CLS 连续窗口最长 5 秒，保留历史峰值',()=>{
  const {shift,read}=observer();
  for(let i=0;i<10;i++)shift(100+i*500,0.008);
  shift(5100,0.05);
  assert.ok(Math.abs(read().maximum-0.08)<1e-10);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {markColors,tintColor} from '../src/markPalette.js';

function channels(hex){
  const short=hex.length===4;
  return hex.slice(1).match(short?/./g:/../g).map(s=>parseInt(short?s+s:s,16));
}

function luminance([r,g,b]){
  const linear=value=>{
    const v=value/255;
    return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4);
  };
  return 0.2126*linear(r)+0.7152*linear(g)+0.0722*linear(b);
}

test('全色块使用四种约定底色和白色正文',()=>{
  for(const [code,hex] of Object.entries({SF:'#2b5ec3',SM:'#c43340',GF:'#9a6900',GM:'#783cb9'})){
    assert.equal(markColors[code],hex);
    assert.deepEqual(tintColor(hex,100),{fill:'rgb('+channels(hex).join(', ')+')',ink:'#fff'});
  }
});

test('每种标签渐淡时背景亮度单调上升，整数挡位和中间帧的正文对比度均不低于 4.5',()=>{
  for(const hex of Object.values(markColors)){
    let previous=0;
    // Probe every channel rounding boundary on the path to white, including
    // the consecutive frames on either side of the foreground switch.
    const levels=new Set(Array.from({length:91},(_,i)=>10+i));
    for(const byte of channels(hex)){
      for(let n=byte;n<255;n++){
        const mid=(254.5-n)*100/(255-byte);
        if(mid>10)for(const delta of [-1e-7,0,1e-7])levels.add(mid+delta);
      }
    }
    for(const level of [...levels].sort((a,b)=>b-a)){
      const {fill,ink}=tintColor(hex,level);
      const bg=luminance(fill.match(/\d+/g).map(Number));
      const fg=luminance(channels(ink));
      assert.ok(bg>=previous,hex+' '+level+'% 时亮度不应降低');
      previous=bg;
      const contrast=(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
      assert.ok(contrast>=4.5,hex+' '+level+'% '+fill+' 与 '+ink+' 对比度为 '+contrast);
    }
  }
});

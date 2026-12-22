import test from 'node:test';
import assert from 'node:assert/strict';
import {entrySnap} from '../src/useEntryScroll.js';

test('两屏间停止时吸附到最近一屏，保留超长注册页和矮屏下的原生滚动',()=>{
  assert.equal(entrySnap(300,800,800),0);
  assert.equal(entrySnap(400,800,800),1);
  assert.equal(entrySnap(799.75,800,800),null);
  assert.equal(entrySnap(1200,800,800),null);
  assert.equal(entrySnap(50,260,180),null);
  assert.equal(entrySnap(90,260,180),0);
  assert.equal(entrySnap(194,260,180),1);
});

test('触控手势按跨屏距离翻页，轻微滑动和注册页内滚动不误翻',()=>{
  assert.equal(entrySnap(22,800,800,0),0);
  assert.equal(entrySnap(70,800,800,0),1);
  assert.equal(entrySnap(721,800,800,800),0);
  assert.equal(entrySnap(775,800,800,1240),1);
  assert.equal(entrySnap(950,800,800,1240),null);
});

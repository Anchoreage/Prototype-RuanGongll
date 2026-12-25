import test from 'node:test';
import assert from 'node:assert/strict';
import {runnerImport} from 'vite';

const {module:{fitZoom}}=await runnerImport('./src/DiagramView.jsx',{configFile:false});

test('fit respects both pane dimensions, hidden panes and the enlargement cap',()=>{
  const pane={clientWidth:404,clientHeight:304};
  assert.equal(fitZoom(1,800,400,pane),.5);
  assert.equal(fitZoom(1,400,1200,pane),.25);
  assert.equal(fitZoom(1,100,100,pane),1.5);
  assert.equal(fitZoom(1,800,400,{...pane,clientHeight:0}),null);
});

test('repeated fits ignore subpixel drift but still respond to a real resize',()=>{
  const pane={clientWidth:504,clientHeight:304};
  const zoom=fitZoom(1,1000,600,pane);
  assert.equal(fitZoom(zoom,1000,600,pane),zoom);
  assert.equal(fitZoom(zoom,1000.5,600,pane),zoom);
  assert.equal(fitZoom(zoom,1000,600,{...pane,clientHeight:244}),.4);
  assert.equal(fitZoom(.05,10000,600,{...pane,clientWidth:500}),.0496);
});

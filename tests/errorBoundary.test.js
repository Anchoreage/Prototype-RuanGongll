import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {runnerImport} from 'vite';

const {module:{default:ErrorBoundary}}=await runnerImport('./src/ErrorBoundary.jsx',{configFile:false});

function recovery(error){
  const boundary=new ErrorBoundary({});
  boundary.state=ErrorBoundary.getDerivedStateFromError(error);
  return renderToStaticMarkup(boundary.render());
}

test('render failures show a collapsed message without network advice',()=>{
  const html=recovery(new Error('Maximum update depth exceeded'));
  assert.match(html,/渲染/);
  assert.match(html,/<details[^>]*><summary>.*?<\/summary>Maximum update depth exceeded<\/details>/);
  assert.doesNotMatch(html,/网络|本地服务/);
});

test('chunk and network failures retain the connection advice',()=>{
  for(const error of [
    {name:'ChunkLoadError'},new Error('Loading chunk 2 failed'),
    new Error('Failed to fetch'),new Error('NetworkError'),
    new Error('Unable to load dynamically imported module')
  ]){
    const html=recovery(error);
    assert.match(html,/网络/);
    assert.doesNotMatch(html,/<details/);
  }
});

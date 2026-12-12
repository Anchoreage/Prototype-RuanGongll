import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeDependencies} from '../tools/analyze_dependencies.mjs';
import {STAGES} from '../src/CaseApi.js';
import {caseTodo,STAGES as queueStages} from '../src/caseQueue.js';
import {jsonBlob} from '../src/downloadJSON.js';

test('依赖图按模块去重，区分动态环与静态环，解析 JSX 和再导出并排除注释、样式与外部库',()=>{
  const graph=analyzeDependencies(new Map([
    ['src/Home.jsx',`import './part'; import './style.css'; import './part.js';
      // import 'ghost'
      import 'react';
      export default <b>{'import("fake")'}</b>`],
    ['src/part.js',"export {x} from './value.js';"],
    ['src/value.js',"export const x=()=>import('./Home');"],
    ['server/a.js',"export * from './b.js';"],
    ['server/b.js',"require('./a.js');"]
  ]));
  assert.equal(graph.totals.edges,5);
  assert.equal(graph.totals.direct,4);
  assert.equal(graph.totals.dynamic,1);
  assert.deepEqual(graph.staticCycles,[['server/a.js','server/b.js']]);
  assert.deepEqual(graph.cycles,[...graph.staticCycles,['src/Home.jsx','src/part.js','src/value.js']]);
  assert.deepEqual(graph.violations.map(v=>v.from),['src/value.js']);
  assert.deepEqual(graph.resources.map(r=>r.path),['./style.css']);
  assert.deepEqual(graph.external.map(r=>r.path),['react']);
  assert.equal(graph.unresolved.length,0);
});

test('历史越层路径、单文件自引用、计算路径和缺失文件可复现并定位',()=>{
  const graph=analyzeDependencies(new Map([
    ['server/api.js',"import '../src/caseQueue.js';"],
    ['src/caseQueue.js',"import {STAGES} from './CaseApi.js';"],
    ['src/CaseApi.js',"export const STAGES={};"],
    ['src/missing.js',"import './missing';\nimport './absent';\nimport(path);"]
  ]));
  assert.deepEqual(graph.staticCycles,[['src/missing.js']]);
  assert.deepEqual(graph.violations.map(e=>[e.from,e.to]),[['src/caseQueue.js','src/CaseApi.js']]);
  assert.deepEqual(graph.unresolved.map(e=>[e.line,e.path]),[[2,'./absent'],[3,null]]);
});

test('案件待办复用同一阶段表，下载序列化可脱离页面独立验证',async()=>{
  assert.strictEqual(STAGES,queueStages);
  assert.equal(caseTodo({stage:'annotate',annotatorIds:['a']},{id:'a'}),STAGES.annotate);
  const value={title:'文书甲',rels:[{type:'I',sources:['p1','p2']}]};
  const blob=jsonBlob(value);
  assert.equal(blob.type,'application/json;charset=utf-8');
  assert.equal(await blob.text(),JSON.stringify(value,null,2));
});

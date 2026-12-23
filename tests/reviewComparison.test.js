import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewRows,adoptReviewRow} from '../src/reviewComparison.js';
import {compareRelations} from '../src/relationComparison.js';
import {validateRelations} from '../src/annotationRules.js';

function version(prefix,labels=['SF','SF','SM','GM']) {
  return {props:labels.map((label,i)=>({id:prefix+(i+1),start:2*i,end:2*i+1,label})),rels:[]};
}
const directed=(id,type,source,target)=>({id,type,sources:[source],target});
const group=(id,type,...sources)=>({id,type,sources,target:null});
const relations=(a,b,guide)=>reviewRows(a,b,guide).filter(row=>row.field==='relation');

test('审查按区间区分同文和同名 ID，原评分仍按两条单方关系计',()=>{
  const a=version('a'), b=version('b',['SF','GF','SM','GM']);
  a.rels=[directed('same','S','a1','a2')];
  b.rels=[directed('same','S','b2','b1')];
  const rows=reviewRows(a,b);
  assert.deepEqual(rows.map(r=>r.kind),['same','label','same','same','direction']);
  assert.deepEqual(compareRelations(a,b).map(r=>r.status),['missing','extra']);
  assert.deepEqual(rows.at(-1).ranges,['0:1','2:3']);
  const v=adoptReviewRow(a,rows[1],'right').version;
  assert.equal(v.props[1].id,'a2');
  assert.equal(v.props[1].label,'GF');
  const copy=adoptReviewRow(v,rows.at(-1),'right').version;
  assert.deepEqual(copy.rels,[directed('same','S','a2','a1')]);
  assert.deepEqual(a.props.map(p=>p.label),['SF','SF','SM','GM']);
  assert.equal(a.rels[0].target,'a2');
  assert.deepEqual(adoptReviewRow(copy,rows.at(-1),'left').version,v);
});

test('类型、方向、单方与同向支持分型，扩展关系沿用基础规则但保留代码',()=>{
  const guide={relations:[{code:'S'},{code:'E',base:'S'},{code:'A'}]};
  const a=version('a'), b=version('b');
  a.rels=[directed('r1','S','a1','a2'),directed('r2','A','a2','a3'),directed('r3','S','a1','a4')];
  b.rels=[directed('r1','S','b1','b4'),directed('r3','E','b1','b2'),directed('r4','S','b3','b2'),directed('r5','A','b2','b4')];
  const rows=relations(a,b,guide);
  assert.deepEqual(rows.map(r=>r.kind),['type','both','same','one']);
  const result=adoptReviewRow(a,rows[0],'right',guide);
  assert.equal(result.error,null);
  assert.equal(result.version.rels[0].type,'E');
  assert.equal(result.version.rels[0].target,'a2');
});

test('采纳嵌套关系时复用语义相同的组合并递归复制缺少的子图，避免跨稿编号冲突',()=>{
  const a=version('review-'), b=version('draft');
  a.rels=[group('j','J','review-2','review-1')];
  b.rels=[group('r','J','draft1','draft2'),directed('j','S','r','draft3'),directed('review-1','A','draft4','j')];
  const rows=relations(a,b);
  assert.deepEqual(rows.map(r=>r.kind),['same','one','one']);
  const result=adoptReviewRow(a,rows[2],'right');
  assert.equal(result.error,null);
  const next=result.version;
  assert.deepEqual(next.rels.map(r=>r.type),['J','S','A']);
  assert.equal(next.rels[1].sources[0],'j');
  assert.equal(next.rels[2].target,next.rels[1].id);
  assert.equal(validateRelations(next.props,next.rels),null);
  assert.equal(adoptReviewRow(next,rows[2],'right').version,next,'重复采纳同一子图不应进入撤销历史');
  const blank=version('p',['','','','']);
  const copied=adoptReviewRow(blank,rows[2],'right').version;
  assert.deepEqual(copied.props.map(p=>p.label),['SF','SF','SM','GM']);
  assert.deepEqual(copied.rels.map(r=>r.type),['J','S','A']);
});

test('单方关系可按缺省侧删除，但有外层引用时拒绝，反向替换保留引用',()=>{
  const a=version('a'), b=version('b');
  a.rels=[directed('base','S','a1','a2'),directed('attack','A','a3','base')];
  const [base,attack]=relations(a,b);
  const denied=adoptReviewRow(a,base,'right');
  assert.match(denied.error,/外层/);
  assert.equal(denied.version,a);
  const partial=adoptReviewRow(a,attack,'right').version;
  assert.deepEqual(adoptReviewRow(partial,base,'right').version.rels,[]);
  b.rels=[directed('reverse','S','b2','b1')];
  const changed=adoptReviewRow(a,relations(a,b)[0],'right');
  assert.equal(changed.dependentCount,1);
  assert.equal(changed.version.rels[1].target,'base');
  assert.equal(changed.version.rels[0].target,'a1');
});

test('跨稿要素不兼容、边界缺失和同一关系重定向均不覆盖原稿',()=>{
  const a=version('a',['IS','SF','SM','GM']), b=version('b');
  b.rels=[directed('r','S','b1','b4')];
  const rows=reviewRows(a,b);
  assert.match(adoptReviewRow(a,rows.at(-1),'right').error,/非命题/);
  assert.match(adoptReviewRow(b,rows[0],'left').error,/非命题/);
  const incomplete={props:a.props.slice(1),rels:[]};
  assert.match(adoptReviewRow(incomplete,rows.at(-1),'right').error,/统一边界/);
  const draft=version('c');
  draft.rels=[group('i','I','c1','c3')];
  const result=adoptReviewRow(draft,rows.at(-1),'right');
  assert.match(result.error,/同一组/);
  assert.equal(result.version,draft);
});

test('合并和反选整组同一关系，遇重叠时按统一表意操作',()=>{
  const a=version('a'), b=version('b');
  b.rels=[group('i','I','b1','b2'),group('ii','I','b2','b3')];
  const rows=relations(a,b);
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].right.ids,['i','ii']);
  const adopted=adoptReviewRow(a,rows[0],'right').version;
  assert.deepEqual(adopted.rels[0].sources,['a1','a2','a3']);
  assert.equal(relations(adopted,b)[0].kind,'same');
  assert.deepEqual(adoptReviewRow(b,rows[0],'left').version.rels,[]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {feedback,freshAttempt,GUIDE_EXAMPLE} from '../src/data.js';
import {boundaryDifferences,feedbackLocations} from '../src/teachingProgress.js';
import {compareWorkingCopy,workingCopy} from '../server/temporaryFeedback.js';

const {props,rels,text}=GUIDE_EXAMPLE;
const local=(props,rels=[])=>feedback({...freshAttempt(),props,rels});

test('局部答案的选区、要素编号、关系公式和定位端点各用自己的原文顺序',()=>{
  const first={...props[6],id:'a'},second={...props[7],id:'b'};
  const f=local([second,first],[{type:'S',id:'link',sources:['a'],target:'b'}]);
  assert.equal(f.relCorrect,1);
  const row=f.relations[3];
  assert.deepEqual([row.expected.id,row.expected.number,row.expected.expression],['R4','r4','S(p7, p8)']);
  assert.deepEqual([row.actual.id,row.actual.number,row.actual.expression],['link','r1','S(p1, p2)']);
  for(const [side,ids] of [['actual',['a','b']],['expected',['P7','P8']]]){
    const nodes=feedbackLocations(row[side],true,f.elements,side);
    assert.deepEqual(nodes.map(p=>p.id),ids);
    assert.deepEqual(nodes.map(p=>p.text),[first,second].map(p=>text.slice(p.start,p.end)));
  }
  assert.equal(f.elements[0].actual,null);
  assert.deepEqual(feedbackLocations(f.elements[0].actual,false,f.elements,'actual'),[]);
});

test('多选、少选按坐标交集保留首尾字符和空白，缺失与额外项不猜测边界',()=>{
  const answer={...props[1],start:props[1].start-1,end:props[1].end-1,label:'GM'};
  const f=local([answer]);
  assert.equal(f.propCorrect,0);
  assert.equal(f.elements[1].status,'boundary');
  assert.deepEqual(boundaryDifferences(f.elements[1]),[
    {side:'expected',edge:'末尾',text:'。'},{side:'actual',edge:'开头',text:'。'}]);
  const row={expected:{start:2,end:4,text:'甲乙'},actual:{start:0,end:6,text:' \n甲乙， '}};
  assert.deepEqual(boundaryDifferences(row),[
    {side:'actual',edge:'开头',text:' \n'},{side:'actual',edge:'末尾',text:'， '}]);
  assert.deepEqual(boundaryDifferences({actual:row.actual}),[]);
  assert.deepEqual(boundaryDifferences({expected:row.expected}),[]);
  assert.deepEqual(boundaryDifferences({...row,actual:{start:4,end:6,text:'甲乙'}}),[]);
});

test('临时副本前插按题面坐标比对，改写和无映射旧稿不推断同源',()=>{
  const standard={text:'甲。乙。',final:{props:[{id:'P',start:2,end:4,label:'SF'}],rels:[]}};
  const copy=workingCopy(standard.text,{},{text:'前甲。乙。'});
  const span={id:'A',start:3,end:4,label:'SF'};
  const row=compareWorkingCopy(standard,{props:[span],rels:[]},copy).elements[0];
  assert.deepEqual(row.actual.originalRange,{start:2,end:3});
  assert.deepEqual(boundaryDifferences(row,false),[{side:'expected',edge:'末尾',text:'。'}]);
  for(const originalRange of [null,undefined]){
    assert.deepEqual(boundaryDifferences({...row,actual:{...row.actual,originalRange}},false),[]);
  }
});

test('嵌套端点追溯到内层要素，额外关系保持提交编号且仅可定位本侧',()=>{
  const f=local(props,[...rels,{id:'additional',type:'S',sources:['P1'],target:'P2'}]);
  const nested=f.relations[2].actual;
  assert.deepEqual(feedbackLocations(nested,true,f.elements,'actual').map(p=>p.id),['P4','P5','P2','P6']);
  const extra=f.relations.at(-1);
  assert.equal(extra.expected,null);
  assert.equal(extra.actual.number,'r11');
  assert.equal(f.extraR,1);
});

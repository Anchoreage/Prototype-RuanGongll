import assert from 'node:assert/strict';
import test from 'node:test';
import {DEFAULT_GUIDE,GUIDE_EXAMPLE} from '../src/data.js';
import {previewEdit} from '../src/editSession.js';
import {candidate,cutOperation,insideNumber,nextStart,pick} from '../src/cutSelection.js';

function expectRange(text,a,b,expected,extra='',spans=[],smart=true){
  const start=text.indexOf(expected);
  assert.ok(start>=0);
  assert.deepEqual(pick(text,a,b,spans,smart),{start,end:start+expected.length,extra,error:''});
}

test('点击首字后连续点击 13 个末字可还原课程案例，按原文坐标写入切割稿',()=>{
  const {text,props}=GUIDE_EXAMPLE;
  let cuts=[],start=nextStart(text,0);
  for(const target of props){
    assert.equal(start,target.start);
    const range=pick(text,start,target.end-2,cuts);
    assert.deepEqual(range,{start,end:target.end,extra:text[target.end-1],error:''});
    cuts=previewEdit({text,props:cuts},{kind:'add',range}).after.props;
    start=nextStart(text,range.end,cuts);
  }
  assert.equal(start,null);
  assert.equal(cuts.length,13);
  assert.equal(cuts.map(p=>text.slice(p.start,p.end)).join(''),text);
});

test('正反点选均包含首尾字，智能吸附仅处理紧邻的标点，不跨空白或吞掉顿号',()=>{
  const text='甲。   乙方，丙';
  expectRange(text,1,6,'乙方，','，');
  expectRange(text,6,1,'乙方，','，');
  expectRange(text,5,7,'乙方，');
  expectRange(text,5,5,'乙');
  expectRange('  甲   ，乙',0,4,'甲');
  expectRange('甲、乙',0,0,'甲');
  expectRange('甲……乙',0,0,'甲……','……');
  expectRange('甲，乙',0,0,'甲','',[],false);
  expectRange(' 甲，乙。',2,3,'，乙','',[],false);
});

test('补齐配对的引号与括号，保留未配对的右引号和下段开头',()=>{
  expectRange('他说：“同意。”随后',4,5,'同意。”','。”');
  expectRange('“甲说：‘是’。”乙',0,5,'“甲说：‘是’。”','’。”');
  expectRange('甲。”乙',0,0,'甲。','。');
  expectRange('「同意」？乙',0,2,'「同意」？','」？');
  expectRange('甲，“乙”',0,0,'甲，','，');
  expectRange('“首款（一期）。”随后',0,5,'“首款（一期）。”','）。”');
  expectRange('（甲（乙）？）丙',0,3,'（甲（乙）？）','）？）');
  expectRange('"paid." More',0,4,'"paid."','."');
  expectRange("'don't.' More",0,3,"'don");
  expectRange("'don't.' More",0,5,"'don't.'",".'");
  expectRange('甲test.org',0,4,'甲test');
  expectRange('甲U.S.判决',0,3,'甲U.S');
});

test('开启和关闭智能标点时都不能拆开金额、全角数字、千分位和小数',()=>{
  for(const amount of ['11,000.75','１１，０００．７５','𝟙𝟙,𝟘𝟘𝟘.𝟟𝟝']){
    const text='欠'+amount+'元，';
    expectRange(text,1,amount.length,amount);
    assert.equal(insideNumber(text,1),false);
    assert.equal(insideNumber(text,amount.length+1),false);
    let pos=1;
    for(const c of Array.from(amount).slice(0,-1)){
      pos+=c.length;
      assert.equal(insideNumber(text,pos),true);
      for(const smart of [true,false]){
        assert.match(pick(text,0,pos-1,[],smart).error,/完整数字/);
        assert.match(pick(text,pos,text.length-1,[],smart).error,/完整数字/);
      }
    }
  }
});

test('已有片段受保护，选区不能跨段，智能标点不能吸附已有片段开头',()=>{
  const text='甲，乙。丙。丁';
  const spans=Object.freeze([Object.freeze({start:4,end:6}),Object.freeze({start:0,end:2})]);
  expectRange(text,2,2,'乙。','。',spans);
  expectRange(text,6,6,'丁','',spans);
  assert.ok(pick(text,2,6,spans).error);
  assert.ok(pick(text,2,0,spans).error);
  expectRange('甲，乙',0,0,'甲','',[{start:1,end:3}]);
  expectRange('“甲。”乙',1,1,'甲。','。',[{start:3,end:5}]);
});

test('下一起点跳过已有片段和悬空标点，保留左引号，读完停止',()=>{
  const text='甲， 乙。 “丙”。';
  assert.equal(nextStart(text,1),3);
  assert.equal(nextStart(text,0,[{start:3,end:5},{start:0,end:2}]),6);
  assert.equal(nextStart(text,8),null);
  assert.equal(nextStart('，，『甲』。',0),2);
  assert.equal(nextStart('。　“”',0),null);
  assert.equal(nextStart('甲',1),null);
  assert.equal(nextStart('',0),null);
});

test('保留 UTF-16 代理对与 CRLF 原始偏移，边缘空白整体裁除',()=>{
  const text='甲\r\n𠮷，乙';
  expectRange(text,0,1,'甲');
  expectRange(text,2,3,'𠮷，','，');
  expectRange(text,4,4,'𠮷，','，');
  expectRange(text,4,0,'甲\r\n𠮷，','，');
  assert.equal(nextStart(text,1),3);
  assert.equal(nextStart(text,4),3);
});

test('空选区、纯标点、非法坐标都不能入稿',()=>{
  for(const i of [-1,3,1.1,null,undefined]){
    assert.ok(pick('甲乙丙',0,i).error);
    assert.equal(nextStart('甲乙丙',i),null);
  }
  assert.ok(pick('',0,0).error);
  assert.ok(pick('  。，',0,3).error);
  assert.ok(pick('“”',1,0).error);
});

test('直接拆分只取当前段的内部分界，保留全部正文，拒绝半个数字、无正文右段和引用失效',()=>{
  const text='先付500元，后付余款。次日。';
  const target={id:'a',label:'SF',start:0,end:text.indexOf('次')};
  const next={id:'b',label:'SM',start:target.end,end:text.length};
  const props=[target,next],step={anchor:0,target,split:true};
  for(const index of [2,3,target.end-2,target.end-1,target.end])assert.ok(candidate(text,props,step,index,true).error);
  const range=candidate(text,props,step,text.indexOf('元'),true);
  const operation=cutOperation(step,range);
  const session={text,props,guide:DEFAULT_GUIDE};
  const {after}=previewEdit(session,operation);
  assert.deepEqual(after.props.map(p=>[text.slice(p.start,p.end),p.label]),[['先付500元，',''],['后付余款。',''],['次日。','SM']]);
  assert.equal(new Set(after.props.map(p=>p.id)).size,3);
  const rels=[{id:'r1',sources:['a'],target:'b',type:'S'}];
  assert.ok(previewEdit({...session,rels},operation).error);
});

test('重切只忽略自身旧边界，已有标签和引用保留，不能侵入相邻命题',()=>{
  const text='本案中，已付。判决。';
  const target={id:'a',label:'SF',start:0,end:text.indexOf('判')};
  const props=[target,{id:'b',label:'SM',start:target.end,end:text.length}];
  const rels=[{id:'r1',sources:['a'],target:'b',type:'S'}];
  const step={target,anchor:text.indexOf('已')};
  assert.ok(candidate(text,props,step,target.end,true).error);
  const range=candidate(text,props,step,text.indexOf('付'),true);
  const {after}=previewEdit({text,props,rels,guide:DEFAULT_GUIDE},cutOperation(step,range));
  assert.deepEqual(after.props[0],{...target,start:step.anchor});
  assert.equal(after.rels,rels);
});

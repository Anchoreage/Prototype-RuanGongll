import assert from 'node:assert/strict';
import test from 'node:test';
import {DEFAULT_GUIDE,GUIDE_EXAMPLE} from '../src/data.js';
import {previewEdit} from '../src/editSession.js';
import {autoSplitByPunctuation,candidate,cutOperation,insideNumber,nextStart,pick,punctuationSteps} from '../src/cutSelection.js';

function expectRange(text,a,b,expected,extra='',spans=[],smart=true){
  const start=text.indexOf(expected);
  assert.ok(start>=0);
  assert.deepEqual(pick(text,a,b,spans,smart),{start,end:start+expected.length,extra,error:''});
}

function expectSplits(text,expected,existing=[]){
  const additions=autoSplitByPunctuation(text,existing);
  assert.deepEqual(additions.map(p=>text.slice(p.start,p.end)),expected);
  assert.deepEqual(autoSplitByPunctuation(text,existing),additions);
  const ids=new Set(existing.map(p=>p.id));
  let previousEnd=0;
  for(const p of additions){
    assert.deepEqual(p,{id:p.id,start:p.start,end:p.end,label:''});
    assert.ok(typeof p.id==='string' && p.id && !ids.has(p.id));
    ids.add(p.id);
    assert.ok(previousEnd<=p.start && p.start<p.end && p.end<=text.length);
    assert.ok(existing.every(s=>s.end<=p.start || p.end<=s.start));
    previousEnd=p.end;
  }
  assert.deepEqual(autoSplitByPunctuation(text,[...existing,...additions]),[]);
  return additions;
}

test('预分句按中英文句末标点、分号和换行切分，保留逗号、内部空格和无标点末句',()=>{
  expectSplits('  甲，乙。丙；丁！戊？\nFirst, second. Third; Yes! Why?  最后一句  ',
    ['甲，乙。','丙；','丁！','戊？','First, second.','Third;','Yes!','Why?','最后一句']);
  for(const text of ['', ' \t\n　\r\n', '。；“” ？！'])assert.deepEqual(autoSplitByPunctuation(text),[]);
});

test('预分句保留连续标点及配对的中英文引号和嵌套括号',()=>{
  expectSplits('法官问：“签字了吗？！”答：「已签（昨日。）」。后续……结束。',
    ['法官问：“签字了吗？！”','答：「已签（昨日。）」。','后续……','结束。']);
  expectSplits('"Paid." ("Done!") \'Don\'t?\' "Next."', ['"Paid."','("Done!")',"'Don't?'",'"Next."']);
  expectSplits('甲。“乙。”丙。',['甲。','“乙。”','丙。']);
});

test('单引号内的撇号不改变引号配对，预分句和标点微调停在闭引号后',()=>{
  const text=`'Don't?' 'The 1990's?' 'À l'école?' "Next."`;
  const spans=expectSplits(text,["'Don't?'","'The 1990's?'","'À l'école?'",'"Next."']);
  for(const {start,end} of spans){
    assert.deepEqual(punctuationSteps(text,{start,end:end-1}).expand,{start,end});
  }
});

test('预分句不拆金额、千分位、小数、域名或英文缩写',()=>{
  expectSplits('欠11,000.75元；剩１１，０００．７５。计𝟙𝟙,𝟘𝟘𝟘.𝟟𝟝! Visit test.org. U.S. court.',
    ['欠11,000.75元；','剩１１，０００．７５。','计𝟙𝟙,𝟘𝟘𝟘.𝟟𝟝!','Visit test.org.','U.S. court.']);
});

test('预分句在未切空隙内工作，原稿乱序、跨句、带标签或仅有坐标均保持不变',()=>{
  const text='甲。已有；跨句。乙丙丁。末尾';
  const existing=Object.freeze([
    Object.freeze({start:text.indexOf('丙'),end:text.indexOf('丁')}),
    Object.freeze({id:'auto-0-2',start:2,end:text.indexOf('乙'),label:'GM-L'})
  ]);
  const before=structuredClone(existing);
  expectSplits(text,['甲。','乙','丁。','末尾'],existing);
  assert.deepEqual(existing,before);
  expectSplits('“甲。乙。”丙',['乙。”','丙'],[{start:0,end:3}]);
  expectSplits('甲。”乙',['甲。'],[{start:2,end:4}]);
  expectSplits('甲。乙。',[],[{start:0,end:2},{start:2,end:4}]);
});

test('预分句保留 UTF-16 坐标，跳过空行、行首行尾空白和单独标点',()=>{
  const text='　𠮷 \r\n\r\n \t甲乙\n   ；\n丙。  ';
  const spans=expectSplits(text,['𠮷','甲乙','丙。']);
  assert.deepEqual(spans.map(p=>[p.start,p.end]),[[1,3],[text.indexOf('甲'),text.indexOf('乙')+1],[text.indexOf('丙'),text.indexOf('。')+1]]);
});

test('标点微调跨过完整金额与配对引号，可停在逗号且不侵入下段',()=>{
  const text='甲，付11,000.50元。“已付！”乙。';
  const end=text.indexOf('“'),limit=text.indexOf('乙');
  assert.deepEqual(punctuationSteps(text,{start:0,end},limit),{shrink:{start:0,end:2},expand:{start:0,end:limit}});
  assert.deepEqual(punctuationSteps(text,{start:end,end:limit},limit),{shrink:null,expand:null});
});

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

import test from 'node:test';
import assert from 'node:assert/strict';
import {unzipSync,strFromU8} from 'fflate';
import {DEFAULT_GUIDE,GUIDE_EXAMPLE} from '../src/data.js';
import {deriveArgumentRoles} from '../src/argumentRoles.js';
import {finalRecord,makeWorkbook} from '../src/caseExport.js';

const props=(...labels)=>labels.map((label,i)=>({id:'p'+(i+1),start:i*2,end:i*2+2,label}));
const rel=(id,type,sources,target=null)=>({id,type,sources,target});
const labels=rows=>rows.map(r=>[r.number,r.role]);

test('课程文书的组合与匹配形成联合前提，支持链保留子结论与独立结论',()=>{
  const before=structuredClone(GUIDE_EXAMPLE);
  const rows=deriveArgumentRoles(GUIDE_EXAMPLE,DEFAULT_GUIDE);
  assert.deepEqual(rows.map(row=>row.role),[
    '未定','前提','前提','前提','前提','子结论','前提','子结论','结论','前提','前提','结论','结论'
  ]);
  assert.deepEqual(rows[1].asReason,['R3']);
  assert.deepEqual(rows[5].supportedBy,['R3']);
  assert.deepEqual(rows[5].asReason,['R7']);
  assert.deepEqual(rows[9].opposedBy,['R9']);
  assert.deepEqual(GUIDE_EXAMPLE,before);
});

test('同一命题共享推导角色，保留非命题间隔，攻击关系本身不攻击其端点',()=>{
  const version={props:props('IS','SF','SF','SF','SM','SF','SM'),rels:[
    rel('s','S',['p2'],'p5'),rel('i','I',['p2','p3']),rel('j','I',['p3','p4']),
    rel('a','A',['p6'],'s'),rel('a2','A',['p4'],'p7')
  ]};
  const rows=deriveArgumentRoles(version);
  assert.deepEqual(labels(rows),[['p2','前提'],['p3','前提'],['p4','前提'],['p5','结论'],['p6','前提'],['p7','被反对命题']]);
  assert.equal(rows[0].representativeId,'p4');
  assert.deepEqual(rows[0].asReason,['s','a2']);
  assert.deepEqual(rows[3].opposedBy,[]);
  assert.deepEqual(rows[4].asReason,['a']);
});

test('定制标签、关系继承基础语义，匹配嵌于组合后作为整体支持下一层',()=>{
  const guide={subtypes:[{code:'自定义事实',base:'SF'},{code:'条款',base:'GM-L'}],
    relations:[{code:'对应',base:'M'},{code:'共同',base:'J'},{code:'佐证',base:'S'},{code:'同义',base:'I'}]};
  const version={props:props('自定义事实','条款','SF','GF','SM','SM','SM'),rels:[
    rel('n','佐证',['s'],'p6'),rel('s','佐证',['j'],'p5'),rel('j','共同',['m1','m2']),
    rel('m1','对应',['p1'],'p2'),rel('m2','对应',['p3'],'p4'),rel('i','同义',['p6','p7'])
  ]};
  assert.deepEqual(deriveArgumentRoles(version,guide).map(r=>r.role),['前提','前提','前提','前提','子结论','结论','结论']);
  assert.deepEqual(deriveArgumentRoles({...version,rels:version.rels.slice(3)},guide).map(r=>r.role),Array(7).fill('未定'));
});

test('环路只标记环内节点，保留支路和下游推导，单点自环可提示',()=>{
  const version={props:props('SF','SF','SF','SM','SF','SM'),rels:[
    rel('s1','S',['p1'],'p2'),rel('s2','S',['p2'],'p3'),rel('a','A',['p3'],'p2'),
    rel('s3','S',['p3'],'p4'),rel('s4','S',['p5'],'p5')
  ]};
  assert.deepEqual(deriveArgumentRoles(version).map(r=>r.role),['前提','环路待核','环路待核','结论','环路待核','未定']);
});

test('定稿 JSON 独立列出角色依据，Excel 复算角色，保留原有要素和关系列',()=>{
  const {props,rels,text}=GUIDE_EXAMPLE;
  const snapshot={id:'case',stage:'final',title:'角色演示',guide:DEFAULT_GUIDE,text,
    final:{props,rels,reviewerId:'teacher',submittedVersions:[{userId:'student'}]}};
  const record=finalRecord(snapshot);
  assert.deepEqual(record.argumentRoles,deriveArgumentRoles(snapshot.final,snapshot.guide));
  assert.equal(record.final.props[0].role,undefined);
  const workbook=unzipSync(makeWorkbook({...record,argumentRoles:[]}));
  const elements=strFromU8(workbook['xl/worksheets/sheet2.xml']);
  assert.match(elements,/自动推导角色/);
  assert.match(elements,/子结论/);
  assert.match(elements,/受到支持 r3 · 作为理由 r7/);
  assert.match(strFromU8(workbook['xl/worksheets/sheet3.xml']),/S\(p7, p8\)/);
});

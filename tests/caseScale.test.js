import test from 'node:test';
import assert from 'node:assert/strict';
import {newCase,apply} from '../server/cases.js';
import {GUIDE_EXAMPLE} from '../src/data.js';
import {buildGraphFigures} from '../src/caseGraph.js';
import {compareTeachingAnswer} from '../server/teachingFeedback.js';
import {finalRecord,makeWorkbook} from '../src/caseExport.js';

// Ten page-separated blocks with original UTF-16 anchors and independent arguments.
test('十页分隔文本可统一切割、定稿、多图导出并从尾页坐标生成作业反馈',()=>{
  const teacher={id:'teacher',displayName:'验收教师',canCreate:true};
  const people=[{id:'a'},{id:'b'}];
  const props=[],rels=[];
  let text='';
  for(let page=1;page<=10;page++) {
    if(page>1) text+='\n\f\n';
    const start=text.length,id=key=>'page'+page+'-'+key;
    text+=GUIDE_EXAMPLE.text;
    for(const p of GUIDE_EXAMPLE.props) props.push({...p,id:id(p.id),start:start+p.start,end:start+p.end});
    for(const r of GUIDE_EXAMPLE.rels) rels.push({...r,id:id(r.id),sources:r.sources.map(id),target:r.target?id(r.target):null});
  }
  const c=newCase({title:'十页文书回归',type:'普通裁判文书',text,annotatorIds:people.map(u=>u.id),reviewerId:teacher.id},teacher,new Set(['a','b','teacher']));
  function act(u,name,data){apply(c,name,{...data,revision:c.revision},u);}
  const spans=props.map(({start,end})=>({start,end}));
  for(const p of people)act(p,'cuts',{spans,submit:true});
  act(teacher,'unify',{spans,reason:'核查十页原文'});
  for(const p of people)act(p,'elements',{props,submit:true});
  act(teacher,'approve-elements',{});
  for(const p of people)act(p,'annotations',{props,rels,submit:true});
  act(teacher,'finalize',{sourceUserId:'a',reason:'核查末页定位与多图'});
  assert.equal(c.final.props.length,130);assert.equal(c.final.rels.length,100);
  assert.equal(c.text.slice(c.final.props.at(-1).start,c.final.props.at(-1).end),'本院不予支持。');
  assert.equal(buildGraphFigures(c.final.props,c.final.rels).length,20);
  assert.ok(makeWorkbook(finalRecord(c)).length>0);
  const feedback=compareTeachingAnswer(c.text,c.final,{props:[c.final.props.at(-1)],rels:[]});
  assert.equal(feedback.summary.elements.labelCorrect,1);
  assert.equal(feedback.summary.elements.missing,129);
});

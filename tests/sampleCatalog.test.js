import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unzipSync,strFromU8} from 'fflate';
import {SAMPLE_CANDIDATES} from '../server/sampleCatalog.js';
import {DEFAULT_GUIDE, GUIDE_EXAMPLE, validateRelations} from '../src/data.js';
import {compareTeachingAnswer} from '../server/teachingFeedback.js';

test('十件独立案件的候选区间、标签、论证图关系和逐项依据完全对应',()=>{
  const all=SAMPLE_CANDIDATES;
  assert.equal(all.length,10);
  for (const key of ['id','title','text']) assert.equal(new Set(all.map(c=>c[key])).size,10,key);
  const labels=new Set([...DEFAULT_GUIDE.tags,...DEFAULT_GUIDE.subtypes].map(t=>t.code));
  for (const c of all) {
    assert.equal(c.status,'pending',c.title);
    assert.ok(c.source.title && c.source.locator && c.approach,c.id);
    let end=0;
    for (const p of c.props) {
      assert.equal(p.start,end,c.id);
      assert.ok(p.end>p.start && c.text.slice(p.start,p.end).trim() && labels.has(p.label),c.id);
      assert.ok(c.elementReasons[p.id]?.trim(),c.id+' '+p.id);
      end=p.end;
    }
    assert.equal(end,c.text.length,c.id);
    assert.equal(validateRelations(c.props,c.rels),null,c.id);
    assert.deepEqual(Object.keys(c.elementReasons),c.props.map(p=>p.id));
    assert.deepEqual(Object.keys(c.relationReasons),c.rels.map(r=>r.id));
    assert.ok(c.rels.length>0 && c.rels.every(r=>c.relationReasons[r.id].trim()),c.id);
    const {summary}=compareTeachingAnswer(c.text,c,c);
    assert.equal(summary.elements.labelCorrect,c.props.length,c.id);
    assert.equal(summary.relations.correct,c.rels.length,c.id);
  }
});

test('三份课程原文均能在课程修订版 Word 正文中逐字定位，文书一沿用表9和表10',()=>{
  const doc=readFileSync(new URL('../public/guides/法律论证结构标注与图示指南-v1.2.docx',import.meta.url));
  const xml=strFromU8(unzipSync(doc,{filter:entry=>entry.name==='word/document.xml'})['word/document.xml']);
  const body=Array.from(xml.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g),m=>m[1]).join('')
    .replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
  for (const candidate of SAMPLE_CANDIDATES.slice(0,3)) {
    assert.equal(candidate.source.kind,'课程原文');
    assert.ok(body.includes(candidate.text),candidate.title+'须为指南内连续原文');
  }
  const first=SAMPLE_CANDIDATES[0];
  assert.equal(first.text,GUIDE_EXAMPLE.text);
  assert.deepEqual(first.props,GUIDE_EXAMPLE.props);
  assert.deepEqual(first.rels,GUIDE_EXAMPLE.rels);
});

test('七道教学转述指向不同的最高法原始发布页，题面标明转述身份',()=>{
  const items=SAMPLE_CANDIDATES.slice(3);
  assert.equal(new Set(items.map(c=>c.source.url)).size,7);
  for (const c of items) {
    assert.equal(c.source.kind,'教学转述');
    assert.equal(c.source.url,c.sourceUrl);
    assert.equal(new URL(c.source.url).origin,'https://www.court.gov.cn');
    assert.match(c.instructions,/教学转述/);
    assert.match(c.source.locator,/裁判理由|判决理由|裁判结果/);
    assert.ok(!/[PR]\d|GM-|SM-C/.test(c.instructions));
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createLeaveGuard} from '../src/leaveGuard.js';

test('待导入、核校与抽屉按各自范围保护，注销子项不会清空父级',()=>{
  const events=[],asks=[];
  const root=createLeaveGuard({watch:active=>events.push(active),confirm:text=>{asks.push(text);return false;}});
  const candidate=root.child(),drawer=candidate.child();
  const dropImport=root.child().register('待导入');
  const dropDraft=candidate.register('校正稿');
  const dropNote=drawer.child().register('校准意见');
  assert.equal(root.canLeave(),false);
  assert.match(asks[0],/3 处/);
  assert.equal(drawer.canLeave(),false);
  assert.equal(asks[1],'校准意见');
  dropNote();dropNote();
  assert.equal(drawer.canLeave(),true);
  assert.equal(candidate.canLeave(),false);
  assert.equal(asks[2],'校正稿');
  dropDraft();
  assert.equal(candidate.canLeave(),true);
  assert.equal(root.canLeave(),false);
  assert.equal(asks[3],'待导入');
  dropImport();
  assert.equal(root.canLeave(),true);
  assert.deepEqual(events,[true,false]);
});

test('同一页面写入尚未结清时禁止跳转，其他范围可独立关闭',()=>{
  const notices=[];
  const root=createLeaveGuard({watch:()=>{},confirm:()=>true,blocked:text=>notices.push(text)});
  const other=root.child();
  const done=root.child().register('修改','正在保存');
  other.register('文件');
  assert.equal(other.canLeave(),true);
  assert.equal(root.canLeave(),false);
  assert.deepEqual(notices,['正在保存']);
  done();
  assert.equal(root.canLeave(),true);
});

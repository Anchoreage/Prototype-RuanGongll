import assert from 'node:assert/strict';
import test from 'node:test';
import {createDraftWriter} from '../src/draftWriter.js';

const draft=(label,submit=false)=>({snapshot:{label},payload:{label,submit}});
function harness(){
  const writer=createDraftWriter(2);
  const sent=[],confirmed=[];
  const gate=Promise.withResolvers();
  let current=draft('SF');
  const options={
    async send(data,auto){
      sent.push({...data,auto});
      if(sent.length===1 && !await gate.promise)return false;
      return {attempt:{revision:data.revision+1}};
    },
    latest:()=>current,
    confirm:s=>confirmed.push(s)
  };
  const write=(entry,auto=true)=>writer.write(entry,auto,options);
  return {writer,sent,confirmed,gate,write,change:entry=>{current=entry;}};
}

test('自动保存期间撤销回旧底稿，只补写最新状态，使用上一请求确认的版本',async()=>{
  const {sent,confirmed,gate,write,change}=harness();
  const changed=draft('SM'),undone=draft('SF');
  const pending=write(changed);
  change(draft('GM'));change(undone);
  assert.equal(sent.length,1);
  gate.resolve(true);
  await pending;
  assert.deepEqual(sent.map(r=>[r.label,r.revision]),[['SM',2],['SF',3]]);
  assert.deepEqual(confirmed,[changed.snapshot,undone.snapshot]);
});

test('显式提交等待前一稿，不能被补写或重复提交覆盖',async()=>{
  const {sent,gate,write,change}=harness();
  const pending=write(draft('SM'));
  change(draft('GM'));
  const submit=write(draft('GF',true),false);
  const repeat=write(draft('SF',true),false);
  gate.resolve(true);
  await Promise.all([pending,submit,repeat]);
  assert.deepEqual(sent.map(r=>[r.label,r.auto,r.submit,r.revision]),[['SM',true,false,2],['GF',false,true,3]]);
});

test('前一稿未获确认则不执行排队的提交，允许按原版本重试',async()=>{
  const {writer,sent,confirmed,gate,write}=harness();
  const pending=write(draft('SM'));
  const submit=write(draft('GF',true),false);
  gate.resolve(false);
  assert.equal(await pending,false);
  assert.equal(await submit,false);
  assert.equal(writer.revision,2);assert.deepEqual(confirmed,[]);
  await write(draft('SF'),false);
  assert.deepEqual(sent.map(r=>r.revision),[2,2]);
});

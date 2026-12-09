import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isFileLoadingAllowed,normalizePath,resolveConfig} from 'vite';
import config from '../vite.config.js';
import {assertPrivateDataDirectory} from '../server/privateStorage.js';

const root=fileURLToPath(new URL('../',import.meta.url));
test('开发静态服务隔离私有标准、导出与数据库，同时保留公开课程资料',async()=>{
  const resolved=await resolveConfig({...config,root,configFile:false},'serve');
  const allowed=file=>isFileLoadingAllowed(resolved,normalizePath(join(root,file)));
  for (const name of ['server/standards/example.json','reference/solutions.json','deliverables/result.zip',
    '.qa/final.json','.publish/pack.zip','private-data/workspace.sqlite','private-data/workspace.sqlite-wal',
    'private-data/workspace.sqlite-shm','.env.local','.git/config']) assert.equal(allowed(name),false,name);
  assert.equal(allowed('src/TeachingWorkspace.jsx'),true);
  assert.equal(allowed('public/guides/法律论证结构标注与图示指南-v1.2.docx'),true);
});

test('SQLite 只写入静态发布目录之外，含尚未创建的子目录',()=>{
  for (const dir of ['public','dist','public/new/data','dist/assets/db']) {
    assert.throws(()=>assertPrivateDataDirectory(join(root,dir)),/静态网站/);
  }
  assert.doesNotThrow(()=>assertPrivateDataDirectory(join(root,'public-notes','data')));
});

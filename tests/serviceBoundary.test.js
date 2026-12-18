import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {Writable} from 'node:stream';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequestHandler} from '../tools/serve.cjs';
import {createCaseApi} from '../server/api.js';
import vite from '../vite.config.js';

function temporaryDirectory(t) {
  const path=mkdtempSync(join(tmpdir(),'case-service-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  return path;
}

test('离线服务在文件系统调用前拒绝无效路径，只允许静态读取，保留 API 写入路由',async t=>{
  const directory=temporaryDirectory(t);
  const content='测试入口';
  writeFileSync(join(directory,'index.html'),content);
  const handle=createRequestHandler((req,res)=>{res.writeHead(204);res.end();},directory);
  async function request(url,method='GET') {
    const output={body:''};
    const res=new Writable({write(chunk,encoding,done){output.body+=chunk.toString();done();}});
    res.writeHead=(status,headers)=>Object.assign(output,{status,headers});
    const finished=once(res,'finish');
    handle({url,method},res);
    await finished;
    return output;
  }
  for (const path of ['/'+encodeURIComponent('\0'),'/bad%']) assert.equal((await request(path)).status,400);
  for (const method of ['POST','DELETE']) {
    const response=await request('/',method);
    assert.equal(response.status,405);
    assert.equal(response.headers.Allow,'GET, HEAD');
  }
  assert.equal((await request('/api/cases','POST')).status,204);
  const head=await request('/','HEAD');
  assert.equal(head.status,200);
  assert.equal(head.headers['Content-Length'],Buffer.byteLength(content));
  assert.equal(head.body,'');
  assert.equal((await request('/')).body,content);
});

test('缺省来源及同源请求可用，空来源、格式错误及跨协议请求返回 403',async t=>{
  const dataDir=mkdtempSync(join(tmpdir(),'case-origin-'));
  const api=createCaseApi({dataDir});
  t.after(()=>{api.close();rmSync(dataDir,{recursive:true,force:true});});
  const status=async origin=>{
    const headers={host:'localhost:4177',origin};
    let result;
    await api({url:'/api/status',method:'GET',headers},{writeHead:s=>{result=s;},end(){}});
    return result;
  };
  for (const origin of ['null','','bad url','https://localhost:4177','http://localhost:4173']) {
    assert.equal(await status(origin),403);
  }
  assert.equal(await status('http://localhost:4177'),200);
  assert.equal(await status(),200);
});

test('开发和预览服务均随 HTTP 服务关闭释放 API',()=>{
  for (const configure of [vite.plugins[0].configureServer,vite.plugins[0].configurePreviewServer]) {
    const httpServer=new EventEmitter();
    configure({httpServer,middlewares:{use(){}}});
    assert.equal(httpServer.listenerCount('close'),1);
    httpServer.emit('close');
    assert.equal(httpServer.listenerCount('close'),0);
  }
});

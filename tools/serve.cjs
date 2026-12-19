const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {homedir} = require('node:os');
const {spawn} = require('node:child_process');

const root = path.resolve(__dirname, '../dist');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf'
};

function serveStatic(directory, pathname, req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {Allow:'GET, HEAD'});
    return res.end('Method not allowed');
  }
  const file = path.resolve(directory, pathname === '/' ? 'index.html' : '.' + pathname);
  if (file !== directory && !file.startsWith(directory + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

function createRequestHandler(api, directory=root) {
  return (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pathname.includes('\0')) {
        res.writeHead(400);
        return res.end('Bad request');
      }
      if (pathname.startsWith('/api/')) return api(req, res);
      serveStatic(directory, pathname, req, res);
    } catch {
      res.writeHead(400);
      res.end('Bad request');
    }
  };
}

function openBrowser(url) {
  const fallback = () => console.warn('无法自动打开浏览器，请复制地址访问：' + url);
  const [command, ...args] = process.platform === 'win32'
    ? ['cmd.exe','/d','/c','start','',url]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open',url];
  const opener = spawn(command,args,{windowsHide:true,stdio:'ignore'});
  opener.once('error',fallback);
  opener.once('exit',code=>{if (code) fallback();});
}

async function start() {
  const [major,minor] = process.versions.node.split('.').map(Number);
  if (!(major === 22 && minor >= 13 || major >= 24)) {
    throw Error('需要 Node.js 22.13+（22.x）或 24 及以上版本，当前为 ' + process.version);
  }
  const launch = process.argv.includes('--open');
  const demo = process.argv.includes('--demo');
  const port = Number(process.env.PORT || (demo ? 4178 : 4177));
  if (!Number.isInteger(port) || (port !== 0 && port < 1024) || port > 65535) throw Error('PORT 应为 1024–65535，或 0 自动分配。');
  if (!fs.existsSync(path.join(root,'index.html'))) {
    throw Error('缺少 dist/index.html。请在源码目录依次执行 npm ci 和 npm run build，或使用完整离线包。');
  }
  const {createCaseApi,installDemoData} = await import('../server/api.js');
  // A demonstration never seeds the regular workspace, even if CASE_DATA_DIR is set.
  const dataDir = demo ? path.join(homedir(),'.argument-learning','classroom-demo') : undefined;
  if (demo) {
    const {populate} = await import('../server/demoData.js');
    const created = installDemoData(populate,dataDir,{onlyIfEmpty:true});
    console.log(created ? '课堂演示：已创建 4 件示例案件和 3 份作业。' : '课堂演示：已保留上次的进度。');
    console.log('演示库：' + dataDir);
  }
  const api = createCaseApi({dataDir});
  const server = http.createServer(createRequestHandler(api));
  server.on('close', () => api.close());
  let retry = launch && port !== 0;
  server.on('error', err => {
    if (err.code === 'EADDRINUSE' && retry) {
      retry = false;
      console.warn(`端口 ${port} 被占用，已改用自动分配端口。`);
      server.listen(0,'127.0.0.1');
      return;
    }
    console.error(err.code === 'EADDRINUSE' ? `端口 ${port} 已使用。请关闭之前启动的原型，或设置 PORT 后重试。` : err.message);
    process.exitCode = 1;
  });
  server.once('listening', () => {
    const url = `http://127.0.0.1:${server.address().port}/`;
    console.log(`论证研习原型已启动：${url}\n关闭此窗口可停止服务。`);
    if (launch && process.env.ARG_NO_BROWSER !== '1') openBrowser(url);
  });
  server.listen(port,'127.0.0.1');
}
module.exports = {createRequestHandler};
if (require.main === module) start().catch(err => {
  console.error('案件服务启动失败。', err.message);
  process.exitCode = 1;
});

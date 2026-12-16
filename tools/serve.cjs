const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');

const root = path.resolve(__dirname, '../dist');
const port = Number(process.env.PORT || 4177);
if (!Number.isInteger(port) || (port !== 0 && port < 1024) || port > 65535) throw Error('Invalid port');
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

function serveStatic(pathname, res) {
  const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
  if (file !== root && !file.startsWith(root + path.sep)) {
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
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

async function start() {
  if (!fs.existsSync(path.join(root,'index.html'))) {
    throw Error('缺少 dist/index.html。请在源码目录依次执行 npm ci 和 npm run build，或使用完整离线包。');
  }
  const {createCaseApi} = await import('../server/api.js');
  const api = createCaseApi();
  const server = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
    catch {
      res.writeHead(400);
      res.end('Bad request');
      return;
    }
    if (pathname.startsWith('/api/')) return api(req, res);
    serveStatic(pathname, res);
  });
  server.on('close', () => api.close());
  server.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? `端口 ${port} 已使用。请关闭之前启动的原型，或设置 PORT 后重试。` : err.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/`;
    console.log(`论证研习原型已启动：${url}\n关闭此窗口可停止服务。`);
    if (process.argv.includes('--open') && process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', url], {windowsHide:true,stdio:'ignore'});
    }
  });
}
start().catch(err => {
  console.error('案件服务启动失败。请使用 Node.js 22.13 或更高版本。', err.message);
  process.exitCode = 1;
});

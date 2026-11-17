/**
 * serve.mjs —— 静态文件服务 + SSE 实时推送
 *
 * 提供 web/ 目录的静态资源，并暴露 /api/events (SSE) 让浏览器在
 * 数据更新时自动刷新图表。同时提供 /api/snapshot 供首次加载数据。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w):/, '$1:'));
const projectDir = path.resolve(here, '..');
const webDir = path.join(projectDir, 'web');
const snapshotFile = path.join(projectDir, 'data', 'snapshot.json');
const PORT = Number(process.env.PORT || 8777);

const clients = new Set();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  // SSE 事件流
  if (url.pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  // 快照数据
  if (url.pathname === '/api/snapshot') {
    try {
      const data = fs.readFileSync(snapshotFile, 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(data);
    } catch (e) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('快照不存在，请先运行 npm run extract');
    }
    return;
  }

  // 静态资源
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const filePath = path.join(webDir, rel);
  if (!filePath.startsWith(webDir)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found: ' + rel);
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(buf);
  });
});

server.listen(PORT, () => {
  console.log(`[serve] 仪表盘已启动: http://localhost:${PORT}`);
});

/** 广播数据更新事件（供 watch.mjs 调用） */
export function broadcastUpdate(info) {
  const payload = `data: ${JSON.stringify({ type: 'update', ...info })}\n\n`;
  for (const client of clients) {
    try { client.write(payload); } catch { clients.delete(client); }
  }
  if (clients.size) console.log(`[serve] 已通知 ${clients.size} 个浏览器客户端刷新`);
}

export { server, PORT };

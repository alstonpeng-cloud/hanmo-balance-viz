/**
 * watch.mjs —— 监听游戏源码变动，自动重新提取并推送刷新
 *
 * 监听游戏目录下的 src 下所有 .js 文件（配置与公式都在这些文件里），
 * 一旦检测到变动就重新运行提取逻辑，更新 snapshot.json，
 * 并通过 SSE 通知浏览器自动刷新图表 —— 实现"游戏改数值 → 图表实时变"。
 *
 * 用法：npm run watch  (或 npm start)
 *       PORT=xxxx GAME_DIR=/path/to/game npm run watch
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { server, PORT, broadcastUpdate } from './serve.mjs';

const DEFAULT_GAME = 'D:/Projects/record/trae_project/game_demo';
const gameDir = path.resolve(process.env.GAME_DIR || DEFAULT_GAME);
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w):/, '$1:'));
const projectDir = path.resolve(here, '..');
const extractScript = path.join(projectDir, 'src', 'extract.mjs');

let debounceTimer = null;
let watchers = [];

function runExtract(reason) {
  const t0 = Date.now();
  const res = spawnSync(process.execPath, [extractScript, '--game', gameDir], {
    cwd: projectDir,
    encoding: 'utf8',
  });
  if (res.status === 0) {
    console.log(`[watch] ✓ 已重新提取 (${Date.now() - t0}ms) 触发: ${reason}`);
    broadcastUpdate({ reason, at: new Date().toISOString() });
  } else {
    console.error('[watch] ✗ 提取失败:', res.stderr || res.stdout);
  }
}

// 递归收集 src 下所有 js 文件所在目录用于监听
function watchGameSources() {
  const srcDir = path.join(gameDir, 'src');
  if (!fs.existsSync(srcDir)) {
    console.warn(`[watch] 游戏 src 目录不存在: ${srcDir}，仅提供静态服务`);
    return;
  }
  const dirs = new Set();
  function walk(dir) {
    dirs.add(dir);
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      try {
        if (fs.statSync(p).isDirectory()) walk(p);
      } catch { /* ignore */ }
    }
  }
  walk(srcDir);
  for (const dir of dirs) {
    try {
      const w = fs.watch(dir, { persistent: true }, (event, filename) => {
        if (!filename || !filename.endsWith('.js')) return;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => runExtract(`${event} ${filename}`), 300);
      });
      watchers.push(w);
    } catch { /* 部分目录可能监听失败，忽略 */ }
  }
  console.log(`[watch] 正在监听 ${dirs.size} 个源码目录: ${srcDir}`);
}

process.on('SIGINT', () => {
  console.log('\n[watch] 退出中...');
  watchers.forEach((w) => w.close());
  server.close();
  process.exit(0);
});

watchGameSources();
console.log('[watch] 修改游戏 src 下任意 .js 文件即可触发图表实时更新。');

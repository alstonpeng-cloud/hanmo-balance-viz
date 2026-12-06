/**
 * sync-docs.mjs —— 把 web/ 前端与 data/snapshot.json 同步到 docs/（GitHub Pages 发布目录）。
 * 因为 Pages 只支持仓库根或 /docs，而开发主目录是 web/，此脚本保证两者不漂移。
 * 用法：node src/sync-docs.mjs   （npm run pages）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const web = path.join(root, 'web');
const docs = path.join(root, 'docs');
const snap = path.join(root, 'data', 'snapshot.json');

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const s = path.join(src, name);
    const d = path.join(dst, name);
    const st = fs.statSync(s);
    if (st.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

copyDir(web, docs);
fs.mkdirSync(path.join(docs, 'data'), { recursive: true });
fs.copyFileSync(snap, path.join(docs, 'data', 'snapshot.json'));
console.log(`[sync-docs] web/ + data/snapshot.json → docs/ 完成（${fs.statSync(path.join(docs, 'data', 'snapshot.json')).size} 字节快照）`);

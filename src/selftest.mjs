/** selftest.mjs —— 校验提取产物完整性（npm test） */
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w):/, '$1:'));
const file = path.join(here, '..', 'data', 'snapshot.json');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.error('  ✗ ' + msg); } }

if (!fs.existsSync(file)) { console.error('快照不存在，请先 npm run extract'); process.exit(1); }
const s = JSON.parse(fs.readFileSync(file, 'utf8'));
console.log('校验快照数据结构与关键数值：');
ok(s.meta && s.meta.generatedAt, '含生成时间');
ok(s.difficulty.mainline.length === (s.config.levelTotal || 2600), `主线 ${s.config.levelTotal} 关齐全`);
ok(s.difficulty.trials.length === (s.config.trialsTotal || 200), '演武 200 关齐全');
ok(s.difficulty.gauntlet.length === 60, '斩将 60 关齐全');
ok(s.difficulty.heroBattles.length === (s.config.heroBattleTotal || 150), '英雄战 150 关齐全');
ok(s.difficulty.mainline.every(r => r.power > 0 && r.scale >= 1), '主线战力/倍率有效');
ok(s.difficulty.mainline[2599].power > s.difficulty.mainline[0].power * 10, '战力随关卡增长');
ok(s.economy.income.length === 2600 && s.economy.income.every(r => r.clearCoins > 0), '经济产出数据有效');
ok(s.economy.inflation.length === 2600, '膨胀系数数据齐全');
ok(s.economy.sinks.books.length === 3 && s.economy.sinks.books[0].costs.length === 10, '兵书 3 卷×10 级');
ok(s.economy.sinks.siege.length === 2, '器械 2 台');
ok(Object.keys(s.power.troops).length >= 16, `兵种 ${Object.keys(s.power.troops).length} 种`);
ok(Object.values(s.power.troops).every(t => t.powerByLevel.length === 10), '各兵种 Lv1-10 战力齐全');
ok(s.power.playerCurve.length >= 50 && s.power.playerCurve.every(r => r.ratio > 0), '玩家实力曲线有效');
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);

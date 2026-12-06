/**
 * extract.mjs —— 数据提取层（核心）
 *
 * 直接 import 游戏源码的真实模块，用游戏自己的公式与常量生成数值快照。
 * 这是"实时更新"的关键：不复制任何数值，永远读游戏当前源码，
 * 游戏里改一个常量、调一条公式，重新运行本脚本即可反映到图表。
 *
 * 输出：data/snapshot.json
 * 用法：node src/extract.mjs [--game /path/to/game_demo] [--out /path/to/snapshot.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// ---------- 路径解析 ----------
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const DEFAULT_GAME = 'D:/Projects/record/trae_project/game_demo';
const gameDir = path.resolve(arg('game', process.env.GAME_DIR || DEFAULT_GAME));
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w):/, '$1:'));
const projectDir = path.resolve(here, '..');
const outFile = path.resolve(arg('out', path.join(projectDir, 'data', 'snapshot.json')));

if (!fs.existsSync(path.join(gameDir, 'src', 'data', 'config.js'))) {
  console.error(`[extract] 找不到游戏源码：${gameDir}/src/data/config.js`);
  console.error('请用 --game <游戏目录> 或设置环境变量 GAME_DIR 指定。');
  process.exit(1);
}

// 用 file:// URL 动态 import（兼容 Windows 路径与中文目录）
const imp = (rel) => import(pathToFileURL(path.join(gameDir, rel)).href);

// ---------- 导入游戏真实模块 ----------
const { CONFIG } = await imp('src/data/config.js');
const levels = await imp('src/core/levels.js');
const { troopPower } = await imp('src/core/power.js');
const { statsFor } = await imp('src/core/units.js');
const trials = await imp('src/data/trials.js');
const gauntlet = await imp('src/data/gauntlet.js');
const heroBattles = await imp('src/data/heroBattles.js');
const dailyChallenge = await imp('src/data/dailyChallenge.js');
const weekly = await imp('src/core/weekly.js');
const { idleRatePerHour } = await imp('src/core/idle.js');
const books = await imp('src/core/books.js');
const siege = await imp('src/core/siege.js');

const { levelDef, enemyScaleFor, enemyCountFor, enemyLevelScoreFor, enemyLevelMaxFor,
  specialRatioFor, isHeroBossLevel, difficultyLabel } = levels;
const { TRIALS, trialMainLevel, trialClearCoins } = trials;
const { heroBattlePower } = heroBattles;
const { dailyBattleDef, dailyBattlePower, dailyHpMult, dailyHeroCount } = dailyChallenge;
const { weeklyLevelDef, draftCapPower } = weekly;

const enemyPowerOf = (enemies) => enemies.reduce((s, e) => {
  // 与游戏 power-curve.mjs 同口径：基础战力 × statMult（只放大血攻）
  const base = e.hero ? 0 : troopPower(e.troop, e.level);
  return s + base * (e.statMult || 1);
}, 0);

const snapshot = {
  meta: {
    generatedAt: new Date().toISOString(),
    gameDir,
    gameVersion: readGameVersion(gameDir),
    note: '所有数值由游戏源码真实模块计算，非手工抄录。',
  },
  config: {
    levelTotal: CONFIG.levelGen.total,
    trialsTotal: CONFIG.trials.total,
    gauntletChapters: gauntlet.gauntletChapters().length,
    heroBattleTotal: CONFIG.heroBattles.total,
    dailyChallengeTotal: dailyChallenge.dailyTotal(),
    weeklyTiers: CONFIG.weekly.tiers,
    weeklyStagesPerTier: CONFIG.weekly.stagesPerTier,
    startCoins: CONFIG.economy.startCoins,
  },
  difficulty: { mainline: [], trials: [], gauntlet: [], heroBattles: [], dailyChallenge: [], weekly: [] },
  economy: { income: [], sinks: {}, inflation: [], supplyDemand: {} },
  power: { troops: {}, playerCurve: [] },
};

function readGameVersion(dir) {
  try {
    const p = path.join(dir, 'wechat', 'game.json');
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8')).version || 'unknown';
  } catch { /* ignore */ }
  return 'unknown';
}

// ---------- 1. 关卡难度：主线 2600 关 ----------
console.log('[extract] 主线难度曲线...');
const total = CONFIG.levelGen.total;
for (let n = 1; n <= total; n++) {
  const def = levelDef(n);
  const count = enemyCountFor(n);
  const power = enemyPowerOf(def.enemies);
  // specialRatioFor 返回 {rare,epic,legendary} 各品级占比对象，取合计
  const sp = specialRatioFor(n);
  const specialPct = sp && typeof sp === 'object'
    ? +((sp.rare || 0) + (sp.epic || 0) + (sp.legendary || 0)).toFixed(4) * 100
    : 0;
  snapshot.difficulty.mainline.push({
    level: n,
    count,
    levelScore: +enemyLevelScoreFor(n).toFixed(2),
    levelMax: enemyLevelMaxFor(n),
    scale: enemyScaleFor(n),
    special: +specialPct.toFixed(2),
    power: Math.round(power),
    boss: isHeroBossLevel(n) ? 1 : 0,
    label: difficultyLabel(n),
  });
}

// ---------- 2. 关卡难度：演武 200 关 ----------
console.log('[extract] 演武难度曲线...');
TRIALS.forEach((t) => {
  snapshot.difficulty.trials.push({
    stage: t.stage,
    mainLevel: trialMainLevel(t.stage),
    difficulty: t.difficulty,
    power: Math.round(enemyPowerOf(t.enemies)),
    targetPower: t.targetPower || 0,
    enemyLevelMax: t.enemyLevelMax,
    coins: trialClearCoins(t.stage),
    generated: !!t.generated ? 1 : 0,
  });
});

// ---------- 3. 关卡难度：斩将（12 章 × 5 关） ----------
console.log('[extract] 斩将难度曲线...');
let gs = 1;
for (const ch of gauntlet.gauntletChapters()) {
  for (let st = 1; st <= CONFIG.gauntlet.stagesPerChapter; st++) {
    const def = gauntlet.gauntletStageDef(ch.id, st);
    if (!def) continue;
    snapshot.difficulty.gauntlet.push({
      stage: gs,
      globalStage: gs,
      chapter: ch.id,
      chapterName: ch.name || ch.id,
      stageInChapter: st,
      difficulty: +def.difficulty.toFixed(3),
      power: gauntlet.gauntletStagePower(ch.id, st),
      targetPower: def.targetPower,
    });
    gs++;
  }
}

// ---------- 4. 关卡难度：英雄战 150 关 ----------
console.log('[extract] 英雄战难度曲线...');
for (let st = 1; st <= CONFIG.heroBattles.total; st++) {
  snapshot.difficulty.heroBattles.push({
    stage: st,
    power: heroBattlePower(st),
    mainLevel: Math.round(200 + (st - 1) * (2400 / 149)),
  });
}

// ---------- 4b. 关卡难度：每日挑战 30 关（1.2.5 新增） ----------
// dailyBattleDef / dailyBattlePower 是纯函数，直接读游戏公式。
console.log('[extract] 每日挑战难度曲线...');
for (let st = 1; st <= dailyChallenge.dailyTotal(); st++) {
  const def = dailyBattleDef(st);
  snapshot.difficulty.dailyChallenge.push({
    stage: st,
    anchor: def.anchor,          // 对标主线关数（300→2000）
    mainLevel: def.anchor,
    power: Math.round(dailyBattlePower(st)),
    hpMult: def.hpMult,          // 英雄血量倍率 3→12
    bossCount: def.bossCount,    // 英雄数 1→2→3
    heroCount: dailyHeroCount(st),
    enemyLevel: def.enemyLevel,
    enemyLevelMax: def.enemyLevelMax,
    coins: CONFIG.economy.clearCoins(def.anchor),
  });
}

// ---------- 4c. 关卡难度：周常 5 档 × 10 关（1.2.5 新增） ----------
// weeklyLevelDef 需要 state 算 draftCapPower（可选兵池）。按「全兵种解锁」构造，
// 与游戏 draftCapPower 里「理论上限」口径一致，反映满练度玩家的标尺。
console.log('[extract] 周常难度曲线...');
const fullUnlockState = {
  troopUnlocks: CONFIG.troops.map((t) => t.id),
  maxCleared: CONFIG.levelGen.total,
};
const draftCap = draftCapPower(fullUnlockState);
for (let t = 1; t <= CONFIG.weekly.tiers; t++) {
  for (let st = 1; st <= CONFIG.weekly.stagesPerTier; st++) {
    const def = weeklyLevelDef(fullUnlockState, t, st);
    const enemyPower = def.enemies.reduce((s, e) => s + troopPower(e.troop, e.level) * (e.statMult || 1), 0);
    snapshot.difficulty.weekly.push({
      stage: (t - 1) * CONFIG.weekly.stagesPerTier + st,
      tier: t,
      stageInTier: st,
      mainLevel: CONFIG.weekly.tierAnchors[t - 1],
      targetPower: def.targetPower,
      draftCap,
      difficulty: +def.difficulty.toFixed(3),
      power: Math.round(enemyPower),
    });
  }
}

// ---------- 5. 经济：产出与消耗 ----------
console.log('[extract] 经济曲线...');
let cumIncome = 0;
for (let n = 1; n <= total; n++) {
  const clear = CONFIG.economy.clearCoins(n);
  const idle = idleRatePerHour(n);       // 每小时
  cumIncome += clear + idle;             // 近似：每关 1 小时挂机
  snapshot.economy.income.push({
    level: n,
    clearCoins: clear,
    idlePerHour: idle,
    cumIncome,
  });
}

// 消耗侧：兵书、器械、商城的几何成本曲线（真实公式）
snapshot.economy.sinks = {
  books: CONFIG.books.tracks.map((t) => ({
    id: t.id,
    name: t.name,
    costs: Array.from({ length: CONFIG.books.maxLevel }, (_, lv) => books.bookUpgradeCost(t.id, lv)),
    maxTotal: books.bookMaxTotal(t.id),
  })),
  siege: siege.engineList().map((e) => ({
    id: e.id,
    name: e.name,
    costs: Array.from({ length: 10 }, (_, i) => siege.engineUpgradeCost(e.id, i + 1)),
    maxTotal: Array.from({ length: 10 }, (_, i) => siege.engineUpgradeCost(e.id, i + 1)).reduce((a, b) => a + b, 0),
  })),
  shop: {
    basePrice: CONFIG.shop.basePrice,
    levels: CONFIG.shop.levels,
    factorDesc: '2^(lv-1)',
  },
  chests: CONFIG.shop.chests,
};

// 玩家花费曲线：把兵书 / 器械的逐级成本累加成"升到 Lv N 的累计花费"，
// 口径完全来自上面真实 cost 数组，前端用它画累计花费随等级的增长曲线。
snapshot.economy.spendCurve = {
  books: (() => {
    const tracks = snapshot.economy.sinks.books;
    const maxLv = Math.max(...tracks.map(t => t.costs.length));
    return Array.from({ length: maxLv }, (_, i) => ({
      level: i + 1,
      perTrack: Object.fromEntries(tracks.map(t => [t.id, t.costs.slice(0, i + 1).reduce((a, b) => a + b, 0)])),
      total: tracks.reduce((s, t) => s + t.costs.slice(0, i + 1).reduce((a, b) => a + b, 0), 0),
    }));
  })(),
  siege: (() => {
    const tracks = snapshot.economy.sinks.siege;
    const maxLv = Math.max(...tracks.map(t => t.costs.length));
    return Array.from({ length: maxLv }, (_, i) => ({
      level: i + 1,
      perTrack: Object.fromEntries(tracks.map(t => [t.id, t.costs.slice(0, i + 1).reduce((a, b) => a + b, 0)])),
      total: tracks.reduce((s, t) => s + t.costs.slice(0, i + 1).reduce((a, b) => a + b, 0), 0),
    }));
  })(),
};

// 经济膨胀系数：几何增长成本 vs 线性增长收入的"相对膨胀倍数"
// 定义：inflation(n) = 满级兵书总价 相对 到第 n 关累计产出 的比值（越大越"膨胀"）
const bookTotal = snapshot.economy.sinks.books.reduce((s, b) => s + b.maxTotal, 0);
const siegeTotal = snapshot.economy.sinks.siege.reduce((s, e) => s + e.maxTotal, 0);
const totalSink = bookTotal + siegeTotal;
for (let n = 1; n <= total; n++) {
  const inc = snapshot.economy.income[n - 1];
  snapshot.economy.inflation.push({
    level: n,
    // 累计产出相对"全部汇"的覆盖率 (<1 = 还没攒够, >1 = 攒够了)
    coverage: +(inc.cumIncome / totalSink).toFixed(4),
    // 满级兵书 / 当前单关收入 = 需要多少关首通才买得起
    bookAffordLevels: +(bookTotal / Math.max(1, CONFIG.economy.clearCoins(n))).toFixed(1),
    // 单次兵书最高级成本 / 单关收入
    lastBookCost: books.bookUpgradeCost(CONFIG.books.tracks[0].id, CONFIG.books.maxLevel - 1),
  });
}

// ---------- 5b. 供给 vs 消耗（日流量口径，通胀判定核心） ----------
// 这一类曲线回答「每天进多少铜钱、每天能花掉多少」，两线相交之后钱不再产生决策。
// 口径（全部来自游戏 config 真实公式，只有「活跃小时数」是行为假设，见 assumption）：
//   日供给(maxCleared=n) = 挂机小时 × idleRatePerHour(n)
//                          + 每日挑战重复 3 胜 × 500（≥30 关）
//                          + 斩将每日通关 3000（≥200 关）
//   持续汇硬顶(n)        = 每日商店 4×3000+2×12000 = 36000（≥100 关）
// 兵书 / 器械是一次性有限汇，不计入「持续汇」基线（单独在 sinks 柱状图展示）。
// 一次性首通（clearCoins）不是每日流量，也不计入此处的日供给。
console.log('[extract] 供给 vs 消耗（日流量）...');
const dailyShopHardCap = CONFIG.dailyShop.rareSlots * CONFIG.dailyShop.rarePrice
  + CONFIG.dailyShop.epicSlots * CONFIG.dailyShop.epicPrice;
const dailyRepeatCoins = (n) => {
  let s = 0;
  if (n >= CONFIG.dailyChallenge.unlockLevel) {
    s += CONFIG.dailyChallenge.dailyWinLimit * CONFIG.dailyChallenge.dailyWinCoins;
  }
  if (n >= CONFIG.gauntlet.unlockLevel) s += CONFIG.gauntlet.dailyCoins;
  return s;
};
const profiles = [
  { id: 'light', name: '轻度 · 挂机8h/天', hours: 8 },
  { id: 'mid', name: '中度 · 挂机16h/天', hours: 16 },
  { id: 'heavy', name: '重度 · 挂机24h/天（满额）', hours: 24 },
];
snapshot.economy.supplyDemand = {
  assumption: '活跃小时数是行为假设[PLACEHOLDER]，非游戏常量；其余数值由游戏 config 真实公式提取。未计广告铜钱（死代码）与演武重复刷（无上限，另见说明）。',
  dailyShopHardCap,
  profiles: profiles.map((p) => {
    const points = [];
    let crossLevel = null;
    // 采样：1-100 每 10 关，之后每 50 关，保证解锁节点(30/100/200)附近入列
    const sample = new Set();
    for (let n = 10; n <= 100; n += 10) sample.add(n);
    for (let n = 150; n < total; n += 50) sample.add(n);
    [1, 30, 100, 200, total].forEach((n) => sample.add(n));
    for (const n of [...sample].sort((a, b) => a - b)) {
      const idle = p.hours * idleRatePerHour(n);
      const repeat = dailyRepeatCoins(n);
      const supply = Math.round(idle + repeat);
      const sink = n >= CONFIG.dailyShop.unlockLevel ? dailyShopHardCap : 0;
      if (crossLevel === null && sink > 0 && supply > sink) crossLevel = n;
      points.push({
        level: n,
        idle: Math.round(idle),
        repeat,
        supply,
        sink,
        ratio: sink > 0 ? +(supply / sink).toFixed(2) : null,
      });
    }
    return { id: p.id, name: p.name, hours: p.hours, crossLevel, points };
  }),
};
console.log(`[extract] 供给超汇交叉点：${snapshot.economy.supplyDemand.profiles.map(p => `${p.name}=${p.crossLevel || '不交叉'}关`).join(' / ')}`);

// ---------- 6. 玩家实力曲线 ----------
console.log('[extract] 玩家实力曲线...');
// 6a. 各兵种 Lv1-10 战力（真实 troopPower 公式）
for (const t of CONFIG.troops) {
  snapshot.power.troops[t.id] = {
    name: t.name,
    role: t.role || '',
    rarity: t.rarity || '',
    powerByLevel: Array.from({ length: 10 }, (_, i) => troopPower(t.id, i + 1)),
    // 数值曲线对比用：Lv1~10 的单兵血量 / 攻击 / 防御，直接读游戏 statsFor 公式
    statsByLevel: Array.from({ length: 10 }, (_, i) => {
      const s = statsFor(t.id, i + 1);
      return { level: i + 1, hp: s.hp, atk: s.atk, def: s.def };
    }),
  };
}

// 6b. 玩家实力成长模型（基于游戏成长节点 + 宝箱等级加成，口径与游戏一致）
// 模型说明：玩家主战兵种按解锁节点逐步替换，单位等级随通关关卡提升，
// 并有 400/800 关的宝箱等级加成。取 25 上阵单位，得到总战力。
const mainTroops = ['qingzhu', 'youzhou', 'xiandeng', 'tengjia', 'wudang', 'yuanyong', 'baima', 'huhao', 'daji'];
const unlock = CONFIG.troopUnlocks.levels;
const bonusNodes = CONFIG.chests.levelBonusByClear || [];
function chestBonus(n) {
  let b = 0;
  for (const node of bonusNodes) if (n >= node.minLevel) b = Math.max(b, node.bonus);
  return b;
}
function bestTroopAt(n) {
  let best = 'qingzhu';
  for (const id of mainTroops) if (n >= (unlock[id] ?? Infinity)) best = id;
  return best;
}
// 单位等级：随关卡推进缓升，1 关 Lv1，2600 关约 Lv10（含宝箱加成）
function unitLevelAt(n) {
  const base = 1 + Math.min(9, Math.floor(n / 300)); // 每 300 关 +1 级
  return Math.min(10, base + chestBonus(n));
}
const SQUADS = 25;
// 采样关卡：1-100 每 10 关，之后每 50 关，保证首尾与关键节点入列
const sampleLevels = new Set();
for (let n = 10; n <= 100; n += 10) sampleLevels.add(n);
for (let n = 150; n < total; n += 50) sampleLevels.add(n);
sampleLevels.add(1);
sampleLevels.add(total);
for (const n of [...sampleLevels].sort((a, b) => a - b)) {
  const troop = bestTroopAt(n);
  const lv = unitLevelAt(n);
  const unit = troopPower(troop, lv);
  const playerPower = unit * SQUADS;
  const enemyPower = snapshot.difficulty.mainline[n - 1]?.power || 0;
  snapshot.power.playerCurve.push({
    level: n,
    troop,
    unitLevel: lv,
    unitPower: unit,
    playerPower,
    enemyPower,
    // 战力比：>1 玩家优势，<1 玩家劣势
    ratio: +(playerPower / Math.max(1, enemyPower)).toFixed(3),
  });
}

// ---------- 写出 ----------
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(snapshot));
const size = (fs.statSync(outFile).size / 1024).toFixed(1);
console.log(`[extract] 完成 → ${outFile} (${size} KB)`);
console.log(`[extract] 主线 ${snapshot.difficulty.mainline.length} / 演武 ${snapshot.difficulty.trials.length} / 斩将 ${snapshot.difficulty.gauntlet.length} / 英雄战 ${snapshot.difficulty.heroBattles.length} / 每日挑战 ${snapshot.difficulty.dailyChallenge.length} / 周常 ${snapshot.difficulty.weekly.length}`);
console.log(`[extract] 兵种 ${Object.keys(snapshot.power.troops).length} 种 / 玩家曲线 ${snapshot.power.playerCurve.length} 点`);

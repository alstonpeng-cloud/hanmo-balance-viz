# 汉末行伍征战记 · 数值平衡可视化台

给《汉末行伍征战记》做的一个**数值策划数据中控平台**：把关卡难度、经济膨胀、玩家花费、四兵种数值对比做成交互式图表，并且**监听游戏源码，改数值后图表自动实时刷新**。

**[在线演示](https://alstonpeng-cloud.github.io/hanmo-balance-viz/)**（静态快照，零依赖）｜ 本地 `npm start` 可开启实时监听。

> 核心理念：**不抄任何数值**。所有曲线都通过 `import` 游戏自己的 `config.js` / `levels.js` / `power.js` / `units.js` 等真实模块、用游戏自己的公式算出来。游戏源码是唯一数据源，改一处常量，重跑即生效。

## 六大可视化

| 标签页 | 内容 | 关键图表 |
|---|---|---|
| **① 关卡难度生长曲线** | 6 大模式全关卡 | 主线 2600 关战力/难度倍率/小队数三轴曲线、特殊兵占比、BOSS 关标记；**演武 240**、斩将 60、英雄战 150、每日挑战 30、周常 5 档×10；六模式对比 |
| **② 经济膨胀曲线** | 产出 vs 汇 | **供给 vs 消耗日流量图（红供给/绿汇硬顶/橙挂机 + 交叉点标记，轻/中/重三档活跃度）**、首通/挂机/累计产出曲线、兵书器械满级消耗条形图、产出对"全部汇"覆盖率 + 兵书负担关卡数 |
| **③ 玩家花费曲线** | 升级花的钱 | 兵书（武略/兵势/军纪）/ 器械（投石车/中军鼓吹/霹雳车）升到 Lv N 的**累计花费折线** + 逐级一次性花费柱图，可切对数轴；成本全部来自游戏真实几何配置 |
| **④ 四兵种数值曲线对比** | 盾/弓/枪/骑 | 四大基础兵种 Lv1→Lv10 的**战力 / 血量 / 攻击 / 防御**四条成长曲线横比 + 四维定位雷达（Lv1 虚线 vs Lv10 实线）；数值直接读游戏 `statsFor` / `troopPower` 公式 |
| **玩家实力曲线** | 攻防对照 | 玩家战力 vs 敌方战力双线 + 战力比、优势比曲线（1.0 平衡点标记） |
| **全兵种战力表** | 18 兵种 × Lv1-10 | 各兵种战力成长折线（游戏 `troopPower` 公式）；含 1.5.x 新增战象、火锯 |

### 供给 vs 消耗：怎么读这张图

红线（日供给）在某关向上穿过绿色虚线（持续汇硬顶 36000/天）后，铜钱就**不再产生任何玩家决策**——这是通胀的判定点。图表用 `markPoint` 标出该交叉关。默认三条线：

- **日供给** = 挂机小时 × `idleRatePerHour(n)` + 每日挑战重复 3 胜 ×500（≥30 关）+ 斩将每日通关 3000（≥200 关）
- **持续汇硬顶** = 每日商店 `4×3000 + 2×12000 = 36000`（≥100 关），唯一有日上限的重复汇
- **其中挂机** = 供给的主要构成，随通关关数线性放大（每关 +10/小时）

**口径边界**：兵书、器械是一次性有限汇（单列在"满级总消耗"条形图），不计入持续汇基线；主线首通铜钱是一次性流量、广告铜钱是死代码，也不计入日供给。当前实测交叉点：轻度挂机8h **400 关** / 中度16h **200 关** / 重度24h **150 关**。**(活跃小时数是行为假设 [PLACEHOLDER]，非游戏常量；其余数值全部由游戏 config 真实公式提取。)**

## 实时更新（核心特性）

```
修改游戏 src 下任意 .js  →  watch.mjs 监听到  →  自动重新提取 snapshot.json
                                              →  SSE 推送到浏览器  →  图表自动刷新
```

启动监听模式后，你在游戏项目里调 `config.js` 的某个常数（比如难度倍率、兵书价格），保存，浏览器里的图表会在 ~2 秒内自动重绘，无需手动刷新。

## 快速开始

### 方式一：双击启动（Windows，最简单）

双击项目根目录下的 **`启动可视化工具.bat`**。它会自动：检查 Node.js → 首次自动装依赖 → 启动监听服务 → 打开浏览器 http://localhost:8777。

> 使用时保持那个黑色命令行窗口开着；关掉窗口即停止工具。改游戏源码后图表在 ~2 秒内自动刷新。

### 方式二：命令行

```bash
cd hanmo-balance-viz
npm install                 # 首次：安装 echarts
npm start                   # = npm run watch，启动服务 + 监听 + 浏览器 http://localhost:8777
```

打开 http://localhost:8777 即可。默认监听游戏目录 `D:/Projects/record/trae_project/game_demo`。

### 指定游戏目录

游戏不在默认路径时：

```bash
GAME_DIR=/path/to/game_demo npm start
# 或
node src/watch.mjs --game /path/to/game_demo      # watch 也支持 --game
```

### 其他命令

```bash
npm run extract   # 只重新提取数据（不启动服务），更新 data/snapshot.json
npm run pages     # 把 web/ + 快照同步到 docs/（发布 GitHub Pages 前执行）
npm run serve     # 只启动静态服务，不开监听
npm test          # 校验快照数据完整性（24 项，含花费曲线与四兵种数值）
```

### 在线 / 离线 / 静态查看

- **在线**：https://alstonpeng-cloud.github.io/hanmo-balance-viz/ —— GitHub Pages 从 `/docs` 发布；`docs/` 是 `web/` + `data/snapshot.json` 的发布副本，由 `npm run pages` 一键同步，避免文档漂移。页面先试本地 API、失败自动回退读快照，零联网依赖即可看最新数据。
- **本地静态**：`data/snapshot.json` 已随项目提交，用浏览器打开 `web/index.html` 查看最近一次提取的数据（无实时刷新）。
- **带实时刷新**：`npm start` 后访问 `http://localhost:8777`。
- 任意标签页可直接分享：`?tab=difficulty|economy|spend|troop-curves|power|troops`，如 `http://localhost:8777/?tab=spend`。

## 工作原理

```
hanmo-balance-viz/
├── src/
│   ├── extract.mjs   # 数据提取：import 游戏真实模块 → 生成 data/snapshot.json
│   ├── serve.mjs     # 静态服务 + SSE 推送 (/api/events)
│   ├── watch.mjs     # 监听游戏 src/*.js 变动 → 重新提取 → 广播刷新
│   ├── selftest.mjs  # 数据完整性校验
│   └── sync-docs.mjs # web/ + 快照 → docs/ 发布副本
├── web/              # 开发主目录
│   ├── index.html    # 仪表盘结构
│   ├── app.js        # ECharts 渲染 + SSE 接收
│   ├── style.css     # 深色主题
│   └── vendor/echarts.min.js  # 本地打包，无需联网
├── data/snapshot.json          # 数据快照（随项目提交）
└── docs/                       # GitHub Pages 发布副本（npm run pages 同步）
```

**提取层读的游戏模块**（全部为纯逻辑，可在 Node 下直接运行）：

- `src/data/config.js` —— 所有数值常量（关卡生成、经济、兵书、器械、商城…）
- `src/core/levels.js` —— 关卡难度公式（`levelDef` / `enemyScaleFor` / `enemyCountFor` / `specialRatioFor`…）
- `src/core/power.js` —— 战力公式 `troopPower`
- `src/core/units.js` —— 单兵属性 `statsFor`（血量/攻击/防御，四兵种数值曲线用）
- `src/data/trials.js` / `gauntlet.js` / `heroBattles.js` —— 演武 / 斩将 / 英雄战关卡数据
- `src/data/dailyChallenge.js` / `src/core/weekly.js` —— **每日挑战 / 周常（1.2.5 新增）**难度公式
- `src/core/idle.js` / `books.js` / `siege.js` —— 挂机收益 / 兵书 / 器械成本

## 数值口径说明（重要）

为便于审计，说明各曲线的计算口径：

- **敌方战力**：`Σ troopPower(兵种,等级) × statMult`，与游戏 `tools/power-curve.mjs` 同口径。
- **难度倍率**：游戏 `enemyScaleFor(n)` 原始返回值（分段 ramp × 卡点，封顶 2.30）。
- **首通铜钱**：`CONFIG.economy.clearCoins(n)`；**挂机**：`idleRatePerHour(n)`（按每关 1 小时估算累计）。
- **经济膨胀系数**：定义为「累计产出 ÷ 满级兵书+器械总消耗（全部汇）」。覆盖率 <1 表示还没攒够、>1 表示攒够了；另附「满级兵书需要多少关首通才买得起」作为辅助观察。
- **玩家花费曲线**：`累计花费(Lv N) = Σ 逐级成本(1..N)`，逐级成本来自 `books.bookUpgradeCost` / `siege.engineUpgradeCost` 真实配置；兵书 3 卷、器械 3 台，均为几何增长。
- **四兵种数值曲线**：血/攻/防取 `statsFor(兵种, level)` 单兵属性，战力取 `troopPower(兵种, level)` 小队折算值；雷达为各指标对当期四兵种最大值的归一化（0–100），只用于横向定位。
- **玩家实力曲线**：基于游戏 `troopPower` 真实公式 + 成长节点模型的**估算**：取 25 个上阵单位，主战兵种按 `troopUnlocks.levels` 解锁节点替换，单位等级随关卡推进提升（每 300 关 +1 级），并计入 400/800 关宝箱等级加成。这是**趋势参考**，精确数值请以游戏 `tools/sim.mjs` 实跑为准。

> 所有口径都写死在 `extract.mjs` 里、与游戏公式保持同构。若游戏调整了公式，重新提取即自动对齐（无需改本工具）。

## 校验结果

- 数据自检 24 项全通过（`npm test`）：六模式齐全性、每日/周常有效、供给消耗硬顶与交叉点单调性、玩家花费曲线（兵书/器械 Lv1-10 累计）、四兵种血攻防曲线齐全
- 六大标签页经无头浏览器逐项渲染验证，中文正常、图表非空、无报错；新增的玩家花费曲线、四兵种战力对比与四维雷达均正常出图
- 实时监听已验证：修改游戏源码可触发自动重新提取并推送浏览器刷新；GitHub Pages 静态回退已验证

## License

闭源项目，保留所有权利。

# 汉末行伍征战记 · 数值平衡可视化台

给《汉末行伍征战记》做的一个**数值策划可视化工具**：把游戏里的关卡难度、经济膨胀、玩家实力曲线做成交互式图表，并且**监听游戏源码，改数值后图表自动实时刷新**。

> 核心理念：**不抄任何数值**。所有曲线都通过 `import` 游戏自己的 `config.js` / `levels.js` / `power.js` 等真实模块、用游戏自己的公式算出来。游戏源码是唯一数据源，改一处常量，重跑即生效。

## 三大可视化 + 一个附表

| 标签页 | 内容 | 关键图表 |
|---|---|---|
| **关卡难度曲线** | 4 大模式全关卡 | 主线 2600 关战力/难度倍率/小队数三轴曲线、特殊兵占比、BOSS 关标记；演武 200、斩将 60、英雄战 150；四模式对比 |
| **经济膨胀系数** | 产出 vs 汇 | 首通/挂机/累计产出曲线、兵书器械满级消耗条形图、产出对"全部汇"覆盖率 + 兵书负担关卡数 |
| **玩家实力曲线** | 攻防对照 | 玩家战力 vs 敌方战力双线 + 战力比、优势比曲线（1.0 平衡点标记） |
| **兵种战力表** | 16 兵种 × Lv1-10 | 各兵种战力成长折线（游戏 `troopPower` 公式） |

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
npm run serve     # 只启动静态服务，不开监听
npm test          # 校验快照数据完整性（14 项）
```

### 离线 / 静态查看

`data/snapshot.json` 已随项目提交。直接用浏览器打开 `web/index.html` 即可查看**最近一次提取**的数据（离线模式无实时刷新；实时刷新需通过 `npm start` 的 HTTP 服务）。也可访问 `http://localhost:8777/?tab=economy` 直接打开指定标签页。

## 工作原理

```
hanmo-balance-viz/
├── src/
│   ├── extract.mjs   # 数据提取：import 游戏真实模块 → 生成 data/snapshot.json
│   ├── serve.mjs     # 静态服务 + SSE 推送 (/api/events)
│   ├── watch.mjs     # 监听游戏 src/*.js 变动 → 重新提取 → 广播刷新
│   └── selftest.mjs  # 数据完整性校验
├── web/
│   ├── index.html    # 仪表盘结构
│   ├── app.js        # ECharts 渲染 + SSE 接收
│   ├── style.css     # 深色主题
│   └── vendor/echarts.min.js  # 本地打包，无需联网
└── data/snapshot.json          # 数据快照（随项目提交）
```

**提取层读的游戏模块**（全部为纯逻辑，可在 Node 下直接运行）：

- `src/data/config.js` —— 所有数值常量（关卡生成、经济、兵书、器械、商城…）
- `src/core/levels.js` —— 关卡难度公式（`levelDef` / `enemyScaleFor` / `enemyCountFor` / `specialRatioFor`…）
- `src/core/power.js` —— 战力公式 `troopPower`
- `src/data/trials.js` / `gauntlet.js` / `heroBattles.js` —— 演武 / 斩将 / 英雄战关卡数据
- `src/core/idle.js` / `books.js` / `siege.js` —— 挂机收益 / 兵书 / 器械成本

## 数值口径说明（重要）

为便于审计，说明各曲线的计算口径：

- **敌方战力**：`Σ troopPower(兵种,等级) × statMult`，与游戏 `tools/power-curve.mjs` 同口径。
- **难度倍率**：游戏 `enemyScaleFor(n)` 原始返回值（分段 ramp × 卡点，封顶 2.30）。
- **首通铜钱**：`CONFIG.economy.clearCoins(n)`；**挂机**：`idleRatePerHour(n)`（按每关 1 小时估算累计）。
- **经济膨胀系数**：定义为「累计产出 ÷ 满级兵书+器械总消耗（全部汇）」。覆盖率 <1 表示还没攒够、>1 表示攒够了；另附「满级兵书需要多少关首通才买得起」作为辅助观察。
- **玩家实力曲线**：基于游戏 `troopPower` 真实公式 + 成长节点模型的**估算**：取 25 个上阵单位，主战兵种按 `troopUnlocks.levels` 解锁节点替换，单位等级随关卡推进提升（每 300 关 +1 级），并计入 400/800 关宝箱等级加成。这是**趋势参考**，精确数值请以游戏 `tools/sim.mjs` 实跑为准。

> 所有口径都写死在 `extract.mjs` 里、与游戏公式保持同构。若游戏调整了公式，重新提取即自动对齐（无需改本工具）。

## 校验结果

- 数据自检 14 项全通过（`npm test`）
- 四大标签页 + 四模式图表经无头浏览器渲染验证，中文正常、数据正常
- 实时监听已验证：修改游戏源码可触发自动重新提取并推送浏览器刷新

## License

闭源项目，保留所有权利。

/* app.js —— 仪表盘逻辑：加载快照 → 渲染各类图表 → 监听实时更新 */
const C = {
  bg: '#161b22', text: '#e6edf3', muted: '#8b949e', grid: '#30363d',
  accent: '#58a6ff', green: '#3fb950', red: '#f85149', yellow: '#d29922',
  purple: '#bc8cff', cyan: '#39c5cf', orange: '#f0883e',
};
const charts = {};
let SNAP = null;

const el = (id) => document.getElementById(id);
const fmt = (n) => n == null ? '-' : Number(n).toLocaleString('zh-CN');

function theme() {
  return {
    backgroundColor: 'transparent',
    textStyle: { color: C.text, fontFamily: 'Segoe UI, Microsoft YaHei, sans-serif' },
    tooltip: {
      backgroundColor: '#1c2230', borderColor: C.grid, textStyle: { color: C.text },
      extraCssText: 'box-shadow:0 4px 20px rgba(0,0,0,.4);border-radius:6px;',
    },
    legend: { textStyle: { color: C.muted }, inactiveColor: '#444' },
    grid: { left: 62, right: 30, top: 48, bottom: 56 },
  };
}
function axis(extra = {}) {
  return Object.assign({
    axisLine: { lineStyle: { color: C.grid } },
    axisLabel: { color: C.muted },
    splitLine: { lineStyle: { color: C.grid, type: 'dashed', opacity: .5 } },
    nameTextStyle: { color: C.muted },
  }, extra);
}
function initChart(id) {
  if (charts[id]) charts[id].dispose();
  charts[id] = echarts.init(el(id), null, { renderer: 'canvas' });
  return charts[id];
}

// ---------- KPI ----------
function renderKpis() {
  const d = SNAP;
  const ml = d.difficulty.mainline;
  const last = ml[ml.length - 1];
  const totalSink = d.economy.sinks.books.reduce((s, b) => s + b.maxTotal, 0)
    + d.economy.sinks.siege.reduce((s, e) => s + e.maxTotal, 0);
  const items = [
    ['主线关卡', fmt(d.config.levelTotal) + ' 关', 'blue'],
    ['终局敌方战力', fmt(last.power), 'red'],
    ['终局难度倍率', '×' + last.scale.toFixed(2), 'yellow'],
    ['全汇消耗', (totalSink / 1e4).toFixed(0) + ' 万', 'purple'],
    ['兵种数', Object.keys(d.power.troops).length + ' 种', 'green'],
    ['数据生成', new Date(d.meta.generatedAt).toLocaleTimeString('zh-CN'), 'blue'],
  ];
  el('kpis').innerHTML = items.map(([k, v, c]) =>
    `<div class="kpi"><div class="k-label">${k}</div><div class="k-value ${c}">${v}</div></div>`).join('');
  el('meta').textContent = `游戏版本 ${d.meta.gameVersion} · 源码目录 ${d.meta.gameDir} · 数值由游戏真实公式提取`;
}

// ---------- 难度 ----------
function renderDifficulty() {
  const mode = el('mode-select').value;
  const logY = el('diff-log').checked;
  const c = initChart('chart-difficulty');
  const detail = initChart('chart-diff-detail');
  const D = SNAP.difficulty;

  if (mode === 'compare') {
    const modes = [
      { key: 'mainline', name: '主线征战', color: C.accent, xf: 'level' },
      { key: 'trials', name: '演武', color: C.green, xf: 'mainLevel' },
      { key: 'gauntlet', name: '斩将', color: C.orange, xf: 'power' },
      { key: 'heroBattles', name: '英雄战', color: C.purple, xf: 'mainLevel' },
      { key: 'dailyChallenge', name: '每日挑战', color: C.red, xf: 'mainLevel' },
      { key: 'weekly', name: '周常挑战', color: C.cyan, xf: 'mainLevel' },
    ];
    // 统一映射到"对标主线关数"做横轴对比
    const mlPower = new Map(D.mainline.map(r => [r.level, r.power]));
    const series = modes.map(m => {
      const pts = D[m.key]
        .filter(r => m.key === 'gauntlet' ? true : (r[m.xf] != null))
        .map(r => {
          let x, y;
          if (m.key === 'gauntlet') { x = 200 + (r.stage - 1) * 40; y = r.power; }
          else { x = r[m.xf]; y = r.power || mlPower.get(x) || 0; }
          return [Math.round(x), y];
        }).sort((a,b)=>a[0]-b[0]);
      return { name: m.name, type: 'line', data: pts, showSymbol: false,
        lineStyle: { width: 2, color: m.color }, itemStyle: { color: m.color },
        smooth: .2 };
    });
    c.setOption(Object.assign(theme(), {
      title: { text: '六模式敌方战力对比（横轴：对标主线关数）', left: 'center', textStyle: { color: C.text, fontSize: 14 } },
      tooltip: Object.assign({}, theme().tooltip, { trigger: 'axis' }),
      legend: { data: modes.map(m=>m.name), top: 52, textStyle: { color: C.muted } },
      grid: { left: 70, right: 40, top: 90, bottom: 60 },
      xAxis: axis({ type: 'value', name: '对标主线关数', nameLocation:'middle', nameGap:30, min: 0 }),
      yAxis: axis({ type: logY ? 'log' : 'value', name: '敌方战力' }),
      series,
    }), true);
    detail.clear();
    detail.setOption(Object.assign(theme(), {
      title: { text: '说明', left: 'center', textStyle:{color:C.text,fontSize:13} },
      graphic: [{ type:'text', left:'center', top:'center', style:{
        text:'演武/英雄战/每日挑战按各自的对标主线关数映射；周常按档位锚点；斩将按章节序推算锚点。\n六条曲线展示各模式随进度的敌方强度坡度差异。\n每日挑战最难对标主线 2000 关；周常是固定积分选兵，横轴为档位锚点（350~1700）。',
        fill:C.muted, fontSize:13, lineHeight:22, textAlign:'center' } }],
    }), true);
    return;
  }

  const rows = D[mode];
  const xOf = (r) => r.level ?? r.stage;
  if (mode === 'mainline') {
    const series = [
      { name:'敌方战力', type:'line', yAxisIndex:0, data:rows.map(r=>[r.level,r.power]),
        showSymbol:false, lineStyle:{width:2,color:C.accent}, itemStyle:{color:C.accent},
        areaStyle:{color:'rgba(88,166,255,.12)'}, smooth:.15 },
      { name:'难度倍率', type:'line', yAxisIndex:1, data:rows.map(r=>[r.level,r.scale]),
        showSymbol:false, lineStyle:{width:1.5,color:C.yellow}, itemStyle:{color:C.yellow} },
      { name:'小队数', type:'line', yAxisIndex:2, data:rows.map(r=>[r.level,r.count]),
        showSymbol:false, lineStyle:{width:1,color:C.cyan,opacity:.7}, itemStyle:{color:C.cyan} },
    ];
    c.setOption(Object.assign(theme(), {
      title:{text:'主线征战 · 难度曲线（2600 关）',left:'center',textStyle:{color:C.text,fontSize:14}},
      tooltip:Object.assign({},theme().tooltip,{trigger:'axis'}),
      legend:{data:series.map(s=>s.name),top:52,textStyle:{color:C.muted}},
      grid:{left:62,right:60,top:90,bottom:56},
      xAxis:axis({type:'value',name:'关卡',min:1,max:2600}),
      yAxis:[ axis({type:logY?'log':'value',name:'敌方战力'}),
              axis({type:'value',name:'难度倍率',position:'right',splitLine:{show:false},min:1}),
              axis({type:'value',name:'小队数',position:'right',offset:52,splitLine:{show:false},min:0}) ],
      series,
      dataZoom:[{type:'inside'},{type:'slider',height:18,bottom:8,borderColor:C.grid,
        textStyle:{color:C.muted},fillerColor:'rgba(88,166,255,.15)'}],
    }),true);
    // 细节图：特殊兵占比 + BOSS 标记
    detail.setOption(Object.assign(theme(), {
      title:{text:'特殊兵种占比 & 英雄BOSS关',left:'center',textStyle:{color:C.text,fontSize:13}},
      tooltip:Object.assign({},theme().tooltip,{trigger:'axis'}),
      legend:{data:['特殊兵占比%'],top:50,textStyle:{color:C.muted}},
      grid:{left:62,right:30,top:86,bottom:40},
      xAxis:axis({type:'value',name:'关卡',min:1,max:2600}),
      yAxis:axis({type:'value',name:'%',min:0}),
      series:[
        {name:'特殊兵占比%',type:'line',data:rows.map(r=>[r.level,r.special]),showSymbol:false,
          lineStyle:{color:C.purple,width:1.5},itemStyle:{color:C.purple},areaStyle:{color:'rgba(188,140,255,.15)'}},
        {name:'BOSS',type:'scatter',data:rows.filter(r=>r.boss).map(r=>[r.level,0]),
          symbolSize:5,itemStyle:{color:C.red}},
      ],
      dataZoom:[{type:'inside'}],
    }),true);
  } else {
    const nameMap={trials:'演武',gauntlet:'斩将（过5关斩6将）',heroBattles:'英雄战',
      dailyChallenge:'每日挑战（30 关 · 敌方英雄带队）',weekly:'周常挑战（5 档×10 · 积分选兵）'};
    // 周常有难度倍率字段；每日挑战用 hpMult 作为第二维
    const hasDiff = rows[0]?.difficulty != null;
    const secondName = mode === 'dailyChallenge' ? '英雄血量倍率'
      : mode === 'weekly' ? '目标战力' : '难度倍率';
    const secondData = mode === 'dailyChallenge' ? rows.map(r=>r.hpMult)
      : mode === 'weekly' ? rows.map(r=>r.targetPower)
      : rows.map(r=>r.difficulty);
    const xLabel = mode === 'weekly' ? '档位·关' : '关';
    c.setOption(Object.assign(theme(), {
      title:{text:`${nameMap[mode]} · 难度曲线`,left:'center',textStyle:{color:C.text,fontSize:14}},
      tooltip:Object.assign({},theme().tooltip,{trigger:'axis'}),
      legend:{data:['敌方战力',secondName],top:52,textStyle:{color:C.muted}},
      grid:{left:62,right:60,top:90,bottom:56},
      xAxis:axis({type:'category',name:xLabel,data:rows.map(r=>xOf(r))}),
      yAxis:[axis({type:logY?'log':'value',name:'敌方战力'}),
             axis({type:'value',name:secondName,position:'right',splitLine:{show:false}})],
      series:[
        {name:'敌方战力',type:'line',data:rows.map(r=>r.power),showSymbol:false,
          lineStyle:{color:C.accent,width:2},itemStyle:{color:C.accent},areaStyle:{color:'rgba(88,166,255,.12)'}},
        {name:secondName,type:'line',yAxisIndex:1,
          data:secondData,showSymbol:false,lineStyle:{color:C.yellow,width:1.5},itemStyle:{color:C.yellow}},
      ],
      dataZoom:[{type:'inside'},{type:'slider',height:18,bottom:8,borderColor:C.grid,
        textStyle:{color:C.muted},fillerColor:'rgba(88,166,255,.15)'}],
    }),true);
    detail.clear();
    if (mode === 'dailyChallenge') {
      // 细节：英雄数(1→2→3) + 对标主线关数
      detail.setOption(Object.assign(theme(), {
        title:{text:'敌方英雄编制 & 对标主线关数',left:'center',textStyle:{color:C.text,fontSize:13}},
        tooltip:Object.assign({},theme().tooltip,{trigger:'axis'}),
        legend:{data:['英雄数','对标主线关'],top:50,textStyle:{color:C.muted}},
        grid:{left:62,right:62,top:86,bottom:40},
        xAxis:axis({type:'category',data:rows.map(r=>r.stage)}),
        yAxis:[axis({type:'value',name:'英雄数',min:0,max:3}),
               axis({type:'value',name:'主线关',position:'right',splitLine:{show:false}})],
        series:[
          {name:'英雄数',type:'line',step:'end',data:rows.map(r=>r.heroCount),
            lineStyle:{color:C.red,width:2},itemStyle:{color:C.red}},
          {name:'对标主线关',type:'line',yAxisIndex:1,data:rows.map(r=>r.mainLevel),
            showSymbol:false,lineStyle:{color:C.cyan,width:1.5},itemStyle:{color:C.cyan}},
        ],
      }),true);
    } else if (mode === 'weekly') {
      // 细节：目标战力 vs 玩家纯兵上限（差额=养成空间）
      detail.setOption(Object.assign(theme(), {
        title:{text:'敌方目标战力 vs 玩家纯兵 draft 上限',left:'center',textStyle:{color:C.text,fontSize:13}},
        tooltip:Object.assign({},theme().tooltip,{trigger:'axis'}),
        legend:{data:['目标战力','draft上限'],top:50,textStyle:{color:C.muted}},
        grid:{left:62,right:30,top:86,bottom:40},
        xAxis:axis({type:'category',data:rows.map(r=>`${r.tier}-${r.stageInTier}`)}),
        yAxis:axis({type:'value',name:'战力'}),
        series:[
          {name:'目标战力',type:'line',data:rows.map(r=>r.targetPower),showSymbol:false,
            lineStyle:{color:C.red,width:2},itemStyle:{color:C.red}},
          {name:'draft上限',type:'line',data:rows.map(r=>r.draftCap),showSymbol:false,
            lineStyle:{color:C.green,width:2,type:'dashed'},itemStyle:{color:C.green}},
        ],
      }),true);
    } else {
      detail.setOption(Object.assign(theme(), {
        graphic:[{type:'text',left:'center',top:'center',style:{
          text:`共 ${rows.length} 关 · 战力范围 ${fmt(Math.min(...rows.map(r=>r.power)))} ~ ${fmt(Math.max(...rows.map(r=>r.power)))}`,
          fill:C.muted,fontSize:13,textAlign:'center'}}],
      }),true);
    }
  }
}

// ---------- 供给 vs 消耗（日流量 / 通胀判定核心） ----------
function renderSupplyDemand() {
  const sd = SNAP.economy.supplyDemand;
  if (!sd || !sd.profiles || !sd.profiles.length) return;
  const prof = sd.profiles.find(p => p.id === el('supply-profile').value) || sd.profiles[1];
  const pts = prof.points;
  const cross = prof.crossLevel;
  const crossLabel = cross ? `供给超汇交叉点：第 ${cross} 关` : '2600 关内供给未超汇';
  el('supply-cross-hint').textContent = `${crossLabel} · 活跃小时数为假设，其余为游戏真实公式`;

  const series = [
    { name:'日供给（挂机+重复）', type:'line', data:pts.map(r=>[r.level,r.supply]), showSymbol:false,
      lineStyle:{color:C.red,width:2.5}, itemStyle:{color:C.red},
      areaStyle:{color:'rgba(248,81,73,.10)'},
      ...(cross ? { markPoint:{ symbol:'pin', symbolSize:46,
        data:[{ coord:[cross, pts.find(r=>r.level===cross)?.supply], value:'交叉' }],
        itemStyle:{color:C.red}, label:{color:'#fff',fontSize:10} } } : {}),
    },
    { name:'持续汇硬顶（每日商店）', type:'line', data:pts.map(r=>[r.level,r.sink]), showSymbol:false,
      lineStyle:{color:C.green,width:2,type:'dashed'}, itemStyle:{color:C.green} },
    { name:'其中：挂机', type:'line', data:pts.map(r=>[r.level,r.idle]), showSymbol:false,
      lineStyle:{color:C.orange,width:1.5,opacity:.7}, itemStyle:{color:C.orange} },
  ];
  initChart('chart-supply-demand').setOption(Object.assign(theme(), {
    title:{ text:`供给 vs 消耗 · ${prof.name}`, subtext:'日流量口径 · 交叉后铜钱不再产生决策',
      left:'center', top:4, textStyle:{color:C.text,fontSize:14},
      subtextStyle:{color:C.muted,fontSize:11} },
    tooltip:Object.assign({},theme().tooltip,{trigger:'axis',
      valueFormatter:v=>fmt(v)+' /天'}),
    legend:{data:series.map(s=>s.name),top:52,textStyle:{color:C.muted}},
    grid:{left:70,right:40,top:88,bottom:60},
    xAxis:axis({type:'value',name:'已通关关卡',nameLocation:'middle',nameGap:30,min:1}),
    yAxis:axis({type:'value',name:'铜钱 / 天'}),
    series,
    dataZoom:[{type:'inside'},{type:'slider',height:18,bottom:8,borderColor:C.grid,
      textStyle:{color:C.muted},fillerColor:'rgba(248,81,73,.15)'}],
  }),true);
}

// ---------- 经济 ----------
function renderEconomy() {
  const inc = SNAP.economy.income;
  const inf = SNAP.economy.inflation;
  const sinks = SNAP.economy.sinks;

  // 收入
  initChart('chart-income').setOption(Object.assign(theme(), {
    title:{text:'货币产出 · 首通 vs 挂机',left:'center',textStyle:{color:C.text,fontSize:14}},
    tooltip:Object.assign({},theme().tooltip,{trigger:'axis'}),
    legend:{data:['首通铜钱/关','挂机铜钱/小时','累计产出'],top:52,textStyle:{color:C.muted}},
    grid:{left:62,right:60,top:90,bottom:50},
    xAxis:axis({type:'value',name:'关卡',min:1}),
    yAxis:[axis({type:'value',name:'单关/单小时'}),axis({type:'value',name:'累计',position:'right',splitLine:{show:false}})],
    series:[
      {name:'首通铜钱/关',type:'line',data:inc.map(r=>[r.level,r.clearCoins]),showSymbol:false,
        lineStyle:{color:C.green,width:2},itemStyle:{color:C.green}},
      {name:'挂机铜钱/小时',type:'line',data:inc.map(r=>[r.level,r.idlePerHour]),showSymbol:false,
        lineStyle:{color:C.cyan,width:1.5},itemStyle:{color:C.cyan}},
      {name:'累计产出',type:'line',yAxisIndex:1,data:inc.map(r=>[r.level,r.cumIncome]),showSymbol:false,
        lineStyle:{color:C.yellow,width:1.5,type:'dashed'},itemStyle:{color:C.yellow}},
    ],
    dataZoom:[{type:'inside'}],
  }),true);

  // 汇（消耗）柱状：兵书/器械满级总价
  const sinkBars = [
    ...sinks.books.map(b=>({name:'兵书·'+b.name,value:b.maxTotal,color:C.purple})),
    ...sinks.siege.map(e=>({name:'器械·'+e.name,value:e.maxTotal,color:C.orange})),
  ];
  initChart('chart-sinks').setOption(Object.assign(theme(), {
    title:{text:'主要货币汇 · 满级总消耗',left:'center',textStyle:{color:C.text,fontSize:14}},
    tooltip:Object.assign({},theme().tooltip,{trigger:'axis',valueFormatter:v=>fmt(v)+' 铜钱'}),
    grid:{left:100,right:30,top:48,bottom:30},
    xAxis:axis({type:'value',name:'铜钱'}),
    yAxis:axis({type:'category',data:sinkBars.map(b=>b.name).reverse()}),
    series:[{type:'bar',data:sinkBars.map(b=>({value:b.value,itemStyle:{color:b.color}})).reverse(),
      barWidth:18,label:{show:true,position:'right',color:C.text,formatter:p=>fmt(p.value)}}],
  }),true);

  // 膨胀系数：覆盖率 + 兵书可负担关卡数
  initChart('chart-inflation').setOption(Object.assign(theme(), {
    title:{text:'经济膨胀系数 · 产出覆盖率 & 兵书负担',left:'center',textStyle:{color:C.text,fontSize:14}},
    tooltip:Object.assign({},theme().tooltip,{trigger:'axis'}),
    legend:{data:['产出覆盖率','兵书可负担关卡数'],top:52,textStyle:{color:C.muted}},
    grid:{left:62,right:60,top:90,bottom:56},
    xAxis:axis({type:'value',name:'关卡',min:1}),
    yAxis:[axis({type:'value',name:'覆盖率',min:0}),
           axis({type:'value',name:'需多少关首通',position:'right',splitLine:{show:false}})],
    series:[
      {name:'产出覆盖率',type:'line',data:inf.map(r=>[r.level,r.coverage]),showSymbol:false,
        lineStyle:{color:C.green,width:2},itemStyle:{color:C.green},areaStyle:{color:'rgba(63,185,80,.12)'},
        markLine:{silent:true,symbol:'none',data:[{yAxis:1,lineStyle:{color:C.red,type:'dashed'},
          label:{formatter:'攒够全部汇',color:C.red}}]}},
      {name:'兵书可负担关卡数',type:'line',yAxisIndex:1,data:inf.map(r=>[r.level,r.bookAffordLevels]),
        showSymbol:false,lineStyle:{color:C.purple,width:1.5},itemStyle:{color:C.purple}},
    ],
    dataZoom:[{type:'inside'},{type:'slider',height:18,bottom:8,borderColor:C.grid,
      textStyle:{color:C.muted},fillerColor:'rgba(88,166,255,.15)'}],
  }),true);
}

// ---------- 玩家实力 ----------
function renderPower() {
  const showRatio = el('power-ratio').checked;
  const pc = SNAP.power.playerCurve;
  const series = [
    {name:'玩家战力',type:'line',data:pc.map(r=>[r.level,r.playerPower]),showSymbol:false,
      lineStyle:{color:C.green,width:2},itemStyle:{color:C.green},areaStyle:{color:'rgba(63,185,80,.1)'}},
    {name:'敌方战力',type:'line',data:pc.map(r=>[r.level,r.enemyPower]),showSymbol:false,
      lineStyle:{color:C.red,width:2},itemStyle:{color:C.red},areaStyle:{color:'rgba(248,81,73,.08)'}},
  ];
  if (showRatio) series.push({name:'战力比',type:'line',yAxisIndex:1,
    data:pc.map(r=>[r.level,r.ratio]),showSymbol:false,lineStyle:{color:C.yellow,width:1.5,type:'dashed'},
    itemStyle:{color:C.yellow},
    markLine:{silent:true,symbol:'none',data:[{yAxis:1,lineStyle:{color:C.muted,type:'dotted'},
      label:{formatter:'势均力敌',color:C.muted}}]}});
  initChart('chart-power').setOption(Object.assign(theme(), {
    title:{text:'玩家战力 vs 敌方战力（实线）',left:'center',textStyle:{color:C.text,fontSize:14}},
    tooltip:Object.assign({},theme().tooltip,{trigger:'axis'}),
    legend:{data:series.map(s=>s.name),top:52,textStyle:{color:C.muted}},
    grid:{left:66,right:60,top:90,bottom:50},
    xAxis:axis({type:'value',name:'关卡',min:1}),
    yAxis:[axis({type:'value',name:'战力'}),axis({type:'value',name:'战力比',position:'right',splitLine:{show:false}})],
    series,
  }),true);

  initChart('chart-ratio').setOption(Object.assign(theme(), {
    title:{text:'战力优势比（玩家 ÷ 敌方，>1 优势）',left:'center',textStyle:{color:C.text,fontSize:13}},
    tooltip:Object.assign({},theme().tooltip,{trigger:'axis',valueFormatter:v=>v+'×'}),
    grid:{left:66,right:30,top:48,bottom:50},
    xAxis:axis({type:'value',name:'关卡',min:1}),
    yAxis:axis({type:'value',name:'倍率'}),
    series:[{name:'战力比',type:'line',data:pc.map(r=>[r.level,r.ratio]),showSymbol:false,
      lineStyle:{color:C.cyan,width:2},itemStyle:{color:C.cyan},areaStyle:{color:'rgba(57,197,207,.1)'},
      markLine:{silent:true,symbol:'none',data:[{yAxis:1,lineStyle:{color:C.red,type:'dashed'},
        label:{formatter:'1.0 平衡点',color:C.red}}]}}],
    dataZoom:[{type:'inside'}],
  }),true);
}

// ---------- 兵种战力 ----------
function renderTroops() {
  const troops = SNAP.power.troops;
  const entries = Object.entries(troops).sort((a,b)=>Math.max(...b[1].powerByLevel)-Math.max(...a[1].powerByLevel));
  const palette=[C.accent,C.green,C.purple,C.orange,C.cyan,C.yellow,C.red,'#a371f7'];
  const series = entries.slice(0,12).map(([id,t],i)=>({
    name:t.name,type:'line',data:t.powerByLevel,smooth:.2,
    lineStyle:{color:palette[i%palette.length],width:2},itemStyle:{color:palette[i%palette.length]},
  }));
  initChart('chart-troops').setOption(Object.assign(theme(), {
    title:{text:'各兵种战力成长 · Lv1→Lv10（游戏 troopPower 公式）',left:'center',textStyle:{color:C.text,fontSize:14}},
    tooltip:Object.assign({},theme().tooltip,{trigger:'axis'}),
    legend:{data:series.map(s=>s.name),top:52,textStyle:{color:C.muted},type:'scroll'},
    grid:{left:66,right:30,top:96,bottom:50},
    xAxis:axis({type:'category',name:'等级',data:Array.from({length:10},(_,i)=>i+1)}),
    yAxis:axis({type:'value',name:'战力'}),
    series,
  }),true);
}

// ---------- ③ 玩家花费曲线 ----------
function renderSpend() {
  const sc = SNAP.economy.spendCurve;
  if (!sc) return;
  const kind = el('spend-kind').value;               // books | siege
  const log = el('spend-log').checked;
  const rows = sc[kind];
  const tracks = SNAP.economy.sinks[kind];
  const palette = [C.accent, C.green, C.purple, C.orange, C.cyan];

  // 累计花费：每条成长线 + 总计
  const series = tracks.map((t, i) => ({
    name: t.name, type: 'line', smooth: .2, symbolSize: 6,
    data: rows.map(r => r.perTrack[t.id] ?? 0),
    lineStyle: { color: palette[i % palette.length], width: 2 },
    itemStyle: { color: palette[i % palette.length] },
  }));
  series.push({
    name: '全部合计', type: 'line', smooth: .2, symbolSize: 7,
    data: rows.map(r => r.total),
    lineStyle: { color: C.yellow, width: 3 },
    itemStyle: { color: C.yellow },
    areaStyle: { color: 'rgba(210,153,34,.10)' },
  });
  const cats = rows.map(r => 'Lv' + r.level);
  initChart('chart-spend').setOption(Object.assign(theme(), {
    title: { text: kind === 'books' ? '兵书升级 · 累计花费曲线' : '器械升级 · 累计花费曲线',
      subtext: '升到该等级所需铜钱之和 · 逐级成本来自游戏真实配置',
      left: 'center', textStyle: { color: C.text, fontSize: 14 }, subtextStyle: { color: C.muted, fontSize: 11 } },
    tooltip: Object.assign({}, theme().tooltip, { trigger: 'axis', valueFormatter: v => fmt(v) + ' 铜钱' }),
    legend: { data: series.map(s => s.name), top: 56, textStyle: { color: C.muted }, type: 'scroll' },
    grid: { left: 78, right: 30, top: 96, bottom: 46 },
    xAxis: axis({ type: 'category', name: '等级', data: cats }),
    yAxis: axis({ type: log ? 'log' : 'value', name: '累计铜钱' }),
    series,
  }), true);

  // 逐级花费（ growth 台阶）：看几何膨胀速度
  const stepSeries = tracks.map((t, i) => ({
    name: t.name, type: 'bar',
    data: t.costs,
    itemStyle: { color: palette[i % palette.length] },
  }));
  initChart('chart-spend-step').setOption(Object.assign(theme(), {
    title: { text: '逐级花费 · 每级一次性成本（几何增长）', left: 'center', textStyle: { color: C.text, fontSize: 13 } },
    tooltip: Object.assign({}, theme().tooltip, { trigger: 'axis', valueFormatter: v => fmt(v) + ' 铜钱' }),
    legend: { data: tracks.map(t => t.name), top: 48, textStyle: { color: C.muted } },
    grid: { left: 78, right: 30, top: 84, bottom: 40 },
    xAxis: axis({ type: 'category', name: '升到第 N 级', data: cats }),
    yAxis: axis({ type: log ? 'log' : 'value', name: '本级铜钱' }),
    series: stepSeries,
  }), true);
}

// ---------- ④ 四兵种数值曲线对比 ----------
function renderTroopCurves() {
  const troops = SNAP.power.troops;
  const metric = el('tc-metric').value;             // power | hp | atk | def
  const log = el('tc-log').checked;
  const bases = [
    { id: 'shield', name: '盾兵', color: C.green },
    { id: 'archer', name: '弓兵', color: C.accent },
    { id: 'spear', name: '枪兵', color: C.orange },
    { id: 'cavalry', name: '骑兵', color: C.purple },
  ].filter(b => troops[b.id]);
  const cats = Array.from({ length: 10 }, (_, i) => 'Lv' + (i + 1));
  const metricName = { power: '战力', hp: '单兵血量', atk: '单兵攻击', def: '单兵防御' }[metric];

  const series = bases.map(b => ({
    name: b.name, type: 'line', smooth: .25, symbolSize: 7,
    data: metric === 'power'
      ? troops[b.id].powerByLevel
      : troops[b.id].statsByLevel.map(r => r[metric]),
    lineStyle: { color: b.color, width: 2.5 }, itemStyle: { color: b.color },
  }));
  initChart('chart-troop-curves').setOption(Object.assign(theme(), {
    title: { text: `四大基础兵种 · ${metricName}成长对比（Lv1→Lv10）`,
      subtext: '数值直接读游戏 statsFor / troopPower 公式 · 同级横向对比',
      left: 'center', textStyle: { color: C.text, fontSize: 14 }, subtextStyle: { color: C.muted, fontSize: 11 } },
    tooltip: Object.assign({}, theme().tooltip, { trigger: 'axis' }),
    legend: { data: series.map(s => s.name), top: 56, textStyle: { color: C.muted } },
    grid: { left: 72, right: 30, top: 96, bottom: 46 },
    xAxis: axis({ type: 'category', name: '等级', data: cats }),
    yAxis: axis({ type: (log && metric === 'power') ? 'log' : 'value', name: metricName }),
    series,
  }), true);

  // 雷达图：Lv1 与 Lv10 的四维定位对比（血量/攻击/防御/战力归一化）
  const lvIdx = [0, 9];
  const radarMax = {};
  for (const m of ['hp', 'atk', 'def', 'power']) {
    radarMax[m] = Math.max(...bases.flatMap(b => lvIdx.map(i =>
      m === 'power' ? troops[b.id].powerByLevel[i] : troops[b.id].statsByLevel[i][m]))) || 1;
  }
  const norm = (b, i, m) => {
    const v = m === 'power' ? troops[b.id].powerByLevel[i] : troops[b.id].statsByLevel[i][m];
    return +(v / radarMax[m] * 100).toFixed(1);
  };
  const radarSeries = bases.flatMap(b => lvIdx.map((i, li) => ({
    name: `${b.name} Lv${i + 1}`,
    value: ['hp', 'atk', 'def', 'power'].map(m => norm(b, i, m)),
    lineStyle: { color: b.color, width: li === 0 ? 1.5 : 2.5, type: li === 0 ? 'dashed' : 'solid' },
    itemStyle: { color: b.color },
    areaStyle: { color: b.color, opacity: li === 0 ? .03 : .08 },
  })));
  initChart('chart-troop-radar').setOption(Object.assign(theme(), {
    title: { text: '四维定位雷达 · Lv1（虚线）vs Lv10（实线）', left: 'center', textStyle: { color: C.text, fontSize: 13 } },
    tooltip: Object.assign({}, theme().tooltip, { trigger: 'item' }),
    legend: { data: radarSeries.map(s => s.name), top: 46, textStyle: { color: C.muted }, type: 'scroll' },
    radar: {
      center: ['50%', '62%'], radius: '58%',
      indicator: [
        { name: '血量', max: 100 }, { name: '攻击', max: 100 },
        { name: '防御', max: 100 }, { name: '战力', max: 100 },
      ],
      axisName: { color: C.muted }, splitLine: { lineStyle: { color: C.grid } },
      splitArea: { areaStyle: { color: ['rgba(30,40,55,.3)', 'rgba(20,28,40,.3)'] } },
      axisLine: { lineStyle: { color: C.grid } },
    },
    series: [{ type: 'radar', data: radarSeries }],
  }), true);
}

// ---------- 加载 / 刷新 ----------
async function loadData(flash=false) {
  try {
    // 优先本地实时 API；静态部署（GitHub Pages）回退到仓库内的快照文件
    let snap = null;
    try {
      const res = await fetch('/api/snapshot?t=' + Date.now());
      if (res.ok) snap = await res.json();
    } catch (_) { /* 静态环境无 API，走下面的回退 */ }
    if (!snap) {
      // 静态回退：web/ 布局读 ../data，docs/（Pages）布局读 ./data
      for (const url of ['../data/snapshot.json', 'data/snapshot.json']) {
        try {
          const r = await fetch(url + '?t=' + Date.now());
          if (r.ok) { snap = await r.json(); break; }
        } catch (_) { /* 试下一个路径 */ }
      }
      if (!snap) throw new Error('找不到 snapshot.json');
    }
    SNAP = snap;
    renderAll();
    const mode = document.getElementById('live-badge').classList.contains('online') ? '实时' : '静态快照';
    el('footer-status').textContent = `数据源：游戏源码提取（${mode}） · 生成于 ${new Date(SNAP.meta.generatedAt).toLocaleString('zh-CN')}`;
    if (flash) { document.body.classList.remove('flash'); void document.body.offsetWidth; document.body.classList.add('flash'); }
  } catch (e) {
    el('meta').textContent = '加载失败: ' + e.message + '（请先运行 npm run extract）';
  }
}
function renderAll() {
  renderKpis(); renderDifficulty(); renderEconomy(); renderSupplyDemand();
  renderSpend(); renderTroopCurves(); renderPower(); renderTroops();
}
function setupSSE() {
  try {
    const es = new EventSource('/api/events');
    const badge = el('live-badge');
    es.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'connected') {
        badge.classList.add('online'); el('live-text').textContent = '实时监听中';
      } else if (msg.type === 'update') {
        badge.classList.add('updating'); el('live-text').textContent = '游戏已变动，更新中…';
        setTimeout(() => loadData(true).finally(() => {
          badge.classList.remove('updating'); el('live-text').textContent = '实时监听中';
        }), 200);
      }
    };
    es.onerror = () => { badge.classList.remove('online'); el('live-text').textContent = '未连接（静态模式）'; };
  } catch (e) { /* 静态打开时无 SSE */ }
}

// ---------- 事件绑定 ----------
document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  el('panel-' + btn.dataset.tab).classList.add('active');
  Object.values(charts).forEach(c => c.resize());
}));
el('mode-select').addEventListener('change', renderDifficulty);
el('diff-log').addEventListener('change', renderDifficulty);
el('supply-profile').addEventListener('change', renderSupplyDemand);
el('spend-kind').addEventListener('change', renderSpend);
el('spend-log').addEventListener('change', renderSpend);
el('tc-metric').addEventListener('change', renderTroopCurves);
el('tc-log').addEventListener('change', renderTroopCurves);
el('power-ratio').addEventListener('change', renderPower);
el('btn-reload').addEventListener('click', () => loadData(true));
window.addEventListener('resize', () => Object.values(charts).forEach(c => c.resize()));

// ---------- 启动 ----------
const params = new URLSearchParams(location.search);
// ?static=1 用于无 SSE 的静态截图/离线校验场景
const noSSE = params.has('static');
// ?tab=economy 等可直接打开指定标签页（便于分享/截图）
const initTab = params.get('tab');
if (initTab && el('panel-' + initTab)) {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === initTab));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + initTab));
}
loadData().then(() => { if (!noSSE) setupSSE(); });

// 对手公司（设计02 第三节 + 汇总第七节）。stage：哪个称号阶段的对手；final：最终对手（收购了才能升称号）
// power：对手实力（跟你的身价比）；skill：对手的「属性」（跟带去的人比）；value：收购价（估值）= 年利润 profit × 行业市盈率 pe（设计21：按规模，每档最终对手约为下一档门槛的 60%～80%）
// reward：商战赢一次的奖金（小额）
// effect：收购后 —— boost 给同类产业加成；early 提前开产业；final 记最终对手
// merge：收购后对方的门店（连员工）并进来：{ 产业: 家数 }
export const RIVALS = [
  { id: 'xinxin', name: '鑫鑫便利', ind: '便利店', boss: '钱有财', bossImg: 'boss_qian', bossAge: 50, desc: '精明的小店主，爱占小便宜',
    growReal: 0.05, stage: 0, level: 1, profit: 2e5, pe: 1.5, power: 2e5, skill: 15, reward: 1000, effect: { boost: { store: 0.2 } }, merge: { store: 2 } },
  { id: 'weidao', name: '味道工坊', ind: '餐饮', boss: '周嘉豪', bossImg: 'boss_zhou', bossAge: 35, desc: '网红餐厅老板，爱面子、爱炫富',
    growReal: 0.05, stage: 0, level: 2, profit: 5e5, pe: 2, power: 1e6, /* 设计38：120 万 → 100 万（门槛 100%） */ /* V0.2 调数值：起始估值 75 万 → 120 万（A 到小老板不早于 0.3 年） */ skill: 22, reward: 3000, final: true, effect: { early: ['food'] }, merge: { food: 1 } },
  { id: 'hengyuan', name: '恒远集团', ind: '零售 / 服装', boss: '赵恒远', bossImg: 'boss_zhao', bossAge: 58, desc: '本地老牌董事长，老谋深算、看不起年轻人',
    growReal: 0.05, stage: 1, level: 3, profit: 6e6, pe: 2, power: 1.2e7, /* 设计38：620 万 → 1200 万（门槛 120%） */ skill: 34, reward: 2e4, final: true, effect: { early: ['fashion'] }, merge: { store: 3, fashion: 1 } },
  // 每个称号收购不同的最终对手（设计21 第九节 2）：估值按门槛配（下一档门槛 × 70%），利润 = 估值 ÷ 市盈率
  // 设计97（11-27 Arvin 定）：只改门槛，对手全部回到改前（战力、估值 / profit、收购价都不放大）
  // 打工人：鑫鑫（练手，30 万，不卡称号）、味道工坊（最终，70 万，林知夏）；小老板：恒远集团（最终，500 万 = 老板门槛 50%，沈清妍）；老板：华荣 3.5 亿；企业家：天穹 50 亿（3-08 Arvin 定：企业家 5 亿、商界名流 100 亿，华荣、天穹跟着抬，实力 power 同比例抬）
  // 第二批（老板阶段，设计20 第三节）。估值 = 年利润 × 行业市盈率（地产 6、物流 15、科技 30、传媒 20）
  // turf：在哪个城市跟你抢哪条线（你那个城市的同行门店收入 −5%，收购了就没了）
  { id: 'jifeng', name: '疾风快运', ind: '物流', boss: '孙铁军', bossImg: 'boss_sun', bossAge: 46, desc: '退伍军人创业，强硬、说一不二，好面子不好骗',
    growReal: 0.08, stage: 2, level: 1, profit: 8e5, pe: 15, power: 8e6, skill: 38, reward: 3e4, turf: { city: 'shenzhen', ind: 'logistics' }, merge: { logistics: 2 }, effect: { fleetUnits: 12 } },
  { id: 'jincheng', name: '锦城置业', ind: '地产', boss: '何美琪', bossImg: 'boss_he', bossAge: 42, desc: '地产女强人，精明、算账快、会谈判',
    growReal: 0.04, stage: 2, level: 2, profit: 4.7e6, pe: 6, power: 2.4e7, skill: 46, reward: 5e4, effect: { reProjects: [{ stage: 'build' }, { stage: 'ready' }] } },
  { id: 'huarong', name: '华荣控股', ind: '地产 + 物流', boss: '韩振邦', bossImg: 'boss_han', bossAge: 63, desc: '老牌董事长，稳、深藏不露，有靠山',
    growReal: 0.06, stage: 2, level: 3, profit: 6e7, pe: 10, power: 6e8, /* 设计38：1.2 亿 → 6 亿（门槛 120%） */ /* V3-01 调数值：2.3 亿 → 1.2 亿 */ skill: 55, reward: 8e4, final: true, turf: { city: 'shanghai', ind: 'logistics' }, merge: { logistics: 3 }, effect: { fleetUnits: 18, reProjects: [{ stage: 'build' }] } },
  // 第三批（企业家阶段）
  { id: 'xingmang', name: '星芒娱乐', ind: '娱乐传媒', boss: '白子轩', bossImg: 'boss_bai', bossAge: 32, desc: '明星转型老板，张扬、爱炒作、玻璃心',
    growReal: 0.1, stage: 3, level: 1, profit: 2.5e6, pe: 20, power: 5e7, skill: 52, reward: 2e5, effect: { boost: { media: 0.3 }, rights: 1.5e7 } },
  { id: 'yunzhan', name: '云栈科技', ind: '科技', boss: '陈一舟', bossImg: 'boss_chen', bossAge: 37, desc: '技术天才创始人，傲、不懂人情、只认技术',
    growReal: 0.15, stage: 3, level: 2, profit: 3.8e6, pe: 30, power: 1e8, skill: 60, reward: 3e5, effect: { techProduct: { dir: 'cloud', q: 0.9 }, levelUp: { tech: 3 } } },
  { id: 'tianqiong', name: '天穹集团', ind: '科技 + 传媒', boss: '秦啸天', bossImg: 'boss_qin', bossAge: 56, desc: '帝国掌门人，霸道、手段狠、会反击',
    growReal: 0.125, stage: 3, level: 3, profit: 1.2e8, pe: 25, power: 3e9, /* 设计38：120 亿 → 30 亿（门槛 30%，对手会长到最多 2 倍，收购时约 60 亿）；V0.2.5 广告改成永久升级（满了营业额 2.4 倍）以后 B / C 到商界名流 3.8 / 3.2 年，天穹 42 亿 → 120 亿（设计37 第二节 ⑪）；V3-01 调数值：28 亿 → 18 亿；V0.2.5 托管广告每天按 10% 效果、交际打折以后 B 快了，再到 42 亿；V0.2.3 手续立刻、商战 10 分钟回、收购不冷却以后 B / C 快了，起始估值回到 28 亿（设计35 第十一节） */ skill: 70, reward: 5e5, final: true, effect: { techProduct: { dir: 'ai', q: 0.8 }, levelUp: { tech: 3, media: 3 }, boost: { media: 0.2 } } },
];
for (const r of RIVALS) if (r.profit && r.pe) r.value = r.profit * r.pe;
// 瑞霖资本（投行，不能收购）：企业家阶段「融资谈判」，赢一次 → 苏曼琳加入 + 一笔过桥融资（利率按谈的结果）
export const RUILIN = { id: 'ruilin', name: '瑞霖资本', ind: '投资银行', boss: '苏曼琳', bossTitle: '执行董事', bossImg: null, bossSrc: 'assets/sec/s02_su/c1.webp', bossAge: 29, desc: '国内头部投行，条款一个字都不让', stage: 3, level: 2, power: 3e8, skill: 62, reward: 0, noAcquire: true,
  loan: { amount: 2e8, rateMax: 0.1, rateMin: 0.05, months: 12 } };
RIVALS.push(RUILIN);
// 对手反击（老板阶段以后）：被你赢过 2 次以上、还没收购的，每游戏月有概率挖人或抢地；有商务总监时一半能提前稳住
export const COUNTER = { fromStage: 2, minWins: 2, monthlyP: 0.35, poachRate: 0.02, bizStopP: 0.5 };
export const TURF_HIT = 0.05;
/** P-00 对手也在长大（设计24）：growReal 现实年增长率（× 赚钱倍数 = 游戏年增长，按游戏月复利）；赢一次利润 × win、输一次 × loss；
 *  利润比出现时每翻一倍：多抢一个城市（最多 maxCities）、反击概率 + counterPer（最多 counterMax）；收购并进来的按规模放大（最多 × mergeMax） */
// P-00：起始估值（自动试玩 3 种子 × B / C 调过）：鑫鑫 30 万、味道 120 万（V0.2 从 75 万调上来）、恒远 620 万、华荣 2.3 亿、天穹 28 亿；最多长到 2 倍，收购时一般在阶段三的数附近
export const RIVAL_GROW = { win: 0.92, loss: 1.03, perRound: 0.03, maxCities: 3, counterPer: 0.1, counterMax: 0.3, mergeMax: 3, kMax: 2 }; // kMax：利润最多长到出现时的 2 倍（P-00：不封顶的话天穹一年 × 2.25，比玩家后期快，要么刚出现就被收、要么永远追不上；封 2 倍 + 起始值抬高，节奏跟阶段三差 10% 以内）
export const RIVAL_BY_ID = Object.fromEntries(RIVALS.map((r) => [r.id, r]));
// 商战项目：比哪项属性
export const PROJECTS = [
  { id: 'price', name: '价格战', attr: 'manage', desc: '比谁成本压得低' },
  { id: 'market', name: '营销战', attr: 'charm', desc: '比谁更会吸引客人' },
  { id: 'network', name: '抢人脉', attr: 'social', desc: '比谁关系硬' },
];
export const BATTLES_PER_DAY = 20;          // 商战次数上限（攒满 20 次）
export const BATTLE_REGEN_MIN = 10; // V0.2.3（设计35 第十一节）：10 分钟回 1 次；         // 每 30 分钟（真实时间，离线照样）恢复 1 次；原来是按自然日零点清零，下午打完要等到半夜（验收阶段二）
export const WINS_TO_ACQUIRE = 3;
export const TEAM_MAX = 2;
// 收购款分期（验收阶段二 2-08b 第三轮）：首付 ≥ 30%（商务总监在任 20%），余款 12 个游戏月按月付；逾期按日 0.05% 违约金；连续 3 期付不上对方解除协议（股权收回，已付的扣 20% 退回，并进来的店和员工退回去）
export const INSTALL = { down: 0.3, downBiz: 0.2, months: 12, lateDaily: 0.0005, missMax: 3, breachKeep: 0.2 };
// 设计64：收购没有成功率，签了字就成（没有退款、冷却、董事会否决）。原来加成功率的改成收购价优惠，按「谈下来的价」（没谈按估值）再打折：
//   满 3 胜以后每多赢一次 −2%（最多 −6%）；老板人脉 × 0.25（最多 −5%）；商务总监 × 0.5（最多 −3%）；董事会「并购」那周 × 0.5；老板亲自谈判 3%；合计最多 −12%（max）
export const ACQ_DISC = { extraWin: 0.02, extraMax: 0.06, network: 0.25, networkMax: 0.05, biz: 0.5, bizMax: 0.03, board: 0.5, max: 0.12 };
export const INTEL_PER_LOSS = 0.05, INTEL_MAX = 0.25; // 知己知彼：对同一家每输一次下次胜率 +5%，最多 +25%，赢一次清零        // 满 3 胜以后每多赢一次商战，收购价 −2%（设计64，最多 −6%）
// V2-05 商战三回合（设计29 第一节）：六种打法，克制表、花费（按对手规模：对手月利润 / 月营收；挖人是一个店员年薪）、看哪项属性
// 对手月营收按 月利润 ÷ revMargin 估。专长牌：秘书最高那项属性对应的打法，效果 ×1.5，每战每人一次；挖人：对方下回合效果 ×0.7
export const WAR = {
  plays: {
    price: { name: '价格战', attr: 'manage', cost: { profit: 0.05 }, beats: ['ad'], desc: '降价抢客' },
    ad: { name: '广告投放', attr: 'charm', cost: { rev: 0.02 }, beats: ['channel'], desc: '投流、地推' },
    channel: { name: '渠道独家', attr: 'social', cost: { rev: 0.03 }, beats: ['supply'], desc: '跟平台 / 商场签独家' },
    supply: { name: '供应链压价', attr: 'wit', cost: { rev: 0.005 }, beats: ['price'], desc: '抢供应商、压进价' },
    poach: { name: '挖人', attr: 'social', cost: { wage: 'clerk', months: 12 }, beats: [], hurt: 0.3, desc: '挖对方店长，对方下回合效果 −30%' },
    pr: { name: '舆论公关', attr: 'social', cost: { rev: 0.01 }, beats: ['poach'], desc: '发声明、找媒体' },
  },
  rounds: 3, need: 2, revMargin: 0.1, special: 1.5, intelShow: 2,
  share: { rev: 0.02, rivalProfit: 0.03, days: 30 },
  specOf: { manage: 'price', charm: 'ad', social: 'channel', wit: 'supply' },
};
// 对手性格：爱出什么牌（权重）；line：抢的是你哪条线的份额
const STYLE = {
  xinxin: [{ price: 5, supply: 2, ad: 1.5, channel: 0.5, poach: 0.5, pr: 0.5 }, 'store'],
  weidao: [{ ad: 4.5, price: 2, pr: 1.5, channel: 1, supply: 0.5, poach: 0.5 }, 'food'],
  hengyuan: [{ channel: 4.5, supply: 2, poach: 1.5, price: 1, ad: 0.5, pr: 0.5 }, 'fashion'],
  jifeng: [{ price: 4, supply: 3, poach: 1.5, channel: 1, pr: 0.5 }, 'logistics'],
  jincheng: [{ channel: 3.5, pr: 2.5, supply: 2, ad: 1, price: 1 }, 'realestate'],
  huarong: [{ channel: 3.5, supply: 2.5, pr: 2, poach: 1, price: 1 }, 'logistics'],
  xingmang: [{ ad: 4.5, pr: 3, poach: 1, price: 1, channel: 0.5 }, 'media'],
  yunzhan: [{ supply: 3.5, poach: 3, ad: 1.5, channel: 1, pr: 1 }, 'tech'],
  tianqiong: [{ poach: 3, channel: 2.5, price: 2, pr: 1.5, ad: 1 }, 'tech'],
  ruilin: [{ pr: 3.5, channel: 3.5, supply: 2, poach: 1 }, null],
};
for (const r of RIVALS) { const x = STYLE[r.id]; if (x) { r.style = x[0]; r.line = x[1]; } }
// V2-07 收购谈价：对方开价 = 估值 × ask；底线落在开价 × range（约估值的 86%～104%）；谈成的价 validMin 分钟内有效
export const ACQ_NEGO = { ask: 1.15, range: [0.75, 0.9], validMin: 60 };
const NEGO_P = { xinxin: '精明', weidao: '随和', hengyuan: '强硬', jifeng: '强硬', jincheng: '精明', huarong: '精明', xingmang: '随和', yunzhan: '强硬', tianqiong: '强硬' };
for (const r of RIVALS) if (NEGO_P[r.id]) r.nego = NEGO_P[r.id];
/** 设计123：对手按称号门槛放大——称号对手估值 ≈ 那个称号门槛的 20%（味道 200 万、恒远 2,000 万、华荣 20 亿、天穹 200 亿），同阶段的对手同比例放大；
 *  估值、利润、并进来的门店 / 车队按比例变大；商战战力（power）不动，胜率跟改之前同阶段一样；瑞霖资本不动 */
export const RIVAL_SCALE = { xinxin: 2, weidao: 2, hengyuan: 2e7 / 12e6, jifeng: 2e9 / 6e8, jincheng: 2e9 / 6e8, huarong: 2e9 / 6e8, xingmang: 2e10 / 3e9, yunzhan: 2e10 / 3e9, tianqiong: 2e10 / 3e9 };
for (const r of RIVALS) { const k = RIVAL_SCALE[r.id]; if (!k) continue; r.value = Math.round(r.value * k); r.profit = Math.round(r.profit * k); r.scaleK = k;
  if (r.merge) r.merge = Object.fromEntries(Object.entries(r.merge).map(([i, n]) => [i, Math.max(1, Math.round(n * k))]));
  if (r.effect && r.effect.fleetUnits) r.effect = { ...r.effect, fleetUnits: Math.round(r.effect.fleetUnits * k) }; }

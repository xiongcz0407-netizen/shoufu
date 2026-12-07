// 设计139 / 139b F1 车队（开发1）：入场（商界名流、32 亿个人现金、合同）、车队名和颜色、赛季（2026 原版 24 站、开跑固定 8:00 / 12:30 / 19:00 / 22:30 手机本地时间，赛季跟着玩家走）、
// 6 个套件（每季从 100 起；冠军线 = 基础值 × 每年随机 0.9～1.2；越往上每点越贵）、对手 10 支、比赛按种子开跑时算好（存结果，每圈数据用种子重放）、积分 25-18-…-1、
// 「6 样都到冠军线必拿车队冠军」、预算（个人现金划给车队，车队经理自动均衡升、满分少花 15%，可追加，赛季末退回）、奖金 + 赞助赛季末进个人现金、车队估值进身价。
// 界面（资产页「车队」、直播、历史、荣誉墙、颁奖框、开跑提醒）开发2 做；给开发2 的接口见文件尾「接口」和状态文档。
import F from '../config/f1.json?v=e05178b7' with { type: 'json' };
import STORY from '../config/f1_story.json?v=e05178b7' with { type: 'json' };   // 人物04：设计/剧情/F1剧情.json 的拷贝（来应聘、冠军剧情、车手赛后）；剧情改了要重新拷
import { pay, receive, canPayMust } from './ledger.js?v=e05178b7';
import { addContract } from './contracts.js?v=e05178b7';
import { holder, isSec, assign, mainAttr, efficiency, bestFor } from './posts.js?v=e05178b7';
import { addAssetHook, recalc } from './assets.js?v=e05178b7';
import { bossAttrs } from './boss.js?v=e05178b7';
import { addMsg } from './inbox.js?v=e05178b7';
import { SEC_BY_ID } from '../config/secretaries.js?v=e05178b7';
import { addLoadFix } from './loadfix.js?v=e05178b7'; // 设计152
export { F as F1_CFG, STORY as F1_STORY };

export const MGR_ID = 's14_song';   // 宋糖糖：组建车队那一刻来应聘，自动坐车队经理
export const POST = 'f1';           // 职位 key「车队经理」
export const FLAG = 'f1Open';
export const PARTS = F.parts;
export const PART = Object.fromEntries(F.parts.map((p) => [p.key, p]));
export const TRACKS = F.tracks;
export const RIVALS = F.rivals;
export const COLORS = F.colors;
export const COLOR = Object.fromEntries(F.colors.map((c) => [c.id, c]));
export const RACES = F.tracks.length;   // 24
export const CARS = 2 + F.rivals.length * 2;   // 22
const KEYS = F.parts.map((p) => p.key);
const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const fmt = (n) => (Math.abs(n) >= 1e8 ? `${+(n / 1e8).toFixed(2)}亿` : Math.abs(n) >= 1e4 ? `${+(n / 1e4).toFixed(1)}万` : `${Math.round(n)}`);

// ---------- 随机（按种子，同一个种子永远同一个结果） ----------
const h32 = (str) => { let h = 2166136261 >>> 0; for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export function rng(seed) {
  let a = h32(seed);
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (R) => { const u = 1 - R(), v = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// ---------- 开跑时间（手机本地时间） ----------
const SLOT = F.slots.map((x) => x.split(':').map(Number));
/** t 之后（不含 t）的下一个开跑时间 */
export function nextSlot(t) {
  const d = new Date(t);
  for (let k = 0; k < 3; k++) for (const [h, m] of SLOT) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k, h, m, 0, 0).getTime(); if (x > t) return x; }
  return t + 86400e3;
}
export function slotsAfter(t, n) { const out = []; let x = t; for (let i = 0; i < n; i++) { x = nextSlot(x); out.push(x); } return out; }
/** 这站实时多长：一圈约 20 秒，圈数按真实赛道，夹在 18～22 分钟 */
export const durMs = (n) => { const tr = F.tracks[n - 1]; return Math.min(F.durMax * 60, Math.max(F.durMin * 60, tr.laps * F.lapRealSec)) * 1000; };
export const lapMs = (n) => durMs(n) / F.tracks[n - 1].laps;
export const isNight = (at) => { const d = new Date(at); return d.getHours() === SLOT[3][0] && d.getMinutes() === SLOT[3][1]; };   // 22:30 夜场（带秘书看就过夜，开发2）

// ---------- 存档 ----------
export const f1 = (s) => s.f1 || null;
export const hasTeam = (s) => !!(s.f1 && s.f1.team);
export const season = (s) => (s.f1 && s.f1.season) || null;
export const opened = (s) => (s.title || 0) >= F.openTitle;
const freeCash = (s) => s.cash - (s.freezes || []).reduce((a, f) => a + f.amount, 0);

/** 组建车队前差什么（null = 能组建） */
export function whyNotFound(s) {
  if (hasTeam(s)) return '已经有车队了';
  if (!opened(s)) return '升到「商界名流」才能组建 F1 车队';
  if (freeCash(s) < F.entryFee) return `个人现金还差 ${fmt(F.entryFee - freeCash(s))}（入场费 ${fmt(F.entryFee)}，只能个人现金）`;
  return null;
}
export const cleanName = (name) => String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, F.nameMax) || F.defaultName;

/** 组建车队：扣入场费（个人现金）+ 开合同；名字 / 颜色玩家选；置 f1Open（宋糖糖来应聘，坐上车队经理由 tickF1 接）；第一个赛季从下一个开跑时间开始 */
export function found(s, { name = F.defaultName, color = F.defaultColor } = {}, t = Date.now(), seed = null) {
  const why = whyNotFound(s); if (why) return { ok: false, why };
  const nm = cleanName(name); const col = COLOR[color] ? color : F.defaultColor;
  const ct = addContract(s, { prefix: 'F1', kind: 'f1', title: 'F1 世界锦标赛参赛协议', parties: [['车队', `${nm}（${s.bossName || '老板'}）`], ['管理机构', F.contract.fia], ['商业权利方', F.contract.fom]],
    subject: `${nm}加入 F1 世界锦标赛（第 ${CARS / 2} 支车队，2 名车手：${F.drivers.map((d) => `${d.name} #${d.no}`).join('、')}）`, rows: [['入场费（一次付清）', F.entryFee, '个人现金']], total: F.entryFee, wallet: 'personal' }, t);
  if (!pay(s, { wallet: 'personal', cat: 'f1_entry', amount: F.entryFee, ref: ct.no, party: F.contract.fom, note: `${nm} F1 入场费` }, t)) return { ok: false, why: '个人现金不够' };
  s.f1 = { team: { name: nm, color: col, at: t, contract: ct.no }, seed: seed != null ? String(seed) : `${t}-${Math.floor(Math.random() * 1e9)}`, no: 0, season: null, history: [], lastNet: null, lastSay: {}, award: null, mgrPending: true };
  s.flags = s.flags || {}; s.flags[FLAG] = true;
  newSeason(s, t);
  seatMgr(s, t);
  recalc(s);
  return { ok: true, contract: ct, season: s.f1.season };
}
export function rename(s, { name, color } = {}) { if (!hasTeam(s)) return false; if (name != null) s.f1.team.name = cleanName(name); if (color && COLOR[color]) s.f1.team.color = color; return true; }
export const teamColor = (s) => COLOR[(hasTeam(s) && s.f1.team.color) || F.defaultColor];

// ---------- 赛季 ----------
/** 新赛季：冠军线随机 K、对手名次和系数、24 站开跑时间（after 之后的 24 个开跑时间）、套件回到 100 */
function newSeason(s, after) {
  const X = s.f1; X.no += 1; const seed = `${X.seed}|S${X.no}`; const R = rng(seed); const SIM = F.sim;
  const K = r4(F.lineK[0] + (F.lineK[1] - F.lineK[0]) * R());
  const line = Object.fromEntries(F.parts.map((p) => [p.key, Math.round(p.base * K)]));
  const rivals = rivalCoefs(R);
  X.season = { no: X.no, seed, K, line, times: slotsAfter(after, RACES), parts: Object.fromEntries(KEYS.map((k) => [k, F.start])), budget: 0, given: 0, spent: 0, upPts: 0, rivals, results: [], rv152: true };
  return X.season;
}
export const raceAt = (S, n) => S.times[n - 1];
/** 这站结束：开跑 + 时长（设计150：出过红旗再 + 1 圈的暂停，按存下的结果算） */
export const raceEnd = (S, n) => S.times[n - 1] + durMs(n) + (S.results[n - 1] && S.results[n - 1].red ? lapMs(n) : 0);
export const seasonEnd = (S) => raceEnd(S, RACES);
/** 套件都到冠军线了吗 */
export const atLine = (S, parts = S.parts) => KEYS.every((k) => parts[k] >= S.line[k]);

/** 对手第 n 站时的套件值：从 100 按自己的节奏（1 − (1 − n/24)^p，前面升得快）升到赛季末 = 冠军线 × 系数 × rivalTop（设计156：最强那支 = 冠军线 × 0.8，满级的车明显最强） */
export function rivalParts(S, i, n) {
  const r = S.rivals[i]; const f = 1 - Math.pow(1 - n / RACES, r.p);
  return Object.fromEntries(KEYS.map((k) => { const end = Math.max(F.start, Math.round(S.line[k] * r.coef * (F.sim5.rivalTop ?? 1))); return [k, F.start + (end - F.start) * f]; }));
}
/** 这站的赛道表现：看重的套件 ×2 加权，按基础冠军线折算（到冠军线 = K） */
export function strength(tr, parts) {
  let a = 0, w = 0; for (const p of F.parts) { const k = (tr.focus || []).includes(p.key) ? F.sim.focusW : 1; a += k * parts[p.key] / p.base; w += k; }
  return a / w;
}
/** 第 n 站 22 辆车的输入（表现 x、动力单元到冠军线的比例 pu、车手 skill）：0、1 是玩家两辆，2+2i、3+2i 是第 i 支对手 */
/** 设计152：对手车队实力按真实排序——rivals[].coef 从大到小，相邻 10% 互换系数、每队 ±0.02，最后除以最大的（最强那支 = 1 = 冠军线）；ramp 节奏 p 照旧 */
function rivalCoefs(R) {
  const T = F.sim3; const SIM = F.sim; const ord = F.rivals.map((_, i) => i).sort((a, b) => F.rivals[b].coef - F.rivals[a].coef);
  const c = ord.map((i) => F.rivals[i].coef);
  for (let k = 0; k < c.length - 1; k++) if (R() < T.swapP) [c[k], c[k + 1]] = [c[k + 1], c[k]];
  const v = c.map((x) => x + (R() * 2 - 1) * T.jitter); const top = Math.max(...v);
  const out = F.rivals.map(() => null);
  ord.forEach((ri, k) => { out[ri] = { id: F.rivals[ri].id, coef: r4(Math.max(T.coefMin, v[k] / top)), p: r4(SIM.rampP[0] + (SIM.rampP[1] - SIM.rampP[0]) * R()) }; });
  const best = out.reduce((a, x) => (x.coef > a.coef ? x : a)); best.coef = 1;
  return out;
}
/** 车手水平（圈速 +%，越小越快）→ 小数；c 是车下标 */
export const driverLvl = (c) => (c < 2 ? F.drivers[c].lvl : F.rivals[(c - 2) >> 1].drivers[(c - 2) & 1][3]) / 100;
function carsFor(S, n, parts) {
  const tr = F.tracks[n - 1]; const cars = [];
  const me = { x: r4(strength(tr, parts)), pu: r4(parts.pu / S.line.pu) };
  cars.push({ ...me, skill: 0, dk: driverLvl(0) }, { ...me, skill: 1, dk: driverLvl(1) });
  F.rivals.forEach((_, i) => { const rp = rivalParts(S, i, n); const c = { x: r4(strength(tr, rp)), pu: r4(rp.pu / S.line.pu) }; cars.push({ ...c, skill: 0, dk: driverLvl(2 + 2 * i) }, { ...c, skill: 1, dk: driverLvl(3 + 2 * i) }); });   // dk：设计152 第 3 版用的车手水平
  return cars;
}

// ---------- 单站模拟（同样的输入 + 种子 = 同样的每圈、同样的结果） ----------
const TYRE_START = ['S', 'M'];
/** 单站模拟：ver 2（设计150，现在用的）/ 1（老的，老结果重放用，别改）；同样的输入 + 种子 + 版本 = 同样的每圈、同样的结果 */
export function simulate(n, cars, K, seed, boost = 1, wantLaps = false, ver = SIM_VER) { return ver === 1 ? simulate1(n, cars, K, seed, boost, wantLaps) : ver >= 4 ? simulate4(n, cars, K, seed, boost, wantLaps, ver) : simulate2(n, cars, K, seed, boost, wantLaps, ver); }
export const SIM_VER = 5;   // 设计152：第 3 版 = 第 2 版 + 每位车手自己的水平；设计153：第 4 版 = 轮胎 / 燃油 / 超车 / 天气 / 进站 / 起步 / 套圈；设计156：第 5 版 = 第 4 版 + 每站状态随机 form 0.0015
// ---- 第 1 版（V1.1.0～V1.1.3 的比赛；不要改，老结果重放要一模一样） ----
function simulate1(n, cars, K, seed, boost = 1, wantLaps = false) {
  const tr = F.tracks[n - 1]; const S = F.sim; const R = rng(seed); const L = tr.laps; const N = cars.length;
  const rain = R() < S.rain; const nz = rain ? S.rainMul : 1;
  const scOn = R() < S.sc; const scFrom = 2 + Math.floor(R() * (L - 8)); const scLen = S.scLaps[0] + Math.floor(R() * (S.scLaps[1] - S.scLaps[0] + 1));
  const sc = scOn ? { from: scFrom, to: Math.min(L, scFrom + scLen - 1) } : null;
  const per = cars.map((c, i) => {
    const up = boost !== 1 && i < 2;
    const form = gauss(R); const dR = R(); const dL = R(); const stR = R(); const st1 = R(); const st2 = R(); const pl1 = R(); const pl2 = R(); const tyR = R(); const q = gauss(R);
    const base = tr.lap * (1 + S.gap * Math.log(K / Math.max(0.05, c.x))) * (1 + (S.driver[c.skill] || 0)) * (1 + form * S.form * nz) * (up ? boost : 1);
    const pDnf = up ? 0 : S.dnf * (1 - S.dnfPuCut * Math.min(1, c.pu)) + (rain ? S.dnfRain : 0);
    const dnfLap = dR < pDnf ? 1 + Math.floor(dL * L) : 0;
    const stops = stR < 0.6 ? 1 : 2;
    const pits = stops === 1 ? [Math.round(L * (0.35 + st1 * 0.3))] : [Math.round(L * (0.25 + st1 * 0.15)), Math.round(L * (0.6 + st2 * 0.15))];
    const loss = [S.pit[0] + pl1 * (S.pit[1] - S.pit[0]), S.pit[0] + pl2 * (S.pit[1] - S.pit[0])];
    return { base, dnfLap, pits, loss, tyre0: rain ? 'I' : TYRE_START[tyR < 0.5 ? 0 : 1], quali: base * (1 + q * 0.002) };
  });
  // 发车顺序：排位（表现 + 一点随机）
  const grid = per.map((_, i) => i).sort((a, b) => per[a].quali - per[b].quali);
  const cum = new Array(N).fill(0); grid.forEach((i, k) => { cum[i] = k * 0.25; });
  const out = new Array(N).fill(0); const pitN = new Array(N).fill(0); const tyre = per.map((p) => p.tyre0);
  const frames = []; const events = [];
  if (rain) events.push({ lap: 0, type: 'rain' });
  for (let lap = 1; lap <= L; lap++) {
    for (let i = 0; i < N; i++) {
      const g = gauss(R); const P = per[i];
      if (out[i]) continue;
      cum[i] += P.base * (1 + g * S.lapNoise * nz);
      const pi = P.pits.indexOf(lap);
      if (pi >= 0) { cum[i] += P.loss[pi] * (sc && lap >= sc.from && lap <= sc.to ? 0.5 : 1); pitN[i] += 1; tyre[i] = rain ? 'I' : (tyre[i] === 'H' ? 'M' : 'H'); if (wantLaps) events.push({ lap, type: 'pit', car: i }); }
      if (P.dnfLap === lap) { out[i] = lap; if (wantLaps) events.push({ lap, type: 'dnf', car: i }); }
    }
    if (sc && lap >= sc.from && lap <= sc.to) {   // 安全车：车队挤在一起（名次不变）
      if (lap === sc.from && wantLaps) events.push({ lap, type: 'sc', to: sc.to });
      const run = cum.map((_, i) => i).filter((i) => !out[i]).sort((a, b) => cum[a] - cum[b]); const lead = cum[run[0]];
      run.forEach((i, k) => { cum[i] = lead + k * S.scGap; });
    }
    if (wantLaps) {
      const ord = classify(cum, out); const lead = cum[ord[0]];
      frames.push({ lap, order: ord, gap: ord.map((i) => (out[i] ? null : r2(cum[i] - lead))), tyre: ord.map((i) => tyre[i]), pits: ord.map((i) => pitN[i]), out: ord.map((i) => out[i] || 0) });
    }
  }
  const order = classify(cum, out);
  return { order, out: order.map((i) => out[i] || 0), time: order.map((i) => (out[i] ? null : r2(cum[i]))), rain, sc, ...(wantLaps ? { frames, events } : {}) };
}
// ---- 第 2 版（设计150）：安全车约 50%（退赛那圈 50% 引出 + 随机补）、虚拟安全车约 40%、红旗约 8%、处罚平均 1.5 次 ----
const poissonInv = (u, mean, cap) => { let k = 0, p = Math.exp(-mean), c = p; while (u > c && k < cap) { k += 1; p *= mean / k; c += p; } return k; };
function simulate2(n, cars, K, seed, boost = 1, wantLaps = false, ver = 2) {   // ver 3（设计152）只换车手那一项
  const tr = F.tracks[n - 1]; const S = F.sim; const V = F.sim2; const R = rng(`${seed}|v2`); const L = tr.laps; const N = cars.length;
  const rain = R() < S.rain; const nz = rain ? S.rainMul : 1;
  // 事先抽好（抽的次数固定，跟 boost 无关）
  const scRandOn = R() < V.scRand; const scRandFrom = 2 + Math.floor(R() * (L - 8)); const scLenR = R();
  const vscOn = R() < V.vsc; const vscFrom = 2 + Math.floor(R() * (L - 6)); const vscLen = V.vscLaps[0] + Math.floor(R() * (V.vscLaps[1] - V.vscLaps[0] + 1));
  const redOn = R() < V.red; const redLap = V.redFrom + Math.floor(R() * Math.max(1, L - V.redFrom - V.redTail + 1));
  const penN = poissonInv(R(), V.penMean, V.penMax); const pens0 = [];
  for (let k = 0; k < V.penMax; k++) { const a = R(), b = R(), c = R(); if (k < penN) pens0.push({ lap: 2 + Math.floor(a * (L - 2)), u: b, kindU: c }); }
  pens0.sort((x, y) => x.lap - y.lap);
  const per = cars.map((c, i) => {
    const up = boost !== 1 && i < 2;
    const form = gauss(R); const dR = R(); const dL = R(); const stR = R(); const st1 = R(); const st2 = R(); const pl1 = R(); const pl2 = R(); const tyR = R(); const q = gauss(R); const trig = R();
    const base = tr.lap * (1 + S.gap * Math.log(K / Math.max(0.05, c.x))) * (1 + (ver >= 3 ? (c.dk || 0) : (S.driver[c.skill] || 0))) * (1 + form * S.form * nz) * (up ? boost : 1);
    const pDnf = up ? 0 : S.dnf * (1 - S.dnfPuCut * Math.min(1, c.pu)) + (rain ? S.dnfRain : 0);
    const dnfLap = dR < pDnf ? 1 + Math.floor(dL * L) : 0;
    const stops = stR < 0.6 ? 1 : 2;
    const pits = stops === 1 ? [Math.round(L * (0.35 + st1 * 0.3))] : [Math.round(L * (0.25 + st1 * 0.15)), Math.round(L * (0.6 + st2 * 0.15))];
    const loss = [S.pit[0] + pl1 * (S.pit[1] - S.pit[0]), S.pit[0] + pl2 * (S.pit[1] - S.pit[0])];
    return { base, dnfLap, pits, loss, trig, up, tyre0: rain ? 'I' : TYRE_START[tyR < 0.5 ? 0 : 1], quali: base * (1 + q * 0.002) };
  });
  const grid = per.map((_, i) => i).sort((a, b) => per[a].quali - per[b].quali);
  const cum = new Array(N).fill(0); grid.forEach((i, k) => { cum[i] = k * 0.25; });
  const out = new Array(N).fill(0); const pitN = new Array(N).fill(0); const tyre = per.map((p) => p.tyre0); const pitDone = per.map(() => 0); const skip = per.map(() => new Set());
  const frames = []; const events = []; const pens = []; const penTag = new Array(N).fill(0);
  let sc = null; let vsc = null; let red = null;
  const scLen = (u) => S.scLaps[0] + Math.floor(u * (S.scLaps[1] - S.scLaps[0] + 1));
  const inSc = (lap) => sc && lap >= sc.from && lap <= sc.to; const inVsc = (lap) => vsc && lap >= vsc.from && lap <= vsc.to;
  if (rain) events.push({ lap: 0, type: 'rain' });
  let pi0 = 0;
  for (let lap = 1; lap <= L; lap++) {
    if (!sc && scRandOn && lap === scRandFrom && !inVsc(lap)) { sc = { from: lap, to: Math.min(L, lap + scLen(scLenR) - 1) }; if (wantLaps) events.push({ lap, type: 'sc', to: sc.to }); }
    if (!vsc && vscOn && lap === vscFrom && !(sc && vscFrom <= sc.to + 1 && vscFrom + vscLen - 1 >= sc.from - 1)) { vsc = { from: lap, to: Math.min(L, lap + vscLen - 1) }; if (wantLaps) events.push({ lap, type: 'vsc', to: vsc.to }); }
    const slow = inVsc(lap); const halfPit = inSc(lap) || slow;
    for (let i = 0; i < N; i++) {
      const g = gauss(R); const P = per[i];
      if (out[i]) continue;
      cum[i] += slow ? tr.lap * V.vscMul : P.base * (1 + g * S.lapNoise * nz);   // 虚拟安全车：全场一样慢，差距不变
      const pk = P.pits.indexOf(lap);
      if (pk >= 0 && !skip[i].has(pk)) { cum[i] += P.loss[pk] * (halfPit ? 0.5 : 1); pitN[i] += 1; pitDone[i] = pk + 1; tyre[i] = rain ? 'I' : (tyre[i] === 'H' ? 'M' : 'H'); if (wantLaps) events.push({ lap, type: 'pit', car: i }); }
      if (P.dnfLap === lap) {
        out[i] = lap; if (wantLaps) events.push({ lap, type: 'dnf', car: i });
        if (!sc && !inVsc(lap) && lap <= L - 2 && P.trig < V.scOnDnf) { sc = { from: lap, to: Math.min(L, lap + scLen(P.trig / V.scOnDnf) - 1), car: i }; if (wantLaps) events.push({ lap, type: 'sc', to: sc.to, car: i }); }
      }
    }
    // 处罚：落到这圈还在跑的车（被 boost 的自己两台不吃）
    while (pi0 < pens0.length && pens0[pi0].lap === lap) {
      const x = pens0[pi0++]; const ok = cum.map((_, i) => i).filter((i) => !out[i] && !per[i].up); if (!ok.length) continue;
      const car = ok[Math.floor(x.u * ok.length)]; const P = V.pens; let acc = 0; let kind = P[P.length - 1];
      for (const k of P) { acc += k.p; if (x.kindU < acc) { kind = k; break; } }
      cum[car] += kind.sec; penTag[car] += 1; pens.push({ car, sec: kind.sec, kind: kind.kind, why: kind.why, lap });
      if (wantLaps) events.push({ lap, type: 'pen', car, sec: kind.sec, kind: kind.kind, why: kind.why });
    }
    if (inSc(lap)) {   // 安全车：车队挤在一起（名次不变）
      const run = cum.map((_, i) => i).filter((i) => !out[i]).sort((a, b) => cum[a] - cum[b]); const lead = cum[run[0]];
      run.forEach((i, k) => { cum[i] = lead + k * S.scGap; });
    }
    if (redOn && !red && lap === redLap) {   // 红旗：进维修区停下，免费换胎，按名次重新发车（差距清零）
      red = { lap }; if (sc && sc.to > lap) sc.to = lap; if (vsc && vsc.to > lap) vsc.to = lap;
      if (wantLaps) events.push({ lap, type: 'red' });
      const run = cum.map((_, i) => i).filter((i) => !out[i]).sort((a, b) => cum[a] - cum[b]); const lead = cum[run[0]];
      run.forEach((i, k) => { cum[i] = lead + k * V.redGap; if (pitN[i] === 0) { const nx = per[i].pits.findIndex((pl, k2) => pl > lap && !skip[i].has(k2)); if (nx >= 0) skip[i].add(nx); tyre[i] = rain ? 'I' : (tyre[i] === 'H' ? 'M' : 'H'); } });
    }
    if (wantLaps) {
      const ord = classify(cum, out); const lead = cum[ord[0]];
      frames.push({ lap, order: ord, gap: ord.map((i) => (out[i] ? null : r2(cum[i] - lead))), tyre: ord.map((i) => tyre[i]), pits: ord.map((i) => pitN[i]), out: ord.map((i) => out[i] || 0), ...(inVsc(lap) ? { vsc: true } : {}), ...(inSc(lap) ? { sc: true } : {}), ...(red && red.lap === lap ? { red: true } : {}) });
    }
  }
  const order = classify(cum, out);
  return { order, out: order.map((i) => out[i] || 0), time: order.map((i) => (out[i] ? null : r2(cum[i]))), rain, sc, vsc, red, pens, grid, qtime: per.map((p) => Math.round(p.quali * 1000) / 1000), ...(wantLaps ? { frames, events } : {}) };
}
// ---- 第 4 版（设计153）：第 3 版 + 轮胎（软 / 中 / 硬掉速、寿命、悬崖，策略按磨损）、燃油、超车难度、天气（按赛道、中途下 / 停、半雨 / 全雨）、进站损失按赛道、安全车按赛道、起步、套圈 ----
const DRY = ['S', 'M', 'H'];
const PLANS = [['M', 'H'], ['H', 'M'], ['S', 'H'], ['S', 'M'], ['M', 'S'], ['S', 'M', 'H'], ['M', 'H', 'H'], ['S', 'H', 'H'], ['S', 'M', 'M'], ['M', 'M', 'H'], ['S', 'H', 'M']];
/** 一段轮胎跑 nL 圈比「中性新胎不掉速」多用的秒数（燃油大家一样，不算） */
export function stintCost(ty, nL, w = 1, d = 1) { const T = F.tyres[ty]; const k = Math.max(0, nL - Math.floor(T.life / w)); return T.off * d * nL + T.deg * w * nL * (nL + 1) / 2 + T.cliff * w * k * (k + 1) / 2; }
/** 胎龄 age（这一圈是第几圈）的单圈多用秒数 */
const tyreLap = (ty, age, w, d) => { const T = F.tyres[ty]; const life = Math.floor(T.life / w); return T.off * d + T.deg * w * age + (age > life ? T.cliff * w * (age - life) : 0); };
/** 这站的磨损倍数：赛道 wear × 单圈长短（真实圈速 ÷ refLap；短圈的站一圈磨得少、能跑的圈数多） */
export const wearOf = (tr) => (tr.wear || 1) * tr.lap / F.sim4.refLap;
const PLAN_MEMO = new Map();
/** 第 n 站干地策略表（按总时间从快到慢）：[{ ty: ['M','H'], at: [进站圈], stops, time }]；只跟赛道有关，算一次 */
export function planTable(n) {
  const tr = F.tracks[n - 1]; const key = `${n}|${tr.wear}|${tr.pitLoss}|${tr.laps}`; if (PLAN_MEMO.has(key)) return PLAN_MEMO.get(key);
  const L = tr.laps; const w = wearOf(tr); const d = tr.lap / F.sim4.refLap; const MIN = 5; const out = [];
  for (const ty of PLANS) {
    let best = null;
    if (ty.length === 2) { for (let a = MIN; a <= L - MIN; a++) { const c = stintCost(ty[0], a, w, d) + stintCost(ty[1], L - a, w, d); if (!best || c < best.c) best = { c, at: [a] }; } }
    else { for (let a = MIN; a <= L - 2 * MIN; a++) for (let b = a + MIN; b <= L - MIN; b++) { const c = stintCost(ty[0], a, w, d) + stintCost(ty[1], b - a, w, d) + stintCost(ty[2], L - b, w, d); if (!best || c < best.c) best = { c, at: [a, b] }; } }
    out.push({ ty, at: best.at, stops: ty.length - 1, time: r2(best.c + (ty.length - 1) * (tr.pitLoss + F.sim4.stopPos * (tr.pass || 0.6))) });   /* 多停一次还要丢位置：超车越难丢得越多 */
  }
  out.sort((x, y) => x.time - y.time); PLAN_MEMO.set(key, out); return out;
}
/** 雨后换回干胎：剩 rem 圈挑哪种（能一套跑完就挑最快的那种，跑不完先上硬胎、再进一次换中） */
function dryAfter(rem, w, d) {
  let best = null; for (const ty of DRY) { if (rem > Math.floor(F.tyres[ty].life / w)) continue; const c = stintCost(ty, rem, w, d); if (!best || c < best.c) best = { c, ty }; }
  return best ? { ty: best.ty, more: null } : { ty: 'H', more: { after: Math.floor(F.tyres.H.life / w * 0.85), ty: 'M' } };
}
const wetTyre = (lvl) => (lvl === 2 ? 'W' : 'I');
const surf = (ty) => (ty === 'I' ? 'I' : ty === 'W' ? 'W' : 'dry');
function simulate4(n, cars, K, seed, boost = 1, wantLaps = false, ver = 4) {   // ver 5（设计156）只把每站状态随机 form 缩小
  const tr = F.tracks[n - 1]; const S = F.sim; const V = F.sim2; const X = F.sim4; const R = rng(`${seed}|v4`); const L = tr.laps; const N = cars.length; const w = wearOf(tr); const dd = tr.lap / X.refLap; const scM = tr.scMul || 1;
  // 天气：开跑前下（整场 / 中途停）、中途开始下，各约 1/3
  const rain = R() < (tr.rainP || 0); const wm = R(); const wa = R(); const wb = R(); const heavy = R() < X.heavyP;
  let wet = null;
  if (rain) {
    const lvl = heavy ? 2 : 1;
    if (wm < 1 / 3) wet = { mode: 'full', from: 1, to: L, lvl };
    else if (wm < 2 / 3) wet = { mode: 'stop', from: 1, to: Math.round(L * (0.25 + 0.35 * wa)), lvl };
    else { const f = Math.round(L * (0.3 + 0.45 * wa)); wet = { mode: 'mid', from: f, to: wb < 0.5 ? L : Math.min(L, f + 8 + Math.floor(wb * 24)), lvl }; }
  }
  const lvlAt = (lap) => (wet && lap >= wet.from && lap <= wet.to ? wet.lvl : 0);
  // 事先抽好（抽的次数固定，跟 boost 无关）
  const scRandOn = R() < V.scRand * scM; const scRandFrom = 2 + Math.floor(R() * (L - 8)); const scLenR = R();
  const vscOn = R() < V.vsc; const vscFrom = 2 + Math.floor(R() * (L - 6)); const vscLen = V.vscLaps[0] + Math.floor(R() * (V.vscLaps[1] - V.vscLaps[0] + 1));
  const redOn = R() < V.red; const redLap = V.redFrom + Math.floor(R() * Math.max(1, L - V.redFrom - V.redTail + 1));
  const penN = poissonInv(R(), V.penMean, V.penMax); const pens0 = [];
  for (let k = 0; k < V.penMax; k++) { const a = R(), b = R(), c = R(); if (k < penN) pens0.push({ lap: 2 + Math.floor(a * (L - 2)), u: b, kindU: c }); }
  pens0.sort((x, y) => x.lap - y.lap);
  const PT = planTable(n); const pick = X.rivalPick;
  const per = cars.map((c, i) => {
    const up = boost !== 1 && i < 2;
    const form = gauss(R); const dR = R(); const dL = R(); const q = gauss(R); const trig = R(); const pu = R(); const pj1 = R(); const pj2 = R(); const re1 = R(); const re2 = R(); const st = gauss(R);
    const base = tr.lap * (1 + S.gap * Math.log(K / Math.max(0.05, c.x))) * (1 + (c.dk || 0)) * (1 + form * (ver >= 5 ? F.sim5.form : S.form)) * (up ? boost : 1);
    const pDnf = up ? 0 : S.dnf * (1 - S.dnfPuCut * Math.min(1, c.pu)) + (rain ? S.dnfRain : 0);
    const f1 = 2 / (L + 1);   // 第一圈退赛概率是别的圈的两倍
    const dnfLap = dR < pDnf * (L + 1) / L ? (dL < f1 ? 1 : 2 + Math.min(L - 2, Math.floor((dL - f1) / (1 - f1) * (L - 1)))) : 0;
    let k = 0; if (i >= 2) { let acc = 0; k = pick.length - 1; for (let j = 0; j < pick.length; j++) { acc += pick[j]; if (pu < acc) { k = j; break; } } }
    const P = PT[Math.min(k, PT.length - 1)]; const jit = (u) => (i < 2 ? 0 : Math.floor(u * (2 * X.pitJit + 1)) - X.pitJit);
    const at = []; P.at.forEach((x, j) => { let v = Math.max(3, Math.min(L - 3, x + jit(j ? pj2 : pj1))); if (j && v < at[j - 1] + 5) v = at[j - 1] + 5; at.push(Math.min(L - 2, v)); });
    const plan = at.map((lap, j) => ({ lap, ty: P.ty[j + 1] }));
    const react = [re1, re2].map((u) => X.react[0] + Math.floor(u * (X.react[1] - X.react[0] + 1)));
    return { base, dnfLap, trig, up, plan, ty0: P.ty[0], react, quali: base * (1 + q * 0.002), st: Math.max(-X.startMax, Math.min(X.startMax, st * X.startSd)) };
  });
  const grid = per.map((_, i) => i).sort((a, b) => per[a].quali - per[b].quali);
  const cum = new Array(N).fill(0); grid.forEach((i, k) => { cum[i] = k * 0.25 + per[i].st; });
  const out = new Array(N).fill(0); const pitN = new Array(N).fill(0); const age = new Array(N).fill(0); const stints = cars.map(() => []);
  const lvl1 = lvlAt(1); const tyre = per.map((p) => (lvl1 ? wetTyre(lvl1) : p.ty0)); const plan = per.map((p) => (lvl1 ? [] : p.plan.slice()));
  const frames = []; const events = []; const pens = []; let npass = 0;
  let sc = null; let vsc = null; let red = null; let chg = 1; let nChg = 0;
  const scLen = (u) => S.scLaps[0] + Math.floor(u * (S.scLaps[1] - S.scLaps[0] + 1));
  const inSc = (lap) => sc && lap >= sc.from && lap <= sc.to; const inVsc = (lap) => vsc && lap >= vsc.from && lap <= vsc.to;
  if (lvl1) events.push({ lap: 0, type: 'rain', lvl: lvl1 });
  if (wantLaps) { const so = grid.slice().sort((a, b) => cum[a] - cum[b]); so.forEach((c, k) => { const g = grid.indexOf(c) - k; if (g) events.push({ lap: 1, type: 'start', car: c, gain: g }); }); }
  const pitEv = new Array(N).fill(null); const pitL = new Array(N).fill(0); const pitH = new Array(N).fill(false);
  const pitTo = (i, ty, lap, half, u1, u2, early = false) => {
    stints[i].push([tyre[i], age[i]]); tyre[i] = ty; age[i] = 0; pitN[i] += 1;
    const loss = (tr.pitLoss + (u1 * 2 - 1) * X.pitVar + (u2 < X.slowP ? X.slow[0] + u1 * (X.slow[1] - X.slow[0]) : 0)) * (half ? 0.5 : 1);
    pitL[i] = loss; pitH[i] = half; pitEv[i] = null;
    if (wantLaps) { const e = { lap, type: 'pit', car: i, tyre: ty, loss: r2(loss), ...(half ? { cheap: true } : {}), ...(early ? { early: true } : {}) }; events.push(e); pitEv[i] = e; } return loss;
  };
  let pi0 = 0;
  for (let lap = 1; lap <= L; lap++) {
    const lv = lvlAt(lap);
    if (lap > 1 && lv !== lvlAt(lap - 1)) { chg = lap; nChg += 1; events.push({ lap, type: lv ? 'rain_on' : 'rain_off', lvl: lv }); }
    if (!sc && scRandOn && lap === scRandFrom && !inVsc(lap)) { sc = { from: lap, to: Math.min(L, lap + scLen(scLenR) - 1) }; if (wantLaps) events.push({ lap, type: 'sc', to: sc.to }); }
    if (!vsc && vscOn && lap === vscFrom && !(sc && vscFrom <= sc.to + 1 && vscFrom + vscLen - 1 >= sc.from - 1)) { vsc = { from: lap, to: Math.min(L, lap + vscLen - 1) }; if (wantLaps) events.push({ lap, type: 'vsc', to: vsc.to }); }
    const slow = inVsc(lap); const scLap = inSc(lap); const half = scLap || slow; const redNow = redOn && !red && lap === redLap;
    const ord = cum.map((_, i) => i).filter((i) => !out[i]).sort((a, b) => cum[a] - cum[b]);
    const t = new Array(N).fill(0); const loss = new Array(N).fill(0); const fol = new Array(N).fill(0); const U1 = new Array(N).fill(0); const U2 = new Array(N).fill(0); pitL.fill(0);
    for (let i = 0; i < N; i++) {
      const g = gauss(R); const u1 = R(); const u2 = R(); fol[i] = X.follow[0] + u1 * (X.follow[1] - X.follow[0]); U1[i] = u1; U2[i] = u2;
      if (out[i]) continue;
      age[i] += 1; const P = per[i];
      const wrong = lv ? (surf(tyre[i]) === 'dry' ? X.wrong[lv === 2 ? 'W_dry' : 'I_dry'] : surf(tyre[i]) !== wetTyre(lv) ? X.wrong[lv === 2 ? 'W_I' : 'I_W'] : 0) : (surf(tyre[i]) === 'dry' ? 0 : X.wrong[surf(tyre[i]) === 'W' ? 'dry_W' : 'dry_I']);
      t[i] = slow ? tr.lap * V.vscMul : P.base * (1 + g * S.lapNoise * (lv ? S.rainMul : 1)) + tyreLap(tyre[i], age[i], w, dd) - X.fuel * (lap - 1) + tr.lap * (X.wetSlow[lv] + wrong);
      // 进站：路面变了（陆续换）> 计划进站（落在安全车 / VSC 里减半）；安全车 / VSC 顺便进站在下面（只在出来那一圈）
      const need = lv ? wetTyre(lv) : null; const mism = lv ? tyre[i] !== need : surf(tyre[i]) !== 'dry';
      if (redNow) { /* 红旗这圈不进站：停下来免费换 */ } else if (mism && lap >= chg + P.react[Math.min(1, Math.max(0, nChg - 1))] && lap < L) {
        if (lv) { loss[i] = pitTo(i, need, lap, half, u1, u2); plan[i] = []; }
        else { const d = dryAfter(L - lap, w, dd); loss[i] = pitTo(i, d.ty, lap, half, u1, u2); plan[i] = d.more ? [{ lap: Math.min(L - 2, lap + d.more.after), ty: d.more.ty }] : []; }
      } else if (!mism && !lv && plan[i].length) {
        const nx = plan[i][0];
        if (lap === nx.lap) {
          plan[i].shift(); loss[i] = pitTo(i, nx.ty, lap, half, u1, u2);
          if (plan[i].length && plan[i][0].lap < lap + 6) plan[i][0] = { ...plan[i][0], lap: Math.min(L - 2, lap + 6) };
        }
      }
    }
    // 超车：后车在前车 1 秒内、每圈快不到这条赛道的门槛就卡住（跟 0.5～1 秒）；进站的不算
    const placed = [];
    for (const i of ord) {
      let x = cum[i] + t[i] + loss[i];
      if (!scLap && !slow && placed.length) {
        for (let k = placed.length - 1; k >= 0; k--) {
          const j = placed[k]; const cj = cum[j] + t[j] + loss[j]; if (cj <= x - fol[i]) break;
          if (loss[i] || loss[j] || cum[j] + t[j] + loss[j] - (cum[i] + t[i] + loss[i]) > 30) continue;
          if (t[j] - t[i] >= (tr.pass || 0.6) && x < cj) { npass += 1; if (wantLaps) events.push({ lap, type: 'pass', car: j, by: i }); continue; }
          if (x < cj + fol[i]) x = cj + fol[i];
          break;
        }
      }
      loss[i] = x - cum[i] - t[i]; placed.push(i); placed.sort((a, b) => (cum[a] + t[a] + loss[a]) - (cum[b] + t[b] + loss[b]));
    }
    for (let i = 0; i < N; i++) {
      if (out[i]) continue; cum[i] += t[i] + loss[i]; const P = per[i];
      if (P.dnfLap === lap) {
        out[i] = lap; stints[i].push([tyre[i], age[i]]); if (wantLaps) events.push({ lap, type: 'dnf', car: i });
        if (!sc && !inVsc(lap) && lap <= L - 2 && P.trig < Math.min(1, V.scOnDnf * scM)) { sc = { from: lap, to: Math.min(L, lap + scLen(P.trig / Math.min(1, V.scOnDnf * scM)) - 1), car: i }; if (wantLaps) events.push({ lap, type: 'sc', to: sc.to, car: i }); }
      }
    }
    // 设计153 补：安全车 / VSC 顺便进站——只在出来的那一圈（退赛引出的安全车就是退赛那圈），用这圈还没挤之前的差距；挤车在后面
    if (!redNow && ((sc && sc.from === lap) || (vsc && vsc.from === lap))) {
      const late = !half;   /* 这圈中途才出的（退赛引出）：这圈按原计划进站的也补成减半 */
      for (let i = 0; i < N; i++) {
        if (out[i]) continue;
        if (pitL[i]) { if (late && !pitH[i]) { const back = pitL[i] / 2; cum[i] -= back; pitL[i] -= back; pitH[i] = true; if (pitEv[i]) { pitEv[i].loss = r2(pitL[i]); pitEv[i].cheap = true; } } continue; }
        if (lv || surf(tyre[i]) !== 'dry' || !plan[i].length) continue;
        const nx = plan[i][0]; if (!(nx.lap > lap && nx.lap - lap <= X.scWindow && age[i] >= X.scMinAge)) continue;
        plan[i].shift(); cum[i] += pitTo(i, nx.ty, lap, true, U1[i], U2[i], true);
        if (plan[i].length && plan[i][0].lap < lap + 6) plan[i][0] = { ...plan[i][0], lap: Math.min(L - 2, lap + 6) };
      }
    }
    while (pi0 < pens0.length && pens0[pi0].lap === lap) {
      const x = pens0[pi0++]; const ok = cum.map((_, i) => i).filter((i) => !out[i] && !per[i].up); if (!ok.length) continue;
      const car = ok[Math.floor(x.u * ok.length)]; const P = V.pens; let acc = 0; let kind = P[P.length - 1];
      for (const k of P) { acc += k.p; if (x.kindU < acc) { kind = k; break; } }
      cum[car] += kind.sec; pens.push({ car, sec: kind.sec, kind: kind.kind, why: kind.why, lap });
      if (wantLaps) events.push({ lap, type: 'pen', car, sec: kind.sec, kind: kind.kind, why: kind.why });
    }
    if (inSc(lap)) {   // 安全车：车队挤在一起；套圈的车回到车队尾巴（解套）
      const run = cum.map((_, i) => i).filter((i) => !out[i]).sort((a, b) => cum[a] - cum[b]); const lead = cum[run[0]];
      run.forEach((i, k) => { cum[i] = lead + k * S.scGap; });
    }
    if (redOn && !red && lap === redLap) {   // 红旗：免费换胎（换成计划的下一种），按名次重新发车
      red = { lap }; if (sc && sc.to > lap) sc.to = lap; if (vsc && vsc.to > lap) vsc.to = lap;
      if (wantLaps) events.push({ lap, type: 'red' });
      const run = cum.map((_, i) => i).filter((i) => !out[i]).sort((a, b) => cum[a] - cum[b]); const lead = cum[run[0]];
      run.forEach((i, k) => { cum[i] = lead + k * (ver >= 5 ? F.sim5.redGap : V.redGap); const nx = lv ? (tyre[i] !== wetTyre(lv) ? { ty: wetTyre(lv) } : null) : surf(tyre[i]) !== 'dry' ? { ty: dryAfter(L - lap, w, dd).ty } : plan[i].shift(); if (nx) { stints[i].push([tyre[i], age[i]]); tyre[i] = nx.ty; age[i] = 0; } });
    }
    if (wantLaps) {
      const o = classify(cum, out); const lead = cum[o[0]]; const pace = lead / lap;
      frames.push({ lap, order: o, gap: o.map((i) => (out[i] ? null : r2(cum[i] - lead))), lapsDown: o.map((i) => (out[i] ? 0 : Math.floor((cum[i] - lead) / pace))), tyre: o.map((i) => tyre[i]), age: o.map((i) => age[i]), pits: o.map((i) => pitN[i]), out: o.map((i) => out[i] || 0), ...(lv ? { wet: lv } : {}), ...(inVsc(lap) ? { vsc: true } : {}), ...(inSc(lap) ? { sc: true } : {}), ...(red && red.lap === lap ? { red: true } : {}) });
    }
  }
  for (let i = 0; i < N; i++) if (!out[i]) stints[i].push([tyre[i], age[i]]);
  const st2 = stints.map((a) => a.filter((x) => x[1] > 0));
  const order = classify(cum, out);
  return { order, out: order.map((i) => out[i] || 0), time: order.map((i) => (out[i] ? null : r2(cum[i]))), rain, wet, sc, vsc, red, pens, grid, qtime: per.map((p) => Math.round(p.quali * 1000) / 1000), stints: st2, npass, myPlan: [0, 1].map((i) => ({ ty0: per[i].ty0, plan: per[i].plan.map((x) => ({ ...x })) })), ...(wantLaps ? { frames, events } : {}) };
}
// ---------- 设计151 排位赛（正赛前 10 分钟；Q1 2 分钟 / Q2 1.5 分钟 / Q3 1.5 分钟；名次 = 结果里存的 grid） ----------
const QM = 60e3;
export const QUALI = { lead: 10 * QM, q: [2 * QM, 1.5 * QM, 1.5 * QM], cut: [6, 6], noise: 0.004 };
/** 第 n 站排位赛开始 = 正赛开跑 − 10 分钟 */
export const qualiAt = (S, n) => raceAt(S, n) - QUALI.lead;
/** 这一季自己拿了几次杆位（只算有 grid 的站） */
export const polesOf = (S) => S.results.filter((r) => r.grid && r.grid[0] < 2).length;
/** 排位赛：{ at, end, sessions: [{ q, start, end, cars[按这节名次], best[秒，同顺序], out[这节被淘汰的，按 grid 顺序] }], grid, pole }；
 *  Q3 最快圈 = 这台车的排位单圈（qtime），Q1 / Q2 = qtime × (1 + 小随机)，被淘汰的正好是 grid 最后 6 名（Q1 17～22、Q2 11～16），名次跟 grid 一致。
 *  种子算、不改存档；这站还没算（排位赛开始前）或老结果（没有 grid）返回 null */
export function qualiOf(s, n) {
  const S = season(s); if (!S) return null; const r = S.results[n - 1]; if (!r || !r.grid) return null;
  return qualiFrom(r, qualiAt(S, n));
}
export function qualiFrom(r, at) {
  const G = r.grid; const R = rng(`${r.seed}|quali`); const pos = new Array(G.length); G.forEach((c, k) => { pos[c] = k; });
  const noisy = (c) => r.qtime[c] * (1 + R() * QUALI.noise);
  const raw = [G.map(noisy), G.map(noisy)];   // 先抽好（顺序固定）：Q1、Q2 每台一个
  const sessions = []; let alive = G.slice(); let start = at;
  for (let q = 1; q <= 3; q++) {
    const end = start + QUALI.q[q - 1]; const best = {};
    if (q === 3) for (const c of alive) best[c] = r.qtime[c];
    else {
      const keep = alive.length - QUALI.cut[q - 1]; const outs = alive.slice(keep); const ins = alive.slice(0, keep);
      let prev = -Infinity; for (const c of outs) { const v = Math.max(raw[q - 1][pos[c]], prev + 0.001, r.qtime[c]); best[c] = v; prev = v; }   // 淘汰的按 grid 顺序越来越慢
      const cutT = best[outs[0]]; for (const c of ins) best[c] = Math.min(raw[q - 1][pos[c]], cutT - 0.001 - (keep - 1 - pos[c]) * 1e-6);
    }
    const cars = alive.slice().sort((a, b) => best[a] - best[b] || pos[a] - pos[b]);
    const keep = q < 3 ? alive.length - QUALI.cut[q - 1] : alive.length;
    sessions.push({ q, start, end, cars, best: cars.map((c) => Math.round(best[c] * 1000) / 1000), out: q < 3 ? alive.slice(keep) : [] });
    alive = alive.slice(0, keep); start = end;
  }
  return { at, end: start, sessions, grid: G.slice(), pole: G[0] };
}
/** 跑完的按总时间，退赛的排后面（跑得圈数多的在前） */
function classify(cum, out) { return cum.map((_, i) => i).sort((a, b) => ((out[a] ? 1 : 0) - (out[b] ? 1 : 0)) || (out[a] && out[b] ? (out[b] - out[a]) || (cum[a] - cum[b]) : cum[a] - cum[b])); }
export const pointsOf = (pos) => F.points[pos - 1] || 0;   // pos 从 1 起
export const teamOfCar = (c) => (c < 2 ? 'me' : F.rivals[(c - 2) >> 1].id);

/** 积分榜：races = 结果列表（只算传进来的） */
export function table(results) {
  const team = { me: { id: 'me', pts: 0, wins: 0, best: 99 } }; for (const r of F.rivals) team[r.id] = { id: r.id, pts: 0, wins: 0, best: 99 };
  const drv = Array.from({ length: CARS }, (_, c) => ({ car: c, team: teamOfCar(c), pts: 0, wins: 0, best: 99 }));
  for (const r of results) r.order.forEach((c, k) => { const p = pointsOf(k + 1); const T = team[teamOfCar(c)]; T.pts += p; drv[c].pts += p; if (k === 0) { T.wins += 1; drv[c].wins += 1; } T.best = Math.min(T.best, k + 1); drv[c].best = Math.min(drv[c].best, k + 1); });
  const cmp = (a, b) => b.pts - a.pts || b.wins - a.wins || a.best - b.best;
  const teams = Object.values(team).sort(cmp); teams.forEach((x, i) => { x.rank = i + 1; });
  const drivers = drv.sort(cmp); drivers.forEach((x, i) => { x.rank = i + 1; });
  return { teams, drivers };
}

/** 第 n 站开跑：按那一刻的套件算好结果存下来（玩家 6 样都到冠军线时，最后几站没锁定冠军就保住 1-2） */
function runRace(s, S, n) {
  const cars = carsFor(S, n, S.parts); const seed = `${S.seed}|R${n}`;
  let boost = 1; let res = simulate(n, cars, S.K, seed);
  if (n >= F.sim.fixFrom && atLine(S)) {
    const st = table(S.results).teams; const me = st.find((x) => x.id === 'me').pts; const top = Math.max(...st.filter((x) => x.id !== 'me').map((x) => x.pts));
    const clinched = me - top > (F.points[0] + F.points[1]) * (RACES - n + 1);
    const oneTwo = (r) => r.order[0] < 2 && r.order[1] < 2;
    if (!clinched && !oneTwo(res)) for (const b of F.sim.fixBoost) { boost = b; res = simulate(n, cars, S.K, seed, b); if (oneTwo(res)) break; }
  }
  const rec = { n, at: raceAt(S, n), seed, boost, simVer: SIM_VER, cars, order: res.order, out: res.out, time: res.time, rain: res.rain, sc: res.sc, vsc: res.vsc, red: res.red, pens: res.pens, grid: res.grid, qtime: res.qtime, ...(res.stints ? { stints: res.stints, wet: res.wet } : {}) };   // 设计150：simVer 2，老的没有 = 1；设计151：grid 发车顺序（= 排位名次）、qtime 每台车排位单圈（秒）
  rec.say = [0, 1].map((c) => { const k = res.order.indexOf(c); return pickSay(s, c, sayTier(k + 1, !!res.out[k]), `${seed}|say${c}`); });   // 人物04：两位车手赛后一句（开跑时就挑好，离线一样）
  S.results.push(rec);
  return rec;
}

// ---------- 套件价钱、预算、车队经理 ----------
const span = (S, k) => S.line[k] - F.start;
/** 原价累计：从 100 升到 v 要花多少（冠军线 = cost × K；g(u) = (u + u²)/2，越往上每点越贵） */
export const costTo = (S, k, v) => { const u = (v - F.start) / span(S, k); return PART[k].cost * S.K * (u + u * u) / 2; };
/** 车队经理少花多少（0～）：本事 × 15%（本事 = 智慧 + 管理 平均 ÷ 100 × 效率 × 对口 1.1；不算刚换人那 10 分钟） */
export function discount(s, t = s._t != null ? s._t : Date.now()) {
  const who = holder(s, POST); if (!isSec(who) || !s.secs || !s.secs[who]) return 0;
  const pw = mainAttr(s, who, POST) / 100 * efficiency(s, who, null, t) * (bestFor(who, POST) ? 1.1 : 1);
  return pw * F.mgrDiscount;
}
export const hasMgr = (s) => { const w = holder(s, POST); return isSec(w) && !!(s.secs && s.secs[w]); };
/** 把 k 从 v 升 m 点要多少钱（按车队经理折扣） */
export const rawCost = (S, k, v, m, d) => (costTo(S, k, v + m) - costTo(S, k, v)) * (1 - d);
export const upCost = (s, S, k, v, m = 1, d = discount(s)) => Math.ceil(rawCost(S, k, v, m, d) * 100 - 1e-6) / 100;
/** 今年夺冠（6 样都升到冠军线）还要多少（按她的能力算好） */
export function needToLine(s, S = season(s), parts = S.parts) {
  const d = discount(s); return Math.ceil(KEYS.reduce((a, k) => a + Math.max(0, costTo(S, k, S.line[k]) - costTo(S, k, Math.min(parts[k], S.line[k]))), 0) * (1 - d) * 100 - 1e-6) / 100;
}
/** 原价把 6 样从 100 升到冠军线合计（= 30 亿 × K） */
export const fullCost = (S) => r2(KEYS.reduce((a, k) => a + costTo(S, k, S.line[k]), 0));
/** 车队经理按冠军线均衡升：每次补离冠军线最远的（按比例），钱不够升下一点就看别的，都升不动为止。dry：只算不改（parts、budget 用拷贝） */
export function autoPlan(s, S, parts, budget, d = discount(s)) {
  const P = { ...parts }; let left = budget; let spent = 0; let pts = 0;
  for (let guard = 0; guard < 20000; guard++) {
    const cand = KEYS.filter((k) => P[k] < S.line[k]).sort((a, b) => (P[a] / S.line[a]) - (P[b] / S.line[b]));
    let did = false;
    for (const k of cand) { const c = rawCost(S, k, P[k], 1, d); if (c <= left + 0.01) { P[k] += 1; left -= c; spent += c; pts += 1; did = true; break; } }
    if (!did) break;
  }
  return { parts: P, left: Math.max(0, r2(left)), spent: r2(spent), pts };
}
function autoUp(s, S) {
  if (!hasMgr(s) || !(S.budget > 0) || atLine(S)) return null;
  const p = autoPlan(s, S, S.parts, S.budget); if (!p.pts) return null;
  S.parts = p.parts; S.budget = p.left; S.spent = r2(S.spent + p.spent); S.upPts += p.pts;
  return p;
}
/** 给预算 / 追加预算：个人现金一次划给车队；有车队经理马上按冠军线升 */
export function giveBudget(s, amount, t = Date.now()) {
  const S = season(s); if (!S) return { ok: false, why: '还没有车队' };
  const a = r2(+amount || 0); if (!(a > 0)) return { ok: false, why: '填个金额' };
  if (!canPayMust(s, 'personal', a)) return { ok: false, why: `个人现金还差 ${fmt(a - freeCash(s))}` };
  if (!pay(s, { wallet: 'personal', cat: 'f1_budget', amount: a, party: s.f1.team.name, note: `F1 第 ${S.no} 赛季预算${S.given > 0 ? '（追加）' : ''}` }, t)) return { ok: false, why: '个人现金不够' };
  S.budget = r2(S.budget + a); S.given = r2(S.given + a);
  const up = autoUp(s, S); recalc(s);
  return { ok: true, up, budget: S.budget };
}
/** 自己点升级（车队经理空着时原价；有她就按她的折扣）：从车队预算里扣 */
export function upgrade(s, k, m = 1, t = Date.now()) {
  const S = season(s); if (!S || !PART[k]) return { ok: false, why: '没有这个套件' };
  const c = upCost(s, S, k, S.parts[k], m); if (S.budget < c - 1e-6) return { ok: false, why: `车队预算不够（要 ${fmt(c)}，还剩 ${fmt(S.budget)}），先追加预算` };
  S.budget = r2(S.budget - c); S.spent = r2(S.spent + c); S.parts[k] += m; S.upPts += m; recalc(s);
  return { ok: true, cost: c };
}
/** 「这些钱大概能拿第 X」：按她会怎么升，把今年剩下的站各模拟 5 遍取中位数（只算不改） */
export function predictRank(s, extra = 0) {
  const S = season(s); if (!S) return null;
  const parts = hasMgr(s) ? autoPlan(s, S, S.parts, S.budget + extra).parts : S.parts;
  const ranks = [];
  for (let k = 0; k < 5; k++) {
    const res = S.results.slice();
    for (let n = S.results.length + 1; n <= RACES; n++) { const r = simulate(n, carsFor(S, n, parts), S.K, `${S.seed}|P${k}|R${n}`); res.push({ order: r.order }); }
    ranks.push(table(res).teams.find((x) => x.id === 'me').rank);
  }
  return ranks.sort((a, b) => a - b)[2];
}

// ---------- 钱：奖金、赞助、估值 ----------
const lin = (top, last, rank) => top - (top - last) * (Math.min(11, Math.max(1, rank)) - 1) / (CARS / 2 - 1);
export const prizeOf = (rank) => r2(lin(F.money.prizeTop, F.money.prizeLast, rank));
export const sponsorBase = (rank) => r2(lin(F.money.sponsorTop, F.money.sponsorLast, rank));
/** 属性系数 = 0.5 + 0.5 × (气场 + 人脉) / 200（设计138 100 分制） */
export const sponsorK = (s) => { const b = bossAttrs(s); return r4(0.5 + 0.5 * ((b.aura || 0) + (b.network || 0)) / 200); };
/** 设计139b 第四节（12-03 Arvin 改定）：车队估值固定 = 入场费 32 亿，不乘、不累加（每年的奖金 + 赞助 − 花费本来就在个人现金里） */
export const valuation = (s) => (hasTeam(s) ? F.entryFee : 0);

/** 赛季末：奖金 + 赞助进个人现金，剩下的预算退回，算净赚和估值，记历史（颁奖框用 f1.award） */
function closeSeason(s, S, t) {
  const X = s.f1; const st = table(S.results); const me = st.teams.find((x) => x.id === 'me');
  const rank = me.rank; const prize = prizeOf(rank); const sb = sponsorBase(rank); const k = sponsorK(s); const sponsor = r2(sb * k);
  receive(s, { wallet: 'personal', cat: 'f1_prize', amount: prize, party: F.contract.fom, note: `${X.team.name} 第 ${S.no} 赛季车队第 ${rank} 名奖金` }, t);
  receive(s, { wallet: 'personal', cat: 'f1_sponsor', amount: sponsor, party: '赞助商', note: `第 ${S.no} 赛季赞助（基础 ${fmt(sb)} × 属性系数 ${k}）` }, t);
  const refund = r2(S.budget); if (refund >= 0.01) receive(s, { wallet: 'personal', cat: 'f1_refund', amount: refund, party: X.team.name, note: `第 ${S.no} 赛季没花完的预算退回` }, t);
  S.budget = 0;   // 退回了，车队账上清零（不然身价里预算和退回的现金算两遍）
  const net = r2(prize + sponsor - S.spent); X.lastNet = net;
  const champion = rank === 1;
  const races = S.results.map((r) => [r.n, r.order.indexOf(0) + 1, r.order.indexOf(1) + 1, r.out[r.order.indexOf(0)] ? 1 : 0, r.out[r.order.indexOf(1)] ? 1 : 0]);
  const h = { no: S.no, K: S.K, rank, points: me.pts, wins: me.wins, poles: polesOf(S), prize, sponsor, sponsorBase: sb, sponsorK: k, fromAttr: r2(sponsor - sb * 0.5), given: S.given, spent: S.spent, refund, net, champion, atLine: atLine(S), parts: { ...S.parts }, line: { ...S.line }, races, teams: st.teams.map((x) => [x.id, x.pts]), at: t };
  X.history.push(h);
  X.award = { ...h, value: valuation(s), champStory: champion, seen: false };   // champStory：冠军那年颁奖前先播冠军剧情（championScene），播完 markChampion
  addMsg(s, { kind: 'system', type: 'f1_season', title: `${X.team.name} 第 ${S.no} 赛季：车队第 ${rank} 名${champion ? '，世界冠军！' : ''}`,
    body: [`奖金 ¥${fmt(prize)}（车队第 ${rank} 名）`, `赞助 ¥${fmt(sponsor)}（基础 ¥${fmt(sb)} × 属性系数 ${k}，气场 + 人脉多带来 ¥${fmt(h.fromAttr)}）`, `今年花了 ¥${fmt(S.spent)}${refund >= 0.01 ? `，没花完的 ¥${fmt(refund)} 退回个人现金` : ''}；净赚 ¥${fmt(net)}；车队估值 ¥${fmt(valuation(s))}（入场费）`].join('\n') }, t);
  recalc(s);
  return h;
}

/** 宋糖糖进来以后自动坐上车队经理（只接一次；她要先加入，main.js checkJoins 播应聘剧情） */
function seatMgr(s, t) {
  const X = s.f1; if (!X || !X.mgrPending) return false;
  if (!s.secs || !s.secs[MGR_ID]) return false;
  X.mgrPending = false;
  if (!holder(s, POST)) assign(s, POST, MGR_ID, t);
  if (S0(s)) autoUp(s, S0(s));
  return true;
}
const S0 = (s) => season(s);

/** 每秒 / 离线回来：开跑的站算结果、赛季末结算、开新赛季；车队经理有预算就接着升。返回这次新出的 { races: [n…], closed: [赛季历史…], seated } */
export function tickF1(s, t = Date.now()) {
  const X = f1(s); if (!X || !X.team) return null;
  const out = { races: [], closed: [], seated: seatMgr(s, t) };
  for (let guard = 0; guard < 400; guard++) {
    const S = X.season;
    if (S.results.length < RACES && qualiAt(S, S.results.length + 1) <= t) { /* 设计151：排位赛开始（正赛前 10 分钟）就把这站算好（排位名次 = 发车顺序，要先有） */ autoUp(s, S); out.races.push(runRace(s, S, S.results.length + 1).n); continue; }
    if (S.results.length >= RACES && seasonEnd(S) <= t) { out.closed.push(closeSeason(s, S, seasonEnd(S))); X.lastRace = { season: S.no, n: RACES, K: S.K, end: seasonEnd(S), rec: S.results[RACES - 1] }; newSeason(s, raceAt(S, RACES)); continue; }   // 设计146：上赛季最后一站留一份给重放
    break;
  }
  if (X.season) autoUp(s, X.season);
  return out;
}

// ---------- 接口（给开发2） ----------
/** 下一站 / 正在跑的站：{ n, at, end, track, live, night, dur, lapMs } */
export function nextRace(s, t = Date.now()) {
  const S = season(s); if (!S) return null;
  for (let n = 1; n <= RACES; n++) if (raceEnd(S, n) > t) return { season: S.no, n, qualiAt: qualiAt(S, n), quali: qualiAt(S, n) <= t && raceAt(S, n) > t, at: raceAt(S, n), end: raceEnd(S, n), track: F.tracks[n - 1], live: raceAt(S, n) <= t, night: isNight(raceAt(S, n)), dur: durMs(n), lapMs: lapMs(n) };
  return null;
}
/** 第 n 站存下的结果（跑完才给；live: true 时也给，直播用）：{ n, at, order[车号下标], out[第几圈退赛 0 = 完赛], time[秒], rain, sc, points[], me: [林骁名次, 秦朗名次] } */
export function resultOf(s, n, t = Date.now(), { live = false } = {}) {
  const S = season(s); if (!S) return null; const r = S.results[n - 1]; if (!r) return null;
  if (!live && raceEnd(S, n) > t) return null;
  return resultFrom(r);
}
const resultFrom = (r) => ({ n: r.n, at: r.at, simVer: r.simVer || 1, order: r.order, out: r.out, time: r.time, rain: r.rain, sc: r.sc, vsc: r.vsc || null, red: r.red || null, pens: r.pens || [], wet: r.wet || null, stints: r.stints || null, points: r.order.map((_, k) => pointsOf(k + 1)), me: [r.order.indexOf(0) + 1, r.order.indexOf(1) + 1], say: r.say });
const lapsFrom = (n, r, K) => { const x = simulate(n, r.cars, K, r.seed, r.boost, true, r.simVer || 1); return { n, simVer: r.simVer || 1, laps: F.tracks[n - 1].laps, lapMs: lapMs(n), lapSec: F.tracks[n - 1].lap, frames: x.frames, events: x.events, rain: x.rain, sc: x.sc, vsc: x.vsc || null, red: x.red || null, pens: x.pens || [], order: x.order, wet: x.wet || null, stints: x.stints || null }; };
/** 第 n 站每圈数据（用存下的种子和输入重放，跟结果一样）：{ laps, lapMs, lapSec, frames: [{ lap, order, gap(秒，差第一), tyre, pits, out }], events: [{ lap, type: rain|sc|pit|dnf, car }] } */
/** 设计153 补：这站我们两台车开跑时定的轮胎计划（最快那套，跟 simulate 第 4 版用的一样；下雨 / 安全车临时改的不算）：
 *  [{ stops, stints: [{ tyre, toLap }] }, 同上]；没有赛季、站号不对、或这站是老版本（simVer < 4）算的 → null */
export function planOf(s, n) {
  const S = season(s); if (!S || !(n >= 1 && n <= RACES)) return null; const r = S.results[n - 1]; if (r && (r.simVer || 1) < 4) return null;
  const L = F.tracks[n - 1].laps; const P = planTable(n)[0]; const at = [];
  P.at.forEach((x, j) => { let v = Math.max(3, Math.min(L - 3, x)); if (j && v < at[j - 1] + 5) v = at[j - 1] + 5; at.push(Math.min(L - 2, v)); });
  const one = () => ({ stops: at.length, stints: P.ty.map((ty, j) => ({ tyre: ty, toLap: j < at.length ? at[j] : L })) });
  return [one(), one()];
}
export function laps(s, n) {
  const S = season(s); if (!S) return null; const r = S.results[n - 1]; if (!r) return null;
  return lapsFrom(n, r, S.K);
}
// ---------- 设计146 重放（只读，不改存档：不加积分、不动 results / award / 冠军剧情、不发钱） ----------
/** 能重放的那一站的存档记录：本赛季已经跑完的任一站，或上赛季最后一站（s.f1.lastRace）；正在跑 / 没跑 / 更早的赛季 → null */
function replayRec(s, season0, n, t) {
  const S = season(s); if (!S) return null;
  if (season0 === S.no) { const r = S.results[n - 1]; return r && raceEnd(S, n) <= t ? { r, K: S.K } : null; }
  const L = s.f1.lastRace; return L && L.season === season0 && L.n === n ? { r: L.rec, K: L.K } : null;
}
/** 重放：{ season, n, track, ...laps() 一样的每圈数据, result: resultOf() 一样的结果（含车手两句 say）, night }；不能重放返回 null */
export function replayOf(s, { season: season0, n } = {}, t = Date.now()) {
  const x = replayRec(s, season0, n, t); if (!x) return null;
  return { season: season0, track: F.tracks[n - 1], night: isNight(x.r.at), ...lapsFrom(n, x.r, x.K), result: resultFrom(x.r) };
}
/** 上一场：本赛季最近跑完那站；本赛季还一站没跑完 → 上赛季第 24 站（lastRace）；都没有 → null */
export function lastReplay(s, t = Date.now()) {
  const S = season(s); if (!S) return null;
  for (let n = S.results.length; n >= 1; n--) if (raceEnd(S, n) <= t) return { season: S.no, n };
  const L = s.f1.lastRace; return L ? { season: L.season, n: L.n } : null;
}
/** 直播进度：第几圈（1 起）和这一圈走了多少（0～1） */
export function liveLap(s, n, t = Date.now()) {
  const S = season(s); if (!S) return null; return lapAt(n, t - raceAt(S, n), (S.results[n - 1] || {}).red);
}
/** 开跑后 e 毫秒在第几圈（设计150：红旗那圈跑完暂停 1 圈的时间，paused: true；之后往后顺延） */
export function lapAt(n, e, red = null) {
  if (e < 0) return null; const L = F.tracks[n - 1].laps; const lm = lapMs(n); const end = durMs(n) + (red ? lm : 0);
  if (e >= end - 1e-3) return { lap: L, frac: 1, done: true };   /* 毫秒浮点误差：raceEnd 那一刻算跑完 */
  if (red) { const a = red.lap * lm; if (e >= a && e < a + lm) return { lap: red.lap, frac: 1, done: false, paused: true, pauseLeft: a + lm - e }; if (e >= a + lm) e -= lm; }
  return { lap: Math.floor(e / lm) + 1, frac: (e % lm) / lm, done: false };
}
/** 积分榜（只算到 t 已经跑完的站）：{ teams: [{ id, pts, wins, rank }], drivers: [{ car, team, pts, wins, rank }] } */
export const standings = (s, t = Date.now()) => { const S = season(s); return S ? table(S.results.filter((r) => raceEnd(S, r.n) <= t)) : null; };
/** 车号下标 → 车手 { name, code, no, team, color } */
export function carInfo(s, c) {
  if (c < 2) { const d = F.drivers[c]; return { name: d.name, code: d.code, no: d.no, team: hasTeam(s) ? s.f1.team.name : F.defaultName, color: teamColor(s).main, accent: teamColor(s).accent, me: true }; }
  const T = F.rivals[(c - 2) >> 1]; const d = T.drivers[(c - 2) & 1]; return { name: d[0], code: d[1], no: d[2], team: T.name, color: T.color, me: false };
}
export const teamInfo = (s, id) => (id === 'me' ? { id, name: s.f1.team.name, color: teamColor(s).main, accent: teamColor(s).accent } : (() => { const T = F.rivals.find((x) => x.id === id); return { id, name: T.name, color: T.color }; })());
/** 6 个套件：现在值 / 冠军线 / 进度 / 再升 1 点要多少 */
export function partsView(s) {
  const S = season(s); if (!S) return []; const d = discount(s);
  return F.parts.map((p) => ({ key: p.key, name: p.name, what: p.what, v: S.parts[p.key], line: S.line[p.key], base: p.base, pct: S.parts[p.key] / S.line[p.key], next: upCost(s, S, p.key, S.parts[p.key], 1, d) }));
}
/** 预算框用：{ need（夺冠还要）, full（原价从 100 到冠军线）, K, vsBase（冠军线比基础高 / 低几 %）, budget, given, spent, discount, mgr } */
export function budgetView(s) {
  const S = season(s); if (!S) return null;
  return { season: S.no, need: needToLine(s), full: fullCost(S), K: S.K, vsBase: Math.round((S.K - 1) * 100), budget: S.budget, given: S.given, spent: S.spent, discount: discount(s), mgr: holder(s, POST), atLine: atLine(S) };
}
// ---------- 人物04：车手赛后一句、冠军剧情 ----------
export const SAY_TIERS = ['夺冠', '领奖台', '积分', '没积分', '退赛'];
/** 档：夺冠 第 1、领奖台 2～3、积分 4～10、没积分 11 以后、退赛 */
export const sayTier = (pos, dnf = false) => (dnf ? '退赛' : pos === 1 ? '夺冠' : pos <= 3 ? '领奖台' : pos <= 10 ? '积分' : '没积分');
export const sayPool = (c, tier) => STORY.车手赛后[F.drivers[c].id][tier];
/** 这档 8 句里按种子挑一句，跟这位车手上一站说的不重样（记在 s.f1.lastSay） */
function pickSay(s, c, tier, seed) {
  const X = s.f1; X.lastSay = X.lastSay || {}; const id = F.drivers[c].id;
  const pool = sayPool(c, tier).filter((x) => x !== X.lastSay[id]); const line = pool[Math.floor(rng(seed)() * pool.length)];
  X.lastSay[id] = line; return line;
}
/** 车手赛后一句（随手取，不记）：i 0 林骁 / 1 秦朗 */
export function driverLine(i, pos, dnf = false, rnd = Math.random) { const a = sayPool(i, sayTier(pos, dnf)); return a[Math.floor(rnd() * a.length) % a.length]; }
/** 第 n 站两位车手的赛后一句：[林骁, 秦朗]（开跑时挑好存在结果里） */
export const driverSay = (s, n) => { const S = season(s); const r = S && S.results[n - 1]; return r ? r.say : null; };
/** 冠军剧情：拿车队世界冠军那年、颁奖框之前播（每次夺冠都播）；没有要播的返回 null。steps：「」开头是宋糖糖说的（她不在就旁白），其余旁白；{车队} 换成车队名 */
export function championScene(s) {
  const a = s.f1 && s.f1.award; if (!a || !a.champStory) return null;
  const C = STORY.冠军剧情; const nm = s.f1.team.name; const who = s.secs && s.secs[MGR_ID] ? MGR_ID : 'narr';
  return { season: a.no, bg: C.bg, sec: who === 'narr' ? null : who, title: `${nm} · 世界冠军`, steps: C.lines.map((x) => { const text = x.replace(/\{车队\}/g, nm); return { who: text.startsWith('「') ? who : 'narr', text }; }) };
}
/** 冠军剧情播完记一笔（这年不再播） */
export const markChampion = (s) => { if (s.f1 && s.f1.award) s.f1.award.champStory = false; };
/** 来应聘那场（开发2 接）：{ bg, steps }，{车队} 换好 */
export function hireScene(s) { const C = STORY.来应聘; const nm = hasTeam(s) ? s.f1.team.name : F.defaultName; const L = Array.isArray(C) ? C : C.lines; return { bg: C.bg || 'bg_f1_paddock', steps: L.map((x) => { const text = x.replace(/\{车队\}/g, nm); return { who: text.startsWith('「') ? MGR_ID : 'narr', text }; }) }; }
export const history = (s) => (s.f1 && s.f1.history) || [];
export const award = (s) => (s.f1 && s.f1.award && !s.f1.award.seen ? s.f1.award : null);
export const ackAward = (s) => { if (s.f1 && s.f1.award) s.f1.award.seen = true; };
/** 荣誉墙：每年一个杯（1 金、2 银、3 铜、其他奖牌） */
export const trophies = (s) => history(s).map((h) => ({ no: h.no, rank: h.rank, cup: h.rank === 1 ? 'f1_trophy_gold' : h.rank === 2 ? 'f1_trophy_silver' : h.rank === 3 ? 'f1_trophy_bronze' : 'f1_trophy_plaque' }));

// 身价：车队估值 + 车队里还没花的预算（预算是从个人现金划过去的，赛季末退回）
addAssetHook({ value: (s) => (hasTeam(s) ? valuation(s) + ((season(s) && season(s).budget) || 0) : 0), count: (s) => (hasTeam(s) ? 1 : 0) });
// 设计152 老存档：当前赛季对手实力按真实排序重算（从下一站起），只做一次；已经跑完的站不动
addLoadFix((s) => { const S = s && s.f1 && s.f1.season; if (!S || S.rv152) return; const old = S.rivals; S.rivals = rivalCoefs(rng(`${S.seed}|r152`)); if (old) S.rivals.forEach((r, i) => { if (old[i]) r.p = old[i].p; }); S.rv152 = true; });

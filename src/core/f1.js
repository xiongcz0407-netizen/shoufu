// 设计139 / 139b F1 车队（开发1）：入场（商界名流、32 亿个人现金、合同）、车队名和颜色、赛季（2026 原版 24 站、开跑固定 8:00 / 12:30 / 19:00 / 22:30 手机本地时间，赛季跟着玩家走）、
// 6 个套件（每季从 100 起；冠军线 = 基础值 × 每年随机 0.9～1.2；越往上每点越贵）、对手 10 支、比赛按种子开跑时算好（存结果，每圈数据用种子重放）、积分 25-18-…-1、
// 「6 样都到冠军线必拿车队冠军」、预算（个人现金划给车队，车队经理自动均衡升、满分少花 15%，可追加，赛季末退回）、奖金 + 赞助赛季末进个人现金、车队估值进身价。
// 界面（资产页「车队」、直播、历史、荣誉墙、颁奖框、开跑提醒）开发2 做；给开发2 的接口见文件尾「接口」和状态文档。
import F from '../config/f1.json?v=0f4123e7' with { type: 'json' };
import STORY from '../config/f1_story.json?v=0f4123e7' with { type: 'json' };   // 人物04：设计/剧情/F1剧情.json 的拷贝（来应聘、冠军剧情、车手赛后）；剧情改了要重新拷
import { pay, receive, canPayMust } from './ledger.js?v=0f4123e7';
import { addContract } from './contracts.js?v=0f4123e7';
import { holder, isSec, assign, mainAttr, efficiency, bestFor } from './posts.js?v=0f4123e7';
import { addAssetHook, recalc } from './assets.js?v=0f4123e7';
import { bossAttrs } from './boss.js?v=0f4123e7';
import { addMsg } from './inbox.js?v=0f4123e7';
import { SEC_BY_ID } from '../config/secretaries.js?v=0f4123e7';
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
  const ord = F.rivals.map((_, i) => i);
  for (let i = 0; i < ord.length - 1; i++) if (R() < SIM.swapP) [ord[i], ord[i + 1]] = [ord[i + 1], ord[i]];   // 每年随机打乱一点
  const rivals = F.rivals.map(() => null);
  ord.forEach((ri, rank) => {
    const coef = rank === 0 ? 1 : Math.min(0.995, Math.max(SIM.coefMin, 1 - (1 - SIM.coefMin) * rank / (ord.length - 1) + (R() * 2 - 1) * SIM.coefJitter));
    rivals[ri] = { id: F.rivals[ri].id, coef: r4(coef), p: r4(SIM.rampP[0] + (SIM.rampP[1] - SIM.rampP[0]) * R()) };
  });
  X.season = { no: X.no, seed, K, line, times: slotsAfter(after, RACES), parts: Object.fromEntries(KEYS.map((k) => [k, F.start])), budget: 0, given: 0, spent: 0, upPts: 0, rivals, results: [] };
  return X.season;
}
export const raceAt = (S, n) => S.times[n - 1];
/** 这站结束：开跑 + 时长（设计150：出过红旗再 + 1 圈的暂停，按存下的结果算） */
export const raceEnd = (S, n) => S.times[n - 1] + durMs(n) + (S.results[n - 1] && S.results[n - 1].red ? lapMs(n) : 0);
export const seasonEnd = (S) => raceEnd(S, RACES);
/** 套件都到冠军线了吗 */
export const atLine = (S, parts = S.parts) => KEYS.every((k) => parts[k] >= S.line[k]);

/** 对手第 n 站时的套件值：从 100 按自己的节奏（1 − (1 − n/24)^p，前面升得快）升到赛季末 = 冠军线 × 系数（最强那支 = 冠军线） */
export function rivalParts(S, i, n) {
  const r = S.rivals[i]; const f = 1 - Math.pow(1 - n / RACES, r.p);
  return Object.fromEntries(KEYS.map((k) => { const end = Math.max(F.start, Math.round(S.line[k] * r.coef)); return [k, F.start + (end - F.start) * f]; }));
}
/** 这站的赛道表现：看重的套件 ×2 加权，按基础冠军线折算（到冠军线 = K） */
export function strength(tr, parts) {
  let a = 0, w = 0; for (const p of F.parts) { const k = (tr.focus || []).includes(p.key) ? F.sim.focusW : 1; a += k * parts[p.key] / p.base; w += k; }
  return a / w;
}
/** 第 n 站 22 辆车的输入（表现 x、动力单元到冠军线的比例 pu、车手 skill）：0、1 是玩家两辆，2+2i、3+2i 是第 i 支对手 */
function carsFor(S, n, parts) {
  const tr = F.tracks[n - 1]; const cars = [];
  const me = { x: r4(strength(tr, parts)), pu: r4(parts.pu / S.line.pu) };
  cars.push({ ...me, skill: 0 }, { ...me, skill: 1 });
  F.rivals.forEach((_, i) => { const rp = rivalParts(S, i, n); const c = { x: r4(strength(tr, rp)), pu: r4(rp.pu / S.line.pu) }; cars.push({ ...c, skill: 0 }, { ...c, skill: 1 }); });
  return cars;
}

// ---------- 单站模拟（同样的输入 + 种子 = 同样的每圈、同样的结果） ----------
const TYRE_START = ['S', 'M'];
/** 单站模拟：ver 2（设计150，现在用的）/ 1（老的，老结果重放用，别改）；同样的输入 + 种子 + 版本 = 同样的每圈、同样的结果 */
export function simulate(n, cars, K, seed, boost = 1, wantLaps = false, ver = SIM_VER) { return ver === 1 ? simulate1(n, cars, K, seed, boost, wantLaps) : simulate2(n, cars, K, seed, boost, wantLaps); }
export const SIM_VER = 2;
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
function simulate2(n, cars, K, seed, boost = 1, wantLaps = false) {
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
    const base = tr.lap * (1 + S.gap * Math.log(K / Math.max(0.05, c.x))) * (1 + (S.driver[c.skill] || 0)) * (1 + form * S.form * nz) * (up ? boost : 1);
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
  return { order, out: order.map((i) => out[i] || 0), time: order.map((i) => (out[i] ? null : r2(cum[i]))), rain, sc, vsc, red, pens, ...(wantLaps ? { frames, events } : {}) };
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
  const rec = { n, at: raceAt(S, n), seed, boost, simVer: SIM_VER, cars, order: res.order, out: res.out, time: res.time, rain: res.rain, sc: res.sc, vsc: res.vsc, red: res.red, pens: res.pens };   // 设计150：simVer 2，老的没有 = 1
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
  const h = { no: S.no, K: S.K, rank, points: me.pts, wins: me.wins, prize, sponsor, sponsorBase: sb, sponsorK: k, fromAttr: r2(sponsor - sb * 0.5), given: S.given, spent: S.spent, refund, net, champion, atLine: atLine(S), parts: { ...S.parts }, line: { ...S.line }, races, teams: st.teams.map((x) => [x.id, x.pts]), at: t };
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
    if (S.results.length < RACES && raceAt(S, S.results.length + 1) <= t) { autoUp(s, S); out.races.push(runRace(s, S, S.results.length + 1).n); continue; }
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
  for (let n = 1; n <= RACES; n++) if (raceEnd(S, n) > t) return { season: S.no, n, at: raceAt(S, n), end: raceEnd(S, n), track: F.tracks[n - 1], live: raceAt(S, n) <= t, night: isNight(raceAt(S, n)), dur: durMs(n), lapMs: lapMs(n) };
  return null;
}
/** 第 n 站存下的结果（跑完才给；live: true 时也给，直播用）：{ n, at, order[车号下标], out[第几圈退赛 0 = 完赛], time[秒], rain, sc, points[], me: [林骁名次, 秦朗名次] } */
export function resultOf(s, n, t = Date.now(), { live = false } = {}) {
  const S = season(s); if (!S) return null; const r = S.results[n - 1]; if (!r) return null;
  if (!live && raceEnd(S, n) > t) return null;
  return resultFrom(r);
}
const resultFrom = (r) => ({ n: r.n, at: r.at, simVer: r.simVer || 1, order: r.order, out: r.out, time: r.time, rain: r.rain, sc: r.sc, vsc: r.vsc || null, red: r.red || null, pens: r.pens || [], points: r.order.map((_, k) => pointsOf(k + 1)), me: [r.order.indexOf(0) + 1, r.order.indexOf(1) + 1], say: r.say });
const lapsFrom = (n, r, K) => { const x = simulate(n, r.cars, K, r.seed, r.boost, true, r.simVer || 1); return { n, simVer: r.simVer || 1, laps: F.tracks[n - 1].laps, lapMs: lapMs(n), lapSec: F.tracks[n - 1].lap, frames: x.frames, events: x.events, rain: x.rain, sc: x.sc, vsc: x.vsc || null, red: x.red || null, pens: x.pens || [], order: x.order }; };
/** 第 n 站每圈数据（用存下的种子和输入重放，跟结果一样）：{ laps, lapMs, lapSec, frames: [{ lap, order, gap(秒，差第一), tyre, pits, out }], events: [{ lap, type: rain|sc|pit|dnf, car }] } */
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
  if (e >= end) return { lap: L, frac: 1, done: true };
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

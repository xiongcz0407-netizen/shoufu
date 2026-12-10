// 设计139（开发2）：F1 界面用的接口都从这里拿——真核心 core/f1.js（开发1）原样导出，再加界面要的几样转接（只用核心现有的函数拼，不改核心）。
import * as C from './f1.js?v=5d7b1cc7';
import { TRACK_BY_IDX } from '../config/f1tracks.js?v=5d7b1cc7';
export * from './f1.js?v=5d7b1cc7';

const RACES = C.RACES;
/** 玩家能选的 8 种颜色：{ key, name, c1 车身, c2 点缀 } */
export const COLORS_UI = C.COLORS.map((c) => ({ key: c.id, name: c.name, c1: c.main, c2: c.accent }));
/** 车队：{ name, c1, c2 }（没组建 null） */
export function team(s) { if (!C.hasTeam(s)) return null; const c = C.teamColor(s); return { name: s.f1.team.name, color: s.f1.team.color, c1: c.main, c2: c.accent }; }
/** 第 n 站的赛道：核心的站名 / 城市 / 圈数 / 看重的套件 + 开发2 的地图线（idx 当几何缓存的 key） */
export const trackOf = (n) => ({ ...C.TRACKS[n - 1], idx: n, pts: TRACK_BY_IDX[n].pts });
/** 这个赛季第 n 站：{ season, n, at, end, laps, track, night } */
export function raceMeta(s, n) { const S = C.season(s); return { season: S.no, n, at: C.raceAt(S, n), end: C.raceEnd(S, n), laps: C.TRACKS[n - 1].laps, track: trackOf(n), night: C.isNight(C.raceAt(S, n)) }; }
/** live = 正在跑的那站（没有 null）；next = 下一站（这个赛季跑完了、新赛季还没开 = null） */
export function schedule(s, t = Date.now()) {
  const r = C.nextRace(s, t); if (!r) return { live: null, next: null };
  const m = raceMeta(s, r.n); return r.live ? { live: m, next: r.n < RACES ? raceMeta(s, r.n + 1) : null } : { live: null, next: m };
}
/** 这个赛季跑完的站（新的在前） */
export function doneList(s, t = Date.now()) { const S = C.season(s); if (!S) return []; return S.results.filter((r) => C.raceEnd(S, r.n) <= t).map((r) => raceMeta(s, r.n)).reverse(); }
/** 设计146：能重放的上一场 = 这个赛季最近跑完那站（没有 null；正在直播的不算，换赛季以后上赛季的都没有） */
export const lastDone = (s, t = Date.now()) => doneList(s, t)[0] || null;
/** 车：{ car, code, name, no, teamName, c1, c2, me } */
const carOf = (s, c) => { const x = C.carInfo(s, c); return { car: c, code: x.code, name: x.name, no: x.no, teamName: x.team, c1: x.color, c2: x.accent || null, me: !!x.me }; };
/** 一站给界面的全部（开跑以后才有；直播也用）：结果 + 重放的每圈数据 + 22 辆车 */
export function raceView(s, n, t = Date.now()) {
  const res = C.resultOf(s, n, t, { live: true }); if (!res) return null; const L = C.laps(s, n); const m = raceMeta(s, n);
  const cars = Array.from({ length: C.CARS }, (_, c) => { const k = res.order.indexOf(c); return { ...carOf(s, c), pos: k + 1, outLap: res.out[k] || 0, pts: res.points[k] || 0 }; });
  const q = typeof C.qualiOf === 'function' ? C.qualiOf(s, n) : null;   // 设计151 发车顺序（开跑前名次表用）
  return { ...m, grid: q ? q.grid : null, simVer: res.simVer || 1, rain: res.rain, sc: res.sc, vsc: res.vsc || null, red: res.red || null, pens: res.pens || [], stints: res.stints || null, wet: res.wet || null, order: res.order, out: res.out, cars, frames: L.frames, events: L.events, lapMs: L.lapMs, lapSec: L.lapSec, me: res.me };   // 设计150：simVer / vsc / red / pens（老比赛 1 / null / null / []）
}
/** 设计150 处罚：kind → { sec, why, name, tag }（名次表小标 +5s / +10s / DT；提示「5 秒罚时（超出赛道界限）」「通过维修区（不安全放车）」） */
export const PEN_KIND = Object.fromEntries((((C.F1_CFG.sim2 || {}).pens) || []).map((p) => [p.kind, { sec: p.sec, why: p.why, name: p.name || `${p.sec} 秒罚时`, tag: p.kind === 'dt' ? 'DT' : `+${p.sec}s` }]));
export const penText = (p) => { const k = PEN_KIND[p.kind] || { name: `${p.sec} 秒罚时`, why: p.why }; return `${k.name}（${p.why || k.why}）`; };
export const penTag = (p) => (PEN_KIND[p.kind] || {}).tag || (p.kind === 'dt' ? 'DT' : `+${p.sec}s`);
/** 车队积分榜（到 t 跑完的站）：[{ team, name, c1, pts, rank, me }] */
export function standingsUI(s, t = Date.now()) {
  const st = C.standings(s, t); if (!st) return [];
  return st.teams.map((x) => { const T = C.teamInfo(s, x.id); return { team: x.id, name: T.name, c1: T.color, pts: x.pts, rank: x.rank, me: x.id === 'me' }; });
}
/** 套件：[{ key, name, v, line, pct, next }]；冠军线比基础 K */
export const kitsUI = (s) => C.partsView(s);
/** 荣誉墙：[{ season, rank, cup, pts }]（赛季号从 1 起） */
export const trophiesUI = (s) => C.trophies(s).map((x, i) => ({ season: x.no, rank: x.rank, cup: x.cup, pts: (C.history(s)[i] || {}).points || 0 }));
/** 车队估值（Arvin 12-03：固定 = 入场费 32 亿；core valuation） */
export const teamValue = () => C.F1_CFG.entryFee;

// 车手赛后一句话（F.driverSay(s, n) → [林骁, 秦朗]）、冠军剧情（F.championScene / markChampion）、来应聘（F.hireScene）：开发1 做在 core/f1.js，这里直接用
/** 这站跑完车队冠军锁定了吗（这站之前没锁定、这站以后领先 > 剩下每站拿满 1-2） */
export function clinchedAt(s, n) {
  const S = C.season(s); if (!S || S.results.length < n) return false;
  const lock = (k) => { const st = C.table(S.results.slice(0, k)).teams; const me = st.find((x) => x.id === 'me'); if (me.rank !== 1) return false; const two = st.find((x) => x.id !== 'me'); return me.pts - two.pts > (C.F1_CFG.points[0] + C.F1_CFG.points[1]) * (RACES - k); };
  return lock(n) && (n === 1 || !lock(n - 1));
}

// ---------- 设计151 排位赛（核心 qualiOf；老比赛没有排位数据 = null） ----------
export const QUALI_LEAD = C.QUALI ? C.QUALI.lead : 10 * 60e3;   // 排位赛在正赛开跑前 10 分钟开始
/** 这站排位赛开始的时刻（界面版传 s；核心 qualiAt 传赛季 S） */
export const qualiAt = (s, n) => { const S = C.season(s); return S ? C.raceAt(S, n) - QUALI_LEAD : null; };
/** 排位赛给界面的全部：核心 qualiOf + 22 辆车的名字颜色 + 赛道 + 每辆车一圈的界面毫秒数（按自己 Q 圈速，跟正赛同一个缩放：一圈 lapSec 秒 = lapMs 毫秒） */
export function qualiView(s, n) {
  if (typeof C.qualiOf !== 'function') return null; const q = C.qualiOf(s, n); if (!q) return null;
  const m = raceMeta(s, n); const lapMs = C.lapMs ? C.lapMs(n) : (m.end - m.at) / m.laps; const lapSec = C.TRACKS[n - 1].lap;
  const cars = Array.from({ length: C.CARS }, (_, c) => ({ ...carOf(s, c), grid: q.grid.indexOf(c) + 1 }));
  return { ...q, n, season: m.season, track: m.track, raceAt: m.at, lapMs, lapSec, cars };
}
/** 第 n 站 LIN / QIN 的发车位置 [P林, P秦]（没有排位数据 null） */
export function gridOfMe(s, n) { const q = typeof C.qualiOf === 'function' ? C.qualiOf(s, n) : null; if (!q) return null; return [q.grid.indexOf(0) + 1, q.grid.indexOf(1) + 1]; }
/** 这个赛季杆位几次（核心 poles；没给就自己数跑过的站） */
export function polesOf(s, t = Date.now()) {   // 只数排位赛已经跑完的站（核心 polesOf 把正在排位的那站也算进去了，会提前剧透）
  const S = C.season(s); if (!S || typeof C.qualiOf !== 'function') return 0; let k = 0;
  for (let n = 1; n <= S.results.length; n++) { const q = C.qualiOf(s, n); if (q && q.end <= t && q.pole < 2) k++; } return k;
}
/** 圈速 1:23.456 */
export const fmtLap = (sec) => { if (sec == null || !isFinite(sec)) return '—'; const m = Math.floor(sec / 60); const r = sec - m * 60; return `${m}:${r.toFixed(3).padStart(6, '0')}`; };

// ---------- 设计153 补 赛前策略（核心 planOf：两台车开跑时定的轮胎计划；老版本 / 没有 = null） ----------
const TY_CN = { S: '软', M: '中', H: '硬', I: '半雨', W: '全雨' };
const STOPS_CN = ['不进站', '一停', '两停', '三停', '四停'];
/** 一台车的计划 → 「一停 中 → 硬」 */
export const planShort = (p) => `${STOPS_CN[p.stops] || `${p.stops} 停`} ${p.stints.map((x) => TY_CN[x.tyre] || x.tyre).join(' → ')}`;
/** 一台车的计划 → 「一停：中胎起步，第 24 圈左右换硬胎」 */
const planLong = (p) => `${STOPS_CN[p.stops] || `${p.stops} 停`}：${TY_CN[p.stints[0].tyre] || p.stints[0].tyre}胎起步${p.stints.slice(1).map((x, j) => `，第 ${p.stints[j].toLap} 圈左右换${TY_CN[x.tyre] || x.tyre}胎`).join('')}`;
const samePlan = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** 车队页「下一站」那格：「策略：一停 中 → 硬」；两台不同「策略：LXI 一停 中 → 硬 · QIN 两停 软 → 中 → 硬」 */
export function planLine(s, n) {
  const P = typeof C.planOf === 'function' ? C.planOf(s, n) : null; if (!P) return '';
  return samePlan(P[0], P[1]) ? `策略：${planShort(P[0])}` : `策略：${carOf(s, 0).code} ${planShort(P[0])} · ${carOf(s, 1).code} ${planShort(P[1])}`;
}
/** 宋糖糖排位赛结束发的那条：「老板，墨尔本我们打算一停：中胎起步，第 24 圈左右换硬胎~」（两台不同就分开说） */
export function planMsg(s, n) {
  const P = typeof C.planOf === 'function' ? C.planOf(s, n) : null; if (!P) return ''; const city = C.TRACKS[n - 1].city;
  return samePlan(P[0], P[1]) ? `老板，${city}我们打算${planLong(P[0])}~` : `老板，${city}${carOf(s, 0).code} ${planLong(P[0])}；${carOf(s, 1).code} ${planLong(P[1])}~`;
}

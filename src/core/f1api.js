// 设计139（开发2）：F1 界面用的接口都从这里拿——真核心 core/f1.js（开发1）原样导出，再加界面要的几样转接（只用核心现有的函数拼，不改核心）。
import * as C from './f1.js?v=0f4123e7';
import { TRACK_BY_IDX } from '../config/f1tracks.js?v=0f4123e7';
export * from './f1.js?v=0f4123e7';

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
  return { ...m, simVer: res.simVer || 1, rain: res.rain, sc: res.sc, vsc: res.vsc || null, red: res.red || null, pens: res.pens || [], order: res.order, out: res.out, cars, frames: L.frames, events: L.events, lapMs: L.lapMs, lapSec: L.lapSec, me: res.me };   // 设计150：simVer / vsc / red / pens（老比赛 1 / null / null / []）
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

// 设计139 第六、八节（开发2）：直播画面（学 F1 Manager 的 2D）——上半屏赛道线 + 22 个点，下半屏名次表；单站结果；赛季颁奖框（冠军那年先播冠军剧情）。
// 结果开跑时核心就按种子算好（F.resultOf），每圈数据用 F.laps 算；直播只按实时放出来：没有倍速、没有跳过。设计146 重放在 ui/f1replay.js（共用 mountRace）
import * as F from '../core/f1api.js?v=5d7b1cc7';
import * as FW from '../core/f1watch.js?v=5d7b1cc7';
import * as G from '../core/f1geo.js?v=5d7b1cc7';
import { SEC_BY_ID } from '../config/secretaries.js?v=5d7b1cc7';
import { asset, hasAsset } from '../platform/assets.js?v=5d7b1cc7';
import { game } from '../game.js?v=5d7b1cc7';
import { now } from '../core/clock.js?v=5d7b1cc7';
import { h, openPanel } from './dom.js?v=5d7b1cc7';
import { openFull } from './shell.js?v=5d7b1cc7';
import { playScene } from './scene.js?v=5d7b1cc7';

const ui = (s) => { const u = (s.f1ui = s.f1ui || {}); for (const k of ['notice', 'res']) u[k] = u[k] || {}; return u; };
const yi = (v) => (Math.abs(v) >= 1e8 ? `${+(v / 1e8).toFixed(2)} 亿` : `¥${Math.round(v).toLocaleString('zh-CN')}`);
const trophyImg = (rank) => { const k = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'plaque'; const p = `assets/f1/f1_trophy_${k}.webp`; return hasAsset(p) ? `<img class="f1-cup big" src="${asset(p)}" alt="">` : `<i class="f1-cup big ph ${k}">${rank <= 3 ? ['', '金杯', '银杯', '铜杯'][rank] : '纪念牌'}</i>`; };
const TYRE = { S: '软', M: '中', H: '硬', I: '半雨', W: '全雨' };   // 设计153：小雨半雨胎（绿）、大雨全雨胎（蓝）
const TYRE_C = { S: '#ff4d4d', M: '#f5d000', H: '#ffffff', I: '#2ecc71', W: '#3fa9f5' };   // 设计149 换胎圈：软红 / 中黄 / 硬白 / 半雨绿 / 全雨蓝
export const tyreName = (ty) => TYRE[ty] || ty;
/** 设计153 轮胎策略：stints [[胎, 圈数]…] → 「中 22 → 硬」（最后一段不写圈数） */
export const stintText = (st) => (st && st.length ? st.map((x, i) => (i < st.length - 1 ? `${tyreName(x[0])} ${x[1]}` : tyreName(x[0]))).join(' → ') : '');

/** 设计148：每圈的「车 → 在这一圈名单里第几个」查表，算一次缓存在 r 上（每帧不用 indexOf） */
const ease = (x) => x * x * (3 - 2 * x);
const ixOf = (r) => r._ix || (r._ix = r.frames.map((f) => { const m = new Map(); f.order.forEach((c, i) => m.set(c, i)); return m; }));
/** 这一刻第几圈、这圈进度：设计150 红旗那圈跑完暂停 1 圈（paused），之后顺延——用核心 F.lapAt（老比赛没有红旗，跟原来 e / lapMs 一样） */
export function lapNow(r, t) {
  const e = t - r.at; const L = r.laps; if (e < 0) return { before: true, done: false, lap: 1, frac: 0 };
  if (t >= r.end) return { before: false, done: true, lap: L, frac: 1 };
  const x = F.lapAt(r.n, e, r.red) || { lap: L, frac: 1, done: true };
  return { before: false, done: !!x.done, lap: Math.min(L, x.lap), frac: x.done ? 1 : x.frac, paused: !!x.paused, pauseLeft: x.pauseLeft || 0 };
}
/** 一辆车（第 j 辆）这一刻在赛道上的位置 prog（圈数 + 这圈进度 − 差第一 ÷ 一圈秒数，差距在上一圈、这一圈的结束之间插值）；cut = { L, l }：第 L 圈起的差距减掉 l 秒（算「没进站损失时会在哪」用，设计149） */
function progOf(r, j, t, cut = null) {
  const L = r.laps; const T = lapNow(r, t); const { before, done, lap, frac } = T;
  const fr = r.frames; const IX = ixOf(r); const c = r.cars[j]; const grid = IX[0];
  const at = (k, key) => { if (k < 0 || !fr[k]) return null; const i = IX[k].get(c.car); if (i == null) return null; const v = fr[k][key][i]; return key === 'gap' && v != null && cut && k + 1 >= cut.L ? v - cut.l : v; };
  const outLap = c.outLap || 0; const gone = !!(outLap && (done || outLap <= lap - 1 || (outLap === lap && frac >= 1)));
  let prog;
  if (done) prog = L; else if (before) prog = -(grid.get(c.car) || 0) * 0.004;
  else if (gone) { const gl = outLap >= 2 ? at(outLap - 2, 'gap') || 0 : 0; prog = outLap - 1 - gl / r.lapSec; }
  else { const g0 = lap >= 2 ? at(lap - 2, 'gap') : (grid.get(c.car) || 0) * 0.25; const g1 = at(lap - 1, 'gap'); const a = g0 == null ? 0 : g0; const b = g1 == null ? a : g1; prog = lap - 1 + frac - (a + (b - a) * frac) / r.lapSec; }
  return { prog, gone, lap, frac, before, done, paused: T.paused };
}
/** 设计149 进站：核心每次进站损失 loss（21～25 秒，安全车 × 0.5）加在进站那圈末；界面按配置的中间值估（只影响画在哪，不影响结果）。
 *  每次进站算好：tE = 「没这次损失」时开到通道入口（第 L 圈 − PIT_HALF）的时刻，tX = 实际开到通道出口（L + PIT_HALF）的时刻；中间在维修通道里：开进去、停在 PIT、开出来 */
export function pitsOf(r) {
  if (r._pits) return r._pits; const out = r.cars.map(() => []);
  const sim = (F.F1_CFG && F.F1_CFG.sim) || {}; const P = sim.pit || [21, 25]; const mid = (P[0] + P[1]) / 2;
  const find = (j, target, cut) => { let lo = r.at, hi = r.end; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (progOf(r, j, m, cut).prog < target) lo = m; else hi = m; } return hi; };
  for (const e of r.events || []) {
    if (e.type !== 'pit' || e.car == null) continue; const j = r.cars.findIndex((c) => c.car === e.car); if (j < 0) continue;
    const c = r.cars[j]; if (c.outLap && c.outLap <= e.lap + 1) continue; if (e.lap >= r.laps) continue;
    const l = e.loss != null ? e.loss : mid * (r.sc && e.lap >= r.sc.from && e.lap <= r.sc.to ? 0.5 : 1); const cut = { L: e.lap, l };   // 设计153 核心 pit 事件带 loss（按赛道、安全车减半）；老比赛按配置中间值估
    const tE = find(j, e.lap - G.PIT_HALF, cut); const tX = find(j, e.lap + G.PIT_HALF, null);
    if (!(tX > tE)) continue;
    const fi = r.frames[e.lap - 1]; const k = fi ? fi.order.indexOf(e.car) : -1;
    out[j].push({ L: e.lap, l, tE, tX, drive: G.PIT_HALF * 1.4 * r.lapMs, cut, tyre: k >= 0 ? fi.tyre[k] : 'M' });
  }
  return (r._pits = out);
}
/** 设计150 补 红旗排队：按那圈结束的名次（核心已重新排、间隔 0.25 秒）给每台车一个维修通道里的位置——领头的在 PIT 往出口那头，后面的依次往入口排，间距 = 通道长度 ÷ 车数 */
export const RED_SPAN = [-G.PIT_HALF + 0.004, G.PIT_HALF - 0.004];
function redPlan(r) {
  if (r._red !== undefined) return r._red; if (!r.red) return (r._red = null);
  const fr = r.frames[r.red.lap - 1]; const run = fr.order.filter((c, i) => !fr.out[i]); const n = run.length; const [lo, hi] = RED_SPAN;
  const g = G.geo(r.track); const spacing = ((hi - lo) * g.total) / Math.max(1, n);   // 坐标单位里两车间距（大概）
  const show = new Set(run.filter((c, k) => k < 3 || (r.cars[c] || {}).me)); let lv = 0; const level = {}; for (const c of run) if (show.has(c)) level[c] = lv++;
  const slot = {}, s0 = {}; run.forEach((c, k) => { slot[c] = hi - (k * (hi - lo)) / Math.max(1, n - 1); s0[c] = -(fr.gap[fr.order.indexOf(c)] || 0) / r.lapSec; });
  return (r._red = { run, n, slot, s0, spacing, show, level, crowded: spacing < 2.6 });
}
/** 这台车这一刻在红旗队列里的位置（不在就 null）：
 *  暂停那 1 圈——按名次一辆接一辆（领头的先走）从发车位置沿通道开到自己的位置（前 55%），停着；
 *  暂停完——还在自己位置后面的就停着等，赶上了就沿通道往前开，出口并回赛道（名次在前的先出）。路线：σ（相对起点线的圈数）在通道范围里走 pitPointAt，外面跟赛道重合 */
function redQueue(r, j, t, x) {
  const P = redPlan(r); if (!P) return null; const c = r.cars[j].car; if (P.slot[c] == null) return null;
  const T = lapNow(r, t); const k = P.run.indexOf(c); const s1 = P.slot[c]; const s0 = P.s0[c];
  const lane = (s, w = 1) => { const a = G.pointAt(r.track, s), b = G.pitPointAt(r.track, s); return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]; };
  const a0 = G.pointAt(r.track, s1), b0 = G.pitPointAt(r.track, s1); const nl = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1;   // 往通道里侧的方向：名字标在那边，按层数往外错开
  const q = { k, n: P.n, spacing: P.spacing, crowded: P.crowded, show: P.show.has(c), level: P.level[c] ?? -1, nx: (b0[0] - a0[0]) / nl, ny: (b0[1] - a0[1]) / nl };
  if (T.paused) {
    const u = 1 - T.pauseLeft / r.lapMs; const d = 0.25 / Math.max(1, P.n); const uk = Math.min(1, Math.max(0, (u - k * d) / 0.3)); const e = ease(uk);
    return { xy: lane(s0 + (s1 - s0) * e, e), q };
  }
  if (T.lap === r.red.lap + 1 && !T.before) {
    const st = x.prog - r.red.lap; if (st >= G.PIT_HALF) return null;
    return { xy: lane(Math.max(s1, st)), q };
  }
  return null;
}
/** 设计148 轻量版：只算这一刻每辆车在哪（prog、退没退赛；设计149 在维修通道里的给 pit = 通道上的位置 s、停车时 stop = 换上的胎）；requestAnimationFrame 每帧调。snapshot 也用它，两边一样 */
/** 一台车（第 j 辆）这一刻：走维修通道的按通道算（设计149），其余按 progOf */
function carAt(r, j, t, PS) {
  for (const p of PS[j]) {
    if (t >= p.tX) continue;
    if (t < p.tE) return progOf(r, j, t, p.cut);
    const u = t - p.tE, D = p.tX - p.tE, dr = Math.min(p.drive, D / 2); let s, stop = null;   // 开进去 → 停在 PIT 换胎 → 开出来
    if (u < dr) s = -G.PIT_HALF + G.PIT_HALF * (u / dr); else if (u > D - dr) s = G.PIT_HALF * ((u - (D - dr)) / dr); else { s = 0; stop = p.tyre; }
    const b = progOf(r, j, t); return { ...b, prog: p.L + s, pit: s, stop };
  }
  return progOf(r, j, t);
}
export function carProgs(r, t) {
  const PS = pitsOf(r); let head = null; const cars = new Array(r.cars.length);
  for (let j = 0; j < r.cars.length; j++) {
    const c = r.cars[j]; const x = carAt(r, j, t, PS);
    if (!head) head = x;
    const R = x.gone ? null : redQueue(r, j, t, x); const xy = R ? R.xy : null;
    cars[j] = { car: c.car, code: c.code, prog: x.prog, out: x.gone, pit: x.pit == null ? null : x.pit, stop: R ? null : x.stop || null, xy, red: R ? R.q : null };
  }
  const h0 = head || progOf(r, 0, t); return { lap: h0.lap, frac: h0.frac, before: h0.before, done: h0.done, paused: !!h0.paused, cars };
}
/** 设计153 超车：核心每个 pass 事件（第 L 圈 by 超过 car）找两车在地图上真的换位的时刻（by 的位置从落后变领先，两台都在赛道上）；
 *  只留跟自己两台车有关的、或者超完是前 3 名的；安全车 / VSC / 红旗那几圈不出。算一次缓存在 r._pass：[{ t, by, car, text, me }] */
export function passList(r) {
  if (r._pass) return r._pass; const PS = pitsOf(r); const out = []; const jOf = (c) => r.cars.findIndex((x) => x.car === c);
  const quiet = (L) => (r.sc && L >= r.sc.from - 1 && L <= r.sc.to + 1) || (r.vsc && L >= r.vsc.from && L <= r.vsc.to) || (r.red && Math.abs(L - r.red.lap) <= 1);
  for (const e of r.events || []) {
    if (e.type !== 'pass' || quiet(e.lap)) continue; const a = jOf(e.by), b = jOf(e.car); if (a < 0 || b < 0) continue;
    const shift = r.red && e.lap > r.red.lap ? r.lapMs : 0; const t0 = r.at + (e.lap - 2) * r.lapMs + shift, t1 = Math.min(r.end, r.at + (e.lap + 0.5) * r.lapMs + shift);
    const d = (t) => { const A = carAt(r, a, t, PS), B = carAt(r, b, t, PS); return A.pit != null || B.pit != null || A.gone || B.gone ? null : A.prog - B.prog; };
    let tc = null; let pt = t0, pv = d(t0);
    for (let k = 1; k <= 60 && tc == null; k++) { const tt = t0 + ((t1 - t0) * k) / 60; const v = d(tt); if (pv != null && v != null && pv < 0 && v >= 0) { let lo = pt, hi = tt; for (let z = 0; z < 25; z++) { const m = (lo + hi) / 2; const dm = d(m); if (dm != null && dm >= 0) hi = m; else lo = m; } tc = hi; } pt = tt; pv = v; }
    if (tc == null) continue;
    const ca = r.cars[a], cb = r.cars[b]; const me = !!(ca.me || cb.me);
    let top = false; if (!me) { const P = carProgs(r, tc + 1); const ahead = P.cars.filter((x, j) => j !== a && !x.out && x.prog > P.cars[a].prog).length; top = ahead < 3; }
    if (me || top) out.push({ t: tc, by: e.by, car: e.car, text: `${ca.code} 超过 ${cb.code}`, me: !!ca.me || !!cb.me });
  }
  return (r._pass = out.sort((x, y) => x.t - y.t));
}
/** 这一刻的比赛状态（纯计算，测试也用）。设计154：名次表按地图上每台车此刻的位置排（carProgs 的 prog；进站的车在维修通道里按实际走到哪算，没进通道名次不掉）；
 *  差第一 = 位置差 × 一圈秒数（估算；mountRace 里每台车过线时用核心那圈的精确差距 exact 校正）；胎 / 进站次数按这台车自己跑完的圈（own）取，过线那一刻才变。
 *  开跑前按发车顺序；红旗暂停按重新发车的名次（设计150 补）；跑完照 r.order 和最后一圈的精确差距。
 *  rows[{ car, code, name, teamName, c1, me, pos, prog, own, out, gLead（秒）, exact, gap, int, tyre, pits }]，lap 第几圈（领头），sc / vsc / red，done 跑完 */
export function snapshot(r, t) {
  const P = carProgs(r, t); const { lap, before, done } = P; const L = r.laps;
  const fr = r.frames; const IX = ixOf(r); const cur = fr[lap - 1];
  const at = (k, car, key) => { if (k < 0 || !fr[k] || !fr[k][key]) return null; const i = IX[k].get(car); return i == null ? null : fr[k][key][i]; };   // 老比赛没有 age / lapsDown
  const rows = r.cars.map((c, j) => {
    const { prog, out: gone } = P.cars[j]; const own = done ? L : Math.max(0, Math.min(L, Math.floor(prog + 1e-9)));
    const k = own >= 1 ? own - 1 : -1;
    return { car: c.car, code: c.code, name: c.name, teamName: c.teamName, c1: c.c1, me: c.me, prog, own, out: !!gone, exact: k >= 0 ? at(k, c.car, 'gap') : null, tyre: (k >= 0 ? at(k, c.car, 'tyre') : at(0, c.car, 'tyre')) || 'M', age: k >= 0 ? at(k, c.car, 'age') : null, down: k >= 0 ? at(k, c.car, 'lapsDown') : null, pits: k >= 0 ? at(k, c.car, 'pits') || 0 : 0 };   // 设计153 胎龄 age、被套几圈 lapsDown（老比赛没有 = null）
  });
  const byOrd = (ord) => { const ix = new Map(ord.map((c, i) => [c, i])); rows.sort((a, b) => (a.out - b.out) || (ix.get(a.car) ?? 99) - (ix.get(b.car) ?? 99)); };
  if (done) { byOrd(r.order); const F_ = fr[L - 1]; rows.forEach((x) => { x.gLead = x.out ? null : at(L - 1, x.car, 'gap'); }); void F_; }
  else if (P.paused) { byOrd(cur.order); rows.forEach((x) => { x.gLead = x.out ? null : at(lap - 1, x.car, 'gap'); }); }   // 红旗：按重新发车的名次、精确差距
  else if (before) { byOrd(r.grid || fr[0].order); rows.forEach((x) => { x.gLead = null; }); }
  else { rows.sort((a, b) => (a.out - b.out) || (b.prog - a.prog)); const lead = rows.find((x) => !x.out); rows.forEach((x) => { x.gLead = x.out || !lead ? null : Math.max(0, (lead.prog - x.prog) * r.lapSec); }); }
  rows.forEach((x, i) => {
    x.pos = i + 1; if (x.out) { x.gap = '退赛'; x.int = ''; return; }
    if (i === 0) { x.gap = '领先'; x.int = ''; return; }
    if (x.gLead == null) { x.gap = ''; x.int = ''; return; }
    const lead = rows[0]; const laps = x.down != null && !P.paused ? Math.max(x.down, done ? 0 : Math.floor(lead.prog - x.prog + 1e-9)) : done || P.paused ? Math.floor(x.gLead / r.lapSec) : Math.floor(lead.prog - x.prog + 1e-9);   // 设计153 核心给的被套圈数优先
    x.gap = laps >= 1 ? `+${laps} 圈` : `+${x.gLead.toFixed(1)}`;
    const a = rows[i - 1]; x.int = a.out || a.gLead == null ? '' : `+${Math.max(0, x.gLead - (a.gLead || 0)).toFixed(1)}`;
  });
  const fl = (cur && (r.simVer || 1) >= 2) ? cur : null;   // 设计150 第 2 版：每圈标了 sc / vsc / red
  const live = !done && !before;
  const sc = live && (fl ? !!fl.sc : !!(r.sc && lap >= r.sc.from && lap <= r.sc.to));
  const vsc = live && !!(fl && fl.vsc); const red = live && !!P.paused;
  // 处罚：那圈跑完以后（提示出来以后）名次表车名旁标 +5s / +10s / DT，一直到比赛结束
  const seen = done ? Infinity : lap - 1; const pen = {};
  for (const e of r.events || []) if (e.type === 'pen' && e.lap <= seen) (pen[e.car] = pen[e.car] || []).push(F.penTag(e));
  for (const x of rows) x.pen = pen[x.car] || [];
  return { lap, laps: L, rows, sc, vsc, red, done, before };
}
/** 设计155 安全车上地图：sc 那几圈的安全车点（老比赛有 sc 的也有；红旗暂停 / 开跑前 / 跑完没有）。
 *  sc.from 那圈开始前（领头车还差 0.12 圈到起点线）从停车位出发、沿通道赶在领头车前面开出出口，之后拉开到领头车前 0.06 圈领着全场（领头车跟在后面 0.3 圈以内）；
 *  sc.to 那圈开到维修通道入口就沿通道开进去，到停车位消失。返回 { prog, pit（在通道里 = 通道上的 s，不在 = null）, last（最后一圈） } 或 null */
export const SC_GAP = 0.06;
export const SC_OUT = 0.12;   // 领头车还差这么多圈到起点线时，安全车从停车位出发，赶在领头车前面开出通道出口
export function scState(r, t, P = null) {
  if (!r.sc) return null; const T = lapNow(r, t); if (T.before || T.done || T.paused) return null; const { from, to } = r.sc; if (T.lap < from - 1 || T.lap > to) return null;
  P = P || carProgs(r, t); let lead = -Infinity; for (const x of P.cars) if (!x.out && x.pit == null && !x.xy) lead = Math.max(lead, x.prog); if (!isFinite(lead)) for (const x of P.cars) if (!x.out) lead = Math.max(lead, x.prog); if (!isFinite(lead)) return null;
  const u = lead - (from - 1); if (u < -SC_OUT) return null;
  if (u < 0) { const s = G.PIT_HALF * ((u + SC_OUT) / SC_OUT); return { prog: from - 1 + s, pit: s, last: false }; }   // 出动：从停车位沿通道开到出口，一直在领头车前面
  const off = 0.04 + (SC_GAP - 0.04) * Math.min(1, u / 0.1); const prog = lead + off;
  if (T.lap === to && prog >= to - G.PIT_HALF) { const s = prog - to; return s >= 0 ? null : { prog, pit: s, last: true }; }   // 最后一圈：从通道入口开进去，到停车位消失
  const s0 = prog - (from - 1); return { prog, pit: s0 <= G.PIT_HALF ? s0 : null, last: T.lap === to };
}
/** 设计154：(t0, t1] 这段时间里开进 / 开出维修通道的车 → [{ t, car, kind: 'in'|'out', text, me }]（pos = 车 → 现在第几名，出站提示用） */
export function pitAlerts(r, t0, t1, pos = {}) {
  const out = []; pitsOf(r).forEach((L_, j) => { const c = r.cars[j]; for (const q of L_) {
    if (t0 < q.tE && q.tE <= t1) out.push({ t: q.tE, car: c.car, kind: 'in', text: `${c.code} 进站`, me: c.me });
    if (t0 < q.tX && q.tX <= t1) out.push({ t: q.tX, car: c.car, kind: 'out', text: `${c.code} 出站${pos[c.car] ? ` P${pos[c.car]}` : ''}，换上${TYRE[q.tyre] || q.tyre}胎`, me: c.me });
  } });
  return out.sort((a, b) => a.t - b.t);
}
/** 设计150：顶上状态、提示 */
const FLAG_TXT = { red: '红旗 · 比赛暂停', sc: '安全车', vsc: 'VSC' };
/** 一圈里好几件事只提示一件：红旗 > 退赛 > 安全车 > VSC > 自己车的处罚 > 自己车进站 > 处罚 > 进站 > 下雨 */
export function pickAlert(r, ev) {
  const me = (e) => e.car != null && !!(r.cars[e.car] || {}).me; const f = (ty, m) => ev.find((e) => e.type === ty && (m == null || me(e) === m));
  const startTop = () => ev.filter((e) => e.type === 'start' && e.gain > 0 && r.grid && startPos(r, e) <= 3).sort((x, y) => y.gain - x.gain)[0];   // 起步：抢进前 3 的里面升得最多的
  return f('red') || f('dnf') || f('sc') || f('vsc') || f('pen', true) || f('start', true) || f('pit', true) || f('rain_on') || f('rain_off') || f('pen') || startTop() || f('pit') || f('rain') || null;
}
/** 设计153 起步以后第几：发车位置 − 升了几位 */
const startPos = (r, e) => (r.grid ? r.grid.indexOf(e.car) + 1 - e.gain : null);
export function alertText(x, name, r = null) {
  if (x.type === 'red') return '红旗 · 比赛暂停'; if (x.type === 'dnf') return `${name(x.car)} 退赛`; if (x.type === 'sc') return '安全车出动'; if (x.type === 'vsc') return '虚拟安全车（VSC）';
  if (x.type === 'pen') return `${name(x.car)} ${F.penText(x)}`; if (x.type === 'rain') return x.lvl === 2 ? '大雨，全场全雨胎起步' : x.lvl === 1 ? '小雨，全场半雨胎起步' : '下雨了，全换雨胎';
  if (x.type === 'rain_on') return x.lvl === 2 ? '开始下大雨' : '开始下雨'; if (x.type === 'rain_off') return '雨停了';
  if (x.type === 'start') { const p = r ? startPos(r, x) : null; return x.gain > 0 ? `${name(x.car)} 起步抢到${p ? ` P${p}` : `了 ${x.gain} 位`}` : `${name(x.car)} 起步慢了${p ? `，掉到 P${p}` : ''}`; }
  return `${name(x.car)} 进站`;
}
/** 这一圈（刚跑完的）出了什么事：安全车、进站、退赛、下雨 */
export function eventsAt(r, lap) { return (r.events || []).filter((x) => x.lap === lap - 1 || (x.type === 'rain' && lap === 1)); }

// ---------- 直播 ----------
let liveOpen = null;
export async function openLive(n) {
  const s = game.state; if (!F.hasTeam(s)) return null; if (liveOpen) liveOpen.close();
  const m = F.raceMeta(s, n);
  if (now() < m.at) {   // 设计151：正赛开跑前 = 排位赛 / 发车前画面，到点自己接正赛（带秘书的赛前剧情在正赛开始时播）
    F.tickF1(s, now()); const q = F.qualiView(s, n);   // 这站在排位赛开始时才算好
    if (q) { const { mountQuali } = await import('./f1quali.js?v=5d7b1cc7'); const p = openFull(`第 ${n} 站 · ${m.track.city} · 排位赛`, { onClose: () => { liveOpen = null; Q && Q.stop(); } }); liveOpen = p; const Q = mountQuali(p, s, n, { clock: now, q, raceAt: m.at, onRace: () => { p.close(); openLive(n); } }); return p; }
  }
  const W = FW.watchOf(s, m.season, n);
  if (W && now() < m.end && FW.takePart(s, m.season, n, 'pre')) { game.save(); await playWatch(s, n, 'pre'); }
  const p = openFull(`第 ${n} 站 · ${m.track.city}`, { onClose: () => { liveOpen = null; } }); liveOpen = p;
  mountRace(p, s, n, { clock: now, onDone: () => openResult(n, p) });
  return p;
}
/** 比赛画面（直播、设计146 重放共用）：clock() 给「比赛里的时间」——直播就是现在，重放是 f1replay 给的虚拟时间；r = 重放时先算好的 raceView；top 顶上多放的东西（重放那一条） */
/** 赛道地图 SVG（直播、重放、设计151 排位赛共用）：赛道、起点线、方向、维修通道和 PIT、放车点的 g.f1-cars */
export function mapSvg(tr) {
  const st = G.startOf(tr); const nx = -st.dy, ny = st.dx; const PL = G.pitLane(tr);   // 设计149 维修通道
  return `<svg class="f1-map" viewBox="-4 -6 108 76"><path d="${G.pathOf(tr)}" class="f1-track"/><path d="${G.pathOf(tr)}" class="f1-track-in"/>
      <line x1="${st.x + nx * 2.4}" y1="${st.y + ny * 2.4}" x2="${st.x - nx * 2.4}" y2="${st.y - ny * 2.4}" class="f1-startline"/>
      <path d="M${st.x + st.dx * 5 + nx * 3.2},${st.y + st.dy * 5 + ny * 3.2} l${-st.dx * 2.4 + nx * 1.1},${-st.dy * 2.4 + ny * 1.1} l${-nx * 2.2},${-ny * 2.2}Z" class="f1-arrow"/>
      <path d="${PL.path}" class="f1-pitlane"/><text x="${PL.label[0].toFixed(1)}" y="${PL.label[1].toFixed(1)}" class="f1-pittxt">PIT</text>
      <g class="f1-cars"></g></svg>`;
}
/** 一辆车的点（圆、名字；设计149 换胎圈、设计150 补 细线） */
export function carDot(c, T) {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', `f1-car${c.me ? ' me' : ''}`);
  g.innerHTML = `<circle class="f1-tyre" r="${c.me ? 3 : 2.2}"/><circle r="${c.me ? 1.9 : 1.15}" fill="${c.c1}" ${c.me ? `stroke="${T.c2}" stroke-width="0.6"` : 'stroke="#0b1220" stroke-width="0.3"'}/><text x="0" y="${c.me ? -2.8 : -1.9}" class="f1-code">${c.code}</text><line class="f1-lead" x1="0" y1="0" x2="0" y2="0" style="display:none"/>`;
  return g;
}
export function mountRace(p, s, n, { clock, onDone, r: r0 = null, top = '' }) {
  const m = F.raceMeta(s, n); const tr = m.track; const T = F.team(s);
  p.body.classList.add('f1-live');
  p.body.innerHTML = `${top}<div class="f1-top"><b class="f1-lap"></b><span>${tr.name}<em class="f1-wx"></em></span><em class="f1-alert"></em></div>
    ${mapSvg(tr)}
    <div class="f1-pre"></div>
    <div class="f1-tbl-h"><span>名次</span><span>车手</span><span>差前车</span><span>差第一</span><span>胎</span><span>进站</span></div>
    <div class="f1-tbl"></div>`;
  const gCars = p.body.querySelector('.f1-cars'); const tbl = p.body.querySelector('.f1-tbl'); const dots = {}; const rowsEl = {}; const RH = 26;
  let r = null; let shown = false; let lastAlert = '', alertUntil = 0, lastLap = 0, lastMe = false, lastT = null; const corr = {}; let scDot = null; let green = false; let scSay = 0;   // 安全车出动那句先顶 6 秒，再换回「安全车」
  const build = () => {
    r = r0 || F.raceView(s, n, now()); if (!r) return false;
    p.body.querySelector('.f1-wx').textContent = r.rain ? ' · 下雨' : ' · 晴';
    const order = r.cars.slice().sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0));   // 自己的两辆最后画（在最上面）
    for (const c of order) {
      const g = carDot(c, T);
      gCars.appendChild(g); dots[c.code] = g;
      const row = h('div', `f1-row${c.me ? ' me' : ''}`); row.style.setProperty('--c', c.c1); tbl.appendChild(row); rowsEl[c.code] = row;
    }
    scDot = document.createElementNS('http://www.w3.org/2000/svg', 'g'); scDot.setAttribute('class', 'f1-sc'); scDot.style.display = 'none';   // 设计155 安全车点：银白带橙边、头上「SC」
    scDot.innerHTML = '<circle r="2.1"/><rect x="-2.6" y="-6" width="5.2" height="2.9" rx="0.6"/><text x="0" y="-3.7">SC</text>'; gCars.appendChild(scDot);
    tbl.style.height = `${r.cars.length * RH}px`; return true;
  };
  // 设计148：名次表、圈数、提示 250 毫秒刷一次；车点用 requestAnimationFrame 每帧挪（只改 22 个 transform）；面板关了 / 页面不在前台就停
  let raf = 0, iv = 0;
  const stopAll = () => { clearInterval(iv); cancelAnimationFrame(raf); raf = 0; document.removeEventListener('visibilitychange', onVis); };
  const draw = () => {
    raf = 0; if (!p.body.isConnected) { stopAll(); return; } if (!r || document.hidden) return;
    const tt = clock(); const P = carProgs(r, tt);
    if (scDot) { const z = scState(r, tt, P); if (!z) scDot.style.display = 'none'; else { const [sx, sy] = z.pit != null ? G.pitPointAt(r.track, z.pit) : G.pointAt(r.track, z.prog); scDot.style.display = ''; scDot.setAttribute('transform', `translate(${sx.toFixed(2)},${sy.toFixed(2)})`); } }
    for (const x of P.cars) {
      const d = dots[x.code]; const [px, py] = x.xy || (x.pit != null ? G.pitPointAt(r.track, x.pit) : G.pointAt(r.track, x.prog)); d.setAttribute('transform', `translate(${px.toFixed(2)},${py.toFixed(2)})`);
      if (d._out !== x.out) { d._out = x.out; d.classList.toggle('out', x.out); }
      const rk = x.red ? `${x.red.crowded ? 1 : 0}${x.red.show ? 1 : 0}${x.red.level}|${x.red.nx.toFixed(2)}` : '';   // 设计150 补：红旗排队太挤就缩点、只给 LIN / QIN 和前 3 名标名字（错开几层）
      if (d._rk !== rk) { d._rk = rk; const me = d.classList.contains('me'); const cc = d.children[1], tx = d.children[2]; const sp = x.red ? x.red.spacing : 0;
        cc.setAttribute('r', x.red && x.red.crowded ? Math.max(0.3, sp * (me ? 0.48 : 0.4)).toFixed(2) : (me ? 1.9 : 1.15));
        tx.style.display = x.red && x.red.crowded && !x.red.show ? 'none' : '';
        const ln = d.children[3];
        if (x.red && x.red.crowded && x.red.show) {   // 一层里侧、一层外侧交替，越往后越远；一根细线连到点上
          const lv = x.red.level; const side = lv % 2 ? -1 : 1; const dd = side * (2.6 + 2.6 * Math.floor(lv / 2)); const lx = x.red.nx * dd, ly = x.red.ny * dd;
          tx.setAttribute('x', lx.toFixed(2)); tx.setAttribute('y', (ly + 0.9).toFixed(2)); ln.setAttribute('x2', (lx * 0.78).toFixed(2)); ln.setAttribute('y2', (ly * 0.78).toFixed(2)); ln.style.display = '';
        } else { tx.setAttribute('x', '0'); tx.setAttribute('y', me ? -2.8 : -1.9); ln.style.display = 'none'; } }
      if (d._stop !== x.stop) { d._stop = x.stop; d.classList.toggle('stop', !!x.stop); if (x.stop) d.firstChild.setAttribute('stroke', TYRE_C[x.stop] || '#fff'); }   // 停车换胎：闪一个换上的胎色圈
    }
    if (!shown) raf = requestAnimationFrame(draw);
  };
  const kick = () => { if (!raf && !document.hidden && p.body.isConnected) raf = requestAnimationFrame(draw); };
  function onVis() { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else kick(); }
  document.addEventListener('visibilitychange', onVis);
  const frame = () => {
    if (!p.body.isConnected) { stopAll(); return; }
    const t = clock(); if (!r && !build()) { const pre = p.body.querySelector('.f1-pre'); pre.style.display = ''; pre.textContent = `还有 ${Math.max(1, Math.ceil((m.at - t) / 60e3))} 分钟开跑（${new Date(m.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}）`; p.body.querySelector('.f1-lap').textContent = '还没开跑'; return; }
    kick();
    const S = snapshot(r, t);
    p.body.querySelector('.f1-lap').textContent = `第 ${S.lap} / ${S.laps} 圈`; p.body.querySelector('.f1-pre').style.display = 'none';
    const say = (text, me) => { if (now() < alertUntil && lastMe && !me) return; lastMe = !!me; lastAlert = text; alertUntil = now() + 6000; };   // 自己车的提示不被别人的盖掉
    if (S.lap !== lastLap && !S.before && !S.done) {   // 设计155：安全车出动（这圈一开始，车从维修通道开出来）/ 绿旗 / VSC 结束
      const name = (c) => r.cars[c].code;
      if (r.sc && S.lap === r.sc.from) { say(r.sc.car != null ? `${name(r.sc.car)} 退赛，安全车出动` : '安全车出动', r.sc.car != null && !!(r.cars[r.sc.car] || {}).me); scSay = now() + 6000; }
      if (r.sc && S.lap === r.sc.to + 1 && lastLap === r.sc.to) { say('绿旗 · 比赛重新开始', false); green = true; }
      if (r.vsc && S.lap === r.vsc.to + 1 && lastLap === r.vsc.to) say('VSC 结束', false);
    }
    if (S.lap !== lastLap) { lastLap = S.lap; const ev = eventsAt(r, S.lap).filter((e) => e.type !== 'pit' && e.type !== 'sc'); const name = (c) => r.cars[c].code; const x = pickAlert(r, ev);   // 进站 / 出站按车走（设计154，下面）
      if (x) say(alertText(x, name, r), x.car != null && !!(r.cars[x.car] || {}).me); }
    // 设计154：「XXX 进站」在这台车开进维修通道入口那一刻（pitsOf 的 tE）；出通道（tX）「XXX 出站 P几，换上 中」
    if (lastT != null && t > lastT && t - lastT < r.lapMs * 2) {
      const pos = Object.fromEntries(S.rows.map((x) => [x.car, x.pos])); for (const a of pitAlerts(r, lastT, t, pos)) say(a.text, a.me);
      for (const a of passList(r)) if (lastT < a.t && a.t <= t) say(a.text, a.me);   // 设计153 超车：两车在地图上真的换位那一刻
    }
    lastT = t;
    // 设计154：差距 = 位置差 × 一圈秒数；每台车过线那一刻用核心那圈的精确差距校正，校正量在这台车跑下一圈的过程中慢慢收回（不跳来跳去）
    if (!S.done && !S.red && !S.before) {
      const g = {}; for (const x of S.rows) { if (x.out || x.gLead == null) continue; const c = corr[x.code] || (corr[x.code] = { own: x.own, v: 0, t0: t });
        if (x.own > c.own) { c.own = x.own; c.v = x.exact != null && x.pos > 1 ? x.exact - x.gLead : 0; c.t0 = t; }
        g[x.code] = Math.max(0, x.gLead + c.v * Math.max(0, 1 - (t - c.t0) / r.lapMs)); }
      S.rows.forEach((x, i) => { if (x.out || i === 0 || g[x.code] == null || /圈/.test(x.gap)) return; x.gap = `+${g[x.code].toFixed(1)}`; const a = S.rows[i - 1]; x.int = a.out ? '' : `+${Math.max(0, g[x.code] - (i === 1 ? 0 : g[a.code] ?? 0)).toFixed(1)}`; });
    }
    const ae = p.body.querySelector('.f1-alert'); const flag = S.red ? 'red' : S.sc ? 'sc' : S.vsc ? 'vsc' : '';   // 设计150：红旗 > 安全车 > VSC
    const scLast = flag === 'sc' && r.sc && S.lap === r.sc.to; if (now() >= alertUntil) green = false;
    ae.innerHTML = flag === 'sc' && now() < scSay ? lastAlert : flag ? (scLast ? '安全车本圈进站' : flag === 'vsc' ? 'VSC<small>全场限速</small>' : FLAG_TXT[flag]) : now() < alertUntil ? lastAlert : ''; for (const k of ['red', 'sc', 'vsc']) ae.classList.toggle(k, flag === k); ae.classList.toggle('green', !flag && green); ae.classList.toggle('me', !flag && now() < alertUntil && lastMe); p.body.querySelector('.f1-map').classList.toggle('red', !!S.red);   // 红旗排队时把「PIT」字藏起来，不挡名字
    for (const x of S.rows) {
      const e = rowsEl[x.code]; const tf = `translateY(${(x.pos - 1) * RH}px)`; if (e.style.transform !== tf) e.style.transform = tf; e.classList.toggle('out', !!x.out);
      const html = `<em>${x.pos}</em><span><i></i>${x.code}${x.pen && x.pen.length ? x.pen.map((g) => `<u class="f1-pen">${g}</u>`).join('') : ''}<small>${x.me ? x.name : x.teamName}</small></span><b>${x.int}</b><b>${x.gap}</b><span class="ty ${x.tyre}">${TYRE[x.tyre] || x.tyre}${x.age != null ? `<small>${x.age}</small>` : ''}</span><span>${x.pits}</span>`;
      if (e.innerHTML !== html) e.innerHTML = html;
    }
    if (S.done && !shown) { draw(); shown = true; clearInterval(iv); cancelAnimationFrame(raf); raf = 0; document.removeEventListener('visibilitychange', onVis); setTimeout(() => onDone && onDone(), 600); }
  };
  iv = setInterval(frame, 250); frame();
  return { stop: stopAll };
}

// ---------- 单站结果 ----------
/** 设计150：这站出过红旗 / 安全车 / VSC，结果框顶上一行（老比赛只有安全车） */
export function evLine(r) {
  const x = []; if (r.red) x.push(`<b class="red">红旗</b>（第 ${r.red.lap} 圈）`); if (r.sc) x.push(`<b>安全车</b>（第 ${r.sc.from}～${r.sc.to} 圈）`); if (r.vsc) x.push(`<b>VSC</b>（第 ${r.vsc.from}～${r.vsc.to} 圈）`);
  return x.length ? `<div class="f1-res-ev">这站出过：${x.join(' · ')}</div>` : '';
}
export function openResult(n, live = null, fromHistory = false, replay = false) {
  const s = game.state; const t = now(); const m = F.raceMeta(s, n); const r = F.raceView(s, n, Math.max(t, m.end + 1)); if (!r) return null;
  const st = F.standingsUI(s, Math.max(t, m.end + 1)); const me = st.find((x) => x.me); const mine = r.cars.filter((c) => c.me); const pts = mine.reduce((a, c) => a + c.pts, 0);
  const key = `${m.season}-${n}`; if (!fromHistory && !replay) ui(s).res[key] = 1; const says = F.driverSay(s, n) || [];   // 开跑时核心挑好的赛后一句
  const p = openPanel(`第 ${n} 站 ${m.track.city} · 结果${replay ? '（重放）' : ''}`, { onClose: () => after() });
  const penOf = (car) => (r.pens || []).filter((x) => x.car === car);   // 设计150 这台车的处罚
  const gridMe = F.gridOfMe(s, n);   // 设计151 LIN / QIN 发车位置（老比赛没有）
  const stOf = (car) => (r.stints && r.stints[car] ? stintText(r.stints[car]) : '');   // 设计153 每台车的轮胎策略（核心 stints 按车下标）
  const face = (c) => { const p2 = `assets/f1/f1_driver_${c.car === 0 ? "lin" : c.car === 1 ? "qin" : c.code.toLowerCase()}.webp`;   /* 设计152 林骁缩写改 LXI，头像文件还是 lin */ return hasAsset(p2) ? `<img class="f1-face" src="${asset(p2)}" alt="">` : `<i class="f1-face ph">${c.code}</i>`; };
  p.body.innerHTML = `${replay ? '<div class="f1-rp-tag">重放 · 积分和积分榜不变</div>' : ''}${evLine(r)}${mine.map((c) => `<div class="f1-res-d">${face(c)}<div><b>${c.name} <small>#${c.no} ${c.code}</small></b><div class="f1-res-pos ${c.outLap ? 'neg' : c.pos <= 3 ? 'pos' : ''}">${c.outLap ? `第 ${c.outLap} 圈退赛` : `第 ${c.pos} 名`}${c.pts ? ` · +${c.pts} 分` : ''}</div>${gridMe ? `<div class="tr-gain">发车 P${gridMe[c.car]}</div>` : ''}${stOf(c.car) ? `<div class="f1-res-st">轮胎：${stOf(c.car)}</div>` : ''}${penOf(c.car).map((x) => `<div class="f1-res-pen">第 ${x.lap} 圈 ${F.penText(x)}</div>`).join('')}${says[c.car] ? `<div class="f1-res-say">「${says[c.car]}」</div>` : ''}</div></div>`).join('')}
    <div class="sum-card"><div><small>这站积分</small><b>+${pts}</b></div><div><small>车队积分榜</small><b>第 ${me ? me.rank : '-'} 名</b><small>${me ? me.pts : 0} 分</small></div></div>
    <div class="sd-rec-title">全场名次</div><div class="f1-res-all">${r.order.map((car, i) => { const c = r.cars[car]; return `<div class="f1-std-row ${c.me ? 'me' : ''}"><em>${i + 1}</em><i style="background:${c.c1}"></i><span>${c.code}${penOf(car).map((x) => `<u class="f1-pen">${F.penTag(x)}</u>`).join('')} <small>${c.teamName}</small>${stOf(car) ? `<u class="f1-st">${stOf(car)}</u>` : ''}</span><b>${c.outLap ? '退赛' : c.pts ? '+' + c.pts : ''}</b></div>`; }).join('')}</div>
    ${gridMe ? '<button class="btn f1-qres" style="width:100%;margin-bottom:8px">看排位赛结果</button>' : ''}<button class="btn gold big f1-ok" style="width:100%">好</button>`;
  p.body.querySelector('.f1-ok').onclick = () => p.close(); game.save();
  const qb = p.body.querySelector('.f1-qres'); if (qb) qb.onclick = () => import('./f1quali.js?v=5d7b1cc7').then((u) => u.openQualiResult(n));   // 设计151 排位结果框入口
  let did = false;
  async function after() {
    if (did || fromHistory) return; did = true; if (live) live.close();
    if (replay) {   // 设计146：重放不加积分、不弹颁奖框、不播冠军剧情；带秘书的赛后一段 + 夜场过夜（按这站真实结果）
      if (FW.replayOf(s, m.season, n) && FW.takeReplayPart(s, m.season, n, 'post')) { game.save(); await playWatch(s, n, 'post', mine.map((c) => ({ pos: c.pos, dnf: !!c.outLap })), true); if (FW.takeReplayPart(s, m.season, n, 'night')) { game.save(); await playWatch(s, n, 'night', null, true); } }
      return;
    }
    if (FW.watchOf(s, m.season, n) && FW.takePart(s, m.season, n, 'post')) { game.save(); await playWatch(s, n, 'post', mine.map((c) => ({ pos: c.pos, dnf: !!c.outLap }))); if (FW.takePart(s, m.season, n, 'night')) { game.save(); await playWatch(s, n, 'night'); } }
    if (F.award(s)) openAwards();
  }
  return p;
}

// ---------- 带秘书看：赛前 / 赛后 / 夜场过夜（看比赛_<id>.json；背景 bg_f1_paddock / bg_f1_hotel_night） ----------
export function playWatch(s, n, part, me = null, replay = false) {
  const m = F.raceMeta(s, n); const W = replay ? FW.replayOf(s, m.season, n) : FW.watchOf(s, m.season, n); if (!W) return Promise.resolve();
  const lines = FW.watchLines(s, W.sec, n, part, { me }).map((x) => (x && x.morning ? { bg: 'bg_f1_hotel_night', label: '第二天早上', light: true } : x));
  if (!lines.length) return Promise.resolve();
  const night = part === 'night';
  return playScene(lines, { sec: SEC_BY_ID[W.sec] ? W.sec : undefined, bg: night ? 'bg_f1_hotel_night' : 'bg_f1_paddock', title: night ? `${m.track.city} · 赛道边的酒店` : `${m.track.city} · 围场` });
}

// ---------- 赛季颁奖框：冠军那年先播冠军剧情；排名、奖金 / 赞助两行、花的预算；最后一页新赛季预算框 ----------
let awardOpen = false;
export async function openAwards(done) {
  const s = game.state; const a = F.award(s); if (!a || awardOpen) return null; awardOpen = true;
  { const C = F.championScene(s); if (C) { await playScene(C.steps, { sec: C.sec || undefined, bg: C.bg, title: C.title }); F.markChampion(s); game.save(); } }   // 冠军那年颁奖框之前播（开发1 championScene）
  const p = openPanel(`第 ${a.no} 赛季 · 颁奖`, { onClose: () => { awardOpen = false; F.ackAward(game.state); game.changed(); game.save(); } });
  const sum = a.prize + a.sponsor - a.spent;
  p.body.innerHTML = `<div class="f1-award">${trophyImg(a.rank)}<b>${a.rank === 1 ? '车队世界冠军！' : `车队积分榜第 ${a.rank} 名`}</b><small>${a.points} 分 · 赢了 ${a.wins} 站</small></div>
    <div class="f1-brow"><span>奖金（第 ${a.rank} 名）</span><b class="pos">${yi(a.prize)}</b></div>
    <div class="f1-brow"><span>赞助</span><b class="pos">${yi(a.sponsor)}</b></div><div class="tr-gain">赞助 = 基础 ${yi(a.sponsorBase)} × 属性系数 ${a.sponsorK}（气场 + 人脉），属性多带来 ${yi(a.fromAttr)}。奖金和赞助都进个人现金。</div>
    <div class="f1-brow"><span>这个赛季花在套件上</span><b class="neg">${yi(a.spent)}</b></div>${a.refund >= 0.01 ? `<div class="f1-brow"><span>没花完的预算退回</span><b>${yi(a.refund)}</b></div>` : ''}
    <div class="f1-brow"><span>这个赛季个人现金</span><b class="${sum >= 0 ? 'pos' : 'neg'}">${sum >= 0 ? '+' : ''}${yi(sum)}</b></div><div class="tr-gain">奖金 + 赞助 − 花费。车队估值 ${yi(F.teamValue())}（入场费）。</div>
    <button class="btn gold big f1-nx" style="width:100%">下一页：第 ${a.no + 1} 赛季预算</button>`;
  p.body.querySelector('.f1-nx').onclick = () => { p.close(); import('./f1.js?v=5d7b1cc7').then((u) => u.openBudget(done)); };
  return p;
}

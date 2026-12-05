// 设计139 第六、八节（开发2）：直播画面（学 F1 Manager 的 2D）——上半屏赛道线 + 22 个点，下半屏名次表；单站结果；赛季颁奖框（冠军那年先播冠军剧情）。
// 结果开跑时核心就按种子算好（F.resultOf），每圈数据用 F.laps 算；直播只按实时放出来：没有倍速、没有跳过。设计146 重放在 ui/f1replay.js（共用 mountRace）
import * as F from '../core/f1api.js?v=0f4123e7';
import * as FW from '../core/f1watch.js?v=0f4123e7';
import * as G from '../core/f1geo.js?v=0f4123e7';
import { SEC_BY_ID } from '../config/secretaries.js?v=0f4123e7';
import { asset, hasAsset } from '../platform/assets.js?v=0f4123e7';
import { game } from '../game.js?v=0f4123e7';
import { now } from '../core/clock.js?v=0f4123e7';
import { h, openPanel } from './dom.js?v=0f4123e7';
import { openFull } from './shell.js?v=0f4123e7';
import { playScene } from './scene.js?v=0f4123e7';

const ui = (s) => { const u = (s.f1ui = s.f1ui || {}); for (const k of ['notice', 'res']) u[k] = u[k] || {}; return u; };
const yi = (v) => (Math.abs(v) >= 1e8 ? `${+(v / 1e8).toFixed(2)} 亿` : `¥${Math.round(v).toLocaleString('zh-CN')}`);
const trophyImg = (rank) => { const k = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'plaque'; const p = `assets/f1/f1_trophy_${k}.webp`; return hasAsset(p) ? `<img class="f1-cup big" src="${asset(p)}" alt="">` : `<i class="f1-cup big ph ${k}">${rank <= 3 ? ['', '金杯', '银杯', '铜杯'][rank] : '纪念牌'}</i>`; };
const TYRE = { S: '软', M: '中', H: '硬', I: '雨', W: '全雨' };
const TYRE_C = { S: '#ff4d4d', M: '#f5d000', H: '#ffffff', I: '#2ecc71', W: '#3fa9f5' };   // 设计149 换胎圈：软红 / 中黄 / 硬白 / 雨绿

/** 这一刻的比赛状态（纯计算，测试也用）。名次表照上一圈过线时的名次和差距（像计时塔），地图上的点照插值连续走。r = F.raceView：领头的人每 lapMs 跑一圈；每辆车 = 圈数 + 这圈进度 − 差第一的秒数 ÷ 一圈的秒数（差距在上一圈、这一圈的结束之间插值）。
 *  rows[{ car, code, name, teamName, c1, me, pos, prog, out, gap, int, tyre, pits }]，lap 第几圈，sc 安全车，done 跑完（照 r.order） */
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
function pitsOf(r) {
  if (r._pits) return r._pits; const out = r.cars.map(() => []);
  const sim = (F.F1_CFG && F.F1_CFG.sim) || {}; const P = sim.pit || [21, 25]; const mid = (P[0] + P[1]) / 2;
  const find = (j, target, cut) => { let lo = r.at, hi = r.end; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (progOf(r, j, m, cut).prog < target) lo = m; else hi = m; } return hi; };
  for (const e of r.events || []) {
    if (e.type !== 'pit' || e.car == null) continue; const j = r.cars.findIndex((c) => c.car === e.car); if (j < 0) continue;
    const c = r.cars[j]; if (c.outLap && c.outLap <= e.lap + 1) continue; if (e.lap >= r.laps) continue;
    const l = mid * (r.sc && e.lap >= r.sc.from && e.lap <= r.sc.to ? 0.5 : 1); const cut = { L: e.lap, l };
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
export function carProgs(r, t) {
  const PS = pitsOf(r); let head = null; const cars = new Array(r.cars.length);
  for (let j = 0; j < r.cars.length; j++) {
    const c = r.cars[j]; let x = null;
    for (const p of PS[j]) {
      if (t >= p.tX) continue;
      if (t < p.tE) { x = progOf(r, j, t, p.cut); break; }
      const u = t - p.tE, D = p.tX - p.tE, dr = Math.min(p.drive, D / 2); let s, stop = null;   // 开进去 → 停在 PIT 换胎 → 开出来
      if (u < dr) s = -G.PIT_HALF + G.PIT_HALF * (u / dr); else if (u > D - dr) s = G.PIT_HALF * ((u - (D - dr)) / dr); else { s = 0; stop = p.tyre; }
      const b = progOf(r, j, t); x = { ...b, prog: p.L + s, pit: s, stop }; break;
    }
    if (!x) x = progOf(r, j, t);
    if (!head) head = x;
    const R = x.gone ? null : redQueue(r, j, t, x); const xy = R ? R.xy : null;
    cars[j] = { car: c.car, code: c.code, prog: x.prog, out: x.gone, pit: x.pit == null ? null : x.pit, stop: R ? null : x.stop || null, xy, red: R ? R.q : null };
  }
  const h0 = head || progOf(r, 0, t); return { lap: h0.lap, frac: h0.frac, before: h0.before, done: h0.done, paused: !!h0.paused, cars };
}
export function snapshot(r, t) {
  const P = carProgs(r, t); const { lap, before, done } = P; const L = r.laps;
  const fr = r.frames; const cur = fr[lap - 1]; const prev = P.paused ? cur : lap >= 2 ? fr[lap - 2] : null;   // 设计150 补：红旗暂停时名次表就按重新发车的名次（跟通道里排的一样）
  const at = (F_, c, k) => { if (!F_) return null; const i = F_.order.indexOf(c); return i < 0 ? null : F_[k][i]; };
  const rows = r.cars.map((c, j) => {
    const { prog, out: gone } = P.cars[j];
    return { car: c.car, code: c.code, name: c.name, teamName: c.teamName, c1: c.c1, me: c.me, prog, out: !!gone, gLead: prev ? at(prev, c.car, 'gap') : null, tyre: (prev ? at(prev, c.car, 'tyre') : at(cur, c.car, 'tyre')) || 'M', pits: prev ? at(prev, c.car, 'pits') || 0 : 0 };
  });
  if (done) { const ix = Object.fromEntries(r.order.map((c, i) => [c, i])); rows.sort((a, b) => ix[a.car] - ix[b.car]); }
  else { const ord = (prev || fr[0]).order; const ix = Object.fromEntries(ord.map((c, i) => [c, i])); rows.sort((a, b) => (a.out - b.out) || ((prev ? ix[a.car] - ix[b.car] : b.prog - a.prog))); }   // 名次表按上一圈过线的名次（像计时塔），点在地图上照插值走
  rows.forEach((x, i) => {
    x.pos = i + 1; if (x.out) { x.gap = '退赛'; x.int = ''; return; }
    if (i === 0) { x.gap = '领先'; x.int = ''; return; }
    if (x.gLead == null) { x.gap = ''; x.int = ''; return; }
    x.gap = x.gLead >= r.lapSec ? `+${Math.floor(x.gLead / r.lapSec)} 圈` : `+${x.gLead.toFixed(1)}`;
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
/** 设计150：顶上状态、提示 */
const FLAG_TXT = { red: '红旗 · 比赛暂停', sc: '安全车', vsc: 'VSC' };
/** 一圈里好几件事只提示一件：红旗 > 退赛 > 安全车 > VSC > 自己车的处罚 > 自己车进站 > 处罚 > 进站 > 下雨 */
export function pickAlert(r, ev) {
  const me = (e) => e.car != null && !!(r.cars[e.car] || {}).me; const f = (ty, m) => ev.find((e) => e.type === ty && (m == null || me(e) === m));
  return f('red') || f('dnf') || f('sc') || f('vsc') || f('pen', true) || f('pit', true) || f('pen') || f('pit') || f('rain') || null;
}
export function alertText(x, name) {
  if (x.type === 'red') return '红旗 · 比赛暂停'; if (x.type === 'dnf') return `${name(x.car)} 退赛`; if (x.type === 'sc') return '安全车出动'; if (x.type === 'vsc') return '虚拟安全车（VSC）';
  if (x.type === 'pen') return `${name(x.car)} ${F.penText(x)}`; if (x.type === 'rain') return '下雨了，全换雨胎'; return `${name(x.car)} 进站`;
}
/** 这一圈（刚跑完的）出了什么事：安全车、进站、退赛、下雨 */
export function eventsAt(r, lap) { return (r.events || []).filter((x) => x.lap === lap - 1 || (x.type === 'rain' && lap === 1)); }

// ---------- 直播 ----------
let liveOpen = null;
export async function openLive(n) {
  const s = game.state; if (!F.hasTeam(s)) return null; if (liveOpen) liveOpen.close();
  const m = F.raceMeta(s, n); const W = FW.watchOf(s, m.season, n);
  if (W && now() < m.end && FW.takePart(s, m.season, n, 'pre')) { game.save(); await playWatch(s, n, 'pre'); }
  const p = openFull(`第 ${n} 站 · ${m.track.city}`, { onClose: () => { liveOpen = null; } }); liveOpen = p;
  mountRace(p, s, n, { clock: now, onDone: () => openResult(n, p) });
  return p;
}
/** 比赛画面（直播、设计146 重放共用）：clock() 给「比赛里的时间」——直播就是现在，重放是 f1replay 给的虚拟时间；r = 重放时先算好的 raceView；top 顶上多放的东西（重放那一条） */
export function mountRace(p, s, n, { clock, onDone, r: r0 = null, top = '' }) {
  const m = F.raceMeta(s, n); const tr = m.track; const T = F.team(s);
  const st = G.startOf(tr); const nx = -st.dy, ny = st.dx; const PL = G.pitLane(tr);   // 设计149 维修通道
  p.body.classList.add('f1-live');
  p.body.innerHTML = `${top}<div class="f1-top"><b class="f1-lap"></b><span>${tr.name}<em class="f1-wx"></em></span><em class="f1-alert"></em></div>
    <svg class="f1-map" viewBox="-4 -6 108 76"><path d="${G.pathOf(tr)}" class="f1-track"/><path d="${G.pathOf(tr)}" class="f1-track-in"/>
      <line x1="${st.x + nx * 2.4}" y1="${st.y + ny * 2.4}" x2="${st.x - nx * 2.4}" y2="${st.y - ny * 2.4}" class="f1-startline"/>
      <path d="M${st.x + st.dx * 5 + nx * 3.2},${st.y + st.dy * 5 + ny * 3.2} l${-st.dx * 2.4 + nx * 1.1},${-st.dy * 2.4 + ny * 1.1} l${-nx * 2.2},${-ny * 2.2}Z" class="f1-arrow"/>
      <path d="${PL.path}" class="f1-pitlane"/><text x="${PL.label[0].toFixed(1)}" y="${PL.label[1].toFixed(1)}" class="f1-pittxt">PIT</text>
      <g class="f1-cars"></g></svg>
    <div class="f1-pre"></div>
    <div class="f1-tbl-h"><span>名次</span><span>车手</span><span>差前车</span><span>差第一</span><span>胎</span><span>进站</span></div>
    <div class="f1-tbl"></div>`;
  const gCars = p.body.querySelector('.f1-cars'); const tbl = p.body.querySelector('.f1-tbl'); const dots = {}; const rowsEl = {}; const RH = 26;
  let r = null; let shown = false; let lastAlert = '', alertUntil = 0, lastLap = 0, lastMe = false;
  const build = () => {
    r = r0 || F.raceView(s, n, now()); if (!r) return false;
    p.body.querySelector('.f1-wx').textContent = r.rain ? ' · 下雨' : ' · 晴';
    const order = r.cars.slice().sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0));   // 自己的两辆最后画（在最上面）
    for (const c of order) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', `f1-car${c.me ? ' me' : ''}`);
      g.innerHTML = `<circle class="f1-tyre" r="${c.me ? 3 : 2.2}"/><circle r="${c.me ? 1.9 : 1.15}" fill="${c.c1}" ${c.me ? `stroke="${T.c2}" stroke-width="0.6"` : 'stroke="#0b1220" stroke-width="0.3"'}/><text x="0" y="${c.me ? -2.8 : -1.9}" class="f1-code">${c.code}</text><line class="f1-lead" x1="0" y1="0" x2="0" y2="0" style="display:none"/>`;
      gCars.appendChild(g); dots[c.code] = g;
      const row = h('div', `f1-row${c.me ? ' me' : ''}`); row.style.setProperty('--c', c.c1); tbl.appendChild(row); rowsEl[c.code] = row;
    }
    tbl.style.height = `${r.cars.length * RH}px`; return true;
  };
  // 设计148：名次表、圈数、提示 250 毫秒刷一次；车点用 requestAnimationFrame 每帧挪（只改 22 个 transform）；面板关了 / 页面不在前台就停
  let raf = 0, iv = 0;
  const stopAll = () => { clearInterval(iv); cancelAnimationFrame(raf); raf = 0; document.removeEventListener('visibilitychange', onVis); };
  const draw = () => {
    raf = 0; if (!p.body.isConnected) { stopAll(); return; } if (!r || document.hidden) return;
    const P = carProgs(r, clock());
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
    if (S.lap !== lastLap) { lastLap = S.lap; const ev = eventsAt(r, S.lap); const name = (c) => r.cars[c].code; const x = pickAlert(r, ev);
      if (x) { lastMe = x.car != null && !!(r.cars[x.car] || {}).me; lastAlert = alertText(x, name); alertUntil = now() + 6000; } }
    const ae = p.body.querySelector('.f1-alert'); const flag = S.red ? 'red' : S.sc ? 'sc' : S.vsc ? 'vsc' : '';   // 设计150：红旗 > 安全车 > VSC
    ae.textContent = flag ? FLAG_TXT[flag] : now() < alertUntil ? lastAlert : ''; for (const k of ['red', 'sc', 'vsc']) ae.classList.toggle(k, flag === k); ae.classList.toggle('me', !flag && now() < alertUntil && lastMe); p.body.querySelector('.f1-map').classList.toggle('red', !!S.red);   // 红旗排队时把「PIT」字藏起来，不挡名字
    for (const x of S.rows) {
      const e = rowsEl[x.code]; const tf = `translateY(${(x.pos - 1) * RH}px)`; if (e.style.transform !== tf) e.style.transform = tf; e.classList.toggle('out', !!x.out);
      const html = `<em>${x.pos}</em><span><i></i>${x.code}${x.pen && x.pen.length ? x.pen.map((g) => `<u class="f1-pen">${g}</u>`).join('') : ''}<small>${x.me ? x.name : x.teamName}</small></span><b>${x.int}</b><b>${x.gap}</b><span class="ty ${x.tyre}">${TYRE[x.tyre] || x.tyre}</span><span>${x.pits}</span>`;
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
  const face = (c) => { const p2 = `assets/f1/f1_driver_${c.code.toLowerCase()}.webp`; return hasAsset(p2) ? `<img class="f1-face" src="${asset(p2)}" alt="">` : `<i class="f1-face ph">${c.code}</i>`; };
  p.body.innerHTML = `${replay ? '<div class="f1-rp-tag">重放 · 积分和积分榜不变</div>' : ''}${evLine(r)}${mine.map((c) => `<div class="f1-res-d">${face(c)}<div><b>${c.name} <small>#${c.no} ${c.code}</small></b><div class="f1-res-pos ${c.outLap ? 'neg' : c.pos <= 3 ? 'pos' : ''}">${c.outLap ? `第 ${c.outLap} 圈退赛` : `第 ${c.pos} 名`}${c.pts ? ` · +${c.pts} 分` : ''}</div>${penOf(c.car).map((x) => `<div class="f1-res-pen">第 ${x.lap} 圈 ${F.penText(x)}</div>`).join('')}${says[c.car] ? `<div class="f1-res-say">「${says[c.car]}」</div>` : ''}</div></div>`).join('')}
    <div class="sum-card"><div><small>这站积分</small><b>+${pts}</b></div><div><small>车队积分榜</small><b>第 ${me ? me.rank : '-'} 名</b><small>${me ? me.pts : 0} 分</small></div></div>
    <div class="sd-rec-title">全场名次</div><div class="f1-res-all">${r.order.map((car, i) => { const c = r.cars[car]; return `<div class="f1-std-row ${c.me ? 'me' : ''}"><em>${i + 1}</em><i style="background:${c.c1}"></i><span>${c.code}${penOf(car).map((x) => `<u class="f1-pen">${F.penTag(x)}</u>`).join('')} <small>${c.teamName}</small></span><b>${c.outLap ? '退赛' : c.pts ? '+' + c.pts : ''}</b></div>`; }).join('')}</div>
    <button class="btn gold big f1-ok" style="width:100%">好</button>`;
  p.body.querySelector('.f1-ok').onclick = () => p.close(); game.save();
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
  p.body.querySelector('.f1-nx').onclick = () => { p.close(); import('./f1.js?v=0f4123e7').then((u) => u.openBudget(done)); };
  return p;
}

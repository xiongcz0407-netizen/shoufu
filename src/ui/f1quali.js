// 设计151 F1 排位赛（开发2）：正赛前 10 分钟的排位赛直播（Q1 22 台淘汰 6、Q2 16 台淘汰 6、Q3 前 10 争杆位）、排位结束到正赛开跑的「发车前」顺序表、排位结果框。
// 数据全是核心 qualiOf（种子算、跟 grid 一致、不改存档），这里只按时间放出来：每辆车按自己这节的圈速跑（这节最快的跑 3.6 圈，别的按圈速比例慢一点），不进维修通道；
// 每节里第 1 圈慢 1.2%、第 2 圈慢 0.5%、第 3 圈起 = 这节最快圈；这节结束时一定是 qualiOf 给的最快圈。直播、重放共用（clock 给时间）
import * as F from '../core/f1api.js?v=133a5325';
import * as G from '../core/f1geo.js?v=133a5325';
import { asset, hasAsset } from '../platform/assets.js?v=133a5325';
import { game } from '../game.js?v=133a5325';
import { now } from '../core/clock.js?v=133a5325';
import { h, openPanel } from './dom.js?v=133a5325';
import { mapSvg, carDot } from './f1live.js?v=133a5325';

const SLOW = [0.012, 0.005];   // 第 1、2 圈比最快圈慢多少
const LAPS = 3.6;   // 一节里最快的车跑几圈（起步错开最多 0.45 圈，慢 5% 以内的车到这节结束也都跑完 3 圈 = 都有最快圈）
const hash = (a, b) => { let x = (a * 2654435761 + b * 40503 + 12345) >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x >>> 0) / 4294967296; };
/** 这辆车在这一节的进度：{ prog（地图上的圈数）, laps（跑完几圈）, best（到现在的最快圈，没跑完一圈 null） } */
function carIn(q, S, c, t) {
  const i = S.cars.indexOf(c); const best = S.best[i]; const lapReal = ((S.end - S.start) / LAPS) * (best / Math.min(...S.best)); const off = hash(c, S.q + q.n * 7) * 0.45 * lapReal;
  const e = t - S.start - off; const prog = e / lapReal; const laps = Math.max(0, Math.floor(prog));
  let b = null; for (let k = 1; k <= laps; k++) { const v = best * (1 + (SLOW[k - 1] || 0)); b = b == null ? v : Math.min(b, v); }
  if (t >= S.end) b = best;   // 这节结束：一定是核心给的最快圈
  return { prog: Math.max(-0.45, prog), laps, best: b };
}
/** 这一刻的排位赛状态（纯计算，测试也用）：
 *  phase 'pre'（还没开始）/ 'q'（某一节里）/ 'grid'（排位完了、正赛还没开跑）；q = 第几节、left 这节还剩毫秒；
 *  rows[{ car, code, name, teamName, c1, me, best, gap, out(被淘汰), pos }] 排好序：这节还在跑的按最快圈、没圈速的在后、被淘汰的变灰沉底（按最终名次）；
 *  dots[{ car, code, prog | null（被淘汰的不在地图上） }]；ended[{ q, out }] 已经结束的节 */
export function qualiSnap(q, t) {
  const Ss = q.sessions; const last = Ss[Ss.length - 1];
  if (t < Ss[0].start) return { phase: 'pre', q: 1, left: Ss[0].end - Ss[0].start, rows: gridRows(q, null), dots: q.cars.map((c) => ({ car: c.car, code: c.code, prog: -0.02 * (c.grid || 1) })), ended: [] };
  if (t >= last.end) return { phase: 'grid', q: 3, left: 0, rows: gridRows(q, last), dots: q.cars.map((c) => ({ car: c.car, code: c.code, prog: -0.004 * ((c.grid || 22) - 1) })), ended: Ss.map((S) => ({ q: S.q, out: S.out })), pole: q.pole };
  const k = Ss.findIndex((S) => t >= S.start && t < S.end); const S = Ss[k < 0 ? 0 : k];
  const outBefore = new Set(Ss.slice(0, Math.max(0, k)).flatMap((x) => x.out));
  const rows = []; const dots = [];
  for (const c of q.cars) {
    if (outBefore.has(c.car)) { rows.push({ ...base(c), best: finalBest(q, c.car), out: true }); dots.push({ car: c.car, code: c.code, prog: null }); continue; }
    const x = carIn(q, S, c.car, t); rows.push({ ...base(c), best: x.best, out: false, si: S.cars.indexOf(c.car) }); dots.push({ car: c.car, code: c.code, prog: x.prog });
  }
  sortRows(q, rows); const top = rows.find((x) => !x.out && x.best != null); rows.forEach((x, i) => { x.pos = i + 1; x.gap = x.out || x.best == null || !top ? '' : x === top ? '杆位' : `+${(x.best - top.best).toFixed(3)}`; });
  return { phase: 'q', q: S.q, left: S.end - t, rows, dots, ended: Ss.slice(0, Math.max(0, k)).map((x) => ({ q: x.q, out: x.out })) };
}
const base = (c) => ({ car: c.car, code: c.code, name: c.name, teamName: c.teamName, c1: c.c1, me: c.me });
/** 被淘汰的车最后一次的最快圈（它被淘汰那一节） */
const finalBest = (q, car) => { for (const S of q.sessions) if (S.out.includes(car)) return S.best[S.cars.indexOf(car)]; const L = q.sessions[q.sessions.length - 1]; const i = L.cars.indexOf(car); return i >= 0 ? L.best[i] : null; };
function sortRows(q, rows) { rows.sort((a, b) => (a.out - b.out) || (a.out ? q.grid.indexOf(a.car) - q.grid.indexOf(b.car) : (a.best == null) - (b.best == null) || (a.best ?? 0) - (b.best ?? 0) || (a.si ?? 0) - (b.si ?? 0))); }   // 圈速一样（千分位）按核心这节的名次
/** 发车顺序（grid）：圈速是每台车最后一节的最快圈 */
function gridRows(q, last) {
  const by = Object.fromEntries(q.cars.map((c) => [c.car, c])); const pole = finalBest(q, q.grid[0]);
  return q.grid.map((car, i) => { const c = by[car]; const b = last ? finalBest(q, car) : null; return { ...base(c), best: b, out: false, pos: i + 1, gap: !last ? '' : i === 0 ? '杆位' : `+${(b - pole).toFixed(3)}` }; });
}
/** 这节刚结束的提示：Q1 / Q2「Q1 结束：A、B…… 被淘汰」；Q3「XXX 拿下杆位！」 */
export function endText(q, Sq, codeOf) { const S = q.sessions.find((x) => x.q === Sq); if (!S) return ''; return Sq === 3 ? `${codeOf(q.pole)} 拿下杆位！` : `Q${Sq} 结束：${S.out.map(codeOf).join('、')} 被淘汰`; }
const mm = (ms) => { const x = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };

/** 排位赛画面（直播、重放共用；复用直播的地图和点）：p = openFull 的面板；clock() 给时间；onRace() 到正赛开跑时（直播 = 正赛 at；重放 = 排位完就叫） */
export function mountQuali(p, s, n, { clock, q, top = '', onRace, raceAt = null }) {
  const T = F.team(s); const tr = q.track; const by = Object.fromEntries(q.cars.map((c) => [c.car, c])); const codeOf = (c) => (by[c] || {}).code || '?';
  p.body.classList.add('f1-live', 'f1-quali');
  p.body.innerHTML = `${top}<div class="f1-top"><b class="f1-lap"></b><span>${tr.name}</span><em class="f1-alert"></em></div>${mapSvg(tr)}
    <div class="f1-tbl-h f1-qh"><span>名次</span><span>车手</span><span>最快圈</span><span>差杆位</span></div><div class="f1-tbl f1-qtbl"></div>`;
  const gCars = p.body.querySelector('.f1-cars'); const tbl = p.body.querySelector('.f1-tbl'); const dots = {}; const rowsEl = {}; const RH = 26;
  for (const c of q.cars.slice().sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0))) { const g = carDot(c, T); gCars.appendChild(g); dots[c.code] = g; const row = h('div', `f1-row f1-qrow${c.me ? ' me' : ''}`); row.style.setProperty('--c', c.c1); tbl.appendChild(row); rowsEl[c.code] = row; }
  tbl.style.height = `${q.cars.length * RH}px`;
  let raf = 0, iv = 0, ended = 0, alert = '', alertMe = false, alertUntil = 0, done = false;
  const stopAll = () => { clearInterval(iv); cancelAnimationFrame(raf); raf = 0; };
  const draw = () => {
    raf = 0; if (!p.body.isConnected) { stopAll(); return; } if (document.hidden) return;
    const S = qualiSnap(q, clock());
    for (const d of S.dots) { const g = dots[d.code]; if (d.prog == null) { g.style.display = 'none'; continue; } g.style.display = ''; const [x, y] = G.pointAt(tr, d.prog); g.setAttribute('transform', `translate(${x.toFixed(2)},${y.toFixed(2)})`); }
    if (!done) raf = requestAnimationFrame(draw);
  };
  const frame = () => {
    if (!p.body.isConnected) { stopAll(); return; } if (!raf && !document.hidden) raf = requestAnimationFrame(draw);
    const t = clock(); const S = qualiSnap(q, t);
    p.body.querySelector('.f1-lap').textContent = S.phase === 'q' ? `排位赛 Q${S.q} · 剩 ${mm(S.left)}` : S.phase === 'grid' ? `发车前 · 正赛${raceAt ? ` ${mm(raceAt - t)} 后` : ''}开跑` : '排位赛还没开始';
    p.body.querySelector('.f1-qh').innerHTML = S.phase === 'grid' ? '<span>发车</span><span>车手</span><span>排位圈速</span><span>差杆位</span>' : '<span>名次</span><span>车手</span><span>最快圈</span><span>差杆位</span>';
    if (S.ended.length > ended) { const E = S.ended[S.ended.length - 1]; ended = S.ended.length; alert = endText(q, E.q, codeOf); alertMe = E.q === 3 ? !!(by[q.pole] || {}).me : E.out.some((c) => (by[c] || {}).me); alertUntil = now() + 8000; }
    const ae = p.body.querySelector('.f1-alert'); const on = now() < alertUntil || (S.phase === 'grid' && alert); ae.textContent = on ? alert : ''; ae.classList.toggle('me', !!on && alertMe);
    for (const x of S.rows) {
      const e = rowsEl[x.code]; const tf = `translateY(${(x.pos - 1) * RH}px)`; if (e.style.transform !== tf) e.style.transform = tf; e.classList.toggle('out', !!x.out);
      const html = `<em>${x.pos}</em><span><i></i>${x.code}<small>${x.me ? x.name : x.teamName}</small></span><b>${F.fmtLap(x.best)}</b><b>${x.gap}</b>`; if (e.innerHTML !== html) e.innerHTML = html;
    }
    const goAt = raceAt != null ? raceAt : q.sessions[q.sessions.length - 1].end;
    if (t >= goAt && !done) { done = true; stopAll(); onRace && onRace(); }
  };
  iv = setInterval(frame, 250); frame();
  return { stop: () => { done = true; stopAll(); } };
}

/** 排位结果框：杆位、LIN / QIN 发车位置、Q3 前 10 圈速 */
export function openQualiResult(n) {
  const s = game.state; const q = F.qualiView(s, n); if (!q) return null; const by = Object.fromEntries(q.cars.map((c) => [c.car, c])); const L = q.sessions[q.sessions.length - 1];
  const pole = by[q.pole]; const me = q.cars.filter((c) => c.me);
  const face = (c) => { const p2 = `assets/f1/f1_driver_${c.car === 0 ? "lin" : c.car === 1 ? "qin" : c.code.toLowerCase()}.webp`;   /* 设计152 林骁缩写改 LXI，头像文件还是 lin */ return hasAsset(p2) ? `<img class="f1-face" src="${asset(p2)}" alt="">` : `<i class="f1-face ph">${c.code}</i>`; };
  const p = openPanel(`第 ${n} 站 ${q.track.city} · 排位赛结果`);
  const top10 = L.cars.map((c, i) => ({ c, b: L.best[i] })).sort((a, b) => a.b - b.b);
  p.body.innerHTML = `<div class="f1-pole ${pole.me ? 'me' : ''}"><small>杆位</small><b>${pole.code} ${pole.name}</b><span>${pole.teamName} · ${F.fmtLap(top10[0] && top10[0].b)}</span></div>
    ${me.map((c) => `<div class="f1-res-d">${face(c)}<div><b>${c.name} <small>#${c.no} ${c.code}</small></b><div class="f1-res-pos ${c.grid <= 3 ? 'pos' : ''}">发车 P${c.grid}</div><div class="tr-gain">${c.grid <= 10 ? `Q3 ${F.fmtLap(finalBest(q, c.car))}` : `${q.sessions.find((S) => S.out.includes(c.car)) ? `Q${q.sessions.find((S) => S.out.includes(c.car)).q} 被淘汰` : ''} · ${F.fmtLap(finalBest(q, c.car))}`}</div></div></div>`).join('')}
    <div class="sd-rec-title">Q3 前 10</div><div class="f1-res-all">${top10.map((x, i) => { const c = by[x.c]; return `<div class="f1-std-row ${c.me ? 'me' : ''}"><em>${i + 1}</em><i style="background:${c.c1}"></i><span>${c.code} <small>${c.teamName}</small></span><b>${F.fmtLap(x.b)}${i ? ` <small>+${(x.b - top10[0].b).toFixed(3)}</small>` : ''}</b></div>`; }).join('')}</div>
    <button class="btn gold big f1-ok" style="width:100%">好</button>`;
  p.body.querySelector('.f1-ok').onclick = () => p.close();
  return p;
}

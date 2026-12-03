// 设计139 第六、八节（开发2）：直播画面（学 F1 Manager 的 2D）——上半屏赛道线 + 22 个点，下半屏名次表；单站结果；赛季颁奖框（冠军那年先播冠军剧情）。
// 结果开跑时核心就按种子算好（F.resultOf），每圈数据用 F.laps 重放；这里只按实时放出来：没有倍速、没有跳过、没有回放
import * as F from '../core/f1api.js?v=e8f9c217';
import * as FW from '../core/f1watch.js?v=e8f9c217';
import * as G from '../core/f1geo.js?v=e8f9c217';
import { SEC_BY_ID } from '../config/secretaries.js?v=e8f9c217';
import { asset, hasAsset } from '../platform/assets.js?v=e8f9c217';
import { game } from '../game.js?v=e8f9c217';
import { now } from '../core/clock.js?v=e8f9c217';
import { h, openPanel } from './dom.js?v=e8f9c217';
import { openFull } from './shell.js?v=e8f9c217';
import { playScene } from './scene.js?v=e8f9c217';

const ui = (s) => { const u = (s.f1ui = s.f1ui || {}); for (const k of ['notice', 'res']) u[k] = u[k] || {}; return u; };
const yi = (v) => (Math.abs(v) >= 1e8 ? `${+(v / 1e8).toFixed(2)} 亿` : `¥${Math.round(v).toLocaleString('zh-CN')}`);
const trophyImg = (rank) => { const k = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'plaque'; const p = `assets/f1/f1_trophy_${k}.webp`; return hasAsset(p) ? `<img class="f1-cup big" src="${asset(p)}" alt="">` : `<i class="f1-cup big ph ${k}">${rank <= 3 ? ['', '金杯', '银杯', '铜杯'][rank] : '纪念牌'}</i>`; };
const TYRE = { S: '软', M: '中', H: '硬', I: '雨', W: '全雨' };

/** 这一刻的比赛状态（纯计算，测试也用）。名次表照上一圈过线时的名次和差距（像计时塔），地图上的点照插值连续走。r = F.raceView：领头的人每 lapMs 跑一圈；每辆车 = 圈数 + 这圈进度 − 差第一的秒数 ÷ 一圈的秒数（差距在上一圈、这一圈的结束之间插值）。
 *  rows[{ car, code, name, teamName, c1, me, pos, prog, out, gap, int, tyre, pits }]，lap 第几圈，sc 安全车，done 跑完（照 r.order） */
export function snapshot(r, t) {
  const L = r.laps; const e = t - r.at; const before = e < 0; const done = t >= r.end;
  const lap = before ? 1 : done ? L : Math.min(L, Math.floor(e / r.lapMs) + 1); const frac = before || done ? (done ? 1 : 0) : (e % r.lapMs) / r.lapMs;
  const fr = r.frames; const cur = fr[lap - 1]; const prev = lap >= 2 ? fr[lap - 2] : null;
  const at = (F_, c, k) => { if (!F_) return null; const i = F_.order.indexOf(c); return i < 0 ? null : F_[k][i]; };
  const grid = fr[0].order;   // 第 1 圈结束的名次当发车顺序（排位）
  const rows = r.cars.map((c) => {
    const outLap = c.outLap || 0; const gone = outLap && (done || outLap <= lap - 1 || (outLap === lap && frac >= 1));
    const g0 = prev ? (at(prev, c.car, 'gap') ?? at(prev, c.car, 'gap')) : grid.indexOf(c.car) * 0.25; const g1 = at(cur, c.car, 'gap');
    let prog;
    if (done) prog = L; else if (before) prog = -grid.indexOf(c.car) * 0.004;
    else if (gone) { const gl = outLap >= 2 ? at(fr[outLap - 2], c.car, 'gap') || 0 : 0; prog = outLap - 1 - gl / r.lapSec; }
    else { const a = g0 == null ? 0 : g0; const b = g1 == null ? a : g1; prog = lap - 1 + frac - (a + (b - a) * frac) / r.lapSec; }
    const Fp = prev || cur; return { car: c.car, code: c.code, name: c.name, teamName: c.teamName, c1: c.c1, me: c.me, prog, out: !!gone, gLead: prev ? at(prev, c.car, 'gap') : null, tyre: (prev ? at(prev, c.car, 'tyre') : at(cur, c.car, 'tyre')) || 'M', pits: prev ? at(prev, c.car, 'pits') || 0 : 0 };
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
  const sc = !!(r.sc && lap >= r.sc.from && lap <= r.sc.to && !done && !before);
  return { lap, laps: L, rows, sc, done, before };
}
/** 这一圈（刚跑完的）出了什么事：安全车、进站、退赛、下雨 */
export function eventsAt(r, lap) { return (r.events || []).filter((x) => x.lap === lap - 1 || (x.type === 'rain' && lap === 1)); }

// ---------- 直播 ----------
let liveOpen = null;
export async function openLive(n) {
  const s = game.state; if (!F.hasTeam(s)) return null; if (liveOpen) liveOpen.close();
  const m = F.raceMeta(s, n); const W = FW.watchOf(s, m.season, n);
  if (W && now() < m.end && FW.takePart(s, m.season, n, 'pre')) { game.save(); await playWatch(s, n, 'pre'); }
  const tr = m.track; const T = F.team(s);
  const p = openFull(`第 ${n} 站 · ${tr.city}`, { onClose: () => { liveOpen = null; } }); liveOpen = p;
  const st = G.startOf(tr); const nx = -st.dy, ny = st.dx;
  p.body.classList.add('f1-live');
  p.body.innerHTML = `<div class="f1-top"><b class="f1-lap"></b><span>${tr.name}<em class="f1-wx"></em></span><em class="f1-alert"></em></div>
    <svg class="f1-map" viewBox="-4 -6 108 76"><path d="${G.pathOf(tr)}" class="f1-track"/><path d="${G.pathOf(tr)}" class="f1-track-in"/>
      <line x1="${st.x + nx * 2.4}" y1="${st.y + ny * 2.4}" x2="${st.x - nx * 2.4}" y2="${st.y - ny * 2.4}" class="f1-startline"/>
      <path d="M${st.x + st.dx * 5 + nx * 3.2},${st.y + st.dy * 5 + ny * 3.2} l${-st.dx * 2.4 + nx * 1.1},${-st.dy * 2.4 + ny * 1.1} l${-nx * 2.2},${-ny * 2.2}Z" class="f1-arrow"/>
      <g class="f1-cars"></g></svg>
    <div class="f1-pre"></div>
    <div class="f1-tbl-h"><span>名次</span><span>车手</span><span>差前车</span><span>差第一</span><span>胎</span><span>进站</span></div>
    <div class="f1-tbl"></div>`;
  const gCars = p.body.querySelector('.f1-cars'); const tbl = p.body.querySelector('.f1-tbl'); const dots = {}; const rowsEl = {}; const RH = 26;
  let r = null; let shown = false; let lastAlert = '', alertUntil = 0, lastLap = 0;
  const build = () => {
    r = F.raceView(s, n, now()); if (!r) return false;
    p.body.querySelector('.f1-wx').textContent = r.rain ? ' · 下雨' : ' · 晴';
    const order = r.cars.slice().sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0));   // 自己的两辆最后画（在最上面）
    for (const c of order) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', `f1-car${c.me ? ' me' : ''}`);
      g.innerHTML = `<circle r="${c.me ? 1.9 : 1.15}" fill="${c.c1}" ${c.me ? `stroke="${T.c2}" stroke-width="0.6"` : 'stroke="#0b1220" stroke-width="0.3"'}/><text x="0" y="${c.me ? -2.8 : -1.9}" class="f1-code">${c.code}</text>`;
      gCars.appendChild(g); dots[c.code] = g;
      const row = h('div', `f1-row${c.me ? ' me' : ''}`); row.style.setProperty('--c', c.c1); tbl.appendChild(row); rowsEl[c.code] = row;
    }
    tbl.style.height = `${r.cars.length * RH}px`; return true;
  };
  const frame = () => {
    if (!p.body.isConnected) { clearInterval(iv); return; }
    const t = now(); if (!r && !build()) { const pre = p.body.querySelector('.f1-pre'); pre.style.display = ''; pre.textContent = `还有 ${Math.max(1, Math.ceil((m.at - t) / 60e3))} 分钟开跑（${new Date(m.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}）`; p.body.querySelector('.f1-lap').textContent = '还没开跑'; return; }
    const S = snapshot(r, t);
    p.body.querySelector('.f1-lap').textContent = `第 ${S.lap} / ${S.laps} 圈`; p.body.querySelector('.f1-pre').style.display = 'none';
    if (S.lap !== lastLap) { lastLap = S.lap; const ev = eventsAt(r, S.lap); const name = (c) => r.cars[c].code; const x = ev.find((e) => e.type === 'dnf') || ev.find((e) => e.type === 'sc') || ev.find((e) => e.type === 'pit' && r.cars[e.car].me) || ev.find((e) => e.type === 'pit') || ev.find((e) => e.type === 'rain');
      if (x) { lastAlert = x.type === 'dnf' ? `${name(x.car)} 退赛` : x.type === 'sc' ? '安全车出动' : x.type === 'rain' ? '下雨了，全换雨胎' : `${name(x.car)} 进站`; alertUntil = t + 6000; } }
    const ae = p.body.querySelector('.f1-alert'); ae.textContent = S.sc ? '安全车' : t < alertUntil ? lastAlert : ''; ae.classList.toggle('sc', S.sc);
    for (const x of S.rows) {
      const [px, py] = G.pointAt(r.track, x.prog); const d = dots[x.code]; d.setAttribute('transform', `translate(${px.toFixed(2)},${py.toFixed(2)})`); d.classList.toggle('out', !!x.out);
      const e = rowsEl[x.code]; e.style.transform = `translateY(${(x.pos - 1) * RH}px)`; e.classList.toggle('out', !!x.out);
      const html = `<em>${x.pos}</em><span><i></i>${x.code}<small>${x.me ? x.name : x.teamName}</small></span><b>${x.int}</b><b>${x.gap}</b><span class="ty ${x.tyre}">${TYRE[x.tyre] || x.tyre}</span><span>${x.pits}</span>`;
      if (e.innerHTML !== html) e.innerHTML = html;
    }
    if (S.done && !shown) { shown = true; clearInterval(iv); setTimeout(() => openResult(n, p), 600); }
  };
  const iv = setInterval(frame, 250); frame();
  return p;
}

// ---------- 单站结果 ----------
export function openResult(n, live = null, fromHistory = false) {
  const s = game.state; const t = now(); const m = F.raceMeta(s, n); const r = F.raceView(s, n, Math.max(t, m.end + 1)); if (!r) return null;
  const st = F.standingsUI(s, Math.max(t, m.end + 1)); const me = st.find((x) => x.me); const mine = r.cars.filter((c) => c.me); const pts = mine.reduce((a, c) => a + c.pts, 0);
  const key = `${m.season}-${n}`; if (!fromHistory) ui(s).res[key] = 1; const says = F.driverSay(s, n) || [];   // 开跑时核心挑好的赛后一句
  const p = openPanel(`第 ${n} 站 ${m.track.city} · 结果`, { onClose: () => after() });
  const face = (c) => { const p2 = `assets/f1/f1_driver_${c.code.toLowerCase()}.webp`; return hasAsset(p2) ? `<img class="f1-face" src="${asset(p2)}" alt="">` : `<i class="f1-face ph">${c.code}</i>`; };
  p.body.innerHTML = `${mine.map((c) => `<div class="f1-res-d">${face(c)}<div><b>${c.name} <small>#${c.no} ${c.code}</small></b><div class="f1-res-pos ${c.outLap ? 'neg' : c.pos <= 3 ? 'pos' : ''}">${c.outLap ? `第 ${c.outLap} 圈退赛` : `第 ${c.pos} 名`}${c.pts ? ` · +${c.pts} 分` : ''}</div>${says[c.car] ? `<div class="f1-res-say">「${says[c.car]}」</div>` : ''}</div></div>`).join('')}
    <div class="sum-card"><div><small>这站积分</small><b>+${pts}</b></div><div><small>车队积分榜</small><b>第 ${me ? me.rank : '-'} 名</b><small>${me ? me.pts : 0} 分</small></div></div>
    <div class="sd-rec-title">全场名次</div><div class="f1-res-all">${r.order.map((car, i) => { const c = r.cars[car]; return `<div class="f1-std-row ${c.me ? 'me' : ''}"><em>${i + 1}</em><i style="background:${c.c1}"></i><span>${c.code} <small>${c.teamName}</small></span><b>${c.outLap ? '退赛' : c.pts ? '+' + c.pts : ''}</b></div>`; }).join('')}</div>
    <button class="btn gold big f1-ok" style="width:100%">好</button>`;
  p.body.querySelector('.f1-ok').onclick = () => p.close(); game.save();
  let did = false;
  async function after() {
    if (did || fromHistory) return; did = true; if (live) live.close();
    if (FW.watchOf(s, m.season, n) && FW.takePart(s, m.season, n, 'post')) { game.save(); await playWatch(s, n, 'post', mine.map((c) => ({ pos: c.pos, dnf: !!c.outLap }))); if (FW.takePart(s, m.season, n, 'night')) { game.save(); await playWatch(s, n, 'night'); } }
    if (F.award(s)) openAwards();
  }
  return p;
}

// ---------- 带秘书看：赛前 / 赛后 / 夜场过夜（看比赛_<id>.json；背景 bg_f1_paddock / bg_f1_hotel_night） ----------
export function playWatch(s, n, part, me = null) {
  const m = F.raceMeta(s, n); const W = FW.watchOf(s, m.season, n); if (!W) return Promise.resolve();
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
  p.body.querySelector('.f1-nx').onclick = () => { p.close(); import('./f1.js?v=e8f9c217').then((u) => u.openBudget(done)); };
  return p;
}

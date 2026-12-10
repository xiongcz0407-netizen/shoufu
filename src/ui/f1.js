// 设计139 第六、八、九节（开发2）：资产页「车队」页签——没组建 / 组建后；组建弹框（名字、8 种颜色）；开季预算框（单位按钮）；车队页（倒计时、积分榜、套件、预算、历史、荣誉墙）；
// 带秘书看比赛（选人、20 精力）；来应聘；开跑前 10 分钟首页提示。核心数据都从 core/f1api.js 拿（真核心 core/f1.js + 转接）
import * as F from '../core/f1api.js?v=5d7b1cc7';
import * as FW from '../core/f1watch.js?v=5d7b1cc7';
import { F1_CREDIT } from '../config/f1tracks.js?v=5d7b1cc7';
import { SEC_BY_ID } from '../config/secretaries.js?v=5d7b1cc7';
import { energy } from '../core/manage.js?v=5d7b1cc7';
import { fmtMoney } from '../core/format.js?v=5d7b1cc7';
import { asset, hasAsset } from '../platform/assets.js?v=5d7b1cc7';
import { game } from '../game.js?v=5d7b1cc7';
import { now } from '../core/clock.js?v=5d7b1cc7';
import { h, openPanel, toast } from './dom.js?v=5d7b1cc7';
import { confirmBox } from './confirm.js?v=5d7b1cc7';
import { unitAmount } from './unitamt.js?v=5d7b1cc7';
import { playScene } from './scene.js?v=5d7b1cc7';
import { openLive, openResult, openAwards } from './f1live.js?v=5d7b1cc7';
import { openReplayPick } from './f1replay.js?v=5d7b1cc7';
import { addMsg } from '../core/inbox.js?v=5d7b1cc7';

/** 界面自己的记号（不放进核心的 s.f1）：notice 提示过哪场、res 弹过哪场结果、hire 来应聘播过 */
export const ui = (s) => { const u = (s.f1ui = s.f1ui || {}); for (const k of ['notice', 'res']) u[k] = u[k] || {}; return u; };
export const hms = (ms) => { const x = Math.max(0, Math.floor(ms / 1000)); const hh = Math.floor(x / 3600), mm = Math.floor((x % 3600) / 60), ss = x % 60; return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`; };
export const yi = (v) => (Math.abs(v) >= 1e8 ? `${+(v / 1e8).toFixed(2)} 亿` : fmtMoney(v));
export const trophyImg = (rank, cls = 'f1-cup') => { const k = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'plaque'; const p = `assets/f1/f1_trophy_${k}.webp`; return hasAsset(p) ? `<img class="${cls}" src="${asset(p)}" alt="">` : `<i class="${cls} ph ${k}">${rank <= 3 ? ['', '金杯', '银杯', '铜杯'][rank] : '纪念牌'}</i>`; };
export const secName = (id) => (SEC_BY_ID[id] ? SEC_BY_ID[id].name : id);
const stationName = (m) => `第 ${m.n} 站 ${m.track.city}`;
const VALUE_TXT = () => `车队估值 ${yi(F.teamValue())}（入场费）`;

// ---------- 资产页「车队」页签 ----------
export function renderF1Tab(wrap, redraw) {
  const s = game.state; const t = now();
  if (!F.hasTeam(s)) {
    const why = F.whyNotFound(s);
    const box = h('div', 'fn-card f1-intro', `<div class="f1-intro-t">F1 车队</div><div class="tr-gain">商界名流可以组建 F1 车队，入场费 <b>${yi(F.F1_CFG.entryFee)}</b>（个人现金）。一个赛季 24 站，每天 8:00、12:30、19:00、22:30 各一站；把 6 个套件都升到冠军线，就一定拿车队冠军。</div>
      <button class="btn ${why ? '' : 'gold'} big f1-form" ${why ? 'disabled' : ''}>组建车队${why ? `<small>${why}</small>` : ''}</button>`);
    box.querySelector('.f1-form').onclick = () => openForm(redraw);
    wrap.appendChild(box); wrap.appendChild(h('div', 'tr-gain f1-credit', F1_CREDIT)); return;
  }
  const T = F.team(s); const S = F.season(s); const sc = F.schedule(s, t);
  if (F.award(s)) setTimeout(() => openAwards(redraw), 0);
  wrap.appendChild(h('div', 'f1-head', `<i class="f1-dot" style="background:${T.c1};border-color:${T.c2}"></i><b>${T.name}</b><span>第 ${S.no} 赛季</span>`));
  // 下一站 / 正在跑
  const nx = h('div', 'fn-card f1-next');
  if (sc.live) nx.innerHTML = `<div class="f1-next-t">${stationName(sc.live)} · ${sc.live.track.name}</div><div class="f1-big live">正在跑 <small data-f1lap="${sc.live.n}"></small></div><button class="btn gold big f1-watch-live">看直播</button>`;
  else if (sc.next && t >= F.qualiAt(s, sc.next.n)) nx.innerHTML = `<div class="f1-next-t">${stationName(sc.next)} · ${sc.next.track.name}</div><div class="f1-big live">排位赛 <small>正赛还有 <b data-f1cd="${sc.next.at}">${hms(sc.next.at - t)}</b></small></div><button class="btn gold big f1-watch-q">看排位赛</button>`;   // 设计151 排位赛进行中 / 发车前
  else if (sc.next) nx.innerHTML = `<div class="f1-next-t">下一站：${sc.next.track.city}（${sc.next.track.name}）</div><div class="f1-big f1-cd2">排位赛 <b data-f1cd="${F.qualiAt(s, sc.next.n)}">${hms(F.qualiAt(s, sc.next.n) - t)}</b><span>·</span>正赛 <b data-f1cd="${sc.next.at}">${hms(sc.next.at - t)}</b></div><div class="tr-gain">${new Date(sc.next.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 正赛开跑（排位赛提前 10 分钟） · ${sc.next.laps} 圈${sc.next.night ? ' · 夜场' : ''}</div>`;   // 设计151 倒计时：排位赛 XX:XX · 正赛 XX:XX
  else nx.innerHTML = '<div class="f1-next-t">这个赛季跑完了，新赛季马上开始</div>';
  const live = nx.querySelector('.f1-watch-live'); if (live) live.onclick = () => openLive(sc.live.n);
  const wq = nx.querySelector('.f1-watch-q'); if (wq) wq.onclick = () => openLive(sc.next.n);
  const wn = sc.live ? sc.next : sc.next; const wt = wn && FW.watchOf(s, wn.season, wn.n);
  if (wn) { const b = h('button', 'btn f1-sec-btn', wt ? `${wn.track.city}站带${secName(wt.sec)}去看 ✓${wt.night ? '（夜场，会过夜）' : ''}` : `${wn.track.city}站带秘书去围场看（${FW.WATCH_ENERGY} 精力）`); if (!wt) b.onclick = () => openWatchPick(wn, redraw); else b.disabled = true; nx.appendChild(b); }
  const last = F.lastDone(s, t);   // 设计146：重放上一场（这个赛季最近跑完那站；没有就不显示）
  if (last) { const b = h('button', 'btn f1-replay-btn', `重放上一场：第 ${last.n} 站 ${last.track.city}`); b.onclick = () => openReplayPick(last.n, redraw); nx.appendChild(b); }
  if (sc.next && !sc.live) { const pl = F.planLine(s, sc.next.n); if (pl) nx.insertBefore(h('div', 'tr-gain f1-plan', pl), nx.querySelector('button')); }   // 设计153 补 下一站的轮胎策略
  wrap.appendChild(nx); tickCountdown(wrap, redraw);
  // 积分榜
  const st = F.standingsUI(s, t);
  wrap.appendChild(h('div', 'fn-card f1-std', `<div class="sd-rec-title" style="margin:0 0 4px">车队积分榜 · 第 ${S.no} 赛季</div>${st.map((x) => `<div class="f1-std-row ${x.me ? 'me' : ''}"><em>${x.rank}</em><i style="background:${x.c1}"></i><span>${x.name}</span><b>${x.pts}</b></div>`).join('')}`));
  // 套件
  const K = F.kitsUI(s); const B = F.budgetView(s); const mgr = F.hasMgr(s);
  const kc = h('div', 'fn-card f1-kits', `<div class="sd-rec-title" style="margin:0 0 4px">套件（现在 / 冠军线）<small>今年冠军线比基础${B.vsBase >= 0 ? '高' : '低'} ${Math.abs(B.vsBase)}%</small></div>${K.map((x) => { const p = Math.min(1, x.pct); return `<div class="f1-kit ${p >= 1 ? 'ok' : ''}"><span>${x.name}</span><div class="f1-bar"><i style="width:${Math.round(p * 100)}%;background:${T.c1}"></i></div><b>${Math.round(x.v)} / ${x.line}</b>${mgr ? '' : `<button class="btn sm f1-up" data-k="${x.key}" ${B.budget >= x.next ? '' : 'disabled'}>+1<small>${yi(x.next)}</small></button>`}</div>`; }).join('')}${mgr ? `<div class="tr-gain">车队经理${secName(B.mgr)}按冠军线自动均衡升（先补离冠军线最远的）。</div>` : '<div class="tr-gain">车队经理空着：自己点 +1，从车队预算里扣，原价。</div>'}`);
  kc.classList.toggle('no-mgr', !mgr);
  kc.querySelectorAll('.f1-up').forEach((b) => (b.onclick = () => { const r = F.upgrade(game.state, b.dataset.k, 1, now()); if (!r.ok) { toast(r.why); return; } game.changed(); game.save(); redraw(); }));
  wrap.appendChild(kc);
  // 预算
  const bd = h('div', 'fn-card f1-budget', `<div class="sd-rec-title" style="margin:0 0 4px">预算</div><div class="f1-brow"><span>车队账上还有</span><b>${yi(B.budget)}</b></div><div class="f1-brow"><span>这个赛季给了 / 花了</span><b>${yi(B.given)} / ${yi(B.spent)}</b></div><div class="f1-brow"><span>夺冠还要</span><b>${B.atLine ? '已经到冠军线了' : yi(B.need)}</b></div><button class="btn gold f1-add">追加预算</button><div class="tr-gain">没花完的赛季末退回个人现金。${VALUE_TXT()}；赛季赚多少看个人现金（奖金 + 赞助 − 花费）。</div>`);
  bd.querySelector('.f1-add').onclick = () => openBudget(redraw, true);
  wrap.appendChild(bd);
  // 历史
  const done = F.doneList(s, t);
  const hist = h('div', 'fn-card f1-hist', `<div class="sd-rec-title" style="margin:0 0 4px">历史记录 · 第 ${S.no} 赛季（${done.length} / 24 站）</div>${done.length ? '' : '<div class="tr-gain">这个赛季还没跑过</div>'}`);
  for (const m of done) {
    const r = F.resultOf(s, m.n, t); const pts = r.order.reduce((a, c, k) => a + (c < 2 ? r.points[k] : 0), 0); const gm = F.gridOfMe(s, m.n); const d = (i) => { const k = r.order.indexOf(i); return `${gm ? `P${gm[i]}→` : ''}${r.out[k] ? '退赛' : `P${k + 1}`}`; };   // 设计151 发车 P几 → 完赛
    const row = h('div', 'f1-hrow rp', `<em>${m.n}</em><span>${m.track.city}</span><small>LIN ${d(0)} · QIN ${d(1)}</small><b class="${pts ? 'pos' : ''}">+${pts}</b><button class="f1-hrp">重放</button>`);
    row.onclick = () => openResult(m.n, null, true); row.querySelector('.f1-hrp').onclick = (e) => { e.stopPropagation(); openReplayPick(m.n, redraw); }; hist.appendChild(row);
  }
  const H = F.history(s);
  if (H.length) hist.appendChild(h('div', 'f1-hprev', H.slice().reverse().map((x) => `<div class="f1-brow"><span>第 ${x.no} 赛季 · 车队第 ${x.rank} 名（${x.points} 分）</span><b class="${x.net >= 0 ? 'pos' : 'neg'}">个人现金 ${x.net >= 0 ? '+' : ''}${yi(x.net)}</b></div>`).join('')));
  wrap.appendChild(hist);
  // 荣誉墙
  const tr = F.trophiesUI(s);
  wrap.appendChild(h('div', 'fn-card f1-wall', `<div class="sd-rec-title" style="margin:0 0 4px">荣誉墙<small>这个赛季杆位 ${F.polesOf(s, t)} 次</small></div>${tr.length ? `<div class="f1-cups">${tr.map((x) => `<div class="f1-cupc">${trophyImg(x.rank)}<b>第 ${x.season} 赛季</b><small>${x.rank === 1 ? '车队冠军' : `第 ${x.rank} 名`} · ${x.pts} 分</small></div>`).join('')}</div>` : '<div class="tr-gain">每个赛季一个杯：冠军金杯、亚军银杯、季军铜杯，其他名次纪念牌。</div>'}`));
  wrap.appendChild(h('div', 'tr-gain f1-credit', F1_CREDIT));
}
/** 每秒刷新倒计时；到点了整个页签重画 */
function tickCountdown(wrap, redraw) {
  const iv = setInterval(() => {
    if (!wrap.isConnected) { clearInterval(iv); return; } const t = now();
    for (const el of wrap.querySelectorAll('[data-f1cd]')) { const left = +el.dataset.f1cd - t; if (left <= 0) { clearInterval(iv); redraw(); return; } el.textContent = hms(left); }
    for (const el of wrap.querySelectorAll('[data-f1lap]')) { const x = F.liveLap(game.state, +el.dataset.f1lap, t); if (!x || x.done) { clearInterval(iv); redraw(); return; } el.textContent = `第 ${x.lap} / ${F.TRACKS[+el.dataset.f1lap - 1].laps} 圈`; }
  }, 1000);
}

// ---------- 组建 ----------
export function openForm(done) {
  const s = game.state; let name = F.F1_CFG.defaultName, color = F.F1_CFG.defaultColor;
  const p = openPanel('组建 F1 车队'); const C = () => F.COLORS_UI.find((x) => x.key === color) || F.COLORS_UI[0];
  const draw = () => {
    p.body.innerHTML = `<div class="tr-gain">入场费 <b>${yi(F.F1_CFG.entryFee)}</b>，个人现金付（现在 ${yi(s.cash)}）。</div>
      <div class="sd-rec-title">车队名字</div><input class="f1-name" maxlength="${F.F1_CFG.nameMax}" value="${name}">
      <div class="sd-rec-title">车队颜色</div><div class="f1-colors">${F.COLORS_UI.map((c) => `<button class="f1-col ${c.key === color ? 'on' : ''}" data-c="${c.key}"><i style="background:${c.c1};border-color:${c.c2}"></i><small>${c.name}</small></button>`).join('')}</div>
      <div class="f1-preview" style="--c1:${C().c1};--c2:${C().c2}"><b>${name}</b><span>LIN 7 · QIN 23</span></div>
      <button class="btn gold big f1-go" style="width:100%">付 ${yi(F.F1_CFG.entryFee)}，组建</button>`;
    const inp = p.body.querySelector('.f1-name'); inp.oninput = () => { name = inp.value; p.body.querySelector('.f1-preview b').textContent = F.cleanName(name); };
    p.body.querySelectorAll('.f1-col').forEach((b) => (b.onclick = () => { color = b.dataset.c; draw(); }));
    p.body.querySelector('.f1-go').onclick = async () => {
      const nm = F.cleanName(name);
      if (!(await confirmBox({ title: '组建车队', body: `付 ${yi(F.F1_CFG.entryFee)}入场费，组建「${nm}」？`, ok: '组建' }))) return;
      const r = F.found(game.state, { name: nm, color }, now()); if (!r.ok) { toast(r.why); return; }
      game.changed(); game.save(); p.close(); done && done();
      await playF1Hire(game.state);   // 来应聘（首页 checkJoins 也会叫，播过一次就不再播）
      openBudget(done);
    };
  };
  draw(); return p;
}
/** 宋糖糖来应聘：F1剧情「来应聘」，组建车队后、她坐上车队经理之前播；只播一次（组建弹框和首页 checkJoins 都会叫） */
export async function playF1Hire(s) {
  const u = ui(s); if (u.hire) return; u.hire = 1; const H = F.hireScene(s); if (!H) return;   // 开发1 hireScene（{车队} 换好）
  game.save(); await playScene(H.steps, { sec: F.MGR_ID, bg: H.bg, title: '车队经理来应聘' });
}

// ---------- 开季预算 / 追加预算 ----------
export function openBudget(done, add = false) {
  const s = game.state; const S0 = F.season(s); if (!S0) return null; const p = openPanel(add ? '追加预算' : `第 ${S0.no} 赛季预算`); let st = null;
  const draw = () => {
    const B = F.budgetView(s); const need = B.need; const off = B.discount;
    p.body.innerHTML = `<div class="f1-need"><small>今年夺冠${add ? '还' : ''}要</small><b>${B.atLine ? '已经到冠军线了' : yi(need)}</b><small>今年冠军线比基础${B.vsBase >= 0 ? '高' : '低'} ${Math.abs(B.vsBase)}%${off > 0 ? ` · 车队经理${secName(B.mgr)}的能力省 ${(off * 100).toFixed(1)}%（已经算进去了）` : ' · 没有车队经理，原价'}</small></div>
      <button class="btn gold big f1-full" style="width:100%" ${need > 0 && s.cash >= need ? '' : 'disabled'}>给够冠军预算 ${yi(need)}${need > 0 && s.cash < need ? `<small>个人现金还差 ${yi(need - s.cash)}</small>` : ''}</button>
      <div class="sd-rec-title">或者自己填</div><div class="f1-ua"></div><div class="tr-gain f1-pred"></div><button class="btn f1-give" style="width:100%" disabled>给</button>
      <div class="tr-gain">个人现金一次划给车队；车队经理按冠军线把 6 个套件均衡升（先补离冠军线最远的）。没花完的赛季末退回个人现金；赛季中可以追加。${add ? '' : '<br>也可以先不给，关掉这个框，以后在车队页「追加预算」。'}</div>`;
    let pt = null;
    const U = unitAmount({ max: () => s.cash, onChange: (x) => { st = x; const g = p.body.querySelector('.f1-give'); if (g) g.disabled = !x.ok; clearTimeout(pt); const el = p.body.querySelector('.f1-pred'); if (!x.ok) { el.textContent = ''; return; } pt = setTimeout(() => { const r = F.predictRank(s, x.v); el.textContent = r ? `${secName(B.mgr) || '这些钱'}说：这些钱大概能拿第 ${r} 名` : ''; }, 250); }, overText: (m) => `个人现金只有 ${fmtMoney(m)}` });
    p.body.querySelector('.f1-ua').appendChild(U.el);
    const give = (amt) => { const r = F.giveBudget(game.state, amt, now()); if (!r.ok) { toast(r.why); return; } game.changed(); game.save(); toast(`划给车队 ${yi(amt)}`); p.close(); done && done(); };
    p.body.querySelector('.f1-full').onclick = () => give(need);
    p.body.querySelector('.f1-give').onclick = () => { if (st && st.ok) give(st.v); };
  };
  draw(); return p;
}

// ---------- 带秘书看比赛：选人 ----------
export function openWatchPick(m, done) {
  const s = game.state; const p = openPanel(`带谁去看 · ${m.track.city}`); const t = now();
  const secs = Object.keys(s.secs || {});
  p.body.innerHTML = `<div class="tr-gain">${stationName(m)}，${new Date(m.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 开跑。带一位秘书去围场看：花 ${FW.WATCH_ENERGY} 精力（现在 ${Math.floor(energy(s, t))}）；赛前、赛后各一段${m.night ? '；<b>夜场，看完在赛道边的酒店过夜</b>' : ''}。</div>
    <div class="f1-secs">${secs.map((id) => { const why = FW.whyWatch(s, id, m.season, m.n, t); return `<button class="tp-sec f1-sec" data-s="${id}" ${why ? 'disabled' : ''}><b>${secName(id)}</b>${why ? `<small>${why}</small>` : ''}</button>`; }).join('') || '<div class="tr-gain">还没有秘书</div>'}</div>`;
  p.body.querySelectorAll('.f1-sec').forEach((b) => (b.onclick = () => { const r = FW.watch(game.state, b.dataset.s, m.season, m.n, now()); if (!r.ok) { toast(r.why); return; } game.changed(); game.save(); toast(`开跑前点「看直播」，${secName(b.dataset.s)}陪你去${r.night ? '（夜场，会过夜）' : ''}`, 2600); p.close(); done && done(); }));
  return p;
}

// ---------- 开跑前 10 分钟首页提示 ----------
let tipTimer = null;
function notice() {
  const s = game.state; if (!s || !F.hasTeam(s)) return; const t = now(); planNotice(s, t); const sc = F.schedule(s, t); if (sc.live || !sc.next) return;
  const m = sc.next; const left = m.at - t; const key = `${m.season}-${m.n}`; if (left > 10 * 60e3 || left <= 0 || ui(s).notice[key]) return;
  ui(s).notice[key] = 1; const mins = Math.max(1, Math.round(left / 60e3));
  showTip(t >= F.qualiAt(s, m.n) ? `${m.track.city}站排位赛开始了，${mins} 分钟后正赛` : `${m.track.city}站 ${mins} 分钟后开跑`, () => openLive(m.n));   // 设计151：排位赛开始（正赛前 10 分钟）时提醒
}
/** 设计153 补：排位赛结束时宋糖糖（车队经理）发一条赛前策略消息（F.planMsg）；每站一次，记在 s.f1ui.plan */
export function planNotice(s, t = now()) {
  const sc = F.schedule(s, t); const m = sc.next; if (!m || sc.live) return null; const q = F.qualiView(s, m.n); if (!q || t < q.end || t >= m.at) return null;
  const u = ui(s); u.plan = u.plan || {}; const key = `${m.season}-${m.n}`; if (u.plan[key]) return null; const body = F.planMsg(s, m.n); if (!body) return null;
  u.plan[key] = 1; const from = s.secs && s.secs[F.MGR_ID] ? F.MGR_ID : '';
  addMsg(s, { kind: 'system', type: 'f1_plan', from, title: `${m.track.city}站策略`, body: from ? body : body.replace(/^老板，/, '') }, t); game.changed(); game.save();
  if (typeof document !== 'undefined' && document.querySelector) try { showTip(`${from ? '宋糖糖：' : ''}${m.track.city}站${F.planLine(s, m.n)}`, () => import('./inbox.js?v=5d7b1cc7').then((u) => u.openInbox('system'))); } catch (e) { /* 首页还没好 */ }
  return body;
}
export function showTip(text, onClick) {
  const ph = document.querySelector('#phone') || document.body; let bar = document.querySelector('.f1-tip');
  if (!bar) { bar = h('button', 'ws-tip f1-tip'); ph.appendChild(bar); }
  const T = F.team(game.state) || { c1: '#C8102E' };
  bar.innerHTML = `<i class="f1-dot" style="background:${T.c1}"></i><span><b>F1</b>：${text}</span><i>›</i>`; bar.classList.add('show');
  bar.onclick = () => { bar.classList.remove('show'); onClick && onClick(); };
  clearTimeout(tipTimer); tipTimer = setTimeout(() => bar.classList.remove('show'), 8000);
}
if (typeof window !== 'undefined' && typeof setInterval !== 'undefined' && !globalThis.__f1Notice) { globalThis.__f1Notice = setInterval(() => { try { notice(); } catch (e) { /* 首页还没好 */ } }, 15e3); }

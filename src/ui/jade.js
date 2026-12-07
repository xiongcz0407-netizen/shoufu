// 设计126 赌石界面（开发2）：财富 → 投资 →「赌石」页签（股票旁边）。公盘 | 我的原石 | 收藏 | 工具；点一块原石进「开石」：手指刮皮、切一刀、随时卖、全开套型
import * as JD from '../core/jade.js?v=4872b244';
import * as CP from '../core/coupon.js?v=4872b244';
import * as AS from '../core/assets.js?v=4872b244';
import { SEC_BY_ID } from '../config/secretaries.js?v=4872b244';
import { fmtMoney } from '../core/format.js?v=4872b244';
import { asset, hasAsset } from '../platform/assets.js?v=4872b244';
import { game } from '../game.js?v=4872b244';
import { now } from '../core/clock.js?v=4872b244';
import { h, openPanel, toast } from './dom.js?v=4872b244';
import { upgradeBox } from './upgradebox.js?v=4872b244';
import { playScene } from './scene.js?v=4872b244';
import { TITLES } from '../config/titles.js?v=4872b244';

const C = JD.JCFG;
let sub = 'mkt';
const img = (p, cls = '') => (hasAsset(p) ? `<img class="${cls}" src="${asset(p)}" alt="">` : '');
const rough = (st) => `assets/jade/jade_rough_${st.skin + 1}.webp`;
const itemPic = (x) => `assets/jade/jade_item_${x.type}.webp`;
/** 成品调色：图是绿的，别的颜色用 CSS 滤镜调（设计126 美术：别的颜色游戏里调色） */
const TINT = { imperial: 'saturate(1.5) brightness(0.85)', yang: 'none', light: 'saturate(0.45) brightness(1.15)', none: 'grayscale(1) brightness(1.25)', violet: 'hue-rotate(150deg) saturate(0.8) brightness(1.1)', yellow: 'hue-rotate(-75deg) saturate(1.1) brightness(1.1)' };
const ipic = (x) => (hasAsset(itemPic(x)) ? `<img class="jd-ipic" src="${asset(itemPic(x))}" style="filter:${TINT[x.color] || 'none'}" alt="">` : '');
const tName = (x) => `${C.colors[x.color].name}${x.name}`;
const save = () => { AS.recalc(game.state); game.changed(); game.save(); };
const secHead = (who) => (who && hasAsset(`assets/sec/${who}/c1.webp`) ? `<img class="jd-sec" src="${asset(`assets/sec/${who}/c1.webp`)}" alt="">` : '');
const titleName = (i) => (TITLES[i] ? TITLES[i].name : '');

/** 投资页「赌石」页签 */
export function renderJade(s, wrap, draw) {
  const t = now();
  if (!JD.unlocked(s)) { wrap.appendChild(h('div', 'fn-card jd-lock', `${img('assets/ui/icon_jade.webp', 'jd-ic')}<b>赌石</b><div class="tr-gain">升到「${titleName(C.unlockTitle)}」开放：每天公盘 8 块原石，刮开看种水颜色，估价随时涨跌，随时能卖。</div>`)); return; }
  const J = JD.jd(s); const mk = JD.market(s, t);
  const tk = CP.have(s, 'jade');
  const top = h('div', 'fn-card jd-top', `<div><small>个人现金（赌石用这里的钱，不交税）</small><b>${fmtMoney(s.cash || 0)}</b></div><button class="btn sm ${tk ? 'gold' : ''} jd-ticket">${img('assets/ui/icon_ticket_jade.webp', 'jd-mini')}换一批<small>${tk ? `赌石券 ${tk} 张` : '去卡包买赌石券'}</small></button>`);
  top.querySelector('.jd-ticket').onclick = () => {
    if (!tk) { import('./coupon.js?v=4872b244').then((u) => u.openWallet({ focus: 'jade' })); return; }
    const r = JD.useTicket(s, now()); if (!r.ok) { toast(r.why); return; } toast('公盘换了一批新的 8 块'); save(); draw();
  };
  wrap.appendChild(top);
  const tb = h('div', 'tabs');
  for (const [k, n] of [['mkt', `公盘 ${mk.length}`], ['mine', `我的原石 ${J.mine.length}`], ['coll', `收藏 ${J.coll.length}`], ['tool', '工具']]) { const b = h('button', 'tab' + (k === sub ? ' on' : ''), n); b.onclick = () => { sub = k; draw(); }; tb.appendChild(b); }
  wrap.appendChild(tb);
  if (sub === 'mkt') mktList(s, wrap, draw); else if (sub === 'mine') mineList(s, wrap, draw); else if (sub === 'coll') collList(s, wrap, draw); else toolList(s, wrap, draw);
}

function mktList(s, wrap, draw) {
  const mk = JD.market(s, now()); const adv = JD.advisor(s);
  wrap.appendChild(h('div', 'tr-gain', `每天 0 点换 8 块（不算日常，想玩就玩）。${adv ? `收藏顾问${SEC_BY_ID[adv].name}帮你看石：她的智慧越高估得越准（看石能力 ${Math.round(JD.ability(s))}，到 100 直接看出真实价钱）；你的眼光、强光手电让区间更窄。` : '没有收藏顾问，只能看石头表面（「秘书 → 职位」派一位收藏顾问）。'}<br>标价高的料子好的多（便宜的大多是垮的，开出来翻得多；贵的出玉多，倍数小一点）。`));
  if (!mk.length) { wrap.appendChild(h('div', 'empty', '今天的都买完了。明天 0 点再来，或者用赌石券换一批。')); return; }
  for (const st of mk) {
    const L = JD.look(s, st);
    const el = h('div', 'fn-card jd-stone', `<div class="jd-st-l">${img(rough(st), 'jd-rough')}</div><div class="jd-st-r"><div class="jd-tags">${JD.clues(st).map((x) => `<i>${x}</i>`).join('')}</div>
      ${L ? `<div class="jd-look">${secHead(L.who)}<span>${SEC_BY_ID[L.who].name}：「${L.text}」<br>${L.exact ? `真实价钱 <b>${fmtMoney(L.lo)}</b>` : `估 <b>${fmtMoney(L.lo)}～${fmtMoney(L.hi)}</b>`}</span></div>` : '<div class="tr-gain">只有表面线索</div>'}
      <div class="ind-btns jd-buy2"><button class="btn gold jd-buy">买下 ${fmtMoney(st.price)}</button><button class="btn jd-buyopen">买下直接全开</button></div></div>`);
    const b = el.querySelector('.jd-buy'); const bo = el.querySelector('.jd-buyopen'); if ((s.cash || 0) < st.price) { b.disabled = true; bo.disabled = true; b.innerHTML = `买下 ${fmtMoney(st.price)}<small>个人现金不够</small>`; }
    bo.onclick = () => { const r = JD.buyOpen(game.state, st.id, now()); if (!r.ok) { toast(r.why); return; } save(); draw(); showOpened(r, draw); };   /* 设计162：买 + 全开 + 套型一步 */
    b.onclick = () => { const r = JD.buy(game.state, st.id, now()); if (!r.ok) { toast(r.why); return; } save(); draw(); openStone(st.id, draw); };
    wrap.appendChild(el);
  }
}
function mineList(s, wrap, draw) {
  const J = JD.jd(s);
  if (!J.mine.length) { wrap.appendChild(h('div', 'empty', '还没有原石。去公盘挑一块。')); return; }
  for (const st of J.mine) {
    const est = JD.estimate(st); const k = est / (st.paid || st.price) - 1;
    const el = h('button', 'fn-card jd-mine', `${img(rough(st), 'jd-rough sm')}<div><b>${C.skins[st.skin]} · ${st.kg} 公斤</b><small>买价 ${fmtMoney(st.paid || st.price)} · 刮开 ${Math.round(JD.revealedN(st) / JD.N * 100)}%${st.cuts ? ` · 切了 ${st.cuts} 刀` : ''}</small><small>估价 <b class="${k >= 0 ? 'up' : 'down'}">${fmtMoney(est)}</b>（${k >= 0 ? '+' : '−'}${Math.abs(Math.round(k * 100))}%）</small></div>`);
    el.onclick = () => openStone(st.id, draw); wrap.appendChild(el);
  }
}
function collList(s, wrap, draw) {
  const J = JD.jd(s);
  wrap.appendChild(h('div', 'tr-gain', `收藏按估价算进个人资产（不折旧）：一共 <b>${fmtMoney(J.coll.reduce((a, x) => a + x.value, 0))}</b>`));
  if (J.auc.length) wrap.appendChild(aucBlock(J));   // 设计132：拍卖中列出来
  const dexN = Object.keys(J.dex).length; wrap.appendChild(h('div', 'tr-gain', `图鉴：开出过 ${dexN} / ${C.grades.length * Object.keys(C.colors).length} 种（种水 × 颜色，第一次开出送 ${C.dexCoupon} 金券）`));
  if (!J.coll.length) { wrap.appendChild(h('div', 'empty', '还没有收藏。全开的原石套型以后可以留着。')); return; }
  for (const x of J.coll) {
    const el = h('div', 'fn-card jd-item', `${ipic(x)}<div><b>${tName(x)} ×${x.n}</b><small>${C.grades[x.grade]} · 估价 ${fmtMoney(x.value)}</small></div><span class="jd-acts"><button class="btn sm jd-sell">卖掉</button>${x.color === 'imperial' ? '<button class="btn sm gold jd-auc">送拍卖</button>' : ''}</span>`);
    el.querySelector('.jd-sell').onclick = () => { const r = JD.sellItems(game.state, [x.id], now()); if (!r.ok) { toast(r.why); return; } toast(`卖了 ${fmtMoney(r.amount)}，进个人现金（不交税）`); save(); draw(); };
    const au = el.querySelector('.jd-auc'); if (au) au.onclick = () => { const r = JD.auction(game.state, [x.id], now()); if (!r.ok) { toast(r.why); return; } toast(`送拍卖了，${C.auction.min} 分钟后落槌`); save(); draw(); };
    wrap.appendChild(el);
  }
}
/** 设计132：倒计时到秒（mm:ss，过 1 小时 h:mm:ss） */
export const aucLeft = (ms) => { const sec = Math.max(0, Math.ceil(ms / 1000)); const hh = Math.floor(sec / 3600), mm = Math.floor(sec % 3600 / 60), ss = sec % 60; const p2 = (v) => String(v).padStart(2, '0'); return hh ? `${hh}:${p2(mm)}:${p2(ss)}` : `${p2(mm)}:${p2(ss)}`; };
/** 设计132「拍卖中（N 场）」：每场 物品 ×件数（颜色 + 名称，、连）· 估价合计 · 还剩 mm:ss 落槌；落槌前不写成交价；页面开着每秒更新 */
export function aucBlock(J) {
  const el = h('div', 'jd-auc'); el.innerHTML = `<div class="sd-rec-title">拍卖中（${J.auc.length} 场）</div>` + J.auc.map((a) => `<div class="fn-card jd-item jd-auc-row">${ipic(a.items[0])}<div><b>${a.items.map((x) => `${tName(x)} ×${x.n}`).join('、')}</b><small>估价 ${fmtMoney(a.items.reduce((s, x) => s + x.value, 0))} · 还剩 <span class="jd-auc-left" data-end="${a.end}">${aucLeft(a.end - now())}</span> 落槌</small></div></div>`).join('');
  const iv = setInterval(() => { if (!el.isConnected) { clearInterval(iv); return; } el.querySelectorAll('[data-end]').forEach((x) => { const v = aucLeft(+x.dataset.end - now()); if (x.textContent !== v) x.textContent = v; }); }, 1000);
  return el;
}
const TOOL_IC = { torch: 'icon_tool_torch', saw: 'icon_tool_saw', carve: 'icon_tool_carve' };
function toolList(s, wrap, draw) {
  for (const k of JD.TOOL_KEYS) {
    const T = C.tools[k]; const lv = JD.toolLv(s, k); const nx = JD.nextTool(s, k);
    const el = h('div', 'fn-card jd-tool', `${img(`assets/ui/${TOOL_IC[k]}.webp`, 'jd-ic')}<div><b>${T.name} ${lv} 级</b><small>${lv ? `现在：${JD.toolWhat(k, lv)}` : '还没买'}</small></div>
      ${nx ? `<button class="btn ${nx.why ? '' : 'gold'} jd-up" ${nx.why ? 'disabled' : ''}>花 ${fmtMoney(nx.cost)}，${JD.toolWhat(k, nx.lv)}${nx.why ? `<small>${nx.why.replace(/「(\d+)」/, (_, i) => `「${titleName(+i)}」`)}</small>` : ''}</button>` : '<b class="pos">满级</b>'}`);
    const b = el.querySelector('.jd-up'); if (b) b.onclick = () => {
      const r = JD.upTool(game.state, k, now()); if (!r.ok) { toast(r.why); return; } save(); draw();
      upgradeBox({ title: `${T.name}升到 ${r.lv} 级`, what: `花了 ${fmtMoney(r.cost)}（个人现金）`, sub: '带来什么', gains: [{ name: T.name, from: lv ? JD.toolWhat(k, lv) : '没有', to: r.what }], next: r.lv < T.cost.length ? `${r.lv + 1} 级：${JD.toolWhat(k, r.lv + 1)}` : '满级了' });
    };
    wrap.appendChild(el);
  }
}

// ---------- 开石 ----------
const GRADE_ALPHA = [0.55, 0.7, 0.85, 0.95];
function cellStyle(st, i) {
  const k = st.kinds[i]; const a = GRADE_ALPHA[st.grade] || 0.7;
  if (k === 'x') return 'background:linear-gradient(135deg,transparent 44%,#2b2420 45%,#2b2420 55%,transparent 56%),#8d8a80';
  if (k === 'm') return 'background:radial-gradient(circle at 40% 40%,#3b3324 0 30%,#5d5440 31% 60%,#77705e 61%)';
  const hex = k === 'c' ? C.colors[st.color].hex : C.colors.none.hex;
  return `background:${hex};opacity:${k === 'c' ? 1 : a};box-shadow:inset 0 0 8px rgba(255,255,255,${(st.grade + 1) * 0.12})`;
}
/** 开石面板：手指刮皮、切一刀、卖、套型 */
export function openStone(id, after) {
  const p = openPanel('开石'); const s0 = game.state;
  const st0 = JD.jd(s0).mine.find((x) => x.id === id); if (!st0) { p.close(); return; }
  let sayT = 0;
  const render = () => {
    const s = game.state; const st = JD.jd(s).mine.find((x) => x.id === id); if (!st) { p.close(); after && after(); return; }
    const est = JD.estimate(st); const k = est / (st.paid || st.price) - 1; const open = JD.allOpen(st);
    p.body.innerHTML = `<div class="jd-est"><small>估价</small><b class="${k >= 0 ? 'up' : 'down'}" data-est>${fmtMoney(est)}</b><small data-k>${k >= 0 ? '+' : '−'}${Math.abs(Math.round(k * 100))}%（买价 ${fmtMoney(st.paid || st.price)}）</small></div>
      <div class="jd-say" hidden></div>
      <div class="jd-board" style="--cols:${C.cols};--rows:${C.rows}">${img(rough(st), 'jd-board-img')}<div class="jd-grid">${[...st.kinds].map((_, i) => `<i data-i="${i}" class="${st.rev[i] === '1' ? 'on' : ''}" style="${st.rev[i] === '1' ? cellStyle(st, i) : ''}"></i>`).join('')}</div></div>
      <div class="tr-gain">${open ? '全开了。' : '手指在石头上刮，刮到哪露到哪；或者切一刀，一下子看一整行。'}${C.grades[st.grade] && open ? `${C.grades[st.grade]} · ${C.colors[st.color].name}` : ''}</div>
      ${open ? '' : `<div class="sd-rec-title">切一刀（还能切 ${C.maxCuts - st.cuts} 刀）</div><div class="ind-btns jd-cuts">${C.cutRows.map((r, j) => { const pv = JD.previewCut(s, id, r); const done = [...Array(C.cols)].every((_, x) => st.rev[r * C.cols + x] === '1'); return `<button class="btn sm jd-cut" data-r="${r}" ${st.cuts >= C.maxCuts || done ? 'disabled' : ''}>${['上', '中', '下'][j] || r}${pv ? `<small>${pv}</small>` : ''}</button>`; }).join('')}</div>`}
      <div class="ind-btns">${open ? '<button class="btn gold big jd-shape">套型</button>' : '<button class="btn gold big jd-openall">直接全开<small>所有格子一次露出，直接套型（不占切刀）</small></button>'}<button class="btn jd-sellr">卖给场边商人 ${fmtMoney(JD.sellPrice(st))}<small>按估价九成，不交税</small></button></div>`;
    bindGrid(st);
    p.body.querySelectorAll('.jd-cut').forEach((b) => (b.onclick = () => { const r = JD.cut(game.state, id, +b.dataset.r, now()); if (!r.ok) { toast(r.why); return; } news(r); save(); render(); }));
    p.body.querySelector('.jd-sellr').onclick = () => { const r = JD.sellRough(game.state, id, now()); if (!r.ok) { toast(r.why); return; } toast(`卖给场边商人 ${fmtMoney(r.amount)}，进个人现金`); save(); p.close(); after && after(); };
    const oa = p.body.querySelector('.jd-openall'); if (oa) oa.onclick = () => { const r = JD.openAll(game.state, id, now()); if (!r.ok) { toast(r.why); return; } save(); p.close(); showOpened(r, after); };   /* 设计162 */
    const sh = p.body.querySelector('.jd-shape'); if (sh) sh.onclick = () => { const r = JD.shape(game.state, id, now()); if (!r.ok) { toast(r.why); return; } save(); p.close(); openShaped(r, after); };
  };
  const news = (r) => {
    const el = p.body.querySelector('[data-est]'); if (el) { el.classList.remove('jd-up', 'jd-dn'); void el.offsetWidth; el.classList.add(r.after >= r.before ? 'jd-up' : 'jd-dn'); }
    if (!r.news) return; const L = JD.lineOf(game.state, r.news); if (!L) return;
    if (r.news === 'imperial') { playScene((L.seq || [L.text]).map((x) => ({ who: L.who, text: x })), { sec: L.who, title: '帝王绿！' }); return; }   // 人物03：几句按顺序播完
    if (Date.now() - sayT < 4000) return; sayT = Date.now();
    const box = p.body.querySelector('.jd-say'); if (box) { box.hidden = false; box.innerHTML = `${secHead(L.who)}<span><b>${SEC_BY_ID[L.who].name}</b>「${L.text}」</span>`; }
    if (r.news === 'green' || r.news === 'imperial') p.body.querySelector('.jd-board').classList.add('jd-glow');
  };
  /** 手指刮：按下以后划过的格子一格一格露出来，估价当场变 */
  const bindGrid = () => {
    const grid = p.body.querySelector('.jd-grid'); let down = false; let pend = [];
    const flush = () => {
      if (!pend.length) return; const r = JD.scrape(game.state, id, pend, now()); pend = []; if (!r.ok) return;
      const st = JD.jd(game.state).mine.find((x) => x.id === id); if (!st) return;
      for (const i of r.cells) { const c = grid.querySelector(`[data-i="${i}"]`); if (c) { c.className = 'on'; c.setAttribute('style', cellStyle(st, i)); } }
      const k = r.after / (st.paid || st.price) - 1; const e = p.body.querySelector('[data-est]'); if (e) { e.textContent = fmtMoney(r.after); e.className = k >= 0 ? 'up' : 'down'; }
      const kk = p.body.querySelector('[data-k]'); if (kk) kk.textContent = `${k >= 0 ? '+' : '−'}${Math.abs(Math.round(k * 100))}%（买价 ${fmtMoney(st.paid || st.price)}）`;
      const sr = p.body.querySelector('.jd-sellr'); if (sr) sr.firstChild.textContent = `卖给场边商人 ${fmtMoney(JD.sellPrice(st))}`;
      news(r); if (JD.allOpen(st)) { game.save(); render(); }
    };
    const hit = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); const i = el && el.dataset && el.dataset.i; if (i != null && !el.classList.contains('on') && !pend.includes(+i)) { pend.push(+i); flush(); } };
    grid.addEventListener('pointerdown', (e) => { down = true; grid.setPointerCapture && grid.setPointerCapture(e.pointerId); hit(e); });
    grid.addEventListener('pointermove', (e) => { if (down) hit(e); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) grid.addEventListener(ev, () => { if (down) { down = false; save(); } });
  };
  render();
}
/** 设计162：直接全开以后——第一次开出帝王绿照旧播秘书那几句，再出套型框 */
function showOpened(r, after) {
  const L = r.news === 'imperial' ? JD.lineOf(game.state, 'imperial') : null;
  if (L) playScene((L.seq || [L.text]).map((x) => ({ who: L.who, text: x })), { sec: L.who, title: '帝王绿！' });
  openShaped(r, after);
}
/** 套型结果：卖掉 / 留着 / 帝王绿送拍卖 */
function openShaped(r, after) {
  const p = openPanel('套型');
  const draw = () => {
    const J = JD.jd(game.state); const left = (J.pend || []);
    if (!left.length) { p.close(); after && after(); return; }
    const tot = left.reduce((a, x) => a + x.value, 0); const imp = left.some((x) => x.color === 'imperial');
    p.body.innerHTML = `<div class="tr-gain">工匠套出 ${left.map((x) => `${x.n} 件${x.name}`).join(' + ')}，值 <b>${fmtMoney(tot)}</b>${JD.carveFx(game.state) ? `（雕刻工坊 +${Math.round(JD.carveFx(game.state) * 100)}%）` : ''}</div>
      ${left.map((x) => `<div class="fn-card jd-item">${ipic(x)}<div><b>${tName(x)} ×${x.n}</b><small>${C.grades[x.grade]} · ${fmtMoney(x.value)}</small></div></div>`).join('')}
      ${r.dex ? `<div class="tr-gain pos">图鉴新开：送 ${C.dexCoupon} 金券</div>` : ''}
      <div class="ind-btns"><button class="btn gold jd-all-sell">全部卖掉 ${fmtMoney(tot)}<small>进个人现金，不交税</small></button><button class="btn jd-all-keep">留着当收藏<small>按估价算进身价</small></button>${imp ? `<button class="btn gold jd-all-auc">帝王绿送拍卖<small>${C.auction.min} 分钟后落槌，可能高于估价</small></button>` : ''}</div>`;
    const ids = left.map((x) => x.id);
    p.body.querySelector('.jd-all-sell').onclick = () => { const x = JD.sellItems(game.state, ids, now()); toast(`卖了 ${fmtMoney(x.amount)}`); save(); draw(); };
    p.body.querySelector('.jd-all-keep').onclick = () => { JD.keepItems(game.state, ids); toast('放进收藏了'); save(); draw(); };
    const au = p.body.querySelector('.jd-all-auc'); if (au) au.onclick = () => { JD.auction(game.state, ids.filter((i) => left.find((x) => x.id === i).color === 'imperial'), now()); toast(`送拍卖了，${C.auction.min} 分钟后落槌`); save(); draw(); };
  };
  draw();
}
/** 老板页「我的东西」下面：翡翠收藏一行 */
export function collRowHtml(s) {
  const J = s.jade; if (!J || !J.coll.length) return '';
  const best = J.coll.slice().sort((a, b) => b.value - a.value)[0];
  return `<div class="tr-course ride-row jd-coll-row"><div class="ride-thumb">${ipic(best)}</div><div class="ride-info"><small>翡翠（${J.coll.length} 件）</small><b>${tName(best)}</b><small>收藏估价 ${fmtMoney(J.coll.reduce((a, x) => a + x.value, 0))}</small></div></div>`;
}
// 拍卖落槌（在线时）
game.addTicker((s) => { if (!s.jade || !s.jade.auc || !s.jade.auc.length) return; for (const x of JD.tick(s, now())) toast(`翡翠拍卖成交 ${fmtMoney(x.amount)}（估价 ${fmtMoney(x.base)}）`, 3200); });

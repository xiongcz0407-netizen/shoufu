// 「财富 → 投资」股票（第 2-09 项，设计12 第八节）：行情 | 持仓 | 投资经理；点一只 → 个股（分时、指标、买卖、新闻、持仓）
import * as SK from '../core/stocks.js?v=e05178b7';
import * as AS from '../core/assets.js?v=e05178b7';
import * as INB from '../core/inbox.js?v=e05178b7';
import { bossAttrs, bossEff } from '../core/boss.js?v=e05178b7';
import { holder, isSec } from '../core/posts.js?v=e05178b7';
import { SEC_BY_ID } from '../config/secretaries.js?v=e05178b7';
import { fmtMoney, fmtDuration } from '../core/format.js?v=e05178b7';
import { asset, hasAsset } from '../platform/assets.js?v=e05178b7';
import { game } from '../game.js?v=e05178b7';
import { now } from '../core/clock.js?v=e05178b7';
import { h, openPanel, toast, liveRender } from './dom.js?v=e05178b7';
import { say } from './main-screen.js?v=e05178b7';
import { hintLater } from './guide2.js?v=e05178b7';
import * as BIG from '../core/bigholder.js?v=e05178b7';   // 设计124 买满成为大股东
import { renderJade } from './jade.js?v=e05178b7';   // 设计126 赌石
import * as TR from '../core/trade.js?v=e05178b7';
import { renderTradeTab, orderBlock, ipoLogo } from './trade.js?v=e05178b7';
import { watchBlock, wsCard, setSay, setShowDone, wsTipBar, setGotoTip, secClock, addSecTick } from './look.js?v=e05178b7';
import { registerBadge, registerSegBadge, openTab } from './shell.js?v=e05178b7'; // 设计47 看盘改成时间段（开发2）
import { holdTag } from './holdtag.js?v=e05178b7';   // 股票列表持有小标
import * as WSM from '../core/ws.js?v=e05178b7';
import * as LK from '../core/look.js?v=e05178b7';
import { canPay } from '../core/ledger.js?v=e05178b7';
import * as MG from '../core/mgr.js?v=e05178b7'; // 设计44 投资经理自动炒股
import { upgradeBox } from './upgradebox.js?v=e05178b7';
import { makeLive, toNextSub } from '../core/live.js?v=e05178b7';   // 设计55 行情 3 秒刷新
import { investBar, whyToast, firstNote, totalHtml } from './invest.js?v=e05178b7';   // 设计62 投资账户
import { earn, sgnMoney, sgnPct } from './earn.js?v=e05178b7';   // 设计65：挂单写百分比
import { confirmBox } from './confirm.js?v=e05178b7';   // 设计73 持仓卖出

let tab = 'market', sector = '全部', sortBy = 'chg';
const logo = (c, cls = 'sk-logo') => (SK.BY[c] && SK.BY[c].ipo ? ipoLogo(c, cls) : hasAsset(`assets/stock/logo_${c}.webp`) ? `<img class="${cls}" src="${asset(`assets/stock/logo_${c}.webp`)}" alt="">` : `<i class="${cls} ph">${c}</i>`);
const pct = (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(2)}%`;
const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');   // 红涨绿跌
/** 折线（SVG），values 一串价格 */
export function spark(values, w = 340, hgt = 90) {
  if (!values || values.length < 2) return `<svg width="${w}" height="${hgt}"></svg>`;
  const lo = Math.min(...values), hi = Math.max(...values), k = hi > lo ? (hgt - 8) / (hi - lo) : 0;
  const pts = values.map((v, i) => `${(i / (values.length - 1) * w).toFixed(1)},${(hgt - 4 - (v - lo) * k).toFixed(1)}`).join(' ');
  const col = values.at(-1) >= values[0] ? '#e5484d' : '#2fb37a';
  return `<svg class="sk-spark" viewBox="0 0 ${w} ${hgt}" width="100%" height="${hgt}" preserveAspectRatio="none"><polyline fill="none" stroke="${col}" stroke-width="2" points="${pts}"/></svg>`;
}
/** 涨跌幅：照 A 股跟昨收比（设计41 第九节，跟涨跌停对得上）；没有昨收的按最近一段走势 */
const chgOf = (s, code, v) => { const B = SK.band(s.mkt, code); if (B.close > 0) return v / B.close - 1; const a = s.mkt.hist[code]; return a.length > 1 ? v / a[0] - 1 : 0; };
/** 显示价（设计55：3 秒一小步）；买卖一律 SK.price */
const dpx = (s, code) => SK.showPx(s.mkt, code, now());
const chg = (s, code) => { const B = SK.band(s.mkt, code); if (B.close > 0) return dpx(s, code) / B.close - 1; const a = s.mkt.hist[code]; return a.length > 1 ? a.at(-1) / a[0] - 1 : 0; };

export function renderInvest(body, ctx) {
  const wrap = h('div'); body.appendChild(wrap); hintLater('stocks');
  firstNote(game.state, () => wrap.isConnected && game.changed());   // 设计62：老存档第一次进来说明一次
  const draw = () => {
    const s = game.state; const t = now(); SK.advance(s, t); wrap.innerHTML = '';
    const m = s.mkt; const idx = SK.index(s); const ih = m.hist.IDX; const ic = ih.length > 1 ? idx / ih[0] - 1 : 0;
    if (tab !== 'jade') {   // 设计126：赌石页签不要大盘、投资账户那一截（用个人现金）
    wrap.appendChild(h('div', 'sk-head', `<div><small>大盘指数</small><b class="${cls(ic)}" data-idx>${SK.showIndex(s, t).toFixed(2)}</b><small class="${cls(ic)}">近 1 小时 ${pct(ic)}</small></div><div><small>行情</small><b>${SK.SCFG.model.regimeName[m.regime.kind]}</b><small>3 秒刷新，一直开盘</small></div>${spark(ih, 340, 60)}`));
    wrap.appendChild(investBar(s, draw));   // 设计62：投资账户 ¥X　转入 / 转出
    const nw = m.news.slice(-3).reverse();
    if (nw.length) wrap.appendChild(h('div', 'sk-news', nw.map((n) => `<span class="${n.good ? 'up' : 'down'}">${n.title} ${pct(n.jump)}</span>`).join('　')));
    }
    const tb = h('div', 'tabs tabs-wrap'); // 设计142：放不下换行，不横滑
    for (const [k, n] of [['market', `股票${WSM.unseen(s) ? `<i class="tab-cnt">${WSM.unseen(s)}</i>` : ''}`], ['hold', `持仓 ${LK.holdCnt(s).hold}`], ['long', `长持 ${LK.holdCnt(s).long}`], ['jade', '赌石'], ['trade', `打新${TR.ipoPending(s, t) ? `<i class="tab-cnt">${TR.ipoPending(s, t)}</i>` : ''}`], ['mgr', '投资经理']]) { const b = h('button', 'tab' + (k === tab ? ' on' : ''), n); b.onclick = () => { tab = k; draw(); }; tb.appendChild(b); }
    wrap.appendChild(tb);
    if (tab === 'jade') renderJade(s, wrap, draw); else if (tab === 'market') market(s, wrap, draw); else if (tab === 'trade') renderTradeTab(s, wrap, draw); else if (tab === 'hold') hold(s, wrap, draw); else if (tab === 'long') longTab(s, wrap, draw); else mgr(s, wrap, draw, t);
    wrap.classList.toggle('sk-live', tab === 'market' || tab === 'hold' || tab === 'long'); if (tab === 'market' || tab === 'hold' || tab === 'long') setTimeout(() => live.start(), 0);   // 设计135：长持页也跑   // 设计55：行情 / 持仓开着才跑 3 秒刷新
  };
  ctx.onCleanup(liveRender(wrap, draw, (fn) => game.onChange(fn), body));
}

// ---------- 设计55 行情 3 秒刷新：只在股票页（行情 / 个股 / 持仓）开着时跑；就地改数字、按比上一小步高 / 低闪红 / 绿 ----------
const flash = (el, nv) => { const ov = +el.dataset.v; el.dataset.v = nv; if (!(ov > 0) || ov === nv) return; el.classList.remove('fl-up', 'fl-dn'); void el.offsetWidth; el.classList.add(nv > ov ? 'fl-up' : 'fl-dn'); };
function liveUpdate() {
  const s = game.state; const m = s.mkt; if (!m) return; const t = now(); const P = {};
  const px = (c) => (P[c] != null ? P[c] : (P[c] = SK.showPx(m, c, t)));
  document.querySelectorAll('.sk-live [data-px]').forEach((el) => { const c = el.dataset.px; const v = px(c); el.textContent = el.dataset.f === 'y' ? yuan(v) : v.toFixed(2); flash(el, v); if (el.dataset.col != null) el.className = cls(chgOf(s, c, v)); else if (el.dataset.cost) el.className = cls(v - +el.dataset.cost); });
  document.querySelectorAll('.sk-live [data-chg]').forEach((el) => { const c = chgOf(s, el.dataset.chg, px(el.dataset.chg)); el.textContent = pct(c); el.className = cls(c); });
  document.querySelectorAll('.sk-live [data-pnl]').forEach((el) => { const v = px(el.dataset.pnl); const n = +el.dataset.n, cost = +el.dataset.cost; const g = (v - cost) * n; el.textContent = `${sgnMoney(g)}（${sgnPct(cost > 0 ? v / cost - 1 : 0)}）`; el.className = cls(g); });
  document.querySelectorAll('.sk-live [data-lgsum]').forEach((el) => { const x = lgSumHtml(s, LK.holdView(s, t).long, px); if (el.innerHTML !== x) el.innerHTML = x; });   // 设计135
  document.querySelectorAll('.sk-live [data-idx]').forEach((el) => { const v = SK.showIndex(s, t); el.textContent = v.toFixed(2); flash(el, v); });
  document.querySelectorAll('[data-ivtotal]').forEach((el) => { const x = totalHtml(s, px); if (el.innerHTML !== x) el.innerHTML = x; });   // 设计81：投资账户总额跟行情一起刷新
  document.querySelectorAll('.sk-live [data-spark]').forEach((el) => { const c = el.dataset.spark; el.innerHTML = spark(m.hist[c].concat(SK.subPath(m, c, t))); });
}
const live = makeLive({ hasRoot: () => [...document.querySelectorAll('.sk-live')].some((e) => e.isConnected && e.offsetParent !== null), update: liveUpdate, schedule: (f, d) => setTimeout(f, d), cancel: (x) => clearTimeout(x), delay: () => toNextSub(now(), SK.SCFG.display.subSec * 1000) });
export const liveRunning = () => live.running();

function market(s, wrap, draw) {
  wrap.appendChild(watchBlock(s, draw));   // 设计47：看盘 = 一个时间段
  const st = h('div', 'tabs tabs-wrap'); // 设计142
  for (const n of ['全部', ...SK.SECTORS]) { const b = h('button', 'tab' + (n === sector ? ' on' : ''), n); b.onclick = () => { sector = n; draw(); }; st.appendChild(b); }
  const sb = h('button', 'tab', sortBy === 'chg' ? '按涨跌幅 ↓' : '按市值 ↓'); sb.onclick = () => { sortBy = sortBy === 'chg' ? 'cap' : 'chg'; draw(); }; st.appendChild(sb);
  wrap.appendChild(st);
  const list = SK.live(s.mkt).filter((x) => sector === '全部' || x.sector === sector).sort((a, b) => (sortBy === 'chg' ? chg(s, b.code) - chg(s, a.code) : SK.marketCap(s, b.code) - SK.marketCap(s, a.code)));
  const MY = SK.myShares(s);
  for (const x of list) {
    const c = chg(s, x.code); const hd = MY[x.code];   // V0.2.16：含卖单里的
    const r = h('button', 'sk-row', `${logo(x.code)}<div class="sk-name"><b>${x.name}${holdTag(s, x.code)}${{ up: '<i class="lu-tag">涨停</i>', down: '<i class="lu-tag dn">跌停</i>' }[SK.onBoard(s.mkt, x.code)] || ''}</b><small>${x.code} · ${x.sector}${hd ? `　持 ${hd.n.toLocaleString()} 股` : ''}</small></div><div class="sk-px"><b data-px="${x.code}">${dpx(s, x.code).toFixed(2)}</b><small class="${cls(c)}" data-chg="${x.code}">${pct(c)}</small></div>`);
    r.onclick = () => openStock(x.code); wrap.appendChild(r);
  }
}
/** 设计43 第二版 / 设计62：投资账户现金（挂单的钱已经扣走，就一个数） */
function cashLine(s) { return `<div class="tr-gain cash-line">投资账户 <b>${fmtMoney(s.invest || 0)}</b></div>`; }   // 设计43 第二版：就一个数
/** 设计43 第三节：持仓页顶上「挂单中」：没成交的条件单一张一行，联动单一组排一起，能撤单；没有挂单不出 */
// 设计45 第五版：持仓页分「等着买入」「我的持仓」两块（原来顶上的「挂单中」拆开：买单按股票分组在上面，卖单写在各自持仓下面）
const yuan = (v) => `¥${(+v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/* 设计45 第五版 / 设计65：sgnMoney / earn / sgnPct 挪到 ui/earn.js（看盘、条件单也用） */
function hold(s, wrap, redraw) {
  const t = now(); const V = LK.holdView(s, t);
  const done = (msg) => { toast(msg); AS.recalc(s); game.changed(); game.save(); redraw(); };
  { const P = SK.plView(s, t); const amt = (v) => `${v >= 0 ? '赚' : '亏'} <b class="${cls(v)}">${sgnMoney(v)}</b>`;   // 设计61：炒股今天和累计赚了多少
    wrap.appendChild(h('div', 'fn-card pl-card', `<div class="sd-rec-title" style="margin:0 0 4px">炒股赚了多少</div>
      <div class="pl-row"><span>今天</span><div>${P.todayN ? `${amt(P.today)}<small>（卖了 ${P.todayN} 笔）</small>` : '<em>今天还没卖过</em>'}</div></div>
      <div class="pl-row"><span>累计</span><div>${P.n ? `${amt(P.total)}<small>（赚 ${P.win} 笔 · 亏 ${P.lose} 笔）</small>` : '<em>还没卖过</em>'}</div></div>
`)); }
  // 一、等着买入
  if (V.buys.length) {
    const box = h('div', 'fn-card hv-buys'); const nb = V.buys.reduce((a, g) => a + g.rows.length, 0);
    box.innerHTML = `<div class="sd-rec-title" style="margin:0 0 4px">等着买入（${nb} 张）<small>　里面放着 ${fmtMoney(V.cash)}</small></div>` + V.buys.map((g) => `<div class="hv-grp"><div class="hv-head"><b>${SK.BY[g.code].name}</b><span>现价 <b>${yuan(g.px)}</b></span></div>${g.rows.map((r) => `<div class="hv-row"><div><b>${yuan(r.X)}</b> 买 ${r.n.toLocaleString()} 股 → ${r.tp != null ? `<b class="${TR.toneOf(r.tp, r.X, 'tp')}">${yuan(r.tp)}</b> 卖${r.sl != null ? ` · 止损 <span class="${TR.toneOf(r.sl, r.X, 'sl')}">${yuan(r.sl)}</span>（${earn(r.slGain, r.slPct)}）` : ''}` : r.sl != null ? `止损 <span class="${TR.toneOf(r.sl, r.X, 'sl')}">${yuan(r.sl)}</span>（${earn(r.slGain, r.slPct)}）` : '<span class="hv-dim">没挂卖价</span>'}<small>${[r.gain != null ? earn(r.gain, r.pct) : '', r.src, r.eta ? etaSpan(r.eta) : leftSpan(r.end, r.quick)].filter(Boolean).join(' · ')}</small></div><button class="btn sm" data-b="${r.id}">撤单</button></div>`).join('')}</div>`).join('');
    box.querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => { const o = s.mkt.orders.find((x) => x.id === +b.dataset.b); TR.cancelOrder(s, +b.dataset.b, false, now()); done(o && o.back ? `撤了，${fmtMoney(o.back)} 退回投资账户` : '撤了'); }));
    wrap.appendChild(box);
  }
  // 二、我的持仓
  wrap.appendChild(h('div', 'sd-rec-title', '我的持仓'));
  const v = V.hold.reduce((a, x) => a + x.value, 0), p = V.hold.reduce((a, x) => a + x.pnl, 0), c0 = v - p;
  wrap.appendChild(h('div', 'sum-card', `<div><small>持仓市值</small><b>${fmtMoney(v)}</b></div><div><small>浮动盈亏</small><b class="${cls(p)}">${sgnMoney(p)}</b><small class="${cls(p)}">${c0 > 0 ? sgnPct(p / c0) : ''}</small></div>`));
  for (const x of V.hold) {
    const ci = SK.capInfo(s, x.code);   // 设计124
    const card = h('div', 'fn-card hv-hold');
    card.innerHTML = `<div class="hv-top">${logo(x.code)}<b>${SK.BY[x.code].name}</b><span>${x.n.toLocaleString()} 股${x.free < x.n ? `<small>（能卖 ${x.free.toLocaleString()}）</small>` : ''}${ci.full ? '<small class="pos">　已买满</small>' : ci.pct >= 0.01 ? `<small>　上限的 ${Math.round(ci.pct * 100)}%</small>` : ''}</span><button class="btn sm gold hv-add">补仓</button><button class="btn sm hv-tolong">转长持</button>${sellAllBtn(s, x.code, 'hv-sellall')}</div>
      <div class="hv-line">现价 <b class="${cls(dpx(s, x.code) - x.cost)}" data-px="${x.code}" data-f="y" data-cost="${x.cost}">${yuan(dpx(s, x.code))}</b>　成本 ${yuan(x.cost)}</div>
      <div class="hv-line">盈亏 <b class="${cls((dpx(s, x.code) - x.cost) * x.n)}" data-pnl="${x.code}" data-n="${x.n}" data-cost="${x.cost}">${sgnMoney((dpx(s, x.code) - x.cost) * x.n)}（${sgnPct(x.cost > 0 ? dpx(s, x.code) / x.cost - 1 : 0)}）</b></div>
      ${x.sells.length ? x.sells.map((r, i) => `<div class="hv-row sell"><div>${r.tp != null ? `卖价 <b class="${TR.toneOf(r.tp, r.cost, 'tp')}">${yuan(r.tp)}</b> 卖 ${r.n.toLocaleString()} 股（${earn(r.gain, r.pct)}）` : `止损 <b class="${TR.toneOf(r.sl, r.cost, 'sl')}">${yuan(r.sl)}</b> 卖 ${r.n.toLocaleString()} 股（${earn(r.slGain, r.slPct)}）`}<small>${[r.tp != null && r.sl != null ? `止损 <span class="${TR.toneOf(r.sl, r.cost, 'sl')}">${yuan(r.sl)}</span>（${earn(r.slGain, r.slPct)}）` : '', r.src, r.eta ? etaSpan(r.eta) : leftSpan(r.end, r.quick)].filter(Boolean).join(' · ')}</small></div><button class="btn sm" data-s="${i}">撤单</button></div>`).join('') : '<div class="hv-line hv-dim">卖价 没挂</div>'}`;
    card.onclick = (e) => { if (e.target.closest('button')) return; openStock(x.code); };
    card.querySelector('.hv-add').onclick = (e) => { e.stopPropagation(); openTopUp(x.code, redraw); };   // 设计57
    card.querySelector('.hv-tolong').onclick = (e) => { e.stopPropagation(); const r = SK.setLong(s, x.code, true); if (!r.ok) { toast(r.why); return; } done(`${SK.BY[x.code].name}转到「长持」：看盘不再劝卖`); };   // 设计158
    { const sb = card.querySelector('.hv-sellall'); if (sb) sb.onclick = (e) => { e.stopPropagation(); openSellAll(x.code, redraw); }; }   // 设计73
    card.querySelectorAll('[data-s]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const n = LK.cancelSell(s, x.sells[+b.dataset.s].ids, now()); done(n ? `撤了，${n.toLocaleString()} 股回到能卖的` : '撤了'); }));
    wrap.appendChild(card);
  }
  if (!V.hold.length) wrap.appendChild(h('div', 'empty', '还没有持仓：去「行情」挑一只'));
  wrap.appendChild(h('div', 'tr-gain', '股票只能用投资账户的钱（个人现金先转进来）；买卖收佣金 0.025%（最低 5 元）、过户费 0.001%，卖出另收印花税 0.05%；A 股差价免个税，分红按持有时间扣个税（不到 1 个游戏月 20%、满 1 个游戏月 10%、满 1 个游戏年免）。挂在卖单里的股票不能再卖，个股页「全部卖出」只卖没挂单的；持仓卡上的「卖出」会先撤掉这只的卖单，连挂单的一起按现价卖完（设计73）。'));
}
/** 设计135 长持页顶上合计：长持市值、浮盈、一年分红（px：取显示价） */
function lgSumHtml(s, L, px) {
  const v = L.reduce((a, x) => a + px(x.code) * x.n, 0), c0 = L.reduce((a, x) => a + x.cost * x.n, 0), p = v - c0, dy = L.reduce((a, x) => a + SK.fullDivYear(s, x.code), 0);
  return `<div><small>长持市值</small><b>${fmtMoney(v)}</b></div><div><small>浮盈</small><b class="${cls(p)}">${sgnMoney(p)}</b><small class="${cls(p)}">${c0 > 0 ? sgnPct(p / c0) : ''}</small></div><div><small>一年分红约</small><b>${fmtMoney(dy)}</b></div>`;
}
/** 设计135「长持」页签：买满 3% 的；股数、成本、现价、盈亏、合理价、每个游戏月分红；顶上合计；能卖（先弹确认框） */
function longTab(s, wrap, redraw) {
  const V = LK.holdView(s, now()); const L = V.long; const fv = (c) => (s.mkt.fv && s.mkt.fv[c]) || 0;
  wrap.appendChild(h('div', 'sd-rec-title', '长持（拿着吃分红的）'));
  if (L.length) { const e = h('div', 'sum-card lg-sum', lgSumHtml(s, L, (c) => dpx(s, c))); e.dataset.lgsum = '1'; wrap.appendChild(e); }   // 跟卡片一起 3 秒刷新
  for (const x of L) {
    const card = h('div', 'fn-card hv-hold lg-card'); const px = dpx(s, x.code);
    card.innerHTML = `<div class="hv-top">${logo(x.code)}<b>${SK.BY[x.code].name}</b><span>${x.n.toLocaleString()} 股${SK.capInfo(s, x.code).full ? '<small class="pos">　已买满 3%</small>' : ''}</span><button class="btn sm hv-tohold">转持仓</button>${sellAllBtn(s, x.code, 'hv-sellall')}</div>
      <div class="hv-line">现价 <b class="${cls(px - x.cost)}" data-px="${x.code}" data-f="y" data-cost="${x.cost}">${yuan(px)}</b>　成本 ${yuan(x.cost)}</div>
      <div class="hv-line">盈亏 <b class="${cls((px - x.cost) * x.n)}" data-pnl="${x.code}" data-n="${x.n}" data-cost="${x.cost}">${sgnMoney((px - x.cost) * x.n)}（${sgnPct(x.cost > 0 ? px / x.cost - 1 : 0)}）</b></div>
      <div class="hv-line">合理价 ${fv(x.code) > 0 ? yuan(fv(x.code)) : '—'}　每个游戏月分红约 <b>${fmtMoney(SK.fullDivYear(s, x.code) / 12)}</b></div>`;
    card.onclick = (e) => { if (e.target.closest('button')) return; openStock(x.code); };
    { const sb = card.querySelector('.hv-sellall'); if (sb) sb.onclick = (e) => { e.stopPropagation(); openSellAll(x.code, redraw, { long: true }); }; }
    card.querySelector('.hv-tohold').onclick = (e) => { e.stopPropagation(); SK.setLong(s, x.code, false); toast(`${SK.BY[x.code].name}转回「持仓」：看盘会照常提示卖`); AS.recalc(s); game.changed(); game.save(); redraw(); };   // 设计158
    wrap.appendChild(card);
  }
  if (!L.length) wrap.appendChild(h('div', 'empty', '还没有长持：按看盘秘书的「长持买点」买满 3% 的会自动放到这里，持仓里的也可以点「转长持」'));
  wrap.appendChild(h('div', 'tr-gain', '按「长持买点」提示买满 3% 的自动算长持；看盘涨跌提示买的、自己买的都在「持仓」，买满 3% 也一样。长持看盘不劝卖；可以随时「转持仓」/「转长持」（不花钱）。全卖光就不算长持了。分红每个游戏月一次进个人，长持、持仓都一样。'));
}
/** 设计73 持仓一键卖出：按钮（跌停灰掉、写原因） */
function sellAllBtn(s, code, cls) { const I = TR.sellAllInfo(s, code); if (!I.n && !I.why) return ''; return `<button class="btn sm ${cls}" ${I.why ? 'disabled' : ''}>卖出${I.why ? `<small>${I.why.startsWith('封在跌停') ? '跌停卖不出' : I.why}</small>` : ''}</button>`; }
/** 设计73 / 90 / 107 卖出弹框：10 股 / 一半 / 只留 10 股 / 全部，按现在的价（显示价）马上卖；每个写到手多少、赚红亏绿；要从卖单里扣的写清楚 */
export function openSellAll(code, after, opts = {}) {   // 设计135：opts.long 长持卖出，点了先弹确认框
  const s0 = game.state; const I0 = TR.sellAllInfo(s0, code); const x = SK.BY[code]; if (I0.why) { toast(I0.why); return; }
  const p = openPanel(`卖出 · ${x.name}`);
  const draw = () => {
    const s = game.state; const all = TR.sellAllInfo(s, code); if (!all.n) { p.close(); return; }
    const rows = LK.SELL_POS.map((q) => { const n = LK.sellShares(all.n, q.k); if (q.k === 'keep10' && !n) return `<button class="tr-course sa-opt" data-k="keep10" disabled><div style="flex:1"><b>只留 10 股</b><div class="tr-gain">不到 10 股</div></div></button>`;   /* 设计107 */ const I = TR.sellSomeInfo(s, code, n); const g = I.gain >= 0 ? `<b class="up">赚 ${fmtMoney(I.gain)}</b>` : `<b class="down">亏 ${fmtMoney(-I.gain)}</b>`;
      const note = q.k === 'all' ? (I.cancel ? `会撤掉挂着的卖单（${I.cancel} 张），股票并回来一起卖` : '') : I.fromOrders ? `其中 ${I.fromOrders.toLocaleString()} 股从挂着的卖单里扣，${I.cancel ? `${I.cancel} 张扣完撤掉，` : ''}剩下的照旧到点卖` : '';
      return `<button class="tr-course sa-opt" data-k="${q.k}" data-n="${n}" ${I.why ? 'disabled' : ''}><div style="flex:1"><b>${q.k === 'ten' ? `${n.toLocaleString()} 股` : `${q.sell} · ${n.toLocaleString()} 股`}</b><div class="tr-gain">到手 <b>${fmtMoney(I.total)}</b>，${g}</div>${note ? `<div class="sa-sub">${note}</div>` : ''}</div><i>›</i></button>`; }).join('');
    p.body.innerHTML = `<div class="sa-line">现价 <b data-px="${code}">${yuan(SK.livePx(s, code))}</b>　能卖 ${all.n.toLocaleString()} 股${TR.lockedShares(s, code) ? `（其中 ${TR.lockedShares(s, code).toLocaleString()} 股在卖单里）` : ''}</div>${rows}<div class="sa-sub">按点下去那一刻的价马上卖；佣金、过户费、印花税已经算在里面；钱进投资账户${all.pledged ? `；另有 ${all.pledged.toLocaleString()} 股质押在银行，不能卖` : ''}</div>`;
    p.body.querySelectorAll('.sa-opt').forEach((b) => (b.onclick = async () => {
      if (opts.long && !(await confirmBox({ title: '卖出长持', body: longSellText(+b.dataset.n, x.name), ok: '确定卖', danger: true }))) return;
      const s = game.state; const r = TR.sellSome(s, code, +b.dataset.n, now()); if (!r.ok) { whyToast(r.why); return; }
      toast(`卖了 ${r.n.toLocaleString()} 股，到手 ${fmtMoney(r.total)}，${r.gain >= 0 ? '赚' : '亏'} ${fmtMoney(Math.abs(r.gain))}`, 2600);
      AS.recalc(s); game.changed(); game.save(); p.close(); if (after) after();
    }));
  };
  draw(); return p;
}
/** 设计135 长持卖出确认框的字 */
export const longSellText = (n, name) => `确定卖掉 ${n.toLocaleString()} 股${name}？这是长持，卖了分红就少了（没卖光还在「长持」）`;   // 设计158
/** 设计57 补仓弹框（游戏自己的框）：⅓ / 半 / 全仓按投资账户现金算、100 股一手；按成本价马上成交 */
export function openTopUp(code, after) {
  const s = game.state; const x = SK.BY[code]; const T = TR.topUpBox(s, code); if (!T) { toast('没有这只的持仓'); return null; }
  const p = openPanel(`补仓 · ${x.name}（按成本 ${yuan(T.cost)}）`);
  const draw = () => {
    const ops = TR.topUpOptions(s, code);
    p.body.innerHTML = `<div class="tu-top">${logo(code)}<div><b>${x.name}</b><small>现价 ${yuan(SK.price(s, code))} · 成本 ${yuan(T.cost)} · 投资账户能花 ${fmtMoney(Math.max(0, TR.availCash(s)))}</small><small>${T.box ? `补的股票并进挂着的卖单（${T.n.toLocaleString()} 股那张），按原来的卖价、原来的时限一起卖` : '补的股票进可卖持仓'}</small></div></div>
      <div class="tu-ops">${ops.map((o) => `<button class="btn ${o.n ? 'gold' : ''} tu-op" data-k="${o.k}" ${o.n ? '' : 'disabled'}><b>${o.name}</b>${o.n ? `<small>花 ${fmtMoney(o.total)} 补 ${o.n.toLocaleString()} 股</small>${o.tp ? `<small class="up">到 ${yuan(o.tp.px)} 卖出多赚 ${fmtMoney(Math.abs(o.tp.gain))}</small>` : ''}${o.sl ? `<small class="down">止损多亏 ${fmtMoney(Math.abs(o.sl.loss))}</small>` : ''}` : '<small>不够一手（100 股）</small>'}</button>`).join('')}</div>
      <div class="tr-gain">按成本价马上成交，不看现价、不影响股价；佣金、过户费照收。不算跟单次数。</div>`;
    p.body.querySelectorAll('.tu-op').forEach((b) => (b.onclick = () => { const o = ops.find((y) => y.k === b.dataset.k); const r = TR.topUp(game.state, code, o.n, now()); if (!r.ok) { whyToast(r.why); return; } p.close(); toast(`补了 ${r.n.toLocaleString()} 股，按成本 ${yuan(r.cost)}，花 ${fmtMoney(r.total)}`); AS.recalc(game.state); game.changed(); game.save(); if (after) after(); }));
  };
  draw(); return p;
}
/** 设计60 / 75 看盘单的倒计时：写到秒（core/ws.js etaTxt），每秒刷新（etaClock） */
const etaText = (e, t = now()) => WSM.etaTxt(e, t);
const etaInner = (e, t) => { const x = etaText(e, t); return `<b class="eta-main${x.late ? ' late' : ''}">${x.main}</b>${x.sub ? `<i class="eta-sub">${x.sub}</i>` : ''}`; };
/** 设计75 第二版：挂单「还剩」一律写到秒（1 小时以上「X 小时 Y 分」、1 小时以内「X 分 YY 秒」、1 分钟以内「Y 秒」），挂在同一个秒表上；
    到了还没到那一跳：快单写「正在卖出…」（到时按现价卖），其他写「正在撤单…」（到期撤单退钱），不出负数 */
export const leftTxt = (end, quick, t = now()) => { if (!Number.isFinite(end)) return ""; const x = WSM.secTxt(end - t); return x ? `还剩 ${x}` : quick ? '正在卖出…' : '正在撤单…'; };
const leftSpan = (end, quick) => { secClock(); return `<span class="ord-left" data-end="${end}" data-q="${quick ? 1 : ''}">${leftTxt(end, quick)}</span>`; };
addSecTick(() => { const t = now(); document.querySelectorAll('.ord-left[data-end]').forEach((el) => { const x = leftTxt(+el.dataset.end, !!el.dataset.q, t); if (el.textContent !== x) el.textContent = x; }); });
const etaSpan = (e) => { secClock(); return `<span class="eta" data-eta="${e.at}" data-by="${e.by}" data-ek="${e.kind}">${etaInner(e)}</span>`; };
/** 设计75：每秒只改 .eta 里的文字（look.js 的共用计时器，离开股票页自己停） */
addSecTick(() => { const t = now(); document.querySelectorAll('.eta[data-eta]').forEach((el) => { const h = etaInner({ kind: el.dataset.ek, at: +el.dataset.eta, by: +el.dataset.by }, t); if (el.innerHTML !== h) el.innerHTML = h; }); });
const left = (ms) => { const m = Math.max(0, Math.round(ms / 60e3)); return m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m} 分钟`; };   // 现实时间（设计44 下一轮倒计时）
function mgr(s, wrap, draw, t) {   // 设计44：投资经理自动炒股（每天 0 / 6 / 12 / 18 点各一轮）
  const w = holder(s, 'invest'); const g = s.mkt.mgr;
  if (!w) { wrap.appendChild(h('div', 'empty', '还没有投资经理：去「秘书 → 职位」任命（智慧高的打星）')); return; }
  const wit = Math.round(SK.mgrWit(s, t));
  wrap.appendChild(h('div', 'mg-who', `${isSec(w) ? `<img src="${asset(`assets/sec/${w}/c1.webp`)}" alt="">` : '<i class="msg-ico">🏦</i>'}<div><b>${isSec(w) ? SEC_BY_ID[w].name : '外包：券商投顾'}</b><small>智慧 ${isSec(w) ? `${s.secs[w].attrs ? s.secs[w].attrs.wit : ''}（算上职位效率 ${wit}）` : '按 50 算'}　每轮看得到 ${MG.seeOf(wit)} 只</small></div>`));
  wrap.appendChild(h('div', 'tr-gain', '她每天 0 / 6 / 12 / 18 点各炒一轮：看接下来 2 小时的走势，挑最多 3 只（涨停优先），一股起买、她手上的钱全用上，一定成交、一定赚。每轮卖完赚的 10% 是她的提成（公司付；外包收「投顾服务费」）。她最多管下一个称号门槛的 10%，超过的赚头每轮自动转回你的投资账户。她的买卖在她自己的账上，不进你的持仓。'));
  if (g) {
    wrap.appendChild(h('div', 'sum-card mg-sum', `<div><small>她手上 / 最多管</small><b>${fmtMoney(g.value)}</b><small>/ ${fmtMoney(SK.mgrCap(s))}　本金 ${fmtMoney(g.principal)}</small></div><div><small>累计赚</small><b class="${cls(g.earn || 0)}">${fmtMoney(g.earn || 0)}</b><small>转回你 ${fmtMoney(g.back || 0)}　提成 ${fmtMoney(g.fees || 0)}</small></div>`));
    const nx = MG.nextRound(t); const c = g.cur;
    const cur = h('div', 'mg-cur');
    cur.innerHTML = `<div class="sd-rec-title">${c ? `${new Date(c.at).getHours()} 点这一轮（进行中，投了 ${fmtMoney(c.inv)}）` : `下一轮：${nx.hour} 点（还有 ${left(nx.at - t)}）`}</div>`
      + (c ? c.legs.map((x) => `<div class="mg-leg">${x.lu ? '🔥 ' : ''}<b>${SK.BY[x.code].name}</b> ${x.n.toLocaleString()} 股　¥${x.X} 以内买${x.bought ? `<span class="pos">（¥${x.bp} 买进了）</span>` : '（还没成交）'}　涨到 ¥${x.Y} 卖${x.sold ? `<span class="pos">（¥${x.sp} 卖了）</span>` : x.bought ? '（等着卖）' : ''}</div>`).join('') : '')
      + (c ? `<small class="fn-note">下一轮：${nx.hour} 点（还有 ${left(nx.at - t)}）</small>` : '');
    wrap.appendChild(cur);
    const hs = g.hist || [];
    const hb = h('div', 'mg-hist'); hb.innerHTML = `<div class="sd-rec-title">最近 ${hs.length} 轮</div>` + (hs.length ? hs.map((r) => { const d = new Date(r.at); return `<div class="mg-row"><span>${d.getMonth() + 1}/${d.getDate()} ${d.getHours()} 点</span><span>${r.rows.length ? `${r.rows.length} 只${r.lu ? `　🔥×${r.lu}` : ''}` : '没动'}</span><b class="${cls(r.pnl)}">${r.pnl ? fmtMoney(r.pnl) : '—'}</b><small class="mg-back">${r.back ? `转回 ${fmtMoney(r.back)}` : ''}</small></div>`; }).join('') : '<div class="empty">还没炒过：等下一轮</div>');
    wrap.appendChild(hb);
  } else { const nx = MG.nextRound(t); wrap.appendChild(h('div', 'tr-gain', `划钱给她，下一轮 ${nx.hour} 点（还有 ${left(nx.at - t)}）开始炒。`)); }
  const box = h('div', 'mg-give'); wrap.appendChild(box);
  const rd = () => {   // 设计44 第二版：划钱只填金额，写最多管多少、还能划多少
    const cap = SK.mgrCap(s), cur = (s.mkt.mgr && s.mkt.mgr.value) || 0, room = SK.mgrRoom(s); const all = Math.min(room, Math.max(0, SK.availCash(s)));
    box.innerHTML = `<div class="sd-rec-title">划钱给她</div><div class="tr-gain">她最多管 <b>${fmtMoney(cap)}</b>，现在 ${fmtMoney(cur)}，还能再划 <b>${fmtMoney(room)}</b>（升称号上限变大；超过的划不进去）</div>
      <div class="ind-btns" style="margin-top:8px">${[1e5, 1e6, 1e7].map((a) => `<button class="btn gold" data-a="${a}" ${a > room + 0.005 ? 'disabled' : ''}>划 ${a / 1e4} 万</button>`).join('')}<button class="btn gold" data-a="${all}" ${all >= 1 ? '' : 'disabled'}>划满<small>${fmtMoney(all)}</small></button>${g ? '<button class="btn back">全部收回</button>' : ''}</div>`;
    box.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { const r = SK.giveMgr(s, +b.dataset.a, now()); if (!r.ok) { whyToast(r.why); return; } toast('划过去了'); AS.recalc(s); game.changed(); game.save(); draw(); }));
    const bk = box.querySelector('.back'); if (bk) bk.onclick = () => { const r = SK.takeBack(s, now()); if (!r.ok) { whyToast(r.why); return; } toast(`收回 ${fmtMoney(r.amount)}`); AS.recalc(s); game.changed(); game.save(); draw(); };
  };
  rd();
}

/** 个股 */
export function openStock(code, tipId = null) {   // 设计80：tipId = 从看盘提示点进来的那条（过了的卡片写「这条已经过了」）
  const s = game.state; const x = SK.BY[code]; const p = openPanel(`${x.name}（${code}）`); p.body.classList.add('sk-live'); setTimeout(() => live.start(), 0);   // 设计55
  let render = null; const card = wsCard(code, tipId, () => render && render());   // 设计80：最上面的「看盘提示」卡（只在有提示 / 点进来那条时出）
  let range = 'recent', n = 100;
  render = () => {
    SK.advance(s, now());
    const m = s.mkt; const px = SK.price(s, code); const c = chg(s, code); const hd = m.hold[code]; const my = SK.myShares(s)[code]; const vis = bossEff(s).vision; /* 设计138：指标档按原始值 */
    const ind = SK.indicators(s, code, vis); const ci = SK.capInfo(s, code);   // 设计124
    const lp = SK.livePx(s, code); const qb = SK.quote(s, code, n, 'buy', lp), qs = hd ? SK.quote(s, code, Math.min(n, hd.n), 'sell', lp) : null;   // 设计90：手动买卖按显示价
    p.body.innerHTML = `<div class="sk-top">${logo(code, 'sk-logo big')}<div><b class="${cls(c)}" style="font-size:24px" data-px="${code}" data-col>${dpx(s, code).toFixed(2)}</b> <small class="${cls(c)}" data-chg="${code}">${pct(c)}</small>${x.desc ? `<div class="tr-gain">${x.desc}（新股）</div>` : ''}<div class="tr-gain">${x.sector} · 市值 ${fmtMoney(SK.marketCap(s, code))} · 股息率 ${(SK.divYield(code) * 100).toFixed(1)}% / 年</div>${(() => { const B = SK.band(m, code); const bd = SK.onBoard(m, code); return B.up != null ? `<div class="tr-gain band-row">今天涨停 <b class="up">${B.up.toFixed(2)}</b>　跌停 <b class="down">${B.dn.toFixed(2)}</b>　昨收 ${B.close.toFixed(2)}${bd ? `　<i class="lu-tag ${bd === 'down' ? 'dn' : ''}">${bd === 'up' ? '涨停' : '跌停'}</i>` : ''}</div>` : ''; })()}</div></div>
      <div class="tabs"><button class="tab ${range === 'recent' ? 'on' : ''}" data-r="recent">1 小时</button><button class="tab ${range === 'long' ? 'on' : ''}" data-r="long">全部</button></div>
      ${range === 'recent' ? `<div data-spark="${code}">${spark(m.hist[code].concat(SK.subPath(m, code, now())))}</div>` : spark(m.long[code])}
      <div class="tr-gain">${ind.length ? ind.map(([k, v]) => `${k} <b>${v}</b>`).join('　') : '技术指标：老板眼光每 10 点多看一档（均线 → 成交活跃度 → 资金流向）'}</div>
      ${cashLine(s)}
      ${my ? `<div class="tr-course"><span class="sk-hold-btns" style="float:right"><button class="btn sm gold sk-add">补仓</button>${sellAllBtn(s, code, 'sk-sellall')}</span><div><b>持股 ${my.n.toLocaleString()} 股${TR.lockedShares(s, code) ? `（其中 ${TR.lockedShares(s, code).toLocaleString()} 股在卖单里）` : ''}</b><div class="tr-gain">成本 ${my.cost.toFixed(2)}　市值 ${fmtMoney(my.n * px)}　盈亏 <span class="${cls(px - my.cost)}">${fmtMoney((px - my.cost) * my.n)}</span></div></div></div>` : ''}
      <div class="sd-rec-title">股数</div><div class="tabs">${[100, 1000, 10000, 100000, 1000000].map((k) => `<button class="tab ${k === n ? 'on' : ''}" data-n="${k}">${k >= 10000 ? k / 10000 + ' 万' : k} 股</button>`).join('')}</div>
      <div class="tr-gain">买 ${n.toLocaleString()} 股：成交价 ${qb.exec}，佣金过户费 ${fmtMoney(qb.fees)}，共 <b>${fmtMoney(qb.total)}</b>${qs ? `<br>卖 ${Math.min(n, hd.n).toLocaleString()} 股：到手 <b>${fmtMoney(qs.total)}</b>（含印花税 ${fmtMoney(qs.stamp)}）` : ''}</div>
      <div class="ind-btns">${ci.room > 0 ? `<button class="btn gold buy">买入${n > ci.room ? `<small>只能再买 ${ci.room.toLocaleString()} 股</small>` : ''}</button>` : '<button class="btn buy" disabled>已买满</button>'}${hd ? '<button class="btn sell">卖出</button>' : ''}</div>
      ${allBtns(s, code)}
      <div class="tr-orders"></div>
      <div class="sd-rec-title">相关新闻</div>${m.news.filter((y) => y.target === code || y.target === x.sector || y.kind === 'market').slice(-5).reverse().map((y) => `<div class="tr-gain ${y.good ? 'up' : 'down'}">${y.title} ${pct(y.jump)}</div>`).join('') || '<div class="tr-gain">最近没有</div>'}`;
    p.body.prepend(card.el); card.redraw();
    { const tg = p.body.querySelector('.cash-line, .iv-cash') || p.body.querySelector('.tr-course') || p.body.querySelector('.sd-rec-title'); const cb = capBlock(s, code); if (tg) tg.before(cb); }   // 设计124：最多 N 股，已持有 M%
    const ob = p.body.querySelector('.tr-orders'); if (ob) ob.replaceWith(orderBlock(s, code, n, render));   // 第 P-06 项：条件单、融资买入
    p.body.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { range = b.dataset.r; render(); }));
    p.body.querySelectorAll('[data-n]').forEach((b) => (b.onclick = () => { n = +b.dataset.n; render(); }));
    { const ab = p.body.querySelector('.sk-add'); if (ab) ab.onclick = () => openTopUp(code, render); }   // 设计57
    { const sb = p.body.querySelector('.sk-sellall'); if (sb) sb.onclick = () => openSellAll(code, render); }   // 设计73
    p.body.querySelector('.buy').onclick = () => { const k = Math.min(n, SK.roomN(s, code)); if (k < 1) { toast(SK.fullWhy(s, code)); return; } const r = SK.buy(s, code, k, now(), { live: true }); if (!r.ok) { whyToast(r.why); return; } toast(`买好了${k < n ? `（只能再买 ${k.toLocaleString()} 股）` : ''}：${r.slip.no}`); AS.recalc(s); game.changed(); game.save(); render(); };   // 设计124：超出的自动减到刚好买满
    bindAll(s, code, p.body, render);   // 任务板 V0.2.11 第 1e 项：全仓买入 / 全部卖出
    const sb = p.body.querySelector('.sell'); if (sb) sb.onclick = () => { const r = TR.sellMine(s, code, Math.min(n, hd.n), now(), { live: true }); if (!r.ok) { whyToast(r.why); return; } toast(`卖了，${r.gain >= 0 ? '赚' : '亏'} ${fmtMoney(Math.abs(r.gain))}（${r.slip.no}）`); AS.recalc(s); game.changed(); game.save(); render(); };
  };
  render();
}

// —— 任务板 V0.2.11 第 1e 项（Arvin 加）：全仓买入（投资账户 / 公司自有资金）、全部卖出 ——
function allBtns(s, code) {
  const lp = SK.livePx(s, code); const nb = SK.maxBuyMe(s, code, lp); const ns = SK.maxSellMe(s, code); const room = SK.roomN(s, code);
  const qb = nb ? SK.quote(s, code, nb, 'buy', lp) : null; const qs = ns ? SK.quote(s, code, ns, 'sell', lp) : null;
  return `<div class="ind-btns all-btns"><button class="btn ${nb ? 'gold' : ''} buy-all" ${nb ? '' : 'disabled'}>${nb ? `全仓买入 ${nb.toLocaleString()} 股<small>约 ${fmtMoney(qb.total)}（${nb >= room ? `最多还能买 ${room.toLocaleString()} 股` : '投资账户全部现金'}）</small>` : room < 1 ? '全仓买入<small>已买满</small>' : `全仓买入<small>钱不够</small>`}</button>${ns ? `<button class="btn sell-all">全部卖出 ${ns.toLocaleString()} 股${TR.lockedShares(s, code) ? `（另有 ${TR.lockedShares(s, code).toLocaleString()} 股在卖单里）` : ''}<small>约到手 ${fmtMoney(qs.total)}</small></button>` : ''}</div>`;
}
function bindAll(s, code, el, render) {
  const b = el.querySelector('.buy-all'); if (b) b.onclick = () => {
    const n = SK.maxBuyMe(s, code, SK.livePx(s, code)); if (!n) { toast(SK.roomN(s, code) < 1 ? SK.fullWhy(s, code) : '钱不够'); return; }
    const r = SK.buy(s, code, n, now(), { live: true }); if (!r.ok) { whyToast(r.why); return; }
    toast(`全仓买好了：${n.toLocaleString()} 股（${r.slip.no}）`); AS.recalc(s); game.changed(); game.save(); render();
  };
  const sl = el.querySelector('.sell-all'); if (sl) sl.onclick = () => { const n = SK.maxSellMe(s, code); const r = TR.sellMine(s, code, n, now(), { live: true }); if (!r.ok) { whyToast(r.why); return; } toast(`全部卖了，${r.gain >= 0 ? '赚' : '亏'} ${fmtMoney(Math.abs(r.gain))}`); AS.recalc(s); game.changed(); game.save(); render(); };
}

// 每秒：走到现在、分红、经理汇报、大新闻、看盘（设计47）
setSay((who, text) => say(who, text, 4200));
// 设计48：看盘提示放股票页 —— 没看过的条数：底下「财富」、「投资」分段、「股票」页签都写
registerBadge('wealth', (s) => ({ count: s.mkt ? WSM.unseen(s) + TR.ipoPending(s, now()) : 0 }));   // 设计90：打新能申购没申购也算
registerSegBadge('wealth', 'invest', (s) => (s.mkt ? WSM.unseen(s) + TR.ipoPending(s, now()) : 0));
/** 设计90：去打新页签 */
export function openIpoTab() { tab = 'trade'; openTab('wealth', 'invest'); }
/** 设计126：去赌石页签（卡包「去用」赌石券） */
export function openJadeTab() { tab = 'jade'; openTab('wealth', 'invest'); }
/** 设计90：中签 / 没中 / 上市各弹一次（离线发生的回来弹）；点了进打新页或个股页 */
let ipoBusy = false;
game.addTicker(async (s) => {
  if (ipoBusy || !s.mkt || !(s.mkt.ipoPop || []).length || document.querySelector('.story, .sc-scene, .ub-mask')) return;
  ipoBusy = true; const q = TR.takeIpoPop(s); game.save(); let go = null;
  try {
    for (const x of q) {
      const o = x.k === 'win' ? { title: '中签了！', body: `${x.name}中了 ${x.n.toLocaleString()} 股，缴款已经从投资账户扣了，上市那天就能卖。`, ok: '去打新页' }
        : x.k === 'miss' ? { title: '这次没中', body: `${x.name}这次没中签，钱没扣。下一只新股再来。`, ok: '去打新页' }
        : { title: `${x.name}上市了`, body: `首日 ${x.pop >= 0 ? '+' : ''}${Math.round((x.pop || 0) * 100)}%${x.n ? `，你手上 ${x.n.toLocaleString()} 股` : '，已经能买卖了'}。`, ok: '去看看' };
      if (await confirmBox({ ...o, cancel: '知道了' })) go = x;
    }
    if (go) { if (go.k === 'list') { openTab('wealth', 'invest'); setTimeout(() => openStock(go.code), 300); } else openIpoTab(); }
  } finally { ipoBusy = false; }
});
/** 设计124：买满成为大股东——秘书弹框（离线买满的回来弹） */
let bigBusy = false;
game.addTicker(async (s) => {
  if (bigBusy || !s.mkt || !(s.mkt.bigPop || []).length || document.querySelector('.story, .sc-scene, .ub-mask')) return;
  bigBusy = true; const q = BIG.takeBigPop(s); game.save();
  try { for (const x of q) await upgradeBox({ title: '成为大股东', what: `${SK.BY[x.code].name}买满了（总股本 ${SK.HOLD.maxPct * 100}%）`, sub: '每个月的分红直接进个人账户', gains: [], line: x.line, sec: x.who && SEC_BY_ID[x.who] ? x.who : null }); }
  finally { bigBusy = false; }
});
/** 设计80：小提示条点了：底下切到 财富 → 投资 → 股票，打开那只的个股页（关掉回到股票列表）；股票页提示列表点一条（here）直接打开 */
setGotoTip((code, id, here) => {
  if (!code || !SK.BY[code]) return;
  if (here) { openStock(code, id); return; }
  tab = 'market'; document.querySelectorAll('.panel-mask').forEach((x) => x.remove()); openTab('wealth', 'invest');
  setTimeout(() => openStock(code, id), 120);
});
setShowDone((d) => { if (d) game.changed(); });   // 战绩框由 ticker 的 takeDone 弹（结束看盘时也走那里）
game.addTicker((s) => {
  if (!SK.unlocked(s) && !s.mkt) return;
  const t = now(); const r = SK.advance(s, t, { live: true });
  TR.tick(s, t);   // 第 P-06 项
  for (const n of r.news) if (Math.abs(n.jump) >= 0.05 && r.ticks <= 2) INB.addMsg(s, { kind: 'system', type: 'stock_news', title: `${n.title} ${n.jump > 0 ? '+' : ''}${(n.jump * 100).toFixed(1)}%`, body: '财富 → 投资' }, t);
  if (r.ticks > 2 && r.news.length) { const big = r.news.slice().sort((a, b) => Math.abs(b.jump) - Math.abs(a.jump)).slice(0, 5); INB.addMsg(s, { kind: 'system', type: 'stock_news', title: '你不在的时候，股市里……', body: big.map((n) => `${n.title} ${(n.jump * 100).toFixed(1)}%`).join('\n') }, t); }
  for (const x of WSM.takeToast(s)) wsTipBar(x);
  for (const x of WSM.takeWrong(s)) { say(x.who, x.line, 4500); toast(`${SEC_BY_ID[x.who] ? SEC_BY_ID[x.who].name : ''}：「${x.line}」（这单亏了 ${fmtMoney(Math.abs(x.pnl))}）`, 4500); }   // 设计53：跟了她说错的、亏了，她说一句（在股票页也看得到）
  for (const x of TR.takeSold(s)) toast(`到时间按现价卖出：${SK.BY[x.code].name} ${x.n.toLocaleString()} 股 ${x.pnl >= 0 ? '+' : '−'}${fmtMoney(Math.abs(x.pnl))}`, 3500);   // 设计51   // 设计47：看盘发了消息，弹个小提示条，点了打开那条消息
  { const d = WSM.takeDone(s); if (d) upgradeBox({ title: '看盘结束', what: `${SEC_BY_ID[d.who] ? SEC_BY_ID[d.who].name : ''}盯完了：发了 ${d.sent} 条，你挂了 ${d.placed} 条${d.pnl ? `，${d.pnl >= 0 ? '赚' : '亏'} ${fmtMoney(Math.abs(d.pnl))}` : ''}；她说对了 ${d.right || 0} 条、错了 ${d.wrong || 0} 条`, sub: '这段时间', gains: [], line: d.line, sec: SEC_BY_ID[d.who] ? d.who : null }); }
  const dv = SK.dividends(s, t); if (dv.length) toast(`本月分红到账 ${fmtMoney(dv.reduce((a, x) => a + x.amt - x.tax, 0))}（进个人账户）`, 2600);   // 设计124
  const pop = MG.takePop(s, t); if (pop) upgradeBox({ title: '抓到涨停！', what: `${isSec(pop.who) ? SEC_BY_ID[pop.who].name : '券商投顾'}：${SK.BY[pop.code].name} 抓到涨停，这一笔 +${(pop.pct * 100).toFixed(1)}%`, sub: '投资经理这一轮', gains: [], line: pop.line, sec: isSec(pop.who) ? pop.who : null });   // 设计44
  if (r.ticks) AS.recalc(s);
});

// ---------- 设计124：每只最多持有总股本 3%（原来的公司持股、控股那一块整段去掉）----------
function capBlock(s, code) {
  const c = SK.capInfo(s, code); const el = h('div', 'fn-card sk-cap');
  el.innerHTML = `<div class="fn-row"><span><b>最多 ${c.cap.toLocaleString()} 股</b><small>（总股本的 ${SK.HOLD.maxPct * 100}%）</small></span><b class="${c.full ? 'pos' : ''}">${c.full ? '已买满' : `已持有 ${Math.round(c.pct * 100)}%`}</b></div>
    <div class="tk-bar"><i style="width:${Math.min(100, c.pct * 100)}%"></i></div>
    <div class="fn-row sk-fv"><span>合理价</span><b>¥${(s.mkt.fv[code] || 0).toFixed(2)}</b></div>
    <div class="fn-row sk-fulldiv"><span>${c.full ? '已买满，一年分红约' : '买满 3% 一年分红约'}</span><b>${fmtMoney(SK.fullDivYear(s, code))}<small>（每个游戏月约 ${fmtMoney(SK.fullDivYear(s, code) / 12)}）</small></b></div>
    <small class="fn-note">${c.full ? `你是${SK.BY[code].name}的大股东了：拿着每个月收分红（进个人账户），也可以卖掉。` : `已持有 ${c.held.toLocaleString()} 股${c.pend ? `、挂着买单 ${c.pend.toLocaleString()} 股` : ''}，还能买 <b>${c.room.toLocaleString()}</b> 股。买满就是大股东。`}</small>`;
  return el;
}
game.on('tabHome', () => { tab = 'market'; }); // 从底下导航点进来：回到第一个小页签

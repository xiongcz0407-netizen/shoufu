// 财富 → 银行（设计116）：理财为主（4 款稳赚产品，每款封顶跟称号）、贷款一小块（经营贷、开发贷）；股票质押、艺术品质押、私人银行、存款去掉
import ECO from '../config/economy.json?v=5d7b1cc7' with { type: 'json' };
const PM = ECO.profitMul;
/** 利率后面的小字：游戏年利率 = 现实 × 赚钱倍数（验收 2-16b） */
const rn = (r) => `<small class="rate-note">（游戏年利率；现实 ${(r / PM * 100).toFixed(2).replace(/\.?0+$/, '')}% × 赚钱倍数 ${PM}）</small>`;
import * as BK from '../core/bank.js?v=5d7b1cc7';
import * as RE from '../core/realestate.js?v=5d7b1cc7';
import { fmtMoney, fmtDuration } from '../core/format.js?v=5d7b1cc7';
import { asset, hasAsset } from '../platform/assets.js?v=5d7b1cc7';
import { now } from '../core/clock.js?v=5d7b1cc7';
import { game } from '../game.js?v=5d7b1cc7';
import { h, openPanel, toast, liveRender } from './dom.js?v=5d7b1cc7';
import { hint } from './guide.js?v=5d7b1cc7';
import { hintLater } from './guide2.js?v=5d7b1cc7';
import { confirmBox } from './confirm.js?v=5d7b1cc7';
import { unitAmount } from './unitamt.js?v=5d7b1cc7'; // 设计103
import { okToSpend } from './company.js?v=5d7b1cc7'; // 设计112
import { MONTH_MS } from '../core/gametime.js?v=5d7b1cc7'; // 设计37 第一节：游戏样式确认框

const C = BK.BANK_CFG;
const logo = (k) => (hasAsset(`assets/org/${C.banks[k].logo}.webp`) ? `<img class="bk-logo" src="${asset(`assets/org/${C.banks[k].logo}.webp`)}" alt="">` : `<div class="bk-logo ph">${C.banks[k].name.slice(0, 2)}</div>`);
const pct = (x) => `${(x * 100).toFixed(2)}%`;

export function renderBank(body, ctx) {
  const wrap = h('div'); body.appendChild(wrap); setTimeout(() => hint('bank'), 400);
  ctx.onCleanup(liveRender(wrap, () => { wrap.innerHTML = ''; draw(wrap); }, (fn) => game.onChange(fn), body));
}
const gameDays = (months) => months * MONTH_MS / 86400e3; // 现实天数
const termText = (m) => `${m >= 12 ? `${m / 12} 个游戏年` : `${m} 个游戏月`}（现实 ${+gameDays(m).toFixed(1)} 天）`;
/** 设计116：银行以理财为主（上面），贷款只是一小块（最下面） */
function draw(el) {
  const s = game.state; const t = now(); const X = BK.bank(s);
  el.appendChild(h('div', 'sum-card', `<div><small>理财本金</small><b class="pos">${fmtMoney(BK.wealthTotal(s))}</b></div><div><small>每款额度</small><b>${BK.wealthCap(s) ? fmtMoney(BK.wealthCap(s)) : '小老板起'}</b></div>
    <div><small>贷款余额</small><b class="neg">${fmtMoney(BK.loanDebt(s))}</b></div><div><small>征信</small><b class="${X.credit === 'good' ? 'pos' : 'neg'}">${BK.CREDIT_NAME[X.credit].split('（')[0]}</b></div>`));
  el.appendChild(h('div', 'sd-rec-title', '理财（稳赚不赔）'));
  el.appendChild(h('div', 'tr-gain', `回报率接近现实（游戏年化 = 真实 × ${PM}）；每款单独封顶，升称号额度变大；到期本金 + 收益自动回原来的账户；提前取只退本金，不亏。`));
  for (const P of BK.WEALTH) {
    const room = BK.wealthRoom(s, P.key); const r = BK.wealthRate(P.key);
    const c = h('div', 'tr-course', `<div style="flex:1"><b>${P.name}</b> <small>年化 ${(r * 100).toFixed(1)}%${rn(r)}</small><div class="tr-gain">${termText(P.months)}${P.note ? ` · ${P.note}` : ''}<br>${BK.wealthCap(s) ? `已买 ${fmtMoney(BK.wealthHeld(s, P.key))}，还能买 <b>${fmtMoney(room)}</b>` : '小老板起开放'}</div></div><button class="btn gold wb" ${room > 0 ? '' : 'disabled'}>买</button>`);
    c.querySelector('.wb').onclick = () => openWealth(P.key); el.appendChild(c);
  }
  const mine = X.wealth || [];
  if (mine.length) {
    el.appendChild(h('div', 'sd-rec-title', '我的理财'));
    for (const d of mine) {
      const P = BK.WEALTH_BY[d.key];
      const c = h('div', 'tr-course', `<div style="flex:1"><b>${P.name} ${fmtMoney(d.amount)}</b> <small>${d.wallet === 'company' ? '公司' : '个人'}</small><div class="tr-gain">到期拿回 ${fmtMoney(BK.wealthBack(d.key, d.amount))}，还有 ${fmtDuration(Math.max(0, (d.end - t) / 1000))}<br><label><input type="checkbox" class="wa" ${d.auto ? 'checked' : ''}> 到期自动续</label></div></div><button class="btn wr">提前取</button>`);
      c.querySelector('.wa').onchange = (e) => { BK.setWealthAuto(s, d.id, e.target.checked); game.changed(); game.save(); };
      c.querySelector('.wr').onclick = async () => { if (!(await confirmBox({ title: '提前取', body: `提前取只退本金 ${fmtMoney(d.amount)}，收益不给。取吗？`, ok: '取出来' }))) return; const r = BK.redeemWealth(s, d.id, now()); toast(r.ok ? `本金 ${fmtMoney(r.amount)} 回来了` : r.why); game.changed(); game.save(); };
      el.appendChild(c);
    }
  }
  // 贷款（一小块）
  el.appendChild(h('div', 'sd-rec-title', '贷款'));
  el.appendChild(h('div', 'tr-gain', `只借给公司，专款专用（限用途 ${fmtMoney(X.restricted)}）。开店、升级钱不够时，按钮旁边就有「找银行借」，一点就办好。身价 1 亿以上贷款利率自动低一档。银行看的年营收 ${fmtMoney(BK.annualRevenue(s))}，经营贷还能贷 ${fmtMoney(BK.bizLimit(s))}。`));
  for (const a of X.apps.filter((x) => x.status !== 'done')) el.appendChild(h('div', 'tr-course', `<div><b>${C.banks[a.bank].name} · ${a.type === 'dev' ? '开发贷' : '经营贷'} ${fmtMoney(a.amount)}</b><div class="tr-gain">${a.status === 'pending' ? '审批中' : '批下来了，去消息中心「请示」签合同'}</div></div>`));
  for (const l of X.loans) {
    const c = h('div', 'tr-course', `${logo(l.bank)}<div style="flex:1"><b>${C.banks[l.bank].name} · ${BK.LOAN_NAME[l.type] || '贷款'}</b><div class="tr-gain">本金余额 ${fmtMoney(l.principal)} / ${fmtMoney(l.amount)} · 年利率 ${pct(l.rate)}${rn(l.rate)} · ${loanTail(s, l, t)}${l.overdue ? `<br><span class="neg">逾期 ${l.overdue} 期</span>` : ''}</div></div><button class="btn rp">提前还清</button>`);
    c.querySelector('.rp').onclick = async () => { if (!(await confirmBox({ body: `从公司账户还 ${fmtMoney(l.principal)}？`, title: '提前还贷', ok: '还清' }))) return; const r = BK.repay(s, l.id, now()); toast(r.ok ? '还清了' : r.why); game.changed(); game.save(); };
    el.appendChild(c);
  }
  // 设计140：选银行改竖排（原来横着滑的一排，页面一刷新就缩回最左边）
  for (const k of Object.keys(C.banks)) { const c = h('div', 'tr-course bank-pick', `${logo(k)}<div style="flex:1"><b>${C.banks[k].name}</b><div class="tr-gain">经营贷 ${pct(BK.rateFor(s, k, 'biz', 1))} 起</div></div><button class="btn gold ln">借款</button>`); c.querySelector('.ln').onclick = () => openLoan(k); el.appendChild(c); }
}
/** 买理财：从哪个账户、多少（单位按钮），按钮写「买 ¥X → N 天后拿回 ¥Y」 */
function openWealth(key) {
  const P = BK.WEALTH_BY[key]; const p = openPanel(`买${P.name}`); const o = { wallet: 'personal', auto: false };
  const render = () => {
    const s = game.state; const room = BK.wealthRoom(s, key); const bal = () => (o.wallet === 'company' ? s.company : s.cash);
    p.body.innerHTML = `<div class="tr-gain">年化 ${(BK.wealthRate(key) * 100).toFixed(1)}%，${termText(P.months)}到期；这款还能买 ${fmtMoney(room)}。</div>
      <div class="sd-rec-title">从哪个账户</div><div class="tabs"><button class="tab ${o.wallet === 'personal' ? 'on' : ''}" data-w="personal">个人现金 ${fmtMoney(s.cash)}</button><button class="tab ${o.wallet === 'company' ? 'on' : ''}" data-w="company">公司账户 ${fmtMoney(s.company)}</button></div>
      <div class="sd-rec-title">买多少</div><div class="ua-slot"></div><label class="tr-gain"><input type="checkbox" class="au" ${o.auto ? 'checked' : ''}> 到期自动续</label>
      <button class="btn gold big go" disabled>买</button>`;
    const go = p.body.querySelector('.go');
    const ui = unitAmount({ max: () => Math.min(room, bal()), overText: (m) => `最多 ${fmtMoney(m)}`, onChange: (x) => { go.disabled = !x.ok; go.textContent = x.ok ? `买 ${fmtMoney(x.v)} → ${+gameDays(P.months).toFixed(1)} 天后拿回 ${fmtMoney(BK.wealthBack(key, x.v))}` : '买'; } });
    p.body.querySelector('.ua-slot').appendChild(ui.el);
    p.body.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => { o.wallet = b.dataset.w; render(); }));
    p.body.querySelector('.au').onchange = (e) => { o.auto = e.target.checked; };
    go.onclick = async () => { const v = ui.state().v; if (o.wallet === 'company' && !(await okToSpend(s, v, `买${P.name}`))) return; const r = BK.buyWealth(s, key, o.wallet, v, now(), o.auto); if (!r.ok) { toast(r.why); return; } toast(`买好了，${+gameDays(P.months).toFixed(1)} 天后拿回 ${fmtMoney(BK.wealthBack(key, v))}`); game.changed(); game.save(); p.close(); };
  };
  render();
}
function loanTail(s, l, t) {
  if (l.type === 'dev') return `每月付息约 ${fmtMoney(l.principal * l.rate / 12)}，预售先还本`;
  if (!l.collateral) return `月供 ${fmtMoney(l.payment)}，还剩 ${l.left} 期`;
  const tail = `每月付息约 ${fmtMoney(l.principal * l.rate / 12)}，${t < l.end ? `还有 ${fmtDuration((l.end - t) / 1000)} 到期还本` : '到期了'}`;
  return tail; // 设计116 / 117：质押去掉，老档里的质押借款只显示付息和到期
}
function openLoan(bk) {
  const p = openPanel(`${C.banks[bk].name} · 贷款`); const s0 = game.state;
  const projs = () => RE.re(game.state).projects.filter((x) => ['ready', 'build'].includes(x.stage));
  const o = { bank: bk, type: 'biz', years: 1, amount: 0, project: (projs()[0] || {}).id };   /* 设计103 补：金额用单位按钮，打开时空着 */
  /** 现在最多能贷：经营贷 = bizLimit，开发贷 = 这个项目的 devLimit */
  const maxOf = (s) => { if (o.type === 'biz') return BK.bizLimit(s); const x = projs().find((y) => y.id === o.project); return x ? BK.devLimit(s, x) : 0; };
  const render = () => {
    const s = game.state; if (o.type === 'dev' && !o.project) o.project = (projs()[0] || {}).id; if (o.type === 'dev') hintLater('devloan');
    const pr = projs().find((x) => x.id === o.project);
    /* 每次填金额只刷新利率、月供、能不能交（不重画整个框，免得输入框被冲掉） */
    const rateLine = () => { const s1 = game.state; const why = o.amount >= 1 ? BK.whyNotLoan(s1, o) : '先填金额（或点「贷满」）'; const rate = BK.rateFor(s1, bk, o.type, o.years); const el = p.body.querySelector('.rate'); if (!el) return;
      el.innerHTML = `年利率 ${pct(rate)}${rn(rate)}（征信${BK.CREDIT_NAME[BK.bank(s1).credit].split('（')[0]}${s1.positions && s1.positions.biz ? '，商务总监谈低了 0.25%' : ''}）${o.type === 'biz' ? `，月供 ${fmtMoney(BK.monthlyPay(o.amount, rate, o.years * 12))}` : `，每月付息约 ${fmtMoney(o.amount * rate / 12)}`}${why ? `<br><span class="sc-cond">${why}</span>` : ''}`;
      p.body.querySelector('.go').disabled = !!why; };
    p.body.innerHTML = `<div class="tabs"><button class="tab ${o.type === 'biz' ? 'on' : ''}" data-t="biz">经营贷</button>${C.banks[bk].noDev ? '' : `<button class="tab ${o.type === 'dev' ? 'on' : ''}" data-t="dev">开发贷（地产）</button>`}</div>
      ${o.type === 'biz' ? `<div class="tr-gain">额度约年营收 30%，还能贷 ${fmtMoney(BK.bizLimit(s))}；钱只能用在产业经营上（受托支付）；每月等额本息；负债率（每月要还 ÷ 月收入）超过 50% 不批。</div>
        <div class="sd-rec-title">期限</div><div class="tabs">${C.biz.years.map((y) => `<button class="tab ${o.years === y ? 'on' : ''}" data-y="${y}">${y} 年 ${pct(BK.rateFor(s, bk, 'biz', y))}</button>`).join('')}</div>`
      : `<div class="tr-gain">四证齐了才能贷；最多项目总投资 50%，自有资金要 ≥ 30%；土地和在建工程抵押；预售款进监管账户先还贷，交房还清。拿地的钱不能贷。</div>
        <div class="sd-rec-title">项目</div><div class="tabs">${projs().map((x) => `<button class="tab ${o.project === x.id ? 'on' : ''}" data-p="${x.id}">${x.name}（最多 ${fmtMoney(BK.devLimit(s, x))}）</button>`).join('') || '<span class="tr-gain">没有四证齐全的项目</span>'}</div>`}
      <div class="sd-rec-title">金额 <button class="btn tiny loan-max">贷满 ${fmtMoney(maxOf(s))}</button></div><div class="loan-ua"></div>
      <div class="rate"></div>
      <button class="btn gold big go">提交申请（马上出结果）</button>`;
    const ua = unitAmount({ max: () => Math.max(0, maxOf(game.state)), overText: (m) => `最多能贷 ${fmtMoney(m)}`, onChange: (st) => { o.amount = st.v; rateLine(); } });
    p.body.querySelector('.loan-ua').appendChild(ua.el); p.body.querySelector('.loan-max').onclick = () => ua.set(Math.max(0, maxOf(game.state)));
    if (o.amount > 0) ua.set(o.amount);
    rateLine();
    p.body.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { o.type = b.dataset.t; if (o.type === 'dev' && pr) o.amount = BK.devLimit(s, pr); render(); }));
    p.body.querySelectorAll('[data-y]').forEach((b) => (b.onclick = () => { o.years = +b.dataset.y; render(); }));
    p.body.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { o.project = +b.dataset.p; render(); }));
    p.body.querySelector('.go').onclick = () => { const r = BK.applyLoan(s, { ...o }, now()); if (!r.ok) { toast(r.why); return; } toast('申请交了，等银行审批'); game.changed(); game.save(); p.close(); };
  };
  render();
}

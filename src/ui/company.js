// 「公司」页签：产业（摘要卡 + 产业线卡 → 产业线详情）、人事（员工、招聘、裁员）；分红到个人
import * as BK from '../core/books.js?v=52950e85';   // 设计79 第三版
import { INDUSTRIES, IND_BY_ID } from '../config/industries.js?v=52950e85';
import { TITLES } from '../config/titles.js?v=52950e85';
import * as PQ from '../core/prereq.js?v=52950e85'; // V2-12 前置条件
import { SEC_BY_ID } from '../config/secretaries.js?v=52950e85';
import * as E from '../core/economy.js?v=52950e85';
import * as CB from '../core/calib.js?v=52950e85';
import * as ST from '../core/staff.js?v=52950e85';
import * as CT from '../core/companytax.js?v=52950e85';
import { MONTH_MS, monthIndex } from '../core/gametime.js?v=52950e85';
import { fmtMoney, fmtDuration } from '../core/format.js?v=52950e85';
import { asset, hasAsset } from '../platform/assets.js?v=52950e85';
import { now } from '../core/clock.js?v=52950e85';
import { game } from '../game.js?v=52950e85';
import { h, openPanel, toast, liveRender } from './dom.js?v=52950e85';
import { unitAmount } from './unitamt.js?v=52950e85'; // 设计103
import * as AC from '../core/accrual.js?v=52950e85';
import * as PO from '../core/posts.js?v=52950e85';
import { dividendAdvice } from '../core/postwork.js?v=52950e85';
import { openPost } from './posts.js?v=52950e85';
import { openRealEstate } from './realestate.js?v=52950e85';
import * as RE from '../core/realestate.js?v=52950e85';
import * as LGI from '../core/logistics.js?v=52950e85';
import * as TC from '../core/tech.js?v=52950e85';
import * as MD from '../core/media.js?v=52950e85';
import * as AERO from '../core/aerospace.js?v=52950e85'; // 设计120
import * as CY from '../core/cities.js?v=52950e85';
import * as RVY from '../core/rivalry.js?v=52950e85';
import { hintLater } from './guide2.js?v=52950e85';
import * as MG from '../core/manage.js?v=52950e85'; // P-05 亲自经营
import * as PK from '../core/pick.js?v=52950e85'; // V2-03 进货挑品
import * as LT from '../core/late.js?v=52950e85'; // V3-01 后期不挂机
import { isTraining } from '../core/training.js?v=52950e85';
import { bank, quickQuote, quickLoan } from '../core/bank.js?v=52950e85'; // V0.2.1 资金页签：贷款限用途；设计116 找银行借
import { openTab } from './shell.js?v=52950e85';
import { doFill } from './fill.js?v=52950e85';
import * as CF from '../core/cashflow.js?v=52950e85';
import { lockState } from '../core/ledger.js?v=52950e85'; // V0.2.9 照样花 // V0.2.3 资金链（设计35）
import * as ADS from '../core/ads.js?v=52950e85'; // V0.2.5 广告升级 // V0.2.2 开店补满人
import { openSitePick } from './sites.js?v=52950e85'; // V2-08 选址（开发2）；设计82 分店那块去掉了
import { confirmBox } from './confirm.js?v=52950e85'; // 设计37 第一节：游戏样式确认框
import { autoHtml, bindAuto, potionHtml, bindPotion } from './coupon.js?v=52950e85'; // 设计39 自动上阵、精力药水（开发2）

const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
/** 本月到现在：营收、进货、预估人工和房租、利润（月底才真正扣人工、房租、税） */
/** 本月到现在（权责）：营收、进货、已计提的人工 / 房租 / 增值税附加、利润 */
export function monthSoFar(s, t) {
  const p = s.period || {}; const frac = ((t - s.createdAt) % MONTH_MS) / MONTH_MS;
  const rev = sum(p.rev), cogs = sum(p.cogs);
  const P = AC.payables(s); const tax = P.vat + P.surcharge;
  return { rev, cogs, labor: P.labor, rent: P.rent, tax, profit: rev - cogs - P.labor - P.rent - tax, frac, laborMonth: ST.monthlyLabor(s).total, rentMonth: AC.monthlyRent(s), P };
}
/** 「可用」显示：小于 0 显示 ¥0，下面红字说月底要付多少、可以注资（V0.2） */
export function availShort(s, av = AC.available(s)) { return av >= 0 ? '' : `<small class="neg">月底要付 ${fmtMoney(AC.payables(s).total)}，公司账户不够，可以注资</small>`; }
/** V0.2.1 灰按钮写原因：公司账户还差多少 */
export const shortText = (s, cost) => (cost > (s.company || 0) ? `<br><span class="neg">公司账户还差 ${fmtMoney(cost - (s.company || 0))}</span>` : CF.cushionShort(s, cost) > 0 ? `<br><span class="neg">要动工资的钱</span>` : ''); /* V0.2.9 只提醒，点了问 */
/** V0.2.3 钱够不够：公司账户不够，或者花完留不够两个月工资（设计35）→ 还差多少（0 = 够） */
/** 设计116：钱不够时按钮旁边「找银行借 ¥X（每月还 ¥Y）」，点了按最便宜那家办好；借不了就不出 */
export function loanBtn(s, gap, done) {
  const q = gap > 0 ? quickQuote(s, gap) : null; if (!q) return null;
  const b = h('button', 'btn go-loan', `找银行借 ${fmtMoney(q.amount)}（每月还 ${fmtMoney(q.monthly)}）`); b.style.width = '100%'; b.style.marginTop = '6px';
  b.onclick = () => { const r = quickLoan(game.state, gap, now()); toast(r.ok ? `借好了：${fmtMoney(r.loan.amount)} 进公司账户，每月还 ${fmtMoney(r.loan.payment)}` : r.why, 3200); game.changed(); game.save(); done && done(); };
  return b;
}
export const moneyGap = (s, cost) => Math.max(cost - (s.company || 0), 0); /* V0.2.9 工资锁只提醒，不灰掉 */
/** V0.2.5 产业线详情里的「广告」（设计37 第二节 3）：人流、口碑两行，每行一个升级按钮；不写回本、比例算式 */
function drawAds(box, s, id, done) {
  const who = ADS.autoWho(s, id);
  const row = (cat) => { const n = ADS.lv(s, id, cat); const why = ADS.whyNotUp(s, id, cat); const full = why === '已满';
    const head = cat === 'traffic' ? `人流 <b>${ADS.valText(cat, n)}</b>` : `口碑 <b>${ADS.valText(cat, n)}</b>`;
    return `<div class="fn-row ad-row"><span>${head}<small>（${ADS.chName(s, cat)}）</small></span><button class="btn ${why ? '' : 'gold'} ad-up" data-c="${cat}" ${why && why !== '钱不够（要留工资）' ? 'disabled' : ''}>${full ? '已满' : /^到顶了|^职业经理人/.test(why || '') ? '到顶了' : ADS.btnText(s, id, cat)}</button></div>${why && !full ? `<div class="tr-gain ${why === '钱不够' ? 'neg' : ''}">${why}</div>` : ''}`; };
  box.innerHTML = `<div class="sd-rec-title">广告</div><div class="fn-card">${row('traffic')}${row('rep')}</div>
    ${who && ADS.autoOn(s, id) ? `<div class="tr-gain">${who === PO.OUT ? '职业经理人' : SEC_BY_ID[who].name}会在钱够的时候自动帮你升${who === PO.OUT ? '（只会发传单、点评运营：人流 +25%、口碑 60 为止）' : ''}</div>` : ''}`;
  box.querySelectorAll('.ad-up').forEach((b) => (b.onclick = () => { const r = ADS.upgrade(game.state, id, b.dataset.c, now()); if (!r.ok) { toast(r.why); return; } game.changed(); game.save(); done && done(); }));
}
/** V0.2.3 升级（跨样子先算账：多招几人、每月人工多多少、账上够撑几个月） */
export async function doUpgrade(id, done) {
  const s = game.state; const cost = E.upCostOf(s, id); if (!(await okToSpend(s, cost, '升级'))) return;
  const go = () => { if (E.upgrade(s, id, now())) { game.changed(); game.save(); done && done(); toast(CF.upgradePreview(s, id) && ST.estTotal(s, id) > ST.onDuty(s, id) ? '升级了，编制变大，记得招人' : '升级了'); } else toast(CF.whyCushion(s, cost) || E.whyNotUpgrade(s, id) || '公司账户不够'); };
  const pv = CF.upgradePreview(s, id, cost); if (!pv || !pv.cross) { go(); return; }
  const look = IND_BY_ID[id].lookNames; const nx = E.lookIndex(IND_BY_ID[id], s.inds[id].level + 1);
  const p = openPanel(`升到「${look[nx]}」`);
  p.body.appendChild(h('div', 'rate', `升上去要多招 <b>${pv.addStaff}</b> 人，每月人工房租多 <b>${fmtMoney(pv.addMonthly)}</b><br>升完账上够撑 <b class="${pv.months < 2 ? 'neg' : ''}">${pv.months === Infinity ? '很久' : pv.months.toFixed(1) + ' 个月'}</b>（按升完以后每月工资社保 + 房租算）`));
  const ok = h('button', 'btn gold big', `确认升级（${fmtMoney(cost)}）`); ok.onclick = () => { p.close(); go(); };
  const no = h('button', 'btn big', '先不升'); no.onclick = () => p.close(); p.body.append(ok, no);
}
/** V0.2.1「资金」页签（设计34 一之二）：两个钱包、注资 / 分红、最近 10 笔 */
export function renderFunds(body) {
  const wrap = h('div'); body.appendChild(wrap);
  const draw = () => {
    const s = game.state; const free = CT.freeCash(s); const av = Math.max(0, Math.floor(AC.available(s))); const P = AC.payables(s); const rs = (bank(s) && bank(s).restricted) || 0;
    const dmaxOf = () => Math.max(0, Math.min(CF.divMax(s), Math.floor((s.company || 0) - rs))); /* V0.2.9 留够工资 */ const dmax = dmaxOf();
    const rows = (s.ledger || []).filter((r) => r.cat === 'capital_out' || (r.wallet === 'company' && r.cat === 'dividend_out')).slice(-10).reverse(); /* 设计62：从投资账户注资（wallet invest）也算 */
    wrap.innerHTML = `<div class="sum-card"><div><small>个人现金</small><b>${fmtMoney(s.cash)}</b>${free < Math.floor(s.cash) ? `<small>能动的 ${fmtMoney(free)}（有冻结）</small>` : ''}</div>
        <div><small>公司账户</small><b>${fmtMoney(s.company)}</b><small>可用余额 ${CF.roomText(s)}（${CF.keepText(s)}）</small><small>本月应付 ${fmtMoney(P.total)}</small>${rs > 0 ? `<small class="neg">其中贷款限用途 ${fmtMoney(rs)}（不能分红）</small>` : ''}${availShort(s)}</div></div>
      <div class="sd-rec-title">注资到公司 <small>个人 → 公司，不交税；钱进了公司只能分红拿回来；最多 ${fmtMoney(free)}</small></div>
      <div class="ua-inj"></div>
      <button class="btn gold big go-inj" disabled>注资</button>
      <div class="sd-rec-title">分红到个人 <small>最多能分 ${fmtMoney(dmax)}（要留工资，贷款款不能分）</small></div>
      <div class="ua-div"></div>
      <div class="rate div-tax"></div>
      <button class="btn big go-div" disabled>分红</button>
      <div class="sd-rec-title">最近 10 笔</div>
      <div class="fn-card">${rows.length ? rows.map((r) => `<div class="fn-row"><span>${r.cat === 'capital_out' ? '注资' : '分红'}　<small>${r.note || ''}</small></span><b class="${r.cat === 'capital_out' ? '' : 'pos'}">${fmtMoney(r.amount)}</b></div>`).join('') : '<div class="fn-row"><span>还没有</span></div>'}</div>`;
    /* 设计103：先选单位（万～亿）再填数字；超过最多那行变红、按钮灰 */
    const gi = wrap.querySelector('.go-inj'); const gd = wrap.querySelector('.go-div'); const tax = wrap.querySelector('.div-tax');
    const ui = unitAmount({ max: () => CT.freeCash(s), overText: (m) => `个人能动的只有 ${fmtMoney(m)}`, onChange: (x) => { gi.disabled = !x.ok; gi.textContent = x.ok ? `注资 ${fmtMoney(x.v)}` : '注资'; } });
    const ud = unitAmount({ max: dmaxOf, overText: (m) => `最多能分 ${fmtMoney(m)}`, onChange: (x) => { gd.disabled = !x.ok; gd.textContent = x.ok ? `分红 ${fmtMoney(x.v)}（到手 ${fmtMoney(x.v * 0.8)}）` : '分红'; tax.innerHTML = x.v > 0 ? `代扣个税 20%：${fmtMoney(x.v * 0.2)}，到手 <b>${fmtMoney(x.v * 0.8)}</b>` : '代扣个税 20%'; } });
    wrap.querySelector('.ua-inj').appendChild(ui.el); wrap.querySelector('.ua-div').appendChild(ud.el);
    gi.onclick = () => { const x = ui.state(); if (!x.ok) return; const r = AC.injectCapital(s, x.v, now()); toast(r.ok ? `已注资 ${fmtMoney(x.v)}（${r.no}）` : r.why, 2600); if (r.ok) { game.changed(); game.save(); } draw(); };
    gd.onclick = () => { const x = ud.state(); if (!x.ok) return; const r = AC.payDividend(s, x.v, now()); toast(r.ok ? `到手 ${fmtMoney(r.net)}，个税 ${fmtMoney(r.tax)}` : r.why, 2600); if (r.ok) { game.changed(); game.save(); } draw(); };
  };
  draw();
}
/** 花公司的钱之前：超过「可用余额」（CF.room）就提醒会动到要留的工资房租（设计105） */
export async function okToSpend(s, cost, what) { // 设计37：返回 Promise<boolean>
  if (cost > (s.company || 0) + 0.5) { /* 公司账户根本不够：提示注资（设计28 第零节） */
    const short = Math.ceil((cost - (s.company || 0)) / 10000) * 10000; const free = CT.freeCash(s);
    toast(`${what}要 ${fmtMoney(cost)}，公司账户只有 ${fmtMoney(s.company)}。${free >= cost - (s.company || 0) ? '可以把个人的钱注资到公司。' : '个人现金也不够，再攒攒。'}`, 3200);
    if (free >= cost - (s.company || 0)) { void short; openTab('company', 'funds'); } /* V0.2.1：直达资金页签 */
    return false;
  }
  if (CF.cushionShort(s, cost) > 0) { /* V0.2.9 工资锁只提醒：说清楚后果，玩家可以照样花 */
    const i = CF.lockInfo(s, cost);
    const yes = await confirmBox({ title: '超过可用余额', body: `${what}要 ${fmtMoney(i.cost)}，超过可用余额 ${CF.roomRaw(s) >= 0 ? fmtMoney(CF.roomRaw(s)) : `（已经是 −${fmtMoney(-CF.roomRaw(s))}）`}，花了以后不够留 ${i.months} 个月${i.months > 1 ? '工资房租' : '工资'}（要留 ${fmtMoney(i.need)}，还差 ${fmtMoney(i.short)}）。\n照样花的话：发不出工资员工会走，拖两个月门店全部停业。`, ok: '照样花', cancel: '先不花', danger: true });
    if (yes) { lockState.bypass = true; setTimeout(() => { lockState.bypass = false; }, 0); }
    return yes;
  }
  const av = AC.available(s);
  if (cost <= av) return true;
  return confirmBox({ body: `${what}要 ${fmtMoney(cost)}，公司账户扣掉本月应付只剩 ${fmtMoney(Math.max(0, av))}（余额 ${fmtMoney(s.company)} 里有 ${fmtMoney(AC.payables(s).total)} 是要付的工资、房租和税）。\n花了月底可能发不出工资，还要继续吗？`, title: '要动本月应付的钱', ok: '继续花', danger: true });
}
const lineMonth = (s, id) => { const p = s.period || {}; return { rev: (p.rev || {})[id] || 0, cogs: (p.cogs || {})[id] || 0 }; };
const managerOf = (s, id) => (s.positions || {})['manager_' + id];

function summary(s, t) {
  const m = monthSoFar(s, t);
  const av = s.company - m.P.total;
  const box = h('div', 'sum-card', `
    <div><small>公司账户余额</small><b class="${s.company < 0 ? 'neg' : ''}">${fmtMoney(s.company)}</b></div>
    <div><small>可用余额</small><b>${CF.roomRaw(s) >= 0 ? fmtMoney(CF.roomRaw(s)) : `<span class="neg">−${fmtMoney(-CF.roomRaw(s))}</span>`}</b><small>${CF.roomRaw(s) >= 0 ? CF.keepText(s) : `还差这么多才够留 ${(s.title || 0) ? '2 个月工资房租' : '1 个月工资'}（${CF.keepText(s)}）`}</small>${availShort(s, av)}</div>
    <div><small>本月营收</small><b class="pos">${fmtMoney(m.rev)}</b></div>
    <div><small>本月利润（权责）</small><b class="${m.profit < 0 ? 'neg' : 'pos'}">${fmtMoney(m.profit)}</b></div>
    <div><small>员工</small><b>${ST.totalStaff(s)} 人</b></div>
    <div><small>应付</small><b class="neg">${fmtMoney(m.P.total)}</b></div>`);
  const lk = LT.active(s) ? h('div', 'tr-gain', `投入度 +${Math.round(LT.bonus(s) * 100)}%（这个称号最多 +${Math.round(LT.bonusCap(s) * 100)}%，加在每条线的利润上）${LT.temp(s) < 0.995 ? `；对手进攻影响中，利润 ×${LT.temp(s).toFixed(2)}` : ''}。亲自拍板（经营会、商战、事件、谈判、项目节点、应对进攻）能往上走，不管就慢慢掉。`) : null;
  const tip = h('div', 'tr-gain', `应付 = 已计提的工资社保 ${fmtMoney(m.P.labor)} + 房租 ${fmtMoney(m.P.rent)} + 税 ${fmtMoney(m.P.vat + m.P.surcharge + m.P.cit)}${m.P.owed ? ` + 拖欠工资 ${fmtMoney(m.P.owed)}` : ''}；月底（还有 ${fmtDuration((1 - m.frac) * MONTH_MS / 1000)}）实际付。整月工资 ${fmtMoney(m.laborMonth)}、房租 ${fmtMoney(m.rentMonth)}${s.payroll && s.payroll.arrears ? '　<span class="neg">⚠️ 拖欠工资 ' + s.payroll.arrears + ' 个月</span>' : ''}`);
  return lk ? [box, lk, tip] : [box, tip];
}

export function renderIndustry(body, ctx) {
  const wrap = h('div'); body.appendChild(wrap);
  ctx.onCleanup(liveRender(wrap, () => { wrap.innerHTML = ''; drawIndustry(wrap, ctx); }, (fn) => game.onChange(fn), body));
}
function drawIndustry(body, ctx) {
  const s = game.state; const t = now();
  body.append(...summary(s, t));
  const dv = h('button', 'btn gold big', '分红到个人（代扣 20% 个税）');
  dv.onclick = () => openDividend(ctx);
  const ij = h('button', 'btn big', '注资到公司（个人 → 公司，不交税）');
  ij.onclick = () => openInject(ctx);
  for (const cfg of INDUSTRIES) {
    const ind = s.inds[cfg.id];
    if (!ind) {
      const lk = `assets/ind/${cfg.img[0]}.webp`;
      body.appendChild(h('div', 'ind-card locked', `${hasAsset(lk) ? `<img class="ind-img gray" src="${asset(lk)}" alt="">` : ''}<div class="ind-info"><div class="ind-name">${cfg.name}</div><div class="ind-lock">${PQ.lockInfo(s, cfg.id).map((x) => `${x.ok ? '✓' : '○'} ${x.text}`).join('　')}<br><small>或者收购同行提前解锁</small></div></div>`));
      continue;
    }
    if (E.notOpened(s, cfg.id)) { body.appendChild(emptyCard(s, cfg, ctx)); continue; } /* 设计58：还没开的线灰着，写条件 */
    if (cfg.id === 'realestate') { body.appendChild(reCard(s, cfg)); continue; } // 地产是项目制，卡片和详情另做
    const look = E.lookIndex(cfg, ind.level); const lm = lineMonth(s, cfg.id);
    const est = ST.estTotal(s, cfg.id), on = ST.onDuty(s, cfg.id), f = ST.staffFactor(s, cfg.id);
    const mgr = managerOf(s, cfg.id);
    const card = h('button', 'ind-card line', `${hasAsset(`assets/ind/${cfg.img[look]}.webp`) ? `<img class="ind-img" src="${asset(`assets/ind/${cfg.img[look]}.webp`)}" alt="">` : `<div class="ind-img ph">${cfg.lookNames[look]}</div>`}
      <div class="ind-info"><div class="ind-name">${cfg.name}<small>${cfg.lookNames[look]} · ${ind.level} 级 · ${ind.branches} 家</small></div>
      <div class="ind-line">在岗 <b class="${on < est ? 'neg' : ''}">${on}</b> / 编制 ${est}${f === 0 ? '　<span class="neg">停业</span>' : f < 1 ? `　缺编，收入 ×${Math.round(f * 100)}%` : ''}${ST.pendingHires(s, cfg.id) ? `　<span class="btn tiny go-hiring" role="button">招聘中 ${ST.pendingHires(s, cfg.id)}</span>` : ''}${ST.needTotal(s, cfg.id) ? '　<span class="btn tiny fill-up" role="button">招人</span>' : ''}</div>
      <div class="ind-line">本月营收 ${fmtMoney(lm.rev)}　毛利 ${fmtMoney(lm.rev - lm.cogs)}</div>${cfg.retail ? `<div class="ind-line">人流 ${ADS.valText('traffic', ADS.lv(s, cfg.id, 'traffic'))} · 口碑 ${Math.round(MG.line(s, cfg.id).rep)}</div>` : ''}
      <div class="ind-line">总经理：${PO.isSec(mgr) ? `${SEC_BY_ID[mgr].name}（+${Math.round((PO.managerRevMult(s, cfg.id) - 1) * 100)}%）${PO.postMeta(s, 'manager_' + cfg.id).host.on ? ' · 托管中' : ''}` : mgr === PO.OUT ? '职业经理人（外包）' : '没有（点详情里「总经理」安排）'}</div></div>`);
    card.onclick = () => openLine(cfg.id, ctx);
    { const fu = card.querySelector('.fill-up'); if (fu) fu.onclick = (e) => { e.stopPropagation(); doFill(cfg.id); }; } /* V0.2.2 一点补满 */
    { const gh = card.querySelector('.go-hiring'); if (gh) gh.onclick = (e) => { e.stopPropagation(); openTab('company', 'hr'); setTimeout(() => { const el = document.getElementById('hiring'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 150); }; } /* V0.2.2 跳到招聘中 */
    { const w0 = cfg.retail && ind.branches <= 1 && E.whyNotBranch(s, cfg.id); if (w0 && !/最多|满了/.test(w0)) card.querySelector('.ind-info').appendChild(h('div', 'ind-line neg', w0)); } /* V2-12 前置条件不够写出来 */
    body.appendChild(card);
  }
  /* V0.2.1：注资 / 分红挪到「资金」页签 */ void dv; void ij;
}

// 设计58：还没开的线（空着起步、0 家）：灰卡写「服装 · 还没开」和条件；条件够了写开店费，点了进详情开店
function emptyCard(s, cfg, ctx) {
  const lk = `assets/ind/${cfg.img[0]}.webp`; const why = E.whyNotBranch(s, cfg.id); const ok = !why;
  const line = ok ? `<div class="ind-line pos">可以开第一家了 · 开店费 ${fmtMoney(E.brCostOf(s, cfg.id))}</div>` : `<div class="ind-line">${why}</div>`;
  const card = h(ok ? 'button' : 'div', `ind-card line locked empty-line${ok ? ' ready' : ''}`, `${hasAsset(lk) ? `<img class="ind-img gray" src="${asset(lk)}" alt="">` : `<div class="ind-img ph">${cfg.name}</div>`}<div class="ind-info"><div class="ind-name">${cfg.name} · 还没开</div>${line}</div>`);
  if (ok) card.onclick = () => openLine(cfg.id, ctx);
  return card;
}
// 地产卡：在做项目、楼市、本月回款
function reCard(s, cfg) {
  const act = RE.activeProjects(s); const k = 'assets/ind/ind_realestate_1.webp';
  const next = act.filter((p) => p.at).sort((a, b) => a.at - b.at)[0]; const ready = act.filter((p) => p.stage === 'ready' || p.stage === 'built').length;
  const rev = BK.rowsOf(BK.cellsOfMonth(s, monthIndex(s, now()))).filter((r) => r.cat === 'presale').reduce((a, r) => a + r.amount, 0);
  const card = h('button', 'ind-card line', `${hasAsset(k) ? `<img class="ind-img" src="${asset(k)}" alt="">` : `<div class="ind-img ph">地产</div>`}
    <div class="ind-info"><div class="ind-name">地产<small>项目制 · 楼市${RE.heatOf(s).name}</small></div>
    <div class="ind-line">在做 ${act.length} / ${RE.maxProjects(s)} 个项目${ready ? `　<span class="pos">${ready} 个等你拍板</span>` : ''}</div>
    <div class="ind-line">${next ? `${next.name}：${RE.STAGE[next.stage]}，还剩 ${fmtDuration(Math.max(0, (next.at - now()) / 1000))}` : act.length ? '' : '去土地市场拿第一块地'}</div>
    <div class="ind-line">本月售房回款 ${fmtMoney(rev)}　在岗 ${ST.onDuty(s, 'realestate')} / ${ST.estTotal(s, 'realestate')}</div></div>`);
  card.onclick = () => openRealEstate();
  return card;
}

// 科技详情：产品（立项 → 研发 → 上线 → 用户 S 曲线 → 止损）
function techBlock(s) {
  const C = TC.TECH_CFG; const t = now(); const X = TC.tech(s);
  const list = X.products.filter((p) => p.stage !== 'closed').map((p) => {
    const D = C.directions[p.dir];
    if (p.stage === 'dev') return `<div class="tr-course"><div><b>${p.name}</b><div class="tr-gain">研发中，还剩 ${fmtDuration(Math.max(0, (p.at - t) / 1000))}（研发费 ${fmtMoney(p.cost)}）</div></div></div>`;
    const u = TC.usersNow(s, p, t), cap = TC.userCap(p); const rev = TC.productRev(s, p, t) * MONTH_MS / 1000; const fl = TC.fillOf(p, t);
    return `<div class="tr-course"><div><b>${p.name}</b><div class="tr-gain">用户 ${u.toLocaleString()}${u < cap * 0.97 ? `（还在涨，看势头能到 ${cap.toLocaleString()}）` : '（到顶了）'} · 做到 ${Math.round(fl * 100)}% · 月基础利润 ${fmtMoney(rev)}<br>${p.acqTeam ? `并购团队 ${p.acqTeam} 人（收购时一起过来）· ` : ''}研发费 ${fmtMoney(p.cost)}，累计收入 ${fmtMoney(p.revTotal)}</div></div><button class="btn tc-close" data-i="${p.id}">止损</button></div>`;
  }).join('');
  const dirs = Object.entries(C.directions).map(([k, D]) => { const why = TC.whyNotStart(s, k); return `<button class="tr-course tc-new" data-d="${k}" ${why ? 'disabled' : ''}><div><b>立项：${D.name}</b><div class="tr-gain">${why || `研发费 ${fmtMoney(TC.devCost(s, k))}，研发 ${+CB.gm(D.devMonths).toFixed(1)} 个游戏月、上线后 ${+CB.gm(D.rampMonths).toFixed(1)} 个月爬到顶`}　${D.note}</div></div></button>`; }).join('');
  return `<div class="sd-rec-title">产品（${TC.liveProducts(s).length}/${TC.maxProducts(s)}）</div><div class="tr-gain">每个产品做满（用户爬到顶、质量够好）每月基础利润 ${fmtMoney(TC.techBase(s).full / Math.max(1, TC.maxProducts(s)))}，升一级每个都多赚；产品越多、越满越赚钱。</div>${list || '<div class="tr-gain">还没有产品，先立项。研发期只花钱，上线后用户按 S 曲线涨；做得多满看产品经理（科技经理）的智慧和你的眼光。</div>'}
    ${dirs}<div class="tr-gain">人工占成本大头（程序员 2.5 万、产品经理 2.8 万）；增值税 6%；研发费用（立项费 + 研发人员工资 60%）加计扣除 100%，有财务总监自动申报；电商工具是软件产品，实际税负超 3% 即征即退。有科技以后所有产业管理效率 +3%。</div>`;
}

// 航天详情（设计120 星穹航天）：发射能力、成功率、节奏三选一、回收、大研发项目进度条、最近发射
function aeroBlock(s) {
  const C = AERO.AERO_CFG; const X = AERO.aero(s); const t = now(); const ind = s.inds.aerospace; const k = AERO.rndNeed(s, ind.level) || (ind.level < 15 ? 1 : ind.level < 40 ? 2 : 0);
  const R = k && X.rnd[k]; const g = AERO.grounded(s, t);
  const rnd = k ? `<div class="sd-rec-title">大研发项目：${C.rnd[k].name}</div>${R ? `<div class="ind-line">${R.done ? '<b class="pos">完成了</b>，可以升下一个样子' : `研发中，还剩 ${(Math.max(0, R.end - t) / MONTH_MS).toFixed(1)} 个游戏月（${fmtDuration(Math.max(0, R.end - t) / 1000)}）`}</div><div class="bar" style="margin-top:4px"><i style="width:${Math.round(AERO.rndProgress(s, k, t) * 100)}%"></i></div>`
    : `<div class="tr-gain">升到 ${IND_BY_ID.aerospace.looks[k]} 级「${IND_BY_ID.aerospace.lookNames[k]}」前要先做完。研发 ${C.rnd[k].months} 个游戏月（${C.rnd[k].months * 12} 小时），到时间一定成；期间照常赚钱。</div><button class="btn gold ae-rnd" data-k="${k}" style="width:100%" ${AERO.whyNotRnd(s, k) ? 'disabled' : ''}>立项（${fmtMoney(AERO.rndCost(s, k))}）${AERO.whyNotRnd(s, k) ? `<br><small>${AERO.whyNotRnd(s, k)}</small>` : ''}</button>`}` : '';
  const log = X.log.slice(-6).reverse().map((x) => `<div class="ind-line">${x.ok ? `第 ${x.n} 次发射，${x.what}入轨，收入约 ${fmtMoney(x.gross)}` : `<span class="neg">第 ${x.n} 次发射失利（${x.what}），亏 ${fmtMoney(x.loss)}</span>`}</div>`).join('');
  return `<div class="sd-rec-title">${IND_BY_ID.aerospace.company} · 发射</div>
    <div class="tr-gain">每个游戏月自动发射约 ${AERO.perMonth(s).toFixed(1)} 次；现在成功率 <b>${Math.round(AERO.successRate(s) * 100)}%</b>（一共发了 ${X.n} 次，成功 ${X.ok} 次）${g ? `<br><b class="neg">停飞调查中，还剩 ${fmtDuration((X.ground - t) / 1000)}</b>` : ''}<br>${X.recovered ? '火箭能回收了：发射成本 −30%' : `还没回收过火箭（成功 ${C.recoverAfter} 次后第一次回收，之后发射成本 −30%）`}</div>
    <div class="sd-rec-title">发射节奏</div><div class="tabs">${Object.entries(C.pace).map(([kk, P]) => `<button class="tab ae-pace ${X.pace === kk ? 'on' : ''}" data-p="${kk}">${P.name}<br><small>${P.text}</small></button>`).join('')}</div>
    ${rnd}${log ? `<div class="sd-rec-title">最近发射</div>${log}` : ''}
    <div class="tr-gain">新火箭首飞成功率约 60%，每发一次攒经验，最高 99%；换样子 = 换新一代火箭，掉回约 70% 重新爬。航天总经理看智慧 + 管理，越高爬得越快。失败：这一发的钱亏掉、客户的钱退回、停飞 2 小时。</div>`;
}
function bindAero(body, render) {
  body.querySelectorAll('.ae-pace').forEach((b) => (b.onclick = () => { AERO.setPace(game.state, b.dataset.p); game.changed(); game.save(); render(); }));
  const rb = body.querySelector('.ae-rnd'); if (rb) rb.onclick = async () => { const s = game.state; const k = +rb.dataset.k; if (!(await okToSpend(s, AERO.rndCost(s, k), `立项「${AERO.AERO_CFG.rnd[k].name}」`))) return; const r = AERO.startRnd(s, k, now()); toast(r.ok ? `立项「${AERO.AERO_CFG.rnd[k].name}」` : r.why); game.changed(); game.save(); render(); };
}

// 娱乐传媒详情（设计125）：签约网红——名额、已签的、今天市场上的 6 位
const kolIcon = (kind) => { const k = `assets/ui/${MD.MEDIA_CFG.kol.kinds[kind].icon}.webp`; return hasAsset(k) ? `<img class="kol-ic" src="${asset(k)}" alt="" style="width:36px;height:36px;border-radius:8px;margin-right:8px;flex:none">` : ''; };
function mediaBlock(s) {
  const C = MD.MEDIA_CFG.kol; const t = now(); const list = MD.signed(s); const kinds = C.kinds;
  const row = (k, btn) => { const T = MD.TIER_BY_KEY[k.tier]; return `<div class="tr-course">${kolIcon(k.kind)}<div style="flex:1"><b>${k.name}</b> <small>${T.name} · ${kinds[k.kind].name}</small><div class="tr-gain">${k.bio}<br>每月带来基础利润 ${fmtMoney(T.net)}${btn ? `　签约费 ${fmtMoney(T.sign)}` : ''}</div></div>${btn}</div>`; };
  const mine = list.map((k) => row(k, `<button class="btn tiny kol-off" data-i="${k.id}">解约</button>`)).join('');
  const mk = MD.market(s, t).map((c) => { const why = c.taken ? '已签' : MD.whyNotSign(s, c); return row(c, `<button class="btn ${why ? '' : 'gold'} kol-sign" data-i="${c.i}" ${why ? 'disabled' : ''}>${c.taken ? '已签' : '签约'}</button>`) + (why && !c.taken ? `<div class="tr-gain neg" style="margin:-4px 0 6px">${why}</div>` : ''); }).join('');
  const top = MD.tiersFor(s).slice(-1)[0];
  return `<div class="sd-rec-title">签约网红（${list.length}/${MD.slots(s)} 个名额）</div>
    <div class="tr-gain">每升一级多一个名额；现在能签到「${top ? top.name : '—'}」${ST.lookOf(s, 'media') < 2 ? `（${ST.lookOf(s, 'media') === 0 ? '15 级起能签腰部、头部' : '40 级起能签顶流'}）` : ''}。签约永久有效，每月自动给钱；名额满了想换，先解约一位（签约费不退）。</div>
    ${mine || '<div class="tr-gain">还没签网红。去下面的市场签第一位。</div>'}
    <div class="sd-rec-title">今天的签约市场（每天 0 点换一批）</div>${mk}
    <div class="tr-gain">增值税 6%。有娱乐传媒以后服装、餐饮利润 +5%（带货），地产开盘去化 +10%（宣发）。</div>`;
}
function bindMedia(body, render) {
  body.querySelectorAll('.kol-sign').forEach((b) => (b.onclick = async () => { const s = game.state; const c = MD.market(s, now())[+b.dataset.i]; const T = MD.TIER_BY_KEY[c.tier]; if (!(await okToSpend(s, T.sign, `签约${T.name}「${c.name}」`))) return; const r = MD.sign(s, +b.dataset.i, now()); if (!r.ok) toast(r.why); else toast(r.line ? `${SEC_BY_ID[r.line.who].name}：「${r.line.text}」` : `签下${T.name}「${c.name}」，每月带来 ${fmtMoney(T.net)}`, 3600); game.changed(); game.save(); render(); }));
  body.querySelectorAll('.kol-off').forEach((b) => (b.onclick = async () => { const s = game.state; const k = MD.signed(s).find((x) => x.id === +b.dataset.i); if (!k || !(await confirmBox({ title: '解约', body: `跟「${k.name}」解约？签约费不退，名额空出来。`, ok: '解约', danger: true }))) return; MD.release(s, k.id); game.changed(); game.save(); render(); }));
}

// 物流详情里的车队、件量、双十一
function logiBlock(s) {
  const C = LGI.LOGI_CFG; const X = LGI.logi(s); const n = X.lots.reduce((a, x) => a + x.n, 0);
  const perDay = Math.round(E.industryRevenue(s, 'logistics') * LGI.complainMult(s) * (MONTH_MS / 1000) / 30 / C.ticketPrice);
  return `<div class="tr-gain">车队 ${n} 辆，账面 ${fmtMoney(LGI.fleetValue(s))}（升级、开网点时自动配齐，价钱已含在按钮里；按 4 年折旧进利润表）</div>
    <div class="tr-gain">日均件量约 ${perDay.toLocaleString()} 件 × 单票 ${C.ticketPrice} 元；场地按人头 ${fmtMoney(C.rentPerHead)}/人/月；油费路桥、中转包材占营收 34%；增值税运输 9% + 收派 6%。有物流以后便利店、服装利润 +2%。${LGI.complaining(s) ? `<br><b class="neg">双十一爆仓的投诉还没消：件量 −${Math.round(C.d11.complainCut * 100)}%，${fmtDuration(Math.max(0, (X.complain.until - now()) / 1000))}后恢复</b>` : ''}${X.d11 && X.d11.on ? '<br><b class="pos">双十一进行中：件量 ×3</b>' : '<br>双十一（每年 11 月 11 日）件量 ×3，要平时 2 倍的人，提前用劳务派遣补'}</div>`;
}

/** 城市（分公司）一行一个：状态、系数、注册按钮；onPick(c) 给开店用 */
export function cityRows(s, onPick, label = (c) => '') {
  const t = now();
  const id = onPick && cityRows.ind && E.cityLine(cityRows.ind) ? cityRows.ind : null; /* 设计92：门店线选城市写家数 / 上限，开满的灰掉排最后 */
  return CY.cityOrder(s, id).map((c) => { const st = CY.cityStatus(s, c, t); const x = (s.cities || {})[c] || {};
    const full = id && !CY.canOpenIn(s, id, c); const cnt = id ? ` <small class="city-cnt${full ? ' neg' : ''}">已开 ${CY.cityCount(s, id, c)} / ${CY.cityCap(c)}</small>` : '';
    const act = full ? `<button class="btn" disabled>${CY.cityName(c)}已开满<br><small>${CY.cityCap(c)} 家</small></button>`
      : st === 'hq' || st === 'ok' ? (onPick ? `<button class="btn gold" data-pick="${c}">${label(c) || '在这开'}</button>` : `<em>${st === 'hq' ? '总部' : '分公司'}</em>`)
      : st === 'pending' ? `<button class="btn" disabled>办理中 ${fmtDuration(Math.max(0, (x.at - t) / 1000))}</button>` : `<button class="btn" data-reg="${c}">注册分公司<br><small>${fmtMoney(CY.CITY_CFG.registerFee)} · ${CY.CITY_CFG.registerMin} 分钟</small></button>`;
    const turf = cityRows.ind ? RVY.turfText(s, cityRows.ind, c) : ''; return `<div class="tr-course${full ? ' city-full' : ''}"><div><b>${CY.cityName(c)}</b>${st === 'hq' ? ' <small>总部</small>' : ''}${cnt}<div class="tr-gain">系数 ${CY.cityK(c)}（工资、房租、收入、开店费）${turf ? `<br><span class="neg">${turf}</span>` : ''}</div></div>${act}</div>`; }).join('');
}
export function bindCityRows(el, s, onPick, done) {
  el.querySelectorAll('[data-reg]').forEach((b) => (b.onclick = () => { const r = CY.registerCity(s, b.dataset.reg, now()); if (!r.ok) toast(r.why); else { toast(`${CY.cityName(b.dataset.reg)}分公司在办，${CY.CITY_CFG.registerMin} 分钟`); game.changed(); game.save(); done && done(); } }));
  el.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => onPick(b.dataset.pick)));
}
/** 开分店：选城市 */
function openCityPick(id, done) {
  const p = openPanel(`${IND_BY_ID[id].name} · 开在哪`); hintLater('city');
  const render = () => {
    const s = game.state; const cfg = IND_BY_ID[id]; const ind = s.inds[id]; const cs = CY.lineCities(s, id);
    cityRows.ind = id;
    p.body.innerHTML = `<div class="tr-gain">第一次在一个城市开店要先注册分公司（营业执照、税务登记，代办费照收，马上办好）。广州便宜，但客单价也低。每个城市每条线最多开几家，开满了就去别的城市开。</div>` + cityRows(s, true, (c) => `花 ${fmtMoney(E.brCostOf(s, id, c))}<br><small>在${CY.cityName(c)}开第 ${(cs[c] || 0) + 1} 家</small>`);
    bindCityRows(p.body, s, async (c) => { const cost = E.brCostOf(s, id, c); if (!(await okToSpend(s, cost, '开分店'))) return; if (openSitePick(id, c, okToSpend, () => { p.close(); done && done(); })) return; /* V2-08 先选铺位 */ if (E.openBranch(s, id, now(), '', c)) { toast(`${CY.cityName(c)}开了一家`); game.changed(); game.save(); p.close(); done && done(); /* 设计102：不弹招人，人事自动补员 */ } else toast(E.whyNotBranch(s, id) || E.whyNotCity(s, id, c) || '公司账户不够'); }, render);
  };
  liveRender(p.body, render, (fn) => game.onChange(fn));
}

/** 产业线详情（底部抽屉）：门店、升级、开分店、编制和招聘 */
/** 设计114：经营加成 +X%（点开看每项各占多少）；加在利润上；点开过的刷新后还开着 */
const BONUS_OPEN = new Set();
export function bonusHtml(s, id) {
  if (!s.inds[id] || E.notOpened(s, id) || IND_BY_ID[id].kind === 'project') return '';
  const parts = E.bonusParts(s, id); const sum = E.bonusSum(s, id); const pc = (v) => `${v >= 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`;
  return `<details class="bonus-box" data-bid="${id}" ${BONUS_OPEN.has(id) ? 'open' : ''}><summary class="sd-rec-title">经营加成 <b class="${sum >= 0 ? 'pos' : 'neg'}">${pc(sum)}</b><small>（加在利润上，点开看明细）</small></summary>
    <div class="staff-tbl">${parts.length ? parts.map((x) => `<div><span>${x.name}</span><b class="${x.v >= 0 ? 'pos' : 'neg'}">${pc(x.v)}</b></div>`).join('') : '<div><span>还没有加成</span></div>'}</div>
    <div class="tr-gain">这条线每月利润 = 基础利润 ×（1 + 经营加成）× 城市系数；缺编、对手进攻会再打折。</div></details>`;
}
export function openLine(id, ctx) {
  const p = openPanel(IND_BY_ID[id].name);
  if (['logistics', 'tech', 'media'].includes(id)) setTimeout(() => import('./guide.js?v=52950e85').then((G) => G.hint(id)), 400);
  const render = () => {
    const s = game.state; const cfg = IND_BY_ID[id]; const ind = s.inds[id];
    const upC = E.upCostOf(s, id); const brWhy = E.whyNotBranch(s, id); const upWhy = E.whyNotUpgrade(s, id); const brC = brWhy ? null : E.brCostOf(s, id);
    const look = E.lookIndex(cfg, ind.level); const next = cfg.looks[look + 1];
    const est = ST.establishment(s, id); const short = ST.shortage(s, id);
    p.body.innerHTML = `<div class="tr-gain">公司账户 ${fmtMoney(s.company)}（可用余额 ${CF.roomText(s)}）${availShort(s)}　本月营收 ${fmtMoney(lineMonth(s, id).rev)}　门店 ${ind.branches} 家 × ${cfg.lookNames[look]}（${ind.level} 级）${next ? `　${next} 级升${cfg.lookNames[look + 1]}（编制会变大）` : ''}</div>
      ${cfg.kind ? '' : `<div class="tr-gain">城市：${Object.entries(CY.lineCities(s, id)).filter(([, n]) => n).map(([c, n]) => `${CY.cityName(c)} ${n} 家`).join(' · ')}（收入、工资、房租按城市系数）</div>`}
      ${bonusHtml(s, id)}
      ${cfg.retail ? (ind.branches ? personalHtml(s, id) : '<div class="tr-gain">先开第一家：开了以后每天自动有今天主推，也能亲自上阵。</div>') : ''}
      <div class="ads-box"></div>
      <div class="sd-rec-title">编制和在岗（${id === 'logistics' ? '全部网点' : cfg.kind ? '全公司' : '全部门店'}）</div>
      <div class="staff-tbl">${Object.entries(est).map(([r, n]) => `<div><span>${ST.PAY.roles[r].name}</span><b class="${ST.onDutyRole(s, id, r) < n ? 'neg' : ''}">${ST.onDutyRole(s, id, r)}</b>/${n}<small>${fmtMoney(ST.wage(r))}/月</small></div>`).join('')}</div>
      ${id === 'aerospace' ? aeroBlock(s) : id === 'media' ? mediaBlock(s) : id === 'tech' ? techBlock(s) : id === 'logistics' ? logiBlock(s) : `<div class="tr-gain">房租 ${fmtMoney(cfg.rent[look] * ind.branches)}/月　进货占营收 ${Math.round(E.baseCogs(s, id) * 100)}%${cfg.retail ? `　水电杂费 ${fmtMoney(CB.storeOther(cfg, ind.level) * ind.branches)}/月` : ''}</div>`}
      <button class="btn mgr" style="width:100%;margin-top:8px"${E.notOpened(s, id) ? ' disabled' : ''}>总经理：${E.notOpened(s, id) ? '还没开店' : PO.holder(s, 'manager_' + id) ? (PO.isSec(PO.holder(s, 'manager_' + id)) ? SEC_BY_ID[PO.holder(s, 'manager_' + id)].name : '职业经理人') : '空缺'} ›（任命、托管、授权）</button>
      <div class="ind-btns" style="margin-top:10px">
        <button class="btn up">升级<br><small>${upWhy ? upWhy : `${fmtMoney(upC)}${shortText(s, upC)}`}</small></button>
        <button class="btn br">${brC == null ? `开分店<br><small>${brWhy}</small>` : `开分店（${ind.branches}/${E.maxBranches(s, id)}）<br><small>${fmtMoney(brC)}${shortText(s, brC)}</small>`}</button>
        <button class="btn hire ${ST.hireRoles(s, id).length ? 'gold' : ''}">${ST.hireRoles(s, id).length ? `招聘${sum(short) ? `<br><small>缺 ${sum(short)} 人</small>` : ''}` : '不缺人'}</button></div>`;
    { const need = [!upWhy && upC, brC].filter((c) => c && moneyGap(s, c) > 0); if (need.length) { const g = Math.min(...need.map((c) => moneyGap(s, c))); const gb = h('button', 'btn gold go-fund', `去注资（还差 ${fmtMoney(g)}）`); gb.style.width = '100%'; gb.style.marginTop = '6px'; gb.onclick = () => { p.close(); openTab('company', 'funds'); }; p.body.querySelector('.ind-btns:last-of-type').after(gb); const lb = loanBtn(s, g, render); if (lb) gb.after(lb); } } /* V0.2.1 灰按钮写原因 + 去注资；设计116 找银行借 */
    const up = p.body.querySelector('.up'); up.disabled = !!upWhy || moneyGap(s, upC) > 0;
    up.onclick = () => doUpgrade(id, render); void look; /* V0.2.3 跨样子先算账 */
    const br = p.body.querySelector('.br'); br.disabled = brC == null || moneyGap(s, brC) > 0;
    br.onclick = () => openCityPick(id, render); // 选城市开店（新城市先注册分公司）
    p.body.querySelector('.hire').onclick = () => openHire(id, render);
    { const ab = p.body.querySelector('.ads-box'); if (ab && ADS.isAdLine(s, id)) drawAds(ab, s, id, render); } /* V0.2.5 广告升级 */
    if (id === 'media') bindMedia(p.body, render); /* 设计125 */
    if (id === 'aerospace') bindAero(p.body, render); /* 设计120 */
    { const bx = p.body.querySelector('.bonus-box'); if (bx) bx.ontoggle = () => { if (bx.open) BONUS_OPEN.add(id); else BONUS_OPEN.delete(id); }; }
    p.body.querySelectorAll('.tc-new').forEach((b) => (b.onclick = () => { const r = TC.startProduct(s, b.dataset.d, now()); if (!r.ok) toast(r.why); else { toast(`立项「${r.product.name}」，研发 ${+CB.gm(TC.TECH_CFG.directions[b.dataset.d].devMonths).toFixed(1)} 个游戏月`); game.changed(); game.save(); } }));
    p.body.querySelectorAll('.tc-close').forEach((b) => (b.onclick = async () => { if (!(await confirmBox({ body: '止损关掉这个产品？研发费收不回来。', title: '止损', ok: '关掉', danger: true }))) return; TC.closeProduct(s, +b.dataset.i, now()); game.changed(); game.save(); }));
    /* 设计115：没有买车按钮了 */
    p.body.querySelector('.mgr').onclick = () => openPost('manager_' + id);
    bindAuto(p.body, id, () => { game.changed(); game.save(); }); // 设计39 自动上阵在这里买（开发2，ui/coupon.js）
    bindPotion(p.body, () => { game.changed(); game.save(); render(); }); // 设计39：精力不够时喝药水 / 去卡包买（设计接手开发1）
    p.body.querySelectorAll('.pa-act').forEach((b) => (b.onclick = () => { const r = MG.doAct(game.state, id, b.dataset.a, now()); /* 设计50：不带秘书 */ toast(r.ok ? r.text : r.why, 3200); game.changed(); game.save(); }));
    /* 设计39：自动券的「用一张 / 接在后面先问 / 去卡包买」都在 autoHtml / bindAuto（开发2，ui/coupon.js；用的是开发1 的 MG.useAutoTicket） */
    p.body.querySelectorAll('.pa-big').forEach((b) => (b.onclick = () => { const r = MG.doBig(game.state, b.dataset.k, now(), id); toast(r.ok ? r.text : r.why, 3200); game.changed(); game.save(); }));
  };
  liveRender(p.body, render, (fn) => game.onChange(fn));
}

/** P-05 亲自上阵：精力、口碑、四个动作（设计50 不带秘书）、行情；老板以后多两件大事 */
function personalHtml(s, id) {
  const t = now(); const L = MG.line(s, id); const A = MG.MANAGE_CFG.actions; const today = MG.dayIndex(s, t);
  const fx = L.fx.filter((f) => f.until > t); const rev = fx.reduce((k, f) => k * (1 + (f.rev || 0)), 1) - 1, cg = fx.reduce((k, f) => k * (1 + (f.cogs || 0)), 1) - 1;
  return `${pickHtml(s, id, t)}<div class="sd-rec-title">亲自上阵 <small>精力 ${Math.floor(MG.energy(s, t))}/${MG.energyMax(s)} · ${MG.tip(s)}</small></div>
    <div class="tr-gain">口碑 ${'★'.repeat(MG.stars(L.rep))}${'☆'.repeat(5 - MG.stars(L.rep))} ${Math.round(L.rep)}（营业额 ${MG.repK(L.rep) >= 1 ? '+' : ''}${((MG.repK(L.rep) - 1) * 100).toFixed(1)}%）${MG.marketText(s) ? `　${MG.marketText(s)}` : ''}${fx.length ? `<br>今天：营业额 ${rev >= 0 ? '+' : ''}${(rev * 100).toFixed(1)}%　进货 ${(cg * 100).toFixed(1)}%` : ''}${MG.autoEff(s, id) ? `<br>总经理每天自动砍价（效果 ${Math.round(MG.autoEff(s, id) * 100)}%）` : ''}${L.rep > MG.repFloor(s, id) + 0.01 ? `<br><small>临时加的口碑每 3 个游戏天 −1，掉回广告升的 ${MG.repFloor(s, id)}</small>` : ''}</div>
    <div class="ind-btns pa-grid">${Object.entries(A).map(([k, a]) => { const why = MG.whyNot(s, id, k, t); const on = MG.actLeft(s, id, k, t) > 0; return `<button class="btn pa-act ${why ? '' : 'gold'}" data-a="${k}" ${why ? 'disabled' : ''}>${a.name}<br><small>${on || why ? why : `${MG.E_COST.actHours} 小时 · ${a.energy} 精力`}</small></button>`; /* 设计39：一个动作管 6 小时 */ }).join('')}</div>${autoHtml(s, id)}
    ${MG.energy(s, t) < 5 && !(MG.autoActLeft(s, id, t) > 0) ? `<div class="cp-pot-wrap">精力不够了　${potionHtml(s)}</div>` : ''}
    ${(s.title || 0) >= 2 ? `<div class="ind-btns">${['inspect', 'supplier'].map((k) => `<button class="btn pa-big" data-k="${k}" ${MG.whyNotBig(s, k, t, id) ? 'disabled' : ''}>${MG.MANAGE_CFG.big[k].name}<br><small>${MG.whyNotBig(s, k, t, id) || `精力 ${MG.MANAGE_CFG.big[k].energy}`}</small></button>`).join('')}</div>` : ''}`;
}
/** 设计49 今日主推自动选：只一行，不能点 */
function pickHtml(s, id, t) { const c = PK.current(s, id, t); return c ? `<div class="tr-gain pk-line">${PK.lineText(c)}</div>` : ''; }
/** 招聘：选岗位 → 人数 → 渠道 */
/** V0.2.2 裁员确认：裁几个（1 / 超编 / 全部）、赔多少（N+1）、裁完会不会缺编 */
function openFire(id, r, done) {
  const s = game.state; const rn = ST.PAY.roles[r].name; const p = openPanel(`${IND_BY_ID[id].name} · 裁${rn}`);
  const all = ST.onDutyRole(s, id, r); const ov = ST.overStaff(s, id, r); let k = ov || 1;
  const render = () => {
    const q = ST.fireQuote(s, id, r, k, now());
    const quick = [[1, '1 个'], ...(ov > 1 ? [[ov, `超编的 ${ov} 个`]] : ov === 1 ? [] : []), [all, `全部 ${all} 个`]].filter((v, i, a) => a.findIndex((y) => y[0] === v[0]) === i);
    p.body.innerHTML = `<div class="tabs pk-row">${quick.map(([v, n]) => `<button class="tab ${v === k ? 'on' : ''}" data-v="${v}">${n}</button>`).join('')}</div>
      <div class="rate">裁 ${q.n} 个${rn}${q.ag ? `（先退派遣 ${q.ag} 个，不用赔）` : ''}<br>要赔 <b>${fmtMoney(q.comp)}</b>${q.own ? `<small>（${q.own} 人 × 月薪 ${fmtMoney(ST.wage(r))} × ${q.years + 1}，N+1：干满 ${q.years} 年）</small>` : ''}</div>
      <div class="tr-gain">裁完在岗 ${q.after} / 编制 ${q.est}　${q.short ? `<span class="neg">缺编 ${q.short} 个，收入会打折${ST.onDuty(s, id) - q.n === 0 ? '，这条线会停业' : ''}</span>` : '不缺编'}</div>
      <button class="btn big go-fire" style="border:1px solid var(--neg,#e05a5a);color:var(--neg,#e05a5a)">裁 ${q.n} 个，赔 ${fmtMoney(q.comp)}</button>`;
    p.body.querySelectorAll('.tab').forEach((b) => (b.onclick = () => { k = +b.dataset.v; render(); }));
    p.body.querySelector('.go-fire').onclick = () => { const res = ST.fire(s, id, r, k, now()); if (!res.ok) { toast(res.why); return; } toast(res.comp ? `裁了 ${res.n} 个，赔了 ${fmtMoney(res.comp)}` : `退回了 ${res.n} 个派遣员工`, 2400); game.changed(); game.save(); p.close(); done && done(); };
  };
  render();
}
export function openHire(id, done, pre) {
  const s = game.state; const short = ST.shortage(s, id); const roles = ST.hireRoles(s, id);
  const p = openPanel(`${IND_BY_ID[id].name} · 招聘`);
  if (!roles.length) { p.body.innerHTML = `<div class="tr-gain" style="margin:12px 0">${ST.ownerRun(s, id) ? ST.OWNER_RUN_TEXT : '这条线现在没有编制，不缺人。开分店、升级或者有了项目以后再来招人。'}</div><button class="btn gold big ok">知道了</button>`; p.body.querySelector('.ok').onclick = () => p.close(); return; } // 编制为空（开局第一家小店老板自己看）
  let role = (pre && roles.includes(pre) && pre) || roles.find((r) => short[r]) || roles[0];
  let n = short[role] || 1; let ch = 'door';
  const render = () => {
    const why = ST.whyNotHire(s, id, role, n, ch);
    p.body.innerHTML = `<div class="sd-rec-title">岗位</div><div class="tabs">${roles.map((r) => `<button class="tab ${r === role ? 'on' : ''}" data-r="${r}">${ST.PAY.roles[r].name}${short[r] ? `（缺 ${short[r]}）` : ''}</button>`).join('')}</div>
      <div class="sd-rec-title">人数</div><div class="stepper"><button class="btn m">−</button><b>${n}</b><button class="btn p">＋</button></div>
      <div class="sd-rec-title">渠道</div>${Object.entries(ST.PAY.channels).map(([k, c]) => `<button class="tr-course ch ${k === ch ? 'on' : ''}" data-c="${k}"><div><b>${c.name}</b><div class="tr-gain">${k === 'agency' ? `立刻到岗，每月多付 ${Math.round(c.markup * 100)}%` : '立刻到岗'}${c.roles ? '（只招店长、主管、总部）' : ''}</div></div><span>${k === 'agency' ? '' : fmtMoney(ST.hireCost(k, role, n))}</span></button>`).join('')}
      <div class="rate">${why ? `<span class="sc-cond">${why}</span>` : `招 ${n} 个${ST.PAY.roles[role].name}，月薪 ${fmtMoney(ST.wage(role) * n)} + 社保 30%`}</div>
      <button class="btn gold big go">招聘</button>`;
    p.body.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { role = b.dataset.r; n = short[role] || 1; render(); }));
    p.body.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { ch = b.dataset.c; render(); }));
    p.body.querySelector('.m').onclick = () => { n = Math.max(1, n - 1); render(); };
    p.body.querySelector('.p').onclick = () => { n += 1; render(); };
    const go = p.body.querySelector('.go'); go.disabled = !!why;
    go.onclick = () => { const r = ST.hire(s, id, role, n, ch, now()); if (!r.ok) { toast(r.why); return; } import('../core/daily.js?v=52950e85').then((D) => D.bump(s, now(), 'hire')); toast(ch === 'agency' ? '派遣员工已到岗' : `${Math.ceil((r.at - now()) / 60000)} 分钟后到岗`); game.changed(); game.save(); p.close(); done && done(); };
  };
  render();
}

/** V0.2.2「招聘中」：每批一行，倒计时 + 加急（多付半个月工资立刻到岗） */
function drawHiring(body, s, ctx) {
  const hs = (s.hires || []).slice().sort((a, b) => a.at - b.at);
  const box = h('div', 'fn-card hiring'); box.id = 'hiring';
  box.innerHTML = `<div class="sd-rec-title">招聘中 ${hs.length ? `<small>${hs.reduce((a, x) => a + x.n, 0)} 人</small>` : ''}</div>` + (hs.length ? hs.map((x, i) => `<div class="fn-row"><span>${IND_BY_ID[x.ind].name} · ${ST.PAY.roles[x.role].name} × ${x.n}<br><small>${(ST.PAY.channels[x.channel] || {}).name || ''} · 还有 <b class="cd" data-at="${x.at}">${fmtDuration(Math.max(0, (x.at - now()) / 1000))}</b></small></span><button class="btn tiny gold rush" data-i="${i}" ${s.company < ST.rushCost(x) ? 'disabled' : ''}>加急<br><small>${fmtMoney(ST.rushCost(x))}</small></button></div>`).join('') : '<div class="fn-row"><span>没有在招的</span></div>');
  box.querySelectorAll('.rush').forEach((b) => (b.onclick = () => { const r = ST.rush(s, hs[+b.dataset.i], now()); toast(r.ok ? `加急了，多付 ${fmtMoney(r.cost)}，人到岗了` : r.why, 2400); if (r.ok) { game.changed(); game.save(); } ctx.rerender && ctx.rerender(); }));
  body.appendChild(box);
  if (hs.length) { const iv = setInterval(() => { if (!box.isConnected) { clearInterval(iv); return; } box.querySelectorAll('.cd').forEach((e) => { e.textContent = fmtDuration(Math.max(0, (+e.dataset.at - now()) / 1000)); }); }, 1000); ctx.onCleanup && ctx.onCleanup(() => clearInterval(iv)); }
}
export function renderHR(body, ctx) {
  const wrap = h('div'); body.appendChild(wrap);
  ctx.onCleanup(liveRender(wrap, () => { wrap.innerHTML = ''; drawHR(wrap, ctx); }, (fn) => game.onChange(fn), body));
}
function drawHR(body, ctx) {
  const s = game.state; const L = ST.monthlyLabor(s);
  { const on = CF.autoOn(s); const H = CF.hr(s); const b = h('div', 'tr-course', `<div><b>自动补员</b><div class="tr-gain">${on ? '开着：员工走了、编制变大，人事马上用贴招聘补满（免费、立刻到岗）' : '关着：缺人要自己点「招聘」'}${on && H.blocked ? `<br><span class="neg">还缺 ${H.blocked.n} 人没补：钱只够留两个月工资</span>` : ''}</div></div><button class="btn ${on ? 'gold' : ''} hr-auto">${on ? '开' : '关'}</button>`);
    b.querySelector('.hr-auto').onclick = () => { CF.setAuto(s, !on); if (!on) CF.autoFill(s, now()); game.changed(); game.save(); ctx.rerender && ctx.rerender(); }; body.appendChild(b); } /* V0.2.4 设计36 第 3 条 */
  const m = monthSoFar(s, now());
  body.appendChild(h('div', 'sum-card', `<div><small>员工总数</small><b>${ST.totalStaff(s)} 人</b></div><div><small>月人工成本</small><b>${fmtMoney(L.total)}</b></div>
    <div><small>占营收（本月）</small><b>${m.rev ? Math.round(m.labor / m.rev * 100) + '%' : '—'}</b></div><div><small>总部</small><b>${ST.hqStaff(s)} 人</b></div>`));
  body.appendChild(h('div', 'tr-gain', `工资 ${fmtMoney(L.wages)} + 社保公积金 30% ${fmtMoney(L.social)}${L.agency ? ` + 派遣 ${fmtMoney(L.agency)}` : ''}；代扣个税 ${fmtMoney(L.iit)}/月（从员工工资里扣，不算公司成本）。门店满 ${ST.PAY.hqFromStaff} 人起有总部员工（6%）。月流失：零售 5%、餐饮 7%`));
  if ((s.hires || []).length) drawHiring(body, s, ctx); /* V0.2.3：招人立刻到岗，只有老存档里在招的才显示 */
  for (const id of Object.keys(s.inds)) {
    const est = ST.establishment(s, id); const x = s.inds[id];
    const roleIds = [...new Set([...Object.keys(est), ...Object.keys(x.staff || {}).filter((r) => x.staff[r] > 0), ...Object.keys(x.agency || {}).filter((r) => x.agency[r] > 0)])].filter((r) => ST.PAY.roles[r]);
    const rows = roleIds.map((r) => { const n = est[r] || 0; const on = ST.onDutyRole(s, id, r); const ov = ST.overStaff(s, id, r); return `<div class="role-row"><span>${ST.PAY.roles[r].name}　<b class="${on < n ? 'neg' : ''}">${on}</b>/${n}${(x.agency || {})[r] ? `<small> 派遣 ${x.agency[r]}</small>` : ''}</span><button class="btn rr-hire" data-r="${r}" ${n ? '' : 'disabled'}>招聘</button><button class="btn rr-fire" data-r="${r}" ${on ? '' : 'disabled'}>${ov ? `裁员<small>超编 ${ov}</small>` : '裁员'}</button></div>`; }).join(''); /* V0.2.2 每个岗位一行：招聘 / 裁员并排 */
    const card = h('div', 'ind-card col', `<div class="ind-name">${IND_BY_ID[id].name}<small>在岗 ${ST.onDuty(s, id)} / 编制 ${ST.estTotal(s, id)}</small></div><div class="staff-rows">${rows || `<div class="tr-gain">${ST.ownerRun(s, id) ? '老板自己看着' : '没有编制'}</div>`}</div><button class="btn ${ST.hireRoles(s, id).length ? 'gold' : ''} hire">${ST.hireRoles(s, id).length ? '招聘' : '不缺人'}</button>`);
    card.querySelector('.hire').onclick = () => openHire(id, ctx.rerender);
    card.querySelectorAll('.rr-hire').forEach((b) => (b.onclick = () => openHire(id, ctx.rerender, b.dataset.r)));
    card.querySelectorAll('.rr-fire').forEach((b) => (b.onclick = () => openFire(id, b.dataset.r, ctx.rerender)));
    body.appendChild(card);
  }
  const bm = s.payroll.bonusMonths ?? 1;
  const b = h('div', 'tr-course', `<div><b>年终奖</b><div class="tr-gain">游戏年底按全年利润发，现在 ${bm} 个月工资（0～3）</div></div><div class="stepper"><button class="btn m">−</button><b>${bm}</b><button class="btn p">＋</button></div>`);
  b.querySelector('.m').onclick = () => { s.payroll.bonusMonths = Math.max(0, bm - 1); game.save(); ctx.rerender(); };
  b.querySelector('.p').onclick = () => { s.payroll.bonusMonths = Math.min(3, bm + 1); game.save(); ctx.rerender(); };
  body.appendChild(b);
}

/** 注资到公司（设计28 第零节）；设计103：先选单位（万～亿）再填数字（preset 不再预填，留着参数兼容老调用） */
export function openInject(ctx, preset) { void preset;
  const s = game.state;
  const p = openPanel('注资到公司');
  const free = CT.freeCash(s);
  p.body.innerHTML = `<div class="tr-gain">照现实：老板往自己公司增资，不交税。钱从个人现金转进公司账户，记进公司的「实收资本」，出一张《增资确认书》进档案柜。</div>
      <div class="rate">个人现金能动的 <b>${fmtMoney(free)}</b>${(s.freezes || []).length ? '<br><small>冻结中的钱不能动</small>' : ''}<br><small>公司账户 ${fmtMoney(s.company)} · 实收资本 ${fmtMoney(CT.paidIn(s))}</small></div>
      <div class="sd-rec-title">金额</div><div class="ua-inj"></div>
      <div class="tr-gain neg">注资以后钱就是公司的了：要拿回个人只能走分红，代扣 20% 个税。</div>
      <button class="btn gold big go" disabled>注资</button>`;
  const go = p.body.querySelector('.go');
  const ua = unitAmount({ max: () => CT.freeCash(s), overText: (m) => `个人能动的只有 ${fmtMoney(m)}`, onChange: (x) => { go.disabled = !x.ok; go.textContent = x.ok ? `注资 ${fmtMoney(x.v)}` : '注资'; } });
  p.body.querySelector('.ua-inj').appendChild(ua.el);
  go.onclick = () => {
    const x = ua.state(); if (!x.ok) return;
    const r = AC.injectCapital(s, x.v, now()); if (!r.ok) { toast(r.why); return; }
    toast(`已注资 ${fmtMoney(x.v)}，公司账户 ${fmtMoney(s.company)}（${r.no}）`); game.changed(); game.save(); p.close(); ctx && ctx.rerender && ctx.rerender();
  };
}

export function openDividend(ctx) {
  const s = game.state; let pct = 30;
  setTimeout(() => import('./guide.js?v=52950e85').then((g) => g.hint('wallets')), 400);
  const p = openPanel('分红到个人');
  const render = () => {
    const av = CF.divMax(s); /* V0.2.9 留够工资 */
    const amt = Math.floor(av * pct / 100);
    p.body.innerHTML = `<div class="tr-gain">公司的钱和你自己的钱是分开的：车、房、衣服、礼物只能用个人现金。分红时公司代扣 20% 个税。</div>
      <div class="rate">最多能分 <b>${fmtMoney(av)}</b>（要留工资）<br><small>余额 ${fmtMoney(s.company)} − 应付工资房租税 ${fmtMoney(AC.payables(s).total)}</small></div>
      ${PO.isSec(PO.holder(s, 'cfo')) ? `<div class="tr-gain">💬 ${SEC_BY_ID[PO.holder(s, 'cfo')].name}（财务总监）：留够 3 个月工资和房租，这个月能安全分 <b>${fmtMoney(dividendAdvice(s))}</b>。</div>` : ''}
      <div class="tabs" style="margin-top:10px">${[10, 30, 50, 80].map((v) => `<button class="tab ${v === pct ? 'on' : ''}" data-v="${v}">${v}%</button>`).join('')}</div>
      <div class="rate">按可用余额的 ${pct}% 拿 <b>${fmtMoney(amt)}</b><br><small>代扣个税 ${fmtMoney(amt * 0.2)}，到手 ${fmtMoney(amt * 0.8)}</small></div>
      <div class="tr-gain">月底整月工资大约 ${fmtMoney(ST.monthlyLabor(s).total)}，后半个月还会继续计提，别把可用余额分空了</div>
      <button class="btn gold big go">分红</button>`;
    p.body.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { pct = +b.dataset.v; render(); }));
    const go = p.body.querySelector('.go'); go.disabled = amt < 1;
    go.onclick = () => { const r = AC.payDividend(s, amt, now()); if (!r.ok) { toast(r.why); return; } toast(`到手 ${fmtMoney(r.net)}，个税 ${fmtMoney(r.tax)}`); game.changed(); game.save(); p.close(); ctx && ctx.rerender(); };
  };
  render();
}

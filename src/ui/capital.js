// 财富 → 资本（3-02，设计23 第一、二、十节）：公司估值、股东名册、融资（主动约 / 自己找 → 谈判）、对赌
import { openNegotiate } from './negotiate.js?v=3b8c3bb8'; // V2-07 谈估值（开发2 的谈判）
import * as E from '../core/economy.js?v=3b8c3bb8';
import * as CP from '../core/capital.js?v=3b8c3bb8';
import { SEC_BY_ID } from '../config/secretaries.js?v=3b8c3bb8';
import { fmtMoney } from '../core/format.js?v=3b8c3bb8';
import { asset } from '../platform/assets.js?v=3b8c3bb8';
import { now } from '../core/clock.js?v=3b8c3bb8';
import { game } from '../game.js?v=3b8c3bb8';
import { MONTH_MS } from '../core/gametime.js?v=3b8c3bb8';
import { h, openPanel, toast, liveRender } from './dom.js?v=3b8c3bb8';
import { hintLater } from './guide2.js?v=3b8c3bb8';
import { bump } from '../core/daily.js?v=3b8c3bb8';
import * as DL from '../core/daily.js?v=3b8c3bb8';

const pct = (x) => `${(x * 100).toFixed(1)}%`;
/** 别的项挂进资本页的小节（上市 3-04 等，开发2）：fn(el) */
export const CAPITAL_SECTIONS = [];
export function renderCapital(body, ctx) {
  const wrap = h('div'); body.appendChild(wrap);
  ctx.onCleanup(liveRender(wrap, () => { wrap.innerHTML = ''; draw(wrap); for (const fn of CAPITAL_SECTIONS) fn(wrap); }, (fn) => game.onChange(fn), body));
}
function draw(el) {
  const s = game.state; const C = CP.cap(s); const v = E.companyEquity(s); const st = E.stakeOf(s);
  el.appendChild(h('div', 'sum-card', `<div><small>公司估值</small><b>${fmtMoney(v)}</b></div><div><small>你的持股</small><b>${pct(st)}</b></div>
    <div><small>经营估值（${((b) => b.mode === 'floor' ? '按产业投入 × 70%' : b.mode === 'ps' ? '亏损，按营收 × 市销率' : `过去 ${b.months < 12 ? `${b.months} 个游戏月（按平均折成一年）` : '12 个游戏月'}净赚 ${fmtMoney(b.net)} × 市盈率 ${b.pe.toFixed(1)} 倍${b.k < 1 ? ` × 规模系数 ${b.k}` : ''}`)(E.valueBasis(s))}）</small><b>${fmtMoney(E.earningsValue(s))}</b></div><div><small>身价里公司那块</small><b class="pos">${fmtMoney(v * st)}</b></div>`));
  el.appendChild(h('div', 'tr-gain', '公司估值 = 过去 12 个游戏月实际赚到的税后净利 × 市盈率（按各条线利润加权：门店 12、物流 15、地产 6、传媒 20、科技 30、航天 30；亏损按营收 × 市销率）+ 公司账户、项目、车队、地标 − 公司负债。一时的加成不会让身价忽高忽低。身价里公司那块 = 公司估值 × 你的持股。'));
  // 股东名册
  el.appendChild(h('div', 'sd-rec-title', '股东名册')); if (!DL.progress(s, now(), 'capview')) bump(s, now(), 'capview');   // 每日任务（第 3-09 项）
  const sh = h('div', 'fn-card'); for (const x of CP.shareholders(s)) sh.appendChild(h('div', 'fn-row', `<span>${x.me ? '你（创始人）' : `${x.name}<small>（${x.roundName || '激励池'}）</small>`}</span><b>${pct(x.pct)}</b>`)); el.appendChild(sh);
  // 激励池（3-03）
  el.appendChild(h('div', 'sd-rec-title', '秘书股权激励')); hintLater('incentive');
  const P0 = CP.pool(s); const PL = CP.CAP.pool;
  if (!P0) {
    const c = h('div', 'tr-course', `<div style="flex:1"><b>设激励池</b><div class="tr-gain">从你的股份里划（最多 10%），给秘书期权：每次 1%，行权价 = 当时估值 × 20%，${(PL.vestRealMonths / 10).toFixed(1)} 个游戏月按月归属。拿了期权的秘书好感 +${PL.favor}、职位效率 × ${PL.eff}</div></div><div class="ind-btns">${PL.sizes.map((x) => `<button class="btn" data-pool="${x}">${x * 100}%</button>`).join('')}</div>`);
    c.querySelectorAll('[data-pool]').forEach((b) => (b.onclick = () => { const r = CP.makePool(s, +b.dataset.pool, now()); toast(r.ok ? `激励池 ${b.dataset.pool * 100}% 设好了` : r.why); game.changed(); game.save(); }));
    el.appendChild(c);
  } else {
    el.appendChild(h('div', 'tr-gain', `激励池 ${pct(P0.pct)}（还能给 ${pct(P0.free)}）`));
    for (const id of Object.keys(s.secs)) {
      const g = CP.grantOf(s, id); const w = CP.secWorth(s, id, now()); const gw = CP.whyNotGrant(s, id, now());
      const vf = g ? CP.vestedFrac(g, now()) : 0; const canEx = g && g.pct * vf - (g.done || 0) > 1e-9;
      const c = h('div', 'tr-course', `<div style="flex:1"><b>${SEC_BY_ID[id].name}</b><div class="tr-gain">${g ? `期权 ${pct(g.pct)}，已归属 ${Math.round(vf * 100)}%` : '还没有期权'}${w.total ? ` · 她的身家 ${fmtMoney(w.total)}` : ''}</div></div><div class="ind-btns"><button class="btn gr" ${gw ? 'disabled' : ''}>给 1%</button><button class="btn gold ex" ${canEx ? '' : 'disabled'}>行权</button></div>`);
      c.querySelector('.gr').onclick = () => { const r = CP.grant(s, id, now()); toast(r.ok ? `${SEC_BY_ID[id].name}：「${r.line}」` : r.why, 3200); game.changed(); game.save(); };
      c.querySelector('.ex').onclick = () => { const r = CP.exercise(s, id, now()); toast(r.ok ? `行权 ${pct(r.pct)}：她付 ${fmtMoney(r.strike)}，个税 ${fmtMoney(r.tax)}（财务总监代扣）` : r.why, 3200); game.changed(); game.save(); };
      el.appendChild(c);
    }
  }
}

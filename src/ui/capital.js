// 财富 → 资本（3-02，设计23 第一、二、十节）：公司估值、股东名册、融资（主动约 / 自己找 → 谈判）、对赌
import { openNegotiate } from './negotiate.js?v=9b53c882'; // V2-07 谈估值（开发2 的谈判）
import * as E from '../core/economy.js?v=9b53c882';
import * as CP from '../core/capital.js?v=9b53c882';
import { SEC_BY_ID } from '../config/secretaries.js?v=9b53c882';
import { fmtMoney } from '../core/format.js?v=9b53c882';
import { asset } from '../platform/assets.js?v=9b53c882';
import { now } from '../core/clock.js?v=9b53c882';
import { game } from '../game.js?v=9b53c882';
import { MONTH_MS } from '../core/gametime.js?v=9b53c882';
import { h, openPanel, toast, liveRender } from './dom.js?v=9b53c882';
import { hintLater } from './guide2.js?v=9b53c882';
import { bump } from '../core/daily.js?v=9b53c882';
import * as DL from '../core/daily.js?v=9b53c882';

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
  const sh = h('div', 'fn-card'); for (const x of CP.shareholders(s)) sh.appendChild(h('div', 'fn-row', `<span>${x.me ? '你（创始人）' : `${x.name}<small>（${x.roundName || '股东'}）</small>`}</span><b>${pct(x.pct)}</b>`)); el.appendChild(sh);
}

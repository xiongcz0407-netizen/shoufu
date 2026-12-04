// 科技（设计20 第二节 3）：产品项目（立项 → 研发 → 上线 → S 曲线 → 止损）、研发费用加计扣除 100%、软件即征即退、联动管理效率 +3%
// 不 import economy
import { whyCushion } from './cashflow.js?v=46ac9333'; // V0.2.3 留够两个月工资
import T from '../config/tech.json?v=46ac9333' with { type: 'json' };
import { headCap, gm } from './calib.js?v=46ac9333';
import { pay, receive, canPay } from './ledger.js?v=46ac9333';
import { holder, isSec, attrs } from './posts.js?v=46ac9333';
import { bossAttrs, bossEff } from './boss.js?v=46ac9333';
import { lookOf, establishment, wage, PAY, onDuty } from './staff.js?v=46ac9333';
import { MONTH_MS, monthIndex } from './gametime.js?v=46ac9333';
import { addLoadFix } from './loadfix.js?v=46ac9333';   // 设计109：老存档补收购团队
import { RIVALS } from '../config/rivals.js?v=46ac9333';
import { addMsg } from './inbox.js?v=46ac9333';
import * as LD from './ladder.js?v=46ac9333'; // 设计119
export { T as TECH_CFG };

const MIN = 60e3; const MONTH_SEC = MONTH_MS / 1000;
const r2 = (x) => Math.round(x * 100) / 100;
export const tech = (s) => (s.tech = s.tech || { products: [], seq: 0, month: null, swRev: 0 });
export const maxProducts = (s) => (s.inds.tech ? T.maxProducts[lookOf(s, 'tech')] : 0);
export const liveProducts = (s) => tech(s).products.filter((p) => p.stage !== 'closed');
export const devCost = (s, dir) => T.directions[dir].devCost * T.devCostByLook[s.inds.tech ? lookOf(s, 'tech') : 0];
const pm = (s) => holder(s, 'manager_tech');
const cfo = (s) => holder(s, 'cfo');

export function whyNotStart(s, dir) {
  if (!s.inds.tech) return '还没有科技公司';
  if (!T.directions[dir]) return '没有这个方向';
  if (liveProducts(s).length >= maxProducts(s)) return `现在最多同时做 ${maxProducts(s)} 个产品（升级公司能多做）`;
  if (!canPay(s, 'company', devCost(s, dir))) return '公司账户不够';
  { const w = whyCushion(s, devCost(s, dir)); if (w) return w; } /* V0.2.3 */
  return null;
}
/** 产品成败：产品经理（科技经理）的智慧 + 老板眼光 + 运气（对数正态，社交 / AI 更两极） */
export function rollQuality(s, dir, rnd = Math.random) {
  const m = pm(s); const wit = isSec(m) ? attrs(s, m).wit : m ? 40 : 15; const vis = bossEff(s).vision || 0; /* 设计138：换回原始值 */
  const Q = T.quality; const sp = Q.spread[dir] || 1;
  const z = Math.sqrt(-2 * Math.log(1 - rnd() * 0.999999)) * Math.cos(2 * Math.PI * rnd());
  return Math.max(0.02, Q.base * (1 + wit / 100 * Q.witK) * (1 + Math.min(100, vis) / 100 * Q.visionK) * Math.exp(Q.sigma * sp * z - (Q.sigma * sp) ** 2 / 2));
}
/** 立项：研发费用（外包、服务器、采购）一次付；研发期 30 分钟只花钱 */
export function startProduct(s, dir, t, rnd = Math.random) {
  const why = whyNotStart(s, dir); if (why) return { ok: false, why };
  const D = T.directions[dir]; const X = tech(s); const cost = devCost(s, dir);
  pay(s, { wallet: 'company', cat: 'rnd', amount: cost, by: isSec(pm(s)) ? pm(s) : '', note: `科技 立项「${D.name}」研发费用` }, t);
  s.period = s.period || {}; s.period.other = (s.period.other || 0) + cost; s.period.rnd = (s.period.rnd || 0) + cost; // 费用化，所得税前扣；加计扣除另算
  X.seq += 1;
  const p = { id: X.seq, dir, scale: T.marketByLook[lookOf(s, 'tech')], name: `${D.name} ${['星图', '云帆', '极光', '回声', '方舟', '灵犀', '织梦', '光年'][X.seq % 8]}`, stage: 'dev', start: t, at: t + gm(D.devMonths) * MONTH_MS, cost, q: rollQuality(s, dir, rnd), users: 0, revTotal: 0 };
  X.products.push(p);
  return { ok: true, product: p };
}
/** 用户：上线后按 S 曲线（logistic）涨到上限 = 市场 × 质量 */
export function usersAt(p, t) {
  if (p.stage === 'closed' && t >= (p.closedAt || 0)) return 0;
  const launch = p.launch || p.at; if (t < launch) return 0; // 研发期没有用户（离线一段段算时按时间判断，不看 stage）
  const cap = userCap(p); const ramp = gm(T.directions[p.dir].rampMonths) * MONTH_MS; const mid = launch + ramp / 2; const k = 10 / ramp;
  return Math.round(cap / (1 + Math.exp(-k * (t - mid))));
}
export const userCap = (p) => Math.round(T.directions[p.dir].market * (p.scale || 1) * p.q); // 公司越大、立项越贵，市场也越大
/** 设计119：一个产品做到多满（0～1）= 用户爬坡（S 曲线）× 质量（到 qFull 算满） */
export const fillOf = (p, t) => { const cap = userCap(p); return cap > 0 ? usersAt(p, t) / cap * Math.min(1, p.q / LD.LADDER_CFG.tech.qFull) : 0; };
const lvOf = (s) => (s.inds.tech && s.inds.tech.level) || 1;
/** 一个产品每秒带来的基础净利（设计119：做满一个 = 这一级一份的基础净利） */
export const productRev = (s, p, t) => fillOf(p, t) * LD.unitNet('tech', lvOf(s)) / MONTH_SEC;
const rawFill = (s, t) => { let r = 0; for (const p of s.tech.products) if (p.stage !== 'closed' || t < (p.closedAt || 0)) r += fillOf(p, t); return r; };
/** 设计119：科技基础月净利 = 这一级一份的基础净利 × 做满的产品份数；full = 现在样子的产品上限全做满。离线时按 S 曲线把离开那段切成小段平均（s._win） */
export function techBase(s, t = s._now || Date.now()) {
  if (!s.tech || !s.inds.tech) return { net: 0, full: 0 }; const u = LD.unitNet('tech', lvOf(s));
  let f; if (s._win) { const [a, b] = s._win; const n = 60; f = 0; for (let i = 0; i < n; i++) f += rawFill(s, a + (b - a) * (i + 0.5) / n); f /= n; } else f = rawFill(s, t);
  return { net: u * f, full: u * maxProducts(s) };
}
/** 旧接口（界面兜底）：设计119 起没有人效上限，人手只看缺一半停业 */
export const capFactor = () => 1;
export const usersNow = (s, p, t) => usersAt(p, t);
/** 止损：关掉，不再进钱；研发费是沉没成本 */
export function closeProduct(s, id, t) { const p = tech(s).products.find((x) => x.id === id); if (!p || p.stage === 'closed') return false; p.stage = 'closed'; p.closedAt = t; return true; }
/** 有科技：所有产业管理效率 +3%（数字化） */
export const techLink = (s) => (s.inds && s.inds.tech ? T.linkMgmt : 0);

/** 每秒 / 离线：研发到点上线；每个游戏月：研发费用加计扣除（有财务总监才做）、软件产品即征即退 */
export function tickTech(s, t) {
  if (!s.inds.tech) return [];
  const X = tech(s); const ev = []; s._now = t;
  for (const p of X.products) if (p.stage === 'dev' && t >= p.at) { p.stage = 'live'; p.launch = p.at; ev.push(`「${p.name}」上线了`); }
  // 软件产品收入累计（即征即退按月）
  const dt = X.lastT != null ? Math.max(0, Math.min(t - X.lastT, 8 * 3600e3)) / 1000 : 0; X.lastT = t;
  const cf = capFactor(s, t); for (const p of X.products) if (p.stage === 'live') { const r = productRev(s, p, t) * cf * dt; p.revTotal += r; if (T.directions[p.dir].software) X.swRev += r; }
  const m = monthIndex(s, t); if (X.month == null) X.month = m;
  while (X.month < m) {
    X.month += 1; const at = s.createdAt + X.month * MONTH_MS;
    const labor = Object.entries(establishment(s, 'tech')).reduce((a, [r, n]) => a + n * wage(r) * (1 + Object.values(PAY.social).reduce((x, y) => x + y, 0)), 0);
    const rnd = (s.period && s.period.rnd || 0) + labor * T.rndShare; // 研发费用：立项费 + 研发人员工资（按比例）
    if (cfo(s)) {
      const extra = r2(rnd * T.rndExtra); s.period = s.period || {}; s.period.other = (s.period.other || 0) + extra; s.period.rnd = 0;
      pay(s, { wallet: 'company', cat: 'rnd_extra', amount: extra, memo: true, by: isSec(cfo(s)) ? cfo(s) : '', note: '研发费用加计扣除 100%（只减应纳税所得额，不动钱）' }, at);
    } else if (rnd > 0 && !X.toldNoCfo) { X.toldNoCfo = true; addMsg(s, { kind: 'system', type: 'tech', title: '研发费用加计扣除没人申报', body: '没有财务总监，研发费用 100% 加计扣除享受不到（多交所得税）。任命一个财务总监或交给代账公司。' }, at); }
    // 软件产品增值税即征即退：电商工具按软件产品 13%，实际税负超 3% 的退回（这里游戏里统一按 6% 交，退 6% − 3%）
    if (X.swRev > 0 && cfo(s)) { const back = r2(X.swRev * (0.06 - T.softwareBurden)); receive(s, { wallet: 'company', cat: 'tax_refund', amount: back, party: '税务局', by: isSec(cfo(s)) ? cfo(s) : '', note: '软件产品增值税即征即退（实际税负超 3% 部分）' }, at); }
    X.swRev = 0;
  }
  return ev;
}

// ---------- 设计109：收购来的产品自带团队 ----------
/** 这款产品满额每游戏月营收（用户到顶 × 客单 × 等级加成） */
export const fullMonthRev = (s, p) => userCap(p) * T.directions[p.dir].arpu * (1 + T.levelRev * ((s.inds.tech && s.inds.tech.level) || 1));
/** 撑满它要多少人 = 满额月营收 ÷ 人均上限（向上取整） */
export const acqHeads = (s, p) => Math.ceil(fullMonthRev(s, p) / headCap('tech', lookOf(s, 'tech'), T.real));
/** n 个人按现在样子的岗位比例分（最大余数法，合计正好 n） */
export function splitByTpl(s, n) {
  const tpl = PAY.staffing.tech[lookOf(s, 'tech')]; const tot = Object.values(tpl).reduce((a, b) => a + b, 0);
  const rows = Object.entries(tpl).map(([r, k]) => { const x = n * k / tot; return [r, Math.floor(x), x - Math.floor(x)]; });
  let left = n - rows.reduce((a, [, v]) => a + v, 0); rows.sort((a, b) => b[2] - a[2]); for (const row of rows) { if (left <= 0) break; row[1] += 1; left -= 1; }
  return Object.fromEntries(rows.filter(([, v]) => v > 0).map(([r, v]) => [r, v]));
}
/** 把团队并进来：加进 s.inds.tech.acqEst（编制）、人立刻到岗（不走招聘、不收招聘费）；一款产品只并一次（p.acqTeam 记人数）。返回加了几个人 */
export function addAcqTeam(s, p) {
  const x = s.inds.tech; if (!x || !p || p.acqTeam) return 0;
  const n = acqHeads(s, p); const add = splitByTpl(s, n); x.acqEst = x.acqEst || {}; x.staff = x.staff || {};
  for (const [r, v] of Object.entries(add)) { x.acqEst[r] = (x.acqEst[r] || 0) + v; x.staff[r] = (x.staff[r] || 0) + v; }
  p.acqTeam = n; return n;
}
/** 收购来的产品：新的带 p.acqFrom；老存档按名字「（原XX）」认 */
const acqProductOf = (s, r) => (s.tech ? s.tech.products.find((p) => p.stage !== 'closed' && (p.acqFrom === r.id || (!p.acqFrom && p.name && p.name.endsWith(`（原${r.name}）`)))) : null);
/** 读档：已经收购了带产品的对手（云栈、天穹），产品还没并团队的补上（Arvin 11-27 存档：云服务 19.3 万用户只算了 3.7%） */
export function fixAcqTeams(s) {
  if (!s || !s.inds || !s.inds.tech || !s.tech || !s.rivals) return 0; let n = 0;
  for (const r of RIVALS) if (r.effect && r.effect.techProduct && s.rivals[r.id] && s.rivals[r.id].acquired) { const p = acqProductOf(s, r); if (p && !p.acqTeam) { p.acqFrom = p.acqFrom || r.id; n += addAcqTeam(s, p); } }
  return n;
}
addLoadFix((s) => { fixAcqTeams(s); });

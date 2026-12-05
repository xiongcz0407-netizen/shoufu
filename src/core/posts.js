// 秘书职位（设计16）和秘书工资（设计17 第二节、设计136 三档）：数据、任免、效率、加成、工资
// 注意：不 import economy（economy 要用这里的店长加成）
import P from '../config/posts.json?v=0f4123e7' with { type: 'json' };
import { SEC_BY_ID } from '../config/secretaries.js?v=0f4123e7';
import { IND_BY_ID } from '../config/industries.js?v=0f4123e7';
import { MONTH_MS } from './gametime.js?v=0f4123e7';
import { addMsg } from './inbox.js?v=0f4123e7';
import { POST_LINES } from '../config/post-lines.js?v=0f4123e7';
export { P as POSTS_CFG };

export const OUT = 'outsource';
const DAY = 86400e3;
const nowOf = (s) => (s._t != null ? s._t : Date.now());
/** 职位 key → 种类：manager_store → manager */
export const kindOf = (key) => (key.startsWith('manager_') ? 'manager' : key);
export const indOf = (key) => (key.startsWith('manager_') ? key.slice(8) : null);
export const postName = (key) => (kindOf(key) === 'manager' ? `${(IND_BY_ID[indOf(key)] || {}).name || ''}总经理` : P.posts[key].name);
/** 现在有哪些职位（阶段一：每条产业线一个店长、财务总监、资产管家） */
export function postKeys(s) {
  return ['cfo', 'biz', 'steward', 'invest', 'collector', ...(s.f1 && s.f1.team ? ['f1'] : []), ...Object.keys(s.inds).map((id) => 'manager_' + id)]; // 设计139：组建了 F1 车队才有「车队经理」 // 总监类放上面，店长按产业排在下面（验收：商务总监要一眼看到）
}
export const postLocked = (s, key) => (s.title < P.posts[kindOf(key)].unlockTitle ? `升到「${['打工人', '小老板', '老板', '企业家', '商界名流'][P.posts[kindOf(key)].unlockTitle]}」开放` : noStore(s, indOf(key)) ? '还没开店' : null);
/** 设计58：还没开的线（空着起步、0 家）不能派店长。不 import economy，这里自己看 */
export const noStore = (s, id) => !!(id && IND_BY_ID[id] && IND_BY_ID[id].startEmpty && s.inds && s.inds[id] && !(s.inds[id].branches > 0));
/** 设计58：老存档里派到还没开的线上的店长撤回「没职位」，秘书说一句；返回撤回的秘书 id */
export function recallEmpty(s, t = nowOf(s)) {
  const back = [];
  for (const [key, who] of Object.entries(s.positions || {})) {
    const id = indOf(key); if (!id || !noStore(s, id)) continue;
    delete s.positions[key]; if (s.inds[id]) s.inds[id].sec = null;
    if (!isSec(who) || !s.secs || !s.secs[who] || !SEC_BY_ID[who]) continue;
    const nm = SEC_BY_ID[who].name; back.push(who);
    addMsg(s, { kind: 'system', type: 'post_recall', from: who, title: `${nm}回来陪着你了`, body: `${nm}：「老板，${IND_BY_ID[id].name}还没开店，我先回来陪着你，开了店再派我去～」` }, t);
  }
  return back;
}
export const holder = (s, key) => (s.positions || {})[key] || null;
export const isSec = (who) => !!who && who !== OUT;
/** 她担任的职位 key，没有返回 null */
export function postOfSec(s, id) { for (const [k, v] of Object.entries(s.positions || {})) if (v === id) return k; return null; }
const meta = (s, key) => { s.postMeta = s.postMeta || {}; return (s.postMeta[key] = s.postMeta[key] || { since: 0, auth: P.posts[kindOf(key)].auth, host: { on: false, budget: P.manager.defaultBudget, spent: 0, paybackH: P.manager.defaultPaybackH } }); };
export const postMeta = meta;

export const attrs = (s, id) => (s.secs[id] && s.secs[id].attrs) || (() => { const c = SEC_BY_ID[id]; return { charm: c.attrs[0], wit: c.attrs[1], social: c.attrs[2], manage: c.attrs[3] }; })();
/** 某职位看哪几项属性（设计100：科技店长看智慧 + 管理、娱乐传媒店长看魅力 + 交际，其他线店长只看管理） */
export function postAttrs(key) {
  if (!key) return ['charm', 'wit', 'social', 'manage'];
  const ind = indOf(key); const by = (P.manager && P.manager.attrsByInd) || {};
  if (ind && by[ind]) return by[ind];
  return P.posts[kindOf(key)] ? P.posts[kindOf(key)].attrs : ['charm', 'wit', 'social', 'manage'];
}
/** 某职位看的主属性（两项的取平均）；key 可以是职位 key（manager_tech）或种类（manager） */
export function mainAttr(s, id, key) {
  const a = attrs(s, id); const ks = postAttrs(key);
  return ks.reduce((x, k) => x + a[k], 0) / ks.length;
}
/** 设计99/100：对口用的职位名：科技、娱乐传媒店长是 manager_tech / manager_media，其他线店长都是 manager */
export const bestKey = (key) => { const ind = indOf(key); return ind ? (((P.manager && P.manager.attrsByInd) || {})[ind] ? key : 'manager') : key; };
/** 设计99：坐在擅长的职位上（对口）打星、本事 ×1.1 */
export const bestFor = (id, key) => (P.best[id] || []).includes(bestKey(key));
/** 她擅长的职位（每人一个，设计99） */
export const bestPostOf = (id) => (P.best[id] || [])[0] || null;
export const bestPostName = (k) => (!k ? '' : k === 'manager' ? '总经理' : k.startsWith('manager_') ? `${(IND_BY_ID[indOf(k)] || {}).name || ''}总经理` : P.posts[k] ? P.posts[k].name : '');

/** 效率：好感信任 ×1.1、知己 ×1.2；冷落 3 天 ×0.7；上课 ×0.5；刚换人 10 分钟 ×0.5；工资档 ×1 / 1.05 / 1.1（设计136） */
export function efficiency(s, id, key, t = nowOf(s)) {
  const r = s.secs[id]; if (!r) return 0;
  let e = 1;
  for (const [f, k] of P.favorEff) if ((r.favor || 0) >= f) e = k;
  const last = (r.rec && r.rec.lastWith) || r.joinedAt || t;
  const only = (r.love || 0) >= 100;   // 设计56：「唯一」的不心不在焉、拒绝加薪也不低落
  if (t - last >= P.neglectDays * DAY && !only) e *= P.neglectEff;
  if ((s.training || []).some((x) => x.sec === id)) e *= P.trainingEff;
  if (key && t - (meta(s, key).since || 0) < P.handoverMin * 60e3) e *= P.handoverEff;
  e *= tierEff(s, id); // 设计136：工资三档（拒绝加薪低落、期权 ×1.1 都去掉了）
  return e;
}
/** 职位上的人的本事（0～1.x）= 主属性 / 100 × 效率 × 对口；外包按配置；空缺 0 */
export function power(s, key, t = nowOf(s)) {
  const who = holder(s, key); const kind = kindOf(key);
  if (!who) return 0;
  if (who === OUT) return kind === 'manager' ? P.outsource.manager.manage / 100 : kind === 'biz' || kind === 'ipo' ? 0.3 : 0; // 商务咨询公司、FA 按 30 算
  return mainAttr(s, who, key) / 100 * efficiency(s, who, key, t) * (bestFor(who, key) ? (P.bestBoost || 1) : 1); // 设计99：对口 ×1.1
}
/** 店长加成：收入 ×(1 + 本事 × 0.8)、进货成本 ×(1 − 本事 × 0.15) */
/** 设计114：店长加成 = 本事 × bonusK（满 +100%，对口 ×1.1 → +110%），加在利润上；不再压进货 */
export const managerBonus = (s, indId) => power(s, 'manager_' + indId) * (P.manager.bonusK ?? 1);
export const managerRevMult = (s, indId) => 1 + managerBonus(s, indId);
export const managerCostMult = () => 1;
/** 资产管家：维护费折扣、卖出回收价、排队时间（第 12 项用） */
export const stewardUpkeepMult = (s) => (isSec(holder(s, 'steward')) ? 1 - power(s, 'steward') * P.steward.upkeepK : 1);
export const stewardSellRate = (s) => (isSec(holder(s, 'steward')) ? P.steward.sellBase + Math.min(1, attrs(s, holder(s, 'steward')).social / 100) * P.steward.sellK : P.steward.sellBase);
export const stewardQueueMult = (s) => (isSec(holder(s, 'steward')) ? 1 - attrs(s, holder(s, 'steward')).social / 100 * P.steward.queueK : 1);
export const hasCfo = (s) => !!holder(s, 'cfo');

/** 任命 / 外包 / 撤职。who = 秘书 id | 'outsource' | null */
export function assign(s, key, who, t = nowOf(s)) {
  if (postLocked(s, key)) return { ok: false, why: postLocked(s, key) };
  s.positions = s.positions || {};
  if (isSec(who)) { if (!s.secs[who]) return { ok: false, why: '没有这个秘书' }; const old = postOfSec(s, who); if (old && old !== key) delete s.positions[old]; }
  if (who) s.positions[key] = who; else delete s.positions[key];
  meta(s, key).since = t;
  if (isSec(who)) { const r = s.secs[who]; r.pay = r.pay || {}; } // 设计136：工资不存死，按市场价 × 档位算
  // 第一轮的派驻字段跟着走（以后删）
  if (indOf(key) && s.inds[indOf(key)]) s.inds[indOf(key)].sec = isSec(who) ? who : null;
  return { ok: true };
}

/** 设计136：秘书市场月薪 = 满分月薪[称号] × (0.6 + 主属性 / 100 × 0.8) ÷ 1.4 × (有职位 1 / 没职位 0.2)，四舍五入到百元；所有职位统一；打工人照旧店员工资 */
export function marketSalary(s, id) {
  if (!s.title && P.starterSalary) return P.starterSalary; // 打工人阶段：店员工资
  const key = postOfSec(s, id);
  return salaryAt(s.title, mainAttr(s, id, key || null), !!key);
}
/** 按称号、主属性、有没有职位算的市场价（界面「假设属性是 X」也用这个） */
export function salaryAt(title, attr, hasPost) {
  const Y = P.pay; const full = Y.full[Math.min(Y.full.length - 1, title || 0)] || 0;
  const k = (P.salaryAttrBase + Math.min(100, attr) / 100 * P.salaryAttrK) / (P.salaryAttrBase + P.salaryAttrK);
  return Math.round(full * k * (hasPost ? 1 : Y.noPost) / 100) * 100;
}
/** 工资档：0 正常 / 1 高薪 / 2 顶薪 */
export const payTier = (s, id) => { const r = s.secs && s.secs[id]; const k = r && r.pay ? r.pay.tier | 0 : 0; return Math.max(0, Math.min(P.pay.tiers.length - 1, k)); };
export const tierName = (k) => P.pay.tierNames[k];
export const tierEff = (s, id) => P.pay.tiers[payTier(s, id)][1];
/** 她现在的月薪 = 市场价 × 档位倍数（不存死，市场价变了跟着变） */
export function salaryOf(s, id) { const r = s.secs[id]; if (!r) return 0; if (!s.title && P.starterSalary) return P.starterSalary * P.pay.tiers[payTier(s, id)][0]; return marketSalary(s, id) * P.pay.tiers[payTier(s, id)][0]; }
/** 加一档 / 降一档的前后：{ ok, from, to, sal0, sal1, eff0, eff1, extra（每个月多付的） } */
export function tierPreview(s, id, d) {
  const k0 = payTier(s, id); const k1 = k0 + d; if (!s.secs[id]) return { ok: false, why: '没有这个秘书' };
  if (k1 < 0) return { ok: false, why: '已经是正常工资了' }; if (k1 >= P.pay.tiers.length) return { ok: false, why: '已经是顶薪了' };
  const m = !s.title && P.starterSalary ? P.starterSalary : marketSalary(s, id);
  const sal0 = m * P.pay.tiers[k0][0]; const sal1 = m * P.pay.tiers[k1][0];
  return { ok: true, from: k0, to: k1, sal0, sal1, eff0: P.pay.tiers[k0][1], eff1: P.pay.tiers[k1][1], extra: Math.max(0, sal1 - sal0) };
}
/** 设计136：调档（加档 / 降档不改好感；加档之前界面先 okToSpend） */
export function setTier(s, id, d) {
  const q = tierPreview(s, id, d); if (!q.ok) return q;
  const r = s.secs[id]; r.pay = r.pay || {}; r.pay.tier = q.to; delete r.salary;
  return q;
}
export const secPayroll = (s) => Object.keys(s.secs).reduce((a, id) => a + salaryOf(s, id), 0);

const lines = (id) => POST_LINES[SEC_BY_ID[id].type] || POST_LINES.元气;
export const say = (id, k, what = '', x = '') => (lines(id)[k] || '').replace('{what}', what).replace('{x}', x).replace('{n}', SEC_BY_ID[id].name);

/** 设计136：谈加薪去掉了；还挂着的加薪请示关掉（读档、月底都跑一次） */
export function closeRaises(s) {
  let n = 0; for (const m of s.inbox || []) if (m.type === 'raise' && m.status === 'open') { m.status = 'done'; m.actions = []; n++; }
  for (const r of Object.values(s.secs || {})) if (r.pay) { delete r.pay.sadUntil; delete r.pay.lastAsk; delete r.pay.lastGive; }
  return n;
}
/** 本月为你赚 / 省（界面用）：s.postStats[key] = { gain, save, rent, ... } 每月清零 */
export const STAT0 = () => ({ gain: 0, save: 0, rent: 0, filed: 0, filedAmt: 0, late: 0, hints: 0 }); // 设计137：filedAmt 申报金额、late 滞纳金、hints 投资经理看盘提示条数
export function stat(s, key) { s.postStats = s.postStats || {}; const x = (s.postStats[key] = s.postStats[key] || STAT0()); for (const [k, v] of Object.entries(STAT0())) if (x[k] == null) x[k] = v; return x; }

import { addLoadFix } from './loadfix.js?v=0f4123e7';
addLoadFix((s) => { closeRaises(s); for (const r of Object.values(s.secs || {})) delete r.salary; }); // 设计136：老存档的死工资删掉，按市场价 × 档位算

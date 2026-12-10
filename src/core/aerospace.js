// 设计120 星穹航天（开发1）：自动发射（会失败，成功率随经验涨）、发射节奏三选一、首次回收后成本 −30%、15 / 40 级前的大研发项目；
// 基础净利按设计119 阶梯（满级 300 亿 / 年），economy 挂 LINE_BASE.aerospace；秘书汇报用人物03 V1台词「航天」（说话的是航天总经理）
// 不 import economy
import A from '../config/aerospace.json?v=5d7b1cc7' with { type: 'json' };
import * as LD from './ladder.js?v=5d7b1cc7';
import { pay } from './ledger.js?v=5d7b1cc7';
import { addMsg } from './inbox.js?v=5d7b1cc7';
import { holder, isSec, attrs } from './posts.js?v=5d7b1cc7';
import { MONTH_MS } from './gametime.js?v=5d7b1cc7';
import { credit } from './credit.js?v=5d7b1cc7';
import { capAdd } from './cap.js?v=5d7b1cc7';
import { v1Line } from './v1lines.js?v=5d7b1cc7';
import { SEC_BY_ID } from '../config/secretaries.js?v=5d7b1cc7';
import { IND_BY_ID } from '../config/industries.js?v=5d7b1cc7';
export { A as AERO_CFG };

const r2 = (x) => Math.round(x * 100) / 100;
export const aero = (s) => { const x = (s.aero = s.aero || { exp: 0, look: 0, n: 0, ok: 0, fail: 0, ground: 0, recovered: false, pace: 'normal', last: null, rnd: {}, log: [] }); x.rnd = x.rnd || {}; x.log = x.log || []; return x; };
const lv = (s) => (s.inds.aerospace ? s.inds.aerospace.level || 1 : 0);
const lookAt = (level) => IND_BY_ID.aerospace.looks.filter((v) => level >= v).length - 1;
export const mgr = (s) => { const m = holder(s, 'manager_aerospace'); return isSec(m) && s.secs && s.secs[m] ? m : null; };
/** 每个游戏月发几次（按等级 1 → 14，乘节奏） */
export const perMonth = (s) => { const L = lv(s); const [a, b] = A.perMonth; return Math.max(0.5, (a + (b - a) * (L - 1) / 59) * A.pace[aero(s).pace].n); };
/** 成功率：起点（首飞 60%、换样子 70%）往 99% 爬；经验 = 这一代火箭发了几次；总经理智慧 + 管理越高爬得越快 */
export function successRate(s) {
  const X = aero(s); const look = lookAt(lv(s)); const m = mgr(s); const k = m ? ((attrs(s, m).wit || 0) + (attrs(s, m).manage || 0)) / 200 : 0;
  const tau = A.tau / (1 + k * A.tauMgrK); const p0 = A.p0[look] ?? 0.7; const e = X.look === look ? X.exp : 0;
  return Math.max(0.05, Math.min(A.pMax, p0 + (A.pMax - p0) * (1 - Math.exp(-e / tau)) + A.pace[X.pace].p));
}
export const grounded = (s, t) => (aero(s).ground || 0) > t;
/** 设计119：航天基础月净利 = 这一级的阶梯 × 节奏 × 回收（首次回收前 × 0.8）；停飞期间 0 */
export function aeroBase(s, t = s._now || Date.now()) {
  if (!s.inds.aerospace) return { net: 0, full: 0 }; const X = aero(s); const full = LD.unitNet('aerospace', lv(s));
  if (grounded(s, t)) return { net: 0, full };
  return { net: full * A.pace[X.pace].rev * (X.recovered ? 1 : A.preRecovery), full };
}
export const setPace = (s, k) => { if (A.pace[k]) aero(s).pace = k; };

// ---------- 秘书汇报（人物03 V1台词「航天」，说话的是航天总经理；没有她的按 8 种性格草稿） ----------
const DRAFT = {
  发射成功: { 元气: '老板！发射成功啦！', 妹系: '老板！发射成功啦！我盯着遥测一秒都没眨眼~', 知性: '发射成功，入轨正常。', 高冷: '成功。', 绿茶: '发射成功了呢，老板～', 傲娇: '哼，成功了，当然的。', 清冷: '入轨正常。', 天然呆: '欸？成功了！火箭飞上去了！', 妩媚: '成功了呢，老板要怎么奖励人家？' },
  发射失败: { 元气: '老板……这一发没成功，停飞调查两个小时，我们下次一定行！', 妹系: '呜……这一发没成功，要停飞调查。老板别难过嘛，数据我已经在看了！', 知性: '这一发失利了。停飞调查两小时，客户的钱已经退了。', 高冷: '失败了。停飞两小时。', 绿茶: '老板……没成功，您别难过，人家陪着您。停飞两小时哦。', 傲娇: '失、失败了……停飞两小时。不许难过！', 清冷: '失利。停飞调查两小时。', 天然呆: '呜……火箭没飞好，要停两个小时检查。', 妩媚: '失利了呢……停飞两小时，正好陪陪人家。' },
  首次回收: { 元气: '老板！火箭回来了！第一次回收成功！以后发射便宜好多！', 妹系: '火箭自己飞回来啦！老板，以后每发都便宜三成，夸我嘛~', 知性: '第一次回收成功，以后每次发射成本降三成。', 高冷: '回收成功。成本降三成。', 绿茶: '火箭回来了呢，老板好厉害～', 傲娇: '回收成功了。……才不是我在激动。', 清冷: '一级回收成功。', 天然呆: '火箭自己飞回来了！好乖！', 妩媚: '回来了呢……跟老板一样，出去了总会回来。' },
  研发完成: { 元气: '老板！「{项目}」完成啦！', 妹系: '老板！「{项目}」完成啦！糖糖要第一个跟你击掌~', 知性: '「{项目}」完成了，可以升下一个样子。', 高冷: '「{项目}」完成。', 绿茶: '「{项目}」好了呢，都是老板的功劳～', 傲娇: '「{项目}」完成了。哼，本来就该成。', 清冷: '「{项目}」结项。', 天然呆: '「{项目}」做好啦！', 妩媚: '「{项目}」成了呢，老板今晚要庆祝吗？' },
};
export function aeroLine(s, sub, vars = {}, rnd = Math.random) {
  const who = mgr(s); if (!who) return null; const ty = (SEC_BY_ID[who] || {}).type;
  return { who, text: v1Line('航天', sub, who, vars, (DRAFT[sub] || {})[ty] || DRAFT[sub].知性, rnd) };
}
function report(s, sub, title, body, t, vars) {
  const L = aeroLine(s, sub, vars); addMsg(s, { kind: 'system', type: 'aero', from: L ? L.who : '', title, body: `${L ? `${SEC_BY_ID[L.who].name}：「${L.text}」\n` : ''}${body}` }, t); return L;
}

// ---------- 发射 ----------
function launch(s, t, rnd) {
  const X = aero(s); const look = lookAt(lv(s)); if (X.look !== look) { X.look = look; X.exp = 0; } // 换样子 = 换新一代火箭，经验重来
  const p = successRate(s); const ok = rnd() < p; X.n += 1; X.exp += 1;
  const P = A.payload[look]; const what = P[X.n % P.length]; const gross = r2(LD.unitNet('aerospace', lv(s)) / perMonth(s));
  if (ok) {
    X.ok += 1; capAdd(s, 'aero.log', X.log, { t, n: X.n, ok: true, what, gross });
    if (!X.recovered && X.ok >= A.recoverAfter) { X.recovered = true; report(s, '首次回收', '星穹航天：第一次回收火箭成功', '火箭一级落回了回收船上。以后每次发射成本 −30%。', t); }
    else if (A.milestones.includes(X.ok) || X.failStreak) report(s, '发射成功', `星穹航天：第 ${X.n} 次发射成功`, `${what}入轨。${X.failStreak ? '复飞成功。' : ''}现在成功率 ${Math.round(successRate(s) * 100)}%。`, t);
    X.failStreak = 0;
  } else {
    X.fail += 1; X.failStreak = (X.failStreak || 0) + 1; X.ground = t + A.groundMs; const loss = r2(gross * A.failLossMonths);
    pay(s, { wallet: 'company', cat: 'loss', amount: loss, force: true, party: '星穹航天', note: `航天 第 ${X.n} 次发射失利（${what}）：发射成本亏掉、客户的钱退回` }, t);
    s.period = s.period || {}; s.period.other = (s.period.other || 0) + loss;
    capAdd(s, 'aero.log', X.log, { t, n: X.n, ok: false, what, loss });
    report(s, '发射失败', '新闻：星穹航天火箭发射失利', `第 ${X.n} 次发射（${what}）失利，亏 ${Math.round(loss / 1e4)} 万。停飞调查 2 小时（现实时间），失败也攒了经验。`, t);
  }
  return ok;
}
/** 每秒 / 离线：到点就发；停飞期间不发；研发项目到点完成 */
export function tickAero(s, t, rnd = Math.random) {
  if (!s.inds.aerospace) return []; const X = aero(s); const ev = [];
  if (X.last == null) X.last = t;
  for (let g = 0; g < 400; g++) {
    const at = X.last + MONTH_MS / perMonth(s); if (at > t) break;
    if (X.ground > at) { X.last = X.ground; continue; }
    X.last = at; ev.push(launch(s, at, rnd) ? '发射成功' : '发射失利');
  }
  for (const [k, R] of Object.entries(X.rnd)) if (!R.done && t >= R.end) { R.done = true; const nm = A.rnd[k].name; report(s, '研发完成', `星穹航天：「${nm}」完成`, `可以升到 ${IND_BY_ID.aerospace.looks[+k]} 级「${IND_BY_ID.aerospace.lookNames[+k]}」了。`, R.end, { 项目: nm }); ev.push(`「${nm}」完成`); }
  return ev;
}

// ---------- 大研发项目（15 级、40 级前） ----------
/** 升到 level + 1 要不要先做完研发：返回要做的那个样子序号（1 / 2）或 0 */
export const rndNeed = (s, level) => { const k = lookAt(level + 1); return k > lookAt(level) && !(aero(s).rnd[k] && aero(s).rnd[k].done) ? k : 0; };
export const rndCost = (s, k) => Math.ceil(LD.unitNet('aerospace', lv(s)) * A.rnd[k].costMonths);
export function whyNotRnd(s, k) { const X = aero(s); if (!A.rnd[k]) return '没有这个项目'; if (X.rnd[k]) return X.rnd[k].done ? '已经完成了' : '研发中'; if ((s.company || 0) < rndCost(s, k)) return '公司账户不够'; return null; }
export function startRnd(s, k, t) {
  const why = whyNotRnd(s, k); if (why) return { ok: false, why }; const R = A.rnd[k];
  if (!pay(s, { wallet: 'company', cat: 'rnd', amount: rndCost(s, k), by: mgr(s) || '', note: `航天 立项「${R.name}」研发费用` }, t)) return { ok: false, why: '公司账户不够' };
  s.period = s.period || {}; s.period.other = (s.period.other || 0) + rndCost(s, k); s.period.rnd = (s.period.rnd || 0) + rndCost(s, k);
  aero(s).rnd[k] = { start: t, end: t + R.months * MONTH_MS, done: false }; credit(s, 'proj', 1, t); // 设计128：航天研发立项算大项目拍板
  return { ok: true };
}
export const rndProgress = (s, k, t) => { const R = aero(s).rnd[k]; if (!R) return 0; return R.done ? 1 : Math.max(0, Math.min(1, (t - R.start) / (R.end - R.start))); };

// 设计126 赌石（开发2）：投资页「赌石」页签。个人现金；小老板开放；每天 0 点（手机本地）公盘刷 8 块，不进今日日常；赌石券整批换 8 块。
// 每块原石里是 cols × rows 的格子（kind：c 有颜色 / n 没颜色 / x 裂 / m 癣）。真实价值 V = 标价 × 档位倍数，按格子权重分到每一格；
// 估价 = 已露出格子的值 + 没露出的按（已露出均值、先验）加权，全露出时 = V。刮皮露一格、切一刀露一整行（每块最多 2 刀）；随时按估价九成卖给场边商人；
// 全开后工匠自动套型（手镯 / 挂件 / 手串 / 摆件），卖掉或留着当收藏（按估价进个人资产，不折旧）；帝王绿可以送拍卖（30 分钟）。不交税。
// 收藏顾问看石（智慧 + 老板眼光越高越准）、强光手电 / 切割机 / 雕刻工坊三样工具各 3 级。存结果不存过程：s.jade
import CFG from '../config/jade.json?v=5d7b1cc7' with { type: 'json' };
import { pay, receive } from './ledger.js?v=5d7b1cc7';
import { addAssetHook } from './assets.js?v=5d7b1cc7';
import { holder, isSec, attrs as secAttrs, bestFor, POSTS_CFG } from './posts.js?v=5d7b1cc7';
import { bossAttrs, bossEff } from './boss.js?v=5d7b1cc7';
import { localDay } from './afterlines.js?v=5d7b1cc7';
import { capAdd } from './cap.js?v=5d7b1cc7';
import { addMsg } from './inbox.js?v=5d7b1cc7';
import * as CP from './coupon.js?v=5d7b1cc7';
import { SEC_BY_ID } from '../config/secretaries.js?v=5d7b1cc7';
import { TITLES } from '../config/titles.js?v=5d7b1cc7';
import { v1Line, v1Seq } from './v1lines.js?v=5d7b1cc7';   // 人物03：按人写的赌石台词

export const JCFG = CFG;
export const N = CFG.cols * CFG.rows;
const r2 = (v) => Math.round(v * 100) / 100;
const fmt = (n) => { const a = Math.abs(n); return `¥${a >= 1e8 ? `${+(a / 1e8).toFixed(2)}亿` : a >= 1e4 ? `${+(a / 1e4).toFixed(a >= 1e6 ? 0 : 1)}万` : Math.round(a).toLocaleString()}`; };
export const unlocked = (s) => (s.title || 0) >= CFG.unlockTitle;
/** 存档：{ day, mkt 公盘, mine 我的原石, coll 收藏, tools, dex 图鉴, seq, auc 拍卖中, stat } */
export function jd(s) {
  if (!s.jade) s.jade = { day: null, mkt: [], mine: [], coll: [], tools: { torch: 0, saw: 0, carve: 0 }, dex: {}, seq: 0, auc: [], stat: { bought: 0, spent: 0, got: 0, n: 0, imperial: 0 } };
  return s.jade;
}
// ---------- 生成一块原石 ----------
const pick = (a, rnd) => a[Math.floor(rnd() * a.length)];
const lerp = (a, b, u) => a + (b - a) * u;
/** 称号 → 价格区间（巨头起都按最后一档） */
export const priceRange = (title) => CFG.priceByTitle[Math.max(1, Math.min(CFG.priceByTitle.length - 1, title || 0))];
/** 设计162：标价位置 u（0 最便宜、1 最贵）→ 各档概率（jade.json tierByPrice 三点线性插值） */
export function tierP(u) {
  const T = CFG.tierByPrice; const x = Math.max(0, Math.min(1, u)); const j = x <= T.u[1] ? 0 : 1; const f = (x - T.u[j]) / (T.u[j + 1] - T.u[j]);
  const out = {}; for (const [k, v] of Object.entries(T.p)) out[k] = lerp(v[j], v[j + 1], f); return out;
}
const meanMult = (cl) => cl.mult[0] + (cl.mult[1] - cl.mult[0]) / ((cl.pow || 1) + 1);   // lerp(a, b, r^pow) 的均值
/** 设计162：倍数系数 k(u) = target ÷ 这个价位乱买的期望倍数，每个价位乱买都是 target（0.95） */
export function multK(u) { const p = tierP(u); return CFG.tierByPrice.target / CFG.classes.reduce((a, c) => a + (p[c.k] || 0) * meanMult(c), 0); }
/** 设计162：标价在称号区间里的对数位置 */
export const priceU = (title, price) => { const [lo, hi] = priceRange(title); return Math.max(0, Math.min(1, Math.log(price / lo) / Math.log(hi / lo))); };
export function makeStone(title, rnd = Math.random, id = 0) {
  const [lo, hi] = priceRange(title); const pu = rnd(); const price = Math.round(Math.exp(lerp(Math.log(lo), Math.log(hi), pu)) / 100) * 100;
  const TP = tierP(pu); let u = rnd(), cl = CFG.classes[CFG.classes.length - 1]; for (const c of CFG.classes) { const p = TP[c.k] != null ? TP[c.k] : c.p; if (u < p) { cl = c; break; } u -= p; }
  const mult = lerp(cl.mult[0], cl.mult[1], Math.pow(rnd(), cl.pow || 1)) * multK(pu);
  const grade = Math.floor(lerp(cl.grade[0], cl.grade[1] + 1 - 1e-9, rnd())); const color = pick(cl.color, rnd);
  // 格子：颜色一团（圆）、几道裂（横 / 斜线）、癣一小团
  const C = CFG.cols, R = CFG.rows; const kinds = new Array(N).fill('n');
  if (color !== 'none') { const f = lerp(cl.blob[0], cl.blob[1], rnd()); const cx = lerp(0.5, C - 0.5, rnd()), cy = lerp(0.5, R - 0.5, rnd()); const rad = Math.sqrt(f * N / Math.PI);
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= rad * rad) kinds[y * C + x] = 'c'; }
  if (rnd() < cl.moss) { const mx = Math.floor(rnd() * C), my = Math.floor(rnd() * R); for (let y = my - 1; y <= my + 1; y++) for (let x = mx - 1; x <= mx; x++) if (x >= 0 && y >= 0 && x < C && y < R && rnd() < 0.7) kinds[y * C + x] = 'm'; }
  const nc = Math.floor(lerp(cl.cracks[0], cl.cracks[1] + 1 - 1e-9, rnd()));
  for (let k = 0; k < nc; k++) { const y0 = rnd() * R, dy = (rnd() - 0.5) * 1.2; const len = 2 + Math.floor(rnd() * (C - 1)); const x0 = Math.floor(rnd() * (C - len + 1)); for (let x = x0; x < x0 + len; x++) { const y = Math.floor(y0 + dy * (x - x0)); if (y >= 0 && y < R) kinds[y * C + x] = 'x'; } }
  if (!kinds.some((k) => k === 'c' || k === 'n')) kinds[0] = 'n';
  const V = r2(price * mult);
  const op = (() => { let v = rnd(); for (const o of CFG.openings) { if (v < o[1]) return o; v -= o[1]; } return CFG.openings[0]; })();
  const rev = new Array(N).fill(0);
  if (op[2] === 4) { const x = Math.floor(rnd() * (C - 1)), y = Math.floor(rnd() * (R - 1)); for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) rev[(y + b) * C + x + a] = 1; }
  else if (op[2] >= C) { const y = 1 + Math.floor(rnd() * (R - 2)); for (let x = 0; x < C; x++) rev[y * C + x] = 1; }
  const clue = {}; for (const k of ['song', 'mang', 'xian', 'lie']) clue[k] = rnd() < cl.clue[k];
  if (kinds.includes('x')) clue.lie = clue.lie || rnd() < 0.3; else clue.lie = clue.lie && rnd() < 0.3;
  return { id, price, u: r2(pu), V, cls: cl.k, grade, color, kinds: kinds.join(''), rev: rev.join(''), cuts: 0, open: op[0], skin: Math.floor(rnd() * CFG.skins.length), kg: r2(lerp(0.8, 12, rnd() ** 1.5)), clue, ev: rnd() };
}
// ---------- 估价 ----------
const wOf = (k) => (k === 'c' ? CFG.colorW : k === 'n' ? 1 : k === 'm' ? CFG.mossW : 0);
const W = new Map(); const wSum = (st) => { let v = W.get(st.kinds); if (v == null) { v = 0; for (const k of st.kinds) v += wOf(k); W.set(st.kinds, v); } return v; };
/** 第 i 格值多少 */
export const cellVal = (st, i) => st.V * wOf(st.kinds[i]) / (wSum(st) || 1);
export const revealedN = (st) => { let n = 0; for (const c of st.rev) if (c === '1') n++; return n; };
export const allOpen = (st) => !st.rev.includes('0');
/** 先验（市场上这种料一块大概值多少）：标价 × priorK */
const prior = (st) => st.price * CFG.priorK;
/** 估价：已露出的格子照实，没露出的按（已露出均值、先验）加权 */
export function estimate(st) {
  const n = revealedN(st); if (n >= N) return r2(st.V);
  let got = 0; for (let i = 0; i < N; i++) if (st.rev[i] === '1') got += cellVal(st, i);
  const pc = prior(st) / N; const lam = n / (n + CFG.learnK); const mean = n ? got / n : pc;
  return r2(Math.max(0, got + (N - n) * (lam * mean + (1 - lam) * pc)));
}
export const sellPrice = (st) => r2(estimate(st) * CFG.sellK);
// ---------- 公盘 ----------
/** 每天 0 点（手机本地）换一批；返回公盘 */
export function market(s, t = Date.now(), rnd = Math.random) {
  const J = jd(s); const d = localDay(t);
  if (J.day !== d) { J.day = d; refill(s, rnd); }
  return J.mkt;
}
function refill(s, rnd = Math.random) { const J = jd(s); J.mkt = []; for (let i = 0; i < CFG.daily; i++) J.mkt.push(makeStone(s.title || 1, rnd, ++J.seq)); }
/** 赌石券：整批换 8 块 */
export function useTicket(s, t = Date.now(), rnd = Math.random) {
  if (!unlocked(s)) return { ok: false, why: '小老板开放' };
  if (!CP.have(s, 'jade')) return { ok: false, why: '没有赌石券', noCoupon: true };
  market(s, t, rnd); CP.useItem(s, 'jade'); refill(s, rnd); return { ok: true };
}
// ---------- 秘书看石 ----------
export const advisor = (s) => { const w = holder(s, 'collector'); return isSec(w) && s.secs[w] ? w : null; };
/** 设计129 看石能力（0～100）：坐收藏顾问那位的智慧，对口 ×1.1（设计99），按 100 封顶；没有收藏顾问 = 0（不给估价） */
export function ability(s) { const w = advisor(s); if (!w) return 0; return Math.min(100, (secAttrs(s, w).wit || 0) * (bestFor(w, 'collector') ? (POSTS_CFG.bestBoost || 1) : 1)); }
/** 旧接口：0～1 */
export const skill = (s) => ability(s) / 100;
/** 设计129 区间半宽占真值的比例：(1 − 能力/100) × 基础宽度 × (1 − 强光手电) × (1 − 老板眼光)；能力 ≥ 100 = 0（一个准数） */
export function halfK(s) {
  const L = CFG.look; const A = ability(s); if (A >= 100) return 0; const tl = jd(s).tools.torch || 0;
  const torch = tl ? CFG.tools.torch.fx[tl - 1] : 0; const vis = Math.min(L.visionMax, (bossEff(s).vision || 0) * L.visionK);
  return (1 - A / 100) * L.width * (1 - torch) * (1 - vis);
}
/** 这块石头自己的随机数（同一块、同样的技能每次看到的一样） */
const seeded = (st, salt) => { let a = (Math.floor(st.ev * 4294967296) ^ Math.imul(st.id, 2654435761) ^ salt) | 0; return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; };
/** 设计129 买之前看石：区间宽度 = 真值 × 2 × halfK，真值一定在区间里（位置按这块石头的种子定，所以光看中点猜不出真值，越强越窄越准）；下限不小于 0；
 *  能力 ≥ 100 直接给一个数 = 真实价钱（exact）。种水、颜色、裂的文字照实说（能力低说得含糊）。没有收藏顾问：null（只有表面线索）。
 *  返回 { lo, hi, mid, exact, text, judge, who, ability, k } */
export function look(s, st) {
  const who = advisor(s); if (!who) return null; const A = ability(s); const k = A / 100; const fmtM = (v) => fmt(v);
  const h = halfK(s); let lo, hi;
  if (h <= 0) { lo = hi = r2(st.V); }
  else { const W = 2 * h * st.V; const u = CFG.look.center === 'true' ? 0.5 : seeded(st, 0x51ed)(); lo = st.V - W * u; hi = lo + W; if (lo < 0) { hi -= lo; lo = 0; } lo = r2(lo); hi = r2(hi); }
  const G = CFG.grades; const lo2 = k > 0.7 ? 0 : 1, hi2 = k > 0.45 ? 0 : 1; const g1 = G[Math.max(0, st.grade - lo2)], g2 = G[Math.min(G.length - 1, st.grade + hi2)];
  const tone = (c) => (c === 'none' ? null : c === 'violet' ? '紫' : c === 'yellow' ? '黄' : '绿');
  const bits = [g1 === g2 ? `我看是${g1}` : `我看种水在${g1}到${g2}之间`];
  if (k > 0.3) bits.push(tone(st.color) ? `有${tone(st.color)}的迹象` : '看不出颜色');
  if (st.kinds.includes('x') && k > 0.2) bits.push(st.kinds.split('x').length > 4 ? '裂不少，怕吃进去' : '有裂，可能吃进去');
  const judge = bits.join('，').replace(/^我看/, ''); const exact = h <= 0;
  const text = exact ? `这块值 ${fmtM(st.V)}，我看准了。` : v1Line('赌石', '看石', who, { 判断: judge }, bits.join('，') + '。', seeded(st, 0x1e7));   // 人物03：她的话套在判断外面（同一块每次一样）
  return { lo, hi, mid: r2((lo + hi) / 2), exact, text, judge, who, ability: A, k };
}
/** 表面线索（谁都看得到）：[文字] */
export function clues(st) {
  const c = st.clue; const out = [`${CFG.skins[st.skin]}`, `${st.kg} 公斤`, st.open];
  out.push(c.song ? '有松花' : '没见松花'); if (c.mang) out.push('有蟒带'); if (c.xian) out.push('有癣'); if (c.lie) out.push('有裂');
  return out;
}
// ---------- 买、刮、切、卖 ----------
export function buy(s, id, t = Date.now()) {
  if (!unlocked(s)) return { ok: false, why: '小老板开放' };
  const J = jd(s); market(s, t); const i = J.mkt.findIndex((x) => x.id === id); if (i < 0) return { ok: false, why: '这块已经没了' };
  const st = J.mkt[i]; if ((s.cash || 0) < st.price) return { ok: false, why: `个人现金不够（要 ${fmt(st.price)}）`, short: st.price - (s.cash || 0) };
  if (!pay(s, { wallet: 'personal', cat: 'jade_buy', amount: st.price, party: '赌石公盘', note: `买原石（${CFG.skins[st.skin]}，${st.kg} 公斤，${st.open}）` }, t)) return { ok: false, why: '个人现金不够' };
  J.mkt.splice(i, 1); st.paid = st.price; st.at = t; J.mine.push(st); J.stat.bought += 1; J.stat.spent = r2(J.stat.spent + st.price);
  return { ok: true, stone: st };
}
const mineOf = (s, id) => jd(s).mine.find((x) => x.id === id);
/** 露出几格：返回 { ok, before, after, news: 'green' | 'crack' | 'imperial' | null, cells } */
function reveal(s, st, idxs, t) {
  const before = estimate(st); const r = st.rev.split(''); const got = []; for (const i of idxs) if (i >= 0 && i < N && r[i] === '0') { r[i] = '1'; got.push(i); }
  st.rev = r.join(''); const after = estimate(st);
  const ks = got.map((i) => st.kinds[i]); let news = null;
  if (ks.includes('c') && (st.color === 'imperial' || st.color === 'yang' || st.color === 'violet')) news = st.color === 'imperial' ? 'imperial' : 'green';
  else if (ks.includes('x') && after < before * 0.95) news = 'crack';
  if (news === 'imperial') { const J = jd(s); if (!J.seenImp) { J.seenImp = 1; } else news = 'green'; }
  return { ok: true, before, after, news, cells: got };
}
/** 刮皮：露出这几格（手指刮过的） */
export function scrape(s, id, idxs, t = Date.now()) { const st = mineOf(s, id); if (!st) return { ok: false, why: '没有这块' }; return reveal(s, st, [].concat(idxs), t); }
/** 切一刀：露一整行（cutRows 里选），每块最多 2 刀 */
export function cut(s, id, row, t = Date.now()) {
  const st = mineOf(s, id); if (!st) return { ok: false, why: '没有这块' };
  if (st.cuts >= CFG.maxCuts) return { ok: false, why: `每块最多切 ${CFG.maxCuts} 刀` };
  const idx = []; for (let x = 0; x < CFG.cols; x++) idx.push(row * CFG.cols + x);
  if (idx.every((i) => st.rev[i] === '1')) return { ok: false, why: '这一行已经露出来了' };
  st.cuts += 1; return reveal(s, st, idx, t);
}
/** 设计162：直接全开——所有格子一次露出（不占切刀），直接套型。返回 shape 的结果 + news（帝王绿 / 见绿） */
export function openAll(s, id, t = Date.now()) {
  const st = mineOf(s, id); if (!st) return { ok: false, why: '没有这块' };
  const idx = []; for (let i = 0; i < N; i++) if (st.rev[i] === '0') idx.push(i);
  const r = reveal(s, st, idx, t); const sh = shape(s, id, t); if (!sh.ok) return sh;
  return { ...sh, news: r.news, stone: st };
}
/** 设计162：公盘「买下直接全开」 */
export function buyOpen(s, id, t = Date.now()) { const b = buy(s, id, t); if (!b.ok) return b; return openAll(s, id, t); }
/** 切割机预览这条线（切之前）：L1 有没有颜色、L2 有没有裂、L3 估价往哪走 */
export function previewCut(s, id, row) {
  const st = mineOf(s, id); const L = jd(s).tools.saw || 0; if (!st || !L) return null;
  const ks = []; for (let x = 0; x < CFG.cols; x++) ks.push(st.kinds[row * CFG.cols + x]);
  const out = [ks.includes('c') ? `这条线上能看到${CFG.colors[st.color].name}` : '这条线上看不到颜色'];
  if (L >= 2) out.push(ks.includes('x') ? '有裂' : '没看到裂');
  if (L >= 3) { const c = { ...st, rev: st.rev.split('').map((v, i) => (Math.floor(i / CFG.cols) === row ? '1' : v)).join('') }; const d = estimate(c) / Math.max(1, estimate(st)) - 1; out.push(d > 0.05 ? '切开估价多半会涨' : d < -0.05 ? '切开估价多半会掉' : '切开估价变化不大'); }
  return out.join('，');
}
function drop(s, id) { const J = jd(s); J.mine = J.mine.filter((x) => x.id !== id); }
/** 卖给场边商人：按估价九成，进个人现金，不交税 */
export function sellRough(s, id, t = Date.now()) {
  const st = mineOf(s, id); if (!st) return { ok: false, why: '没有这块' };
  const amt = sellPrice(st); const J = jd(s);
  if (amt > 0) receive(s, { wallet: 'personal', cat: 'jade_sell', amount: amt, party: '场边商人', note: `卖原石（估价 ${fmt(estimate(st))} 的九成，不交税）` }, t);
  drop(s, id); J.stat.got = r2(J.stat.got + amt); J.stat.n += 1; return { ok: true, amount: amt };
}
// ---------- 套型 ----------
/** 工匠自动套出最值钱的方案（纯计算）：[{ type, name, n 件, value }]，合计 = V × (1 + 雕刻工坊) */
export function plan(st, carve = 0) {
  const I = CFG.items; const kinds = st.kinds; const good = [...kinds].filter((k) => k === 'c').length; const plain = [...kinds].filter((k) => k === 'n').length;
  const out = []; let g = good, p = plain;
  const take = (type, pool) => { const c = I[type].cells; const n = Math.floor(pool / c); if (n > 0) out.push({ type, name: I[type].name, n, cells: n * c }); return pool - n * c; };
  if (st.grade >= 2) { g = take('bangle', g); g = take('pendant', g); } else { g = take('pendant', g); }
  g = take('beads', g + Math.floor(p / 2)); p = p - Math.floor(p / 2); take('ornament', p + g);
  if (!out.length) out.push({ type: 'ornament', name: I.ornament.name, n: 1, cells: 1 });
  const total = r2(st.V * (1 + carve)); const sw = out.reduce((a, x) => a + x.cells * I[x.type].k, 0);
  let left = total; out.forEach((x, i) => { x.value = i === out.length - 1 ? r2(left) : r2(total * x.cells * I[x.type].k / sw); left = r2(left - x.value); });
  return out;
}
export const carveFx = (s) => { const L = jd(s).tools.carve || 0; return L ? CFG.tools.carve.fx[L - 1] : 0; };
/** 全开以后套型：原石变成几件成品（先放「待处理」：卖掉 / 收藏 / 送拍卖） */
export function shape(s, id, t = Date.now()) {
  const st = mineOf(s, id); if (!st) return { ok: false, why: '没有这块' }; if (!allOpen(st)) return { ok: false, why: '还没全开' };
  const J = jd(s); const items = plan(st, carveFx(s)).map((x) => ({ id: ++J.seq, type: x.type, name: x.name, n: x.n, value: x.value, grade: st.grade, color: st.color, at: t, from: st.id }));
  drop(s, id); const dk = `${st.grade}|${st.color}`; let dex = false; if (!J.dex[dk]) { J.dex[dk] = t; dex = true; CP.earn(s, CFG.dexCoupon, `赌石图鉴：第一次开出${CFG.grades[st.grade]}${CFG.colors[st.color].name}`, t); }
  if (st.color === 'imperial') J.stat.imperial += 1;
  J.pend = items; return { ok: true, items, total: r2(items.reduce((a, x) => a + x.value, 0)), dex, imperial: st.color === 'imperial' };
}
/** 套型以后：卖掉（马上进个人现金，不交税） */
export function sellItems(s, ids, t = Date.now()) {
  const J = jd(s); const pick = (J.pend || []).filter((x) => ids.includes(x.id)).concat(J.coll.filter((x) => ids.includes(x.id)));
  if (!pick.length) return { ok: false, why: '没有要卖的' };
  const amt = r2(pick.reduce((a, x) => a + x.value, 0));
  receive(s, { wallet: 'personal', cat: 'jade_sell', amount: amt, party: '翡翠买家', note: `卖翡翠：${pick.map((x) => `${CFG.colors[x.color].name}${x.name}×${x.n}`).join('、')}（不交税）` }, t);
  J.pend = (J.pend || []).filter((x) => !ids.includes(x.id)); J.coll = J.coll.filter((x) => !ids.includes(x.id)); J.stat.got = r2(J.stat.got + amt); J.stat.n += 1;
  return { ok: true, amount: amt };
}
/** 留着当收藏：进「我的东西 → 翡翠」，按估价算个人资产 */
export function keepItems(s, ids) { const J = jd(s); const k = (J.pend || []).filter((x) => ids.includes(x.id)); J.pend = (J.pend || []).filter((x) => !ids.includes(x.id)); J.coll.push(...k); return { ok: true, n: k.length }; }
/** 帝王绿送拍卖：30 分钟（现实）后成交，可能高于估价 */
export function auction(s, ids, t = Date.now(), rnd = Math.random) {
  const J = jd(s); const k = (J.pend || []).concat(J.coll).filter((x) => ids.includes(x.id) && x.color === 'imperial'); if (!k.length) return { ok: false, why: '只有帝王绿能送拍卖' };
  J.pend = (J.pend || []).filter((x) => !ids.includes(x.id)); J.coll = J.coll.filter((x) => !ids.includes(x.id));
  const A = CFG.auction; const mult = lerp(A.mult[0], A.mult[1], rnd());
  J.auc.push({ items: k, end: t + A.min * 60e3, mult: r2(mult) }); return { ok: true, end: t + A.min * 60e3 };
}
/** 拍卖到时间就成交（在线 ticker、离线回来都叫） */
export function tick(s, t = Date.now()) {
  const J = s.jade; if (!J || !J.auc || !J.auc.length) return [];
  const done = J.auc.filter((a) => t >= a.end); if (!done.length) return [];
  J.auc = J.auc.filter((a) => t < a.end); const out = [];
  for (const a of done) {
    const base = a.items.reduce((x, y) => x + y.value, 0); const mult = Math.max(1, a.mult); const amt = r2(base * mult);   // 设计132：一定不低于估价
    receive(s, { wallet: 'personal', cat: 'jade_sell', amount: amt, party: '苏富笔拍卖行', note: `翡翠拍卖成交：${a.items.map((x) => `${CFG.colors[x.color].name}${x.name}×${x.n}`).join('、')}（估价 ${fmt(base)}，不交税）` }, a.end);
    J.stat.got = r2(J.stat.got + amt); addMsg(s, { kind: 'system', type: 'jade', title: `翡翠拍卖成交 ${fmt(amt)}`, body: `估价 ${fmt(base)}，落槌 ${fmt(amt)}（+${Math.round((mult - 1) * 100)}%），进个人现金，不交税。` }, a.end);
    out.push({ amount: amt, base });
  }
  return out;
}
// ---------- 工具 ----------
export const TOOL_KEYS = ['torch', 'saw', 'carve'];
export const toolLv = (s, k) => jd(s).tools[k] || 0;
/** 下一级：{ lv, cost, title, why } 或 null（满了） */
export function nextTool(s, k) {
  const T = CFG.tools[k]; const L = toolLv(s, k); if (L >= T.cost.length) return null;
  const need = T.title[L]; const why = (s.title || 0) < need ? `要称号「${TITLES[need] ? TITLES[need].name : need}」` : (s.cash || 0) < T.cost[L] ? `个人现金不够（要 ${fmt(T.cost[L])}）` : null;
  return { lv: L + 1, cost: T.cost[L], title: need, why };
}
/** 这一级带来什么（按钮写结果） */
export function toolWhat(k, lv) {
  const T = CFG.tools[k]; if (k === 'carve') return `套型价值 +${Math.round(T.fx[lv - 1] * 100)}%`;
  if (k === 'saw') return T.what[lv - 1]; return `买之前收藏顾问的估价区间窄 ${Math.round(T.fx[lv - 1] * 100)}%`;
}
export function upTool(s, k, t = Date.now()) {
  const nx = nextTool(s, k); if (!nx) return { ok: false, why: '已经满级' }; if (nx.why) return { ok: false, why: nx.why };
  if (!pay(s, { wallet: 'personal', cat: 'jade_tool', amount: nx.cost, party: '工具行', note: `赌石工具：${CFG.tools[k].name} 升到 ${nx.lv} 级` }, t)) return { ok: false, why: '个人现金不够' };
  jd(s).tools[k] = nx.lv; return { ok: true, lv: nx.lv, cost: nx.cost, what: toolWhat(k, nx.lv) };
}
// ---------- 资产、秘书插话 ----------
/** 收藏按估价、我的原石按卖给商人的价（九成） */
export const collValue = (s) => (s.jade ? r2(s.jade.coll.reduce((a, x) => a + x.value, 0) + (s.jade.pend || []).reduce((a, x) => a + x.value, 0) + s.jade.auc.reduce((a, x) => a + x.items.reduce((b, y) => b + y.value, 0), 0)) : 0);
export const roughValue = (s) => (s.jade ? r2(s.jade.mine.reduce((a, x) => a + sellPrice(x), 0)) : 0);
addAssetHook({ value: (s) => collValue(s) + roughValue(s), count: (s) => (s.jade ? s.jade.coll.length : 0) });
/** 刮的时候她插一句：kind green / crack / imperial（没有收藏顾问就日常陪着的那位，都没有就不说） */
export function lineOf(s, kind, rnd = Math.random) {
  const who = advisor(s) || (s.current && s.secs[s.current] ? s.current : null); if (!who) return null;
  const L = CFG.lines[kind]; const ty = (SEC_BY_ID[who] || {}).type; const draft = L[ty] || L['知性'];
  const sub = { green: '好绿', crack: '裂', imperial: '帝王绿' }[kind];
  if (kind === 'imperial') { const seq = v1Seq('赌石', sub, who, {}, draft); return { who, text: seq[0], seq }; }   // 人物03：第一次帝王绿按顺序播完
  return { who, text: v1Line('赌石', sub, who, {}, draft, rnd) };
}
export const gradeName = (g) => CFG.grades[g];
export const colorOf = (k) => CFG.colors[k];
void capAdd;

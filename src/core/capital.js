// 阶段三 3-02：投资人融资 + 对赌 + 股东名册 + 董事会 + 施压（设计23 第一、二节）
// 估值、持股在 core/economy.js（earningsValue / companyEquity / stakeOf），身价 = 公司估值 × 你的持股
import { credit } from './credit.js?v=1bb4bdce'; // V3-01 亲自拍板攒投入度
import CAP from '../config/capital.json?v=1bb4bdce' with { type: 'json' };
import { companyEquity, stakeOf, profit12, earningsValue, lineNetMonth } from './economy.js?v=1bb4bdce';
import { ensureSec } from './secretary.js?v=1bb4bdce';
import { isTraining } from './training.js?v=1bb4bdce';
import { receive, pay, canPay } from './ledger.js?v=1bb4bdce';
import { bank } from './bank.js?v=1bb4bdce';
import { addContract } from './contracts.js?v=1bb4bdce';
import { addMsg } from './inbox.js?v=1bb4bdce';
import { gm, profitMul } from './calib.js?v=1bb4bdce';
import { MONTH_MS, YEAR_MS, monthIndex } from './gametime.js?v=1bb4bdce';
import { holder, isSec, power, POSTS_CFG as P } from './posts.js?v=1bb4bdce';
import { addFavor } from './affection.js?v=1bb4bdce';
export { CAP };

const r2 = (x) => Math.round(x * 100) / 100;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** s.cap：{ stake 你的持股, holders [{ name, pct, round, pref, board, anti }], rounds 做过的轮次 id, vams 对赌, invite 主动约, seq } */
export function cap(s) { const c = (s.cap = s.cap || { stake: 1, holders: [], rounds: [], vams: [], invite: null, seq: 0 }); return c; }
export const ROUND_BY_ID = Object.fromEntries(CAP.rounds.map((r) => [r.id, r]));
/** 下一轮（按顺序；做过的不再做） */
/** 下一个够得着的轮次（P-00 验收）：从最后融过的那轮往后找，投资人估值已经超过区间上限的跳过；Pre-IPO 融过或已经上市就没有了（只剩上市） */
export function nextRound(s) {
  const C = cap(s); if ((s.listing && s.listing.listed) || C.rounds.includes('pre')) return null;
  const last = Math.max(-1, ...C.rounds.map((id) => CAP.rounds.findIndex((r) => r.id === id))); const v = investorValue(s);
  return CAP.rounds.slice(last + 1).find((r) => !(r.maxVal && v > r.maxVal)) || null;
}
/** 能不能谈这一轮：称号够、公司估值到下限 */
export function whyNotRound(s, r, t = Date.now()) {
  if (!r) return '五轮都融完了';
  const C0 = cap(s); if (C0.closing) return `${C0.closing.roundName}还在交割，${fmtGm(C0.closing.at - t)}后到账`;
  if (C0.lastClose && t < C0.lastClose + gm(CAP.close.gapRealMonths) * MONTH_MS) return `投资人要先看上一轮的钱用出效果，${fmtGm(C0.lastClose + gm(CAP.close.gapRealMonths) * MONTH_MS - t)}后再谈`;
  if ((s.title || 0) < r.minTitle) return `${r.name}要「${['打工人', '小老板', '老板', '企业家'][r.minTitle]}」`;
  const v = investorValue(s); if (v < r.minVal) return `投资人按近 12 个游戏月的利润算，公司估值到 ${Math.round(r.minVal / 1e4)} 万才看（现在 ${Math.round(v / 1e4)} 万）`;
  return null;
}
/** 股东名册：你 + 投资人 + 激励池（3-03） */
export const shareholders = (s) => [{ name: '你', pct: stakeOf(s), me: true }, ...cap(s).holders.filter((h) => h.pct > 1e-9)];

/** 投资人主动约（每秒 / 离线检查）：估值到了、没在约，就发一条「XX 约您喝咖啡」，30 分钟内回 */
/** 设计117：融资轮次去掉（投资人约谈、对赌、董事会施压都没了）；设计136 激励池也去掉。老存档的投资人股份并回老板 */
export function tickCapital(s) {
  const C = cap(s); if (C.holders.some((h) => h.pct > 0)) { for (const h of C.holders) { C.stake += h.pct; h.pct = 0; } C.holders = []; } /* 设计136：激励池也去掉 */
  C.invite = null; C.closing = null; C.vams = []; return [];
}
export const roundsGone = true;
// ---------- 谈判 ----------
const teamPower = (s, team) => team.reduce((a, id) => { const x = isSec(id) ? ensureSec(s, id).attrs : { social: 30, wit: 30 }; return a + x.social + x.wit; }, 0) / Math.max(1, team.length);
/** 条款 terms：{ adj 投前估值 −0.2～+0.2, sell 出让比例, vam 对赌增长（0 = 不对赌）, pref 优先清算倍数, board 董事席位, anti 反稀释 } */
// ---------- V2-07 谈估值（接开发2 的 core/negotiate.js）----------
export function capNegoOpts(s, roundId, team) {
  const N = CAP.nego; const base = quoteRound(s, roundId, { adj: 0, _raw: true }).pre;
  return { key: 'cap_' + roundId, kind: 'sell', base: Math.round(base * N.open), range: N.range, step: Math.pow(10, Math.max(3, Math.floor(Math.log10(Math.max(1, base))) - 2)), persona: N.persona,
    chips: { intel: !!holder(s, 'ipo'), secId: (team || []).find((id) => isSec(id)) || null, boss: bigBonus(s, 'deal') > 0 } };
}
export function setNegoPre(s, roundId, pre) { cap(s).negPre = { round: roundId, pre: Math.round(pre) }; }
export const negoPre = (s, roundId) => { const n = s.cap && s.cap.negPre; return n && n.round === roundId ? n.pre : null; };
export function quoteRound(s, roundId, terms) {
  const r = ROUND_BY_ID[roundId]; const D = CAP.ipoDirector; const dirK = holder(s, 'ipo') ? D.valueLo + (D.valueHi - D.valueLo) * Math.min(1, ipoPower(s)) : 0; // 投融资总监多谈 5%～15%
  const np = terms._raw ? null : negoPre(s, roundId); /* V2-07 谈下来的投前估值 */
  const pre = np != null ? np : r2(investorValue(s) * (terms._raw ? 1 : 1 + bigBonus(s, 'deal')) * (1 + clamp(terms.adj || 0, -CAP.valueAdj, CAP.valueAdj)) * (1 + dirK));
  const sell = clamp(terms.sell ?? r.sell[0], r.sell[0], r.sell[1]); const amount = r2(pre * sell / (1 - sell));
  return { round: r, pre, post: r2(pre + amount), sell, amount };
}
export function talkRate(s, roundId, team, terms, invited) {
  const T = CAP.talk; const adj = negoPre(s, roundId) != null ? 0 : clamp(terms.adj || 0, -CAP.valueAdj, CAP.valueAdj); // V2-07 谈好了估值就不算溢价
  const finBonus = ipoPower(s) * CAP.ipoDirector.talkK; // 投融资总监（3-03）
  return clamp(T.base + (invited ? T.invite : T.self) + teamPower(s, team) * T.attrK - Math.max(0, adj) * T.premiumK + Math.max(0, -adj) * 1 + (terms.vam ? T.vam : 0) + ((terms.pref || 1) > 1 ? T.pref : 0) + (terms.board ? T.board : 0) + (terms.anti ? T.anti : 0) + finBonus, 0.05, 0.95);
}
export function whyNotTalk(s, roundId, team, t) {
  const r = ROUND_BY_ID[roundId]; const w = whyNotRound(s, r, t); if (w) return w;
  if (!team.length) return '至少带一个人去';
  if (team.some((id) => isSec(id) && isTraining(s, id))) return '上课的人不能带';
  const C = cap(s); if (C.cool && t < C.cool) return `对方还在考虑，${Math.ceil((C.cool - t) / 60e3)} 分钟后再谈`;
  return null;
}
/** 谈一轮：成了 → 签投资协议 + 股东协议、钱进公司账户（限公司用）、你被稀释、名册更新；对赌另记 */
export function raise(s, roundId, team, terms, t, rnd = Math.random) {
  const why = whyNotTalk(s, roundId, team, t); if (why) return { ok: false, why };
  const C = cap(s); const invited = !!(C.invite && C.invite.round === roundId && (!C.invite.until || t <= C.invite.until));
  const rate = talkRate(s, roundId, team, terms, invited);
  if (rnd() >= rate) { C.cool = t + CAP.negotiateMin * 60e3; if (invited) C.invite = null; C.negPre = null; return { ok: true, success: false, rate }; }
  const q = quoteRound(s, roundId, terms); const r = q.round; const investor = invited ? C.invite.investor : r.investors[0];
  const pref = terms.pref || 1;
  // 稀释：所有人 × (1 − 出让比例)；反稀释的老投资人这里只记条款（降价融资时再补，设计23）
  C.stake = stakeOf(s) * (1 - q.sell); for (const h of C.holders) { h.pct *= 1 - q.sell; if (h.pool) { h.free *= 1 - q.sell; h.dil = (h.dil || 1) * (1 - q.sell); } }
  for (const g of Object.values(C.options || {})) { g.pct *= 1 - q.sell; g.done = (g.done || 0) * (1 - q.sell); } // 期权一起被稀释
  const h = { name: investor, round: r.id, roundName: r.name, pct: q.sell, invest: q.amount, pre: q.pre, pref, board: !!terms.board, anti: !!terms.anti, t };
  if (C.negPre) credit(s, 'nego', 1, t); /* V3-01：谈好的估值签了才算 */ C.holders.push(h); C.rounds.push(r.id); C.invite = null; C.negPre = null;
  const rows = [['投前估值', q.pre], ['投资金额', q.amount], ['出让比例', `${(q.sell * 100).toFixed(1)}%`], ['优先清算', `${pref} 倍`], ['董事席位', terms.board ? '1 席' : '无'], ['反稀释', terms.anti ? '有（加权平均）' : '无']];
  let vam = null;
  if (terms.vam) {
    const len = gm(CAP.vam.realMonths) * MONTH_MS; const base = recentProfit(s, len, t);
    const need = terms.vam * (holder(s, 'ipo') ? CAP.ipoDirector.vamEase : 1); // 投融资总监：对赌松一档
    vam = { id: C.vams.length + 1, investor, round: r.id, invest: q.amount, growth: need, asked: terms.vam, start: t, end: t + len, base, status: 'open', holder: h };
    C.vams.push(vam); rows.push(['对赌', `${(len / MONTH_MS).toFixed(1)} 个游戏月净利比前一期增长 ${Math.round(vam.growth * 100)}%（基数 ${Math.round(base)} 元）；没达到个人按投资额 × (1 + ${Math.round(CAP.vam.rate * profitMul() * 100)}% × 年数) 回购`]);
  }
  const ct = addContract(s, { prefix: 'TZ', kind: 'invest', title: '投资协议', parties: [['投资方', investor], ['公司', s.companyName || '我的公司'], ['创始人', s.bossName || '老板']], subject: `${r.name}：${investor}以 ${Math.round(q.pre / 1e4)} 万投前估值投资 ${Math.round(q.amount / 1e4)} 万，取得 ${(q.sell * 100).toFixed(1)}% 股权`, rows, total: q.amount, wallet: 'company' }, t);
  addContract(s, { prefix: 'GD', kind: 'invest', title: '股东协议', parties: [['股东', `你（${(C.stake * 100).toFixed(1)}%）`], ['股东', `${investor}（${(q.sell * 100).toFixed(1)}%）`]], subject: '公司治理、董事会、优先清算、反稀释、领售跟售', rows: rows.slice(3), total: 0, wallet: 'company' }, t);
  h.contract = ct.no; if (vam) vam.contract = ct.no;
  useBig(s, 'deal'); // P-05 亲自谈判用掉
  C.closing = { round: r.id, roundName: r.name, investor, amount: q.amount, ref: ct.no, at: t + gm(CAP.close.realMonths) * MONTH_MS }; // 3-08：交割期到了钱才进来
  return { ok: true, success: true, rate, ...q, investor, contract: ct, vam, closeAt: C.closing.at };
}
/** 3-08：投资人看的估值（设计23 第一节「近 12 个游戏月净利 × 市盈率」）：经营估值按「近 12 个游戏月实际净利 ÷ 现在的年化净利」打折（刚开的店、刚升的级还没赚出来不算），账上的钱和资产照算 */
export function trailingK(s) {
  const now = Object.keys(s.inds).reduce((a, id) => a + lineNetMonth(s, id), 0) * 12; if (!(now > 0)) return 1;
  const got = (s.monthly || []).slice(-12).reduce((a, x) => a + (x.profit || 0), 0);
  return Math.max(0, Math.min(1, got / now));
}
export const investorValue = (s) => companyEquity(s) - earningsValue(s) * (1 - trailingK(s));
/** 交割：融资款进公司账户（限公司用），投融资总监拿提成 */
function closeRound(s, t) {
  const C = cap(s); const x = C.closing; C.closing = null; C.lastClose = t;
  receive(s, { wallet: 'company', cat: 'investment', amount: x.amount, party: x.investor, ref: x.ref, note: `${x.roundName}融资款交割（限公司用）` }, t);
  bank(s).restricted += x.amount; // 融资款跟贷款资金一样只能用在公司（开店、项目、收购），不能分红
  const ipoWho = holder(s, 'ipo'); if (isSec(ipoWho)) { const fee = r2(x.amount * P.posts.ipo.raiseRate); pay(s, { wallet: 'company', cat: 'sec_salary', amount: fee, force: true, party: ipoWho, by: ipoWho, note: `投融资总监融资提成 0.5%（${x.roundName}）` }, t); }
  addMsg(s, { kind: 'system', type: 'invest', title: `${x.roundName}交割完成：${Math.round(x.amount / 1e4)} 万到账`, body: `${x.investor}的融资款进了公司账户（限公司用：开店、项目、收购）。` }, t);
  return `${x.roundName} ${Math.round(x.amount / 1e4)} 万到账`;
}
/** 最近一段时间（len 毫秒）的净利：按月报折算 */
export function recentProfit(s, len, t) {
  const months = len / MONTH_MS; const m = (s.monthly || []).slice(-Math.max(1, Math.ceil(months)));
  if (!m.length) return Math.max(0, profit12(s) / 12 * months);
  return m.reduce((a, x) => a + (x.profit || 0), 0) / m.length * months;
}
// ---------- 对赌结算 ----------
function settleVam(s, v, t, ev) {
  const C = cap(s); const len = v.end - v.start; const got = recentProfit(s, len, t); const need = v.base * (1 + v.growth);
  v.got = got; v.need = need;
  if (got >= need || need <= 0) { v.status = 'won'; addMsg(s, { kind: 'system', type: 'vam', title: `对赌达标：${v.investor}`, body: `对赌期净利 ${Math.round(got)} 元，目标 ${Math.round(need)} 元。` }, t); ev.push(`对赌达标（${v.investor}）`); return; }
  // 没达到：你个人按 投资额 × (1 + 8% × profitMul × 游戏年数) 回购这家的股份；现金不够用你的股份抵
  const years = len / YEAR_MS; const price = r2(v.invest * (1 + CAP.vam.rate * profitMul() * years)); const h = v.holder;
  const cash = Math.max(0, Math.min(s.cash || 0, price));
  if (cash > 0) pay(s, { wallet: 'personal', cat: 'buyback', amount: cash, party: v.investor, ref: v.contract, note: `对赌没达标，个人回购${v.investor}股份` }, t);
  const frac = cash / price; const back = h.pct * frac; h.pct -= back; C.stake += back; // 付了现金的部分：股份回到你手里
  const short = price - cash;
  if (short > 0.01) { const val = Math.max(1, companyEquity(s)); const give = Math.min(C.stake, short / val); C.stake -= give; h.pct += give; } // 现金不够：用你的股份抵
  v.status = 'lost'; v.price = price; v.cash = cash; v.short = short;
  addMsg(s, { kind: 'system', type: 'vam', title: `⚠️ 对赌没达标：${v.investor}`, body: `对赌期净利 ${Math.round(got)} 元，目标 ${Math.round(need)} 元。回购价 ${Math.round(price)} 元：个人现金付了 ${Math.round(cash)} 元${short > 0.01 ? `，不够的 ${Math.round(short)} 元用你的股份抵` : ''}。你现在持股 ${(C.stake * 100).toFixed(1)}%。` }, t);
  ev.push(`对赌没达标（${v.investor}）`);
}
// ---------- 董事会、施压 ----------
/** 有投资人董事席位：单笔超过公司估值 20% 的收购要过董事会 */
export function needsBoard(s, amount) { return false && amount > companyEquity(s) * CAP.board.bigDealOfVal; }
export function boardApprove(s, rnd = Math.random) {
  const m = (s.monthly || []).slice(-3); const up = m.length >= 2 && m[m.length - 1].profit > m[0].profit;
  return rnd() < CAP.board.approveBase + (up ? CAP.board.approveGood : 0);
}
function pressure(s, t) {
  const C = cap(s); if (!C.holders.length) return; const m = s.monthly || []; const n = CAP.pressureMonths;
  if (m.length < n + 1) return; const last = m[m.length - 1].m; if (C.pressedAt === last) return;
  let down = true; for (let i = m.length - n; i < m.length; i++) if (!(m[i].profit < m[i - 1].profit)) down = false;
  if (!down) return; C.pressedAt = last;
  const who = C.holders.filter((h) => h.pct > 0).at(-1);
  addMsg(s, { kind: 'system', type: 'invest_press', title: `${who.name}来电：利润连续 ${n} 个月下降`, body: '「我们投的是增长。下个月的数字，希望能看到改善。」' }, t);
}

// ---------- 投融资总监（3-03）----------
/** 投融资总监的本事（0～1.x）：交际 + 智慧 / 100 × 效率；外包 FA 按 0.3；没人 0。开发2 的上市（问询少、减持提醒）也用它 */
export const ipoPower = () => 0; // 设计117：投融资总监去掉

// ---------- 秘书股权激励（3-03）：设计136 去掉 ----------
/** 设计136：老存档去掉激励池、秘书持股和期权：股份都加回老板，行权款不退；原来有期权的秘书定成顶薪（pay.tier = 2），发一条系统消息。返回定成顶薪的秘书 id */
export function dropOptions(s, t = s._now || Date.now()) {
  const C = s.cap; if (!C) return null;
  const had = Object.keys(C.options || {}).filter((id) => s.secs && s.secs[id]);
  const back = (C.holders || []).reduce((a, h) => a + (h.pct > 0 ? h.pct : 0), 0);
  const inc = had.length || !!C.options || (C.holders || []).some((h) => h.pool || h.sec); // 有过激励池 / 秘书持股 / 期权才发消息
  if (!inc && !back && !(C.holders || []).length) return null;
  C.stake = Math.min(1, (C.stake ?? 1) + back); C.holders = []; delete C.options;
  if (!inc) return null;
  for (const id of had) { const r = s.secs[id]; r.pay = r.pay || {}; r.pay.tier = 2; }
  const names = had.map((id) => (SEC_BY_ID[id] || {}).name || id);
  addMsg(s, { kind: 'system', type: 'option_drop', title: '股权激励取消了', body: `股权激励取消了：激励池和秘书的股份都收回给你（现在 ${Math.round(C.stake * 100)}%）。${names.length ? `${names.join('、')}改成顶薪，效率照旧 ×1.1。` : ''}` }, t);
  return had;
}
addLoadFix((s, t) => { dropOptions(s, t); });
import { SEC_BY_ID } from '../config/secretaries.js?v=1bb4bdce';
import { bigBonus, useBig } from './manage.js?v=1bb4bdce';
import { addLoadFix } from './loadfix.js?v=1bb4bdce';
const fmtGm = (ms) => `${Math.max(0.1, ms / MONTH_MS).toFixed(1)} 个游戏月`;

// 娱乐传媒（设计125）：MCN 公司签约网红。签约费一次付、永久有效，每个月按档带来基础净利（加成照设计114 加在利润上）；
// 每升一级多一个名额，样子决定能签的档次；每天 0 点（手机本地时间）市场刷 6 位；解约签约费不退。投拍电影 / 电视剧去掉。
// 不 import economy
import M from '../config/media.json?v=5d7b1cc7' with { type: 'json' };
import { pay } from './ledger.js?v=5d7b1cc7';
import { payTaxItem } from './companytax.js?v=5d7b1cc7';
import { lookOf } from './staff.js?v=5d7b1cc7';
import { holder, isSec } from './posts.js?v=5d7b1cc7';
import { MONTH_MS, monthIndex } from './gametime.js?v=5d7b1cc7';
import { credit } from './credit.js?v=5d7b1cc7';
import { whyCushion } from './cashflow.js?v=5d7b1cc7';
import * as LD from './ladder.js?v=5d7b1cc7';
import { v1Line } from './v1lines.js?v=5d7b1cc7'; // 人物03：签到顶流时传媒店长说
import { addMsg } from './inbox.js?v=5d7b1cc7';
import { SEC_BY_ID } from '../config/secretaries.js?v=5d7b1cc7';
const DING = { 元气: '老板！我们签到{网红}啦！好厉害！', 妹系: '老板~签到{网红}啦！她好红的……不过你不许一直看她哦！', 知性: '顶流{网红}签下来了，合同我核过了。', 高冷: '{网红}，签了。', 绿茶: '{网红}签下来了呢……不过老板可不许只看她哦～', 傲娇: '哼，{网红}签了。顶流而已。', 清冷: '{网红}，签约完成。', 天然呆: '欸！{网红}要来我们公司了吗！', 妩媚: '{网红}签下来了呢，老板眼光真好……人家吃醋了。' };
/** 签到顶流时传媒店长说的话（人物03 V1台词「顶流」，没有她的按 8 种性格草稿）；没有店长返回 null */
export function dingLine(s, name, rnd = Math.random) { const who = holder(s, 'manager_media'); if (!isSec(who) || !s.secs || !s.secs[who]) return null; const ty = (SEC_BY_ID[who] || {}).type; return { who, text: v1Line('顶流', null, who, { 网红: name }, DING[ty] || DING.知性, rnd) }; }
export { M as MEDIA_CFG };

const MONTH_SEC = MONTH_MS / 1000; const r2 = (x) => Math.round(x * 100) / 100;
const K = M.kol; export const KOL_TIERS = K.tiers; export const TIER_BY_KEY = Object.fromEntries(K.tiers.map((x) => [x.key, x]));
export const media = (s) => { const x = (s.media = s.media || {}); x.kols = x.kols || []; x.seq = x.seq || 0; if (!('market' in x)) x.market = null; delete x.films; return x; };
const by = (s) => { const m = holder(s, 'manager_media'); return isSec(m) ? m : ''; };

/** 名额 = 等级 × 每级几个 */
export const slots = (s) => (s.inds.media ? (s.inds.media.level || 1) * K.slotPerLevel : 0);
export const signed = (s) => media(s).kols;
/** 现在样子能签的档（MCN 工作室：素人、小网红；15 级起腰部、头部；40 级起顶流） */
export const tiersFor = (s) => (s.inds.media ? K.tiers.filter((x) => x.look <= lookOf(s, 'media')) : []);
/** 设计125：传媒基础月净利 = 已签网红每月净利之和；full = 名额全签现在能签的最高档 */
export function mediaBase(s) {
  if (!s.inds.media) return { net: 0, full: 0 };
  const net = signed(s).reduce((a, k) => a + (TIER_BY_KEY[k.tier] ? TIER_BY_KEY[k.tier].net : 0), 0);
  return { net, full: Math.max(net, slots(s) * LD.kolTop(lookOf(s, 'media'))) };
}
/** 联动：有娱乐传媒，服装、餐饮 +5%（带货）；地产去化 +10%（宣发） */
export const mediaLink = (s, id) => (s.inds && s.inds.media ? M.link.inds[id] || 0 : 0);

// ---------- 签约市场：每天 0 点刷 6 位 ----------
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** 本地日期（手机时间 0 点换天）→ 'YYYY-M-D' */
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const hash = (str) => { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** 今天的市场（只出现当前样子能签的档次）；按日期 + 样子种子生成，同一天不变；签走的标 taken */
export function market(s, t) {
  const X = media(s); const day = dayKey(t); const look = s.inds.media ? lookOf(s, 'media') : 0;
  if (X.market && X.market.day === day && X.market.look === look) return X.market.list;
  const R = rng(hash(day + ':' + look + ':' + (s.createdAt || 0))); const tiers = tiersFor(s); const kinds = Object.keys(K.kinds); const used = new Set(signed(s).map((k) => k.name));
  const list = []; for (let i = 0; i < K.daily && tiers.length; i++) {
    const tier = tiers[Math.min(tiers.length - 1, Math.floor(Math.pow(R(), 0.8) * tiers.length))]; const kind = kinds[Math.floor(R() * kinds.length)];
    let name; for (let g = 0; g < 20; g++) { name = K.surnames[Math.floor(R() * K.surnames.length)] + K.given[Math.floor(R() * K.given.length)]; if (!used.has(name)) break; } used.add(name);
    const bios = K.bios[kind]; list.push({ i, name, kind, tier: tier.key, bio: bios[Math.floor(R() * bios.length)], taken: false });
  }
  /* 12-09：按生成那一刻（每天 0 点后第一次看）名额满没满——满了 6 位全是最高档；没满至少 1 位最高档（一个都没有就把档次最低的那位换成最高档）。白天签约 / 解约不重刷 */
  const full = !!tiers.length && signed(s).length >= slots(s); const top = tiers.length ? tiers[tiers.length - 1].key : null; const rank = (k) => tiers.findIndex((x) => x.key === k);
  if (top && full) list.forEach((c) => { c.tier = top; });
  else if (top && list.length && !list.some((c) => c.tier === top)) { let lo = 0; list.forEach((c, k) => { if (rank(c.tier) < rank(list[lo].tier)) lo = k; }); list[lo].tier = top; }
  X.market = { day, look, list, full }; return list;
}
/** 今天的市场生成时名额是不是满的（满了 = 全是最高档） */
export const marketFull = (s, t) => { market(s, t); return !!media(s).market.full; };
export function whyNotSign(s, c) {
  if (!s.inds.media) return '还没有传媒公司';
  if (!c || c.taken) return '已经签走了';
  const T = TIER_BY_KEY[c.tier]; if (!T) return '没有这一档';
  if (T.look > lookOf(s, 'media')) return '公司现在签不了这一档';
  if (signed(s).length >= slots(s)) return `名额满了（${slots(s)} 个），升一级多一个名额，或者先解约一位`;
  if ((s.company || 0) < T.sign) return '公司账户不够';
  { const w = whyCushion(s, T.sign); if (w) return w; }
  return null;
}
/** 签约：付签约费、占一个名额、永久有效；签顶流算大项目拍板（投入度 +1.2，设计128） */
export function sign(s, i, t) {
  const c = market(s, t)[i]; const why = whyNotSign(s, c); if (why) return { ok: false, why };
  const T = TIER_BY_KEY[c.tier];
  if (!pay(s, { wallet: 'company', cat: 'expand', amount: T.sign, by: by(s), party: c.name, note: `娱乐传媒 签约${T.name}「${c.name}」` }, t)) return { ok: false, why: '公司账户不够' };
  s.inds.media.spent = (s.inds.media.spent || 0) + T.sign;
  const X = media(s); X.seq += 1; const k = { id: X.seq, name: c.name, kind: c.kind, tier: c.tier, bio: c.bio, at: t }; X.kols.push(k); c.taken = true;
  let line = null; if (c.tier === 'ding') { credit(s, 'proj', 1, t); line = dingLine(s, c.name); if (line) addMsg(s, { kind: 'system', type: 'media', from: line.who, title: `签下顶流「${c.name}」`, body: `${SEC_BY_ID[line.who].name}：「${line.text}」` }, t); }
  return { ok: true, kol: k, line };
}
/** 解约：名额空出来，签约费不退 */
export function release(s, id) { const X = media(s); const i = X.kols.findIndex((k) => k.id === id); if (i < 0) return false; X.kols.splice(i, 1); return true; }

/** 每秒 / 离线：每个游戏月交文化事业建设费（广告收入 3%）；地产去化联动 */
export function tickMedia(s, t, revPerSec = 0) {
  if (!s.inds.media) return [];
  const X = media(s); s.flags.mediaReBoost = M.link.reSell;
  const dt = X.lastT != null ? Math.max(0, Math.min(t - X.lastT, 24 * 3600e3)) / 1000 : 0; X.lastT = t;
  X.adRev = (X.adRev || 0) + revPerSec * M.live.adShare * dt;
  const m = monthIndex(s, t); if (X.month == null) X.month = m;
  while (X.month < m) {
    X.month += 1; const at = s.createdAt + X.month * MONTH_MS; const fee = r2(X.adRev * M.live.cultureFee);
    if (fee >= 0.01) payTaxItem(s, { kind: '文化事业建设费', label: '直播广告', base: X.adRev, rate: M.live.cultureFee, amount: fee, note: '文化事业建设费（广告收入 3%）' }, at, isSec(holder(s, 'cfo')) ? holder(s, 'cfo') : '');
    X.adRev = 0;
  }
  return [];
}
export { MONTH_SEC };

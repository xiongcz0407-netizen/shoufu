// 设计139 第九节（开发2）：带秘书看比赛——开跑前选一位秘书，花 20 精力；赛前、赛后各一段剧情；夜场（22:30）过夜，跟出差过夜一样；早 / 午 / 晚场不过夜。
// 剧情：设计/剧情/看比赛_<id>.json（人物04，story_sync 的 WATCH_LIB），怎么拼见文件的 _说明：
//   赛前 pre[阶段]；赛后 post.result[结果] 一句 + post.stages[阶段] 一段；上海 / 摩纳哥 / 阿布扎比 / 冠军（锁定车队冠军那站，优先）用 special[站] 换掉赛前、赛后段；
//   夜场 night[阶段 1～5]（0 按 1）open + mid + end 各一段，用过记存档、用完轮回（照出差）。{站} = 城市名
import { whyEnergy, doEnergy } from './manage.js?v=4872b244';
import { isTraining } from './training.js?v=4872b244';
import { ensureSec, loveStage } from './secretary.js?v=4872b244';
import { addFavor, addLove } from './affection.js?v=4872b244';
import { WATCH_LIB } from '../config/story/index.js?v=4872b244';
import * as F from './f1api.js?v=4872b244';
export const WATCH_ENERGY = 20;
const w = (s) => { const x = (s.f1w = s.f1w || {}); x.go = x.go || {}; x.used = x.used || {}; x.rp = x.rp || {}; return x; };
/** 带秘书看一场（直播、重放一样）加多少好感 / 爱慕：设计还没定，现在都是 0；改这里两边一起变 */
export const WATCH_GAIN = { favor: 0, love: 0 };
export function watchGain(s, secId) { const g = { favor: WATCH_GAIN.favor, love: WATCH_GAIN.love }; if (g.favor) addFavor(s, secId, g.favor); if (g.love) addLove(s, secId, g.love); return g; }
export const keyOf = (season, n) => `${season}-${n}`;
export const isNight = F.isNight;
export const watchOf = (s, season, n) => w(s).go[keyOf(season, n)] || null;
export function whyWatch(s, secId, season, n, t = Date.now()) {
  if (!F.hasTeam(s)) return '还没有车队'; const S = F.season(s); if (!S || S.no !== season) return '不是这个赛季';
  if (t >= F.raceAt(S, n)) return '已经开跑了'; if (watchOf(s, season, n)) return '这站已经选好人了';
  if (!s.secs || !s.secs[secId]) return '没有这位秘书'; if (isTraining(s, secId)) return '她在上课';
  return whyEnergy(s, WATCH_ENERGY, t);
}
export function watch(s, secId, season, n, t = Date.now()) {
  const why = whyWatch(s, secId, season, n, t); if (why) return { ok: false, why };
  doEnergy(s, WATCH_ENERGY, t); const at = F.raceAt(F.season(s), n); const night = isNight(at);
  const go = w(s).go; go[keyOf(season, n)] = { sec: secId, night, played: {} };
  const ks = Object.keys(go); if (ks.length > 40) for (const k of ks.slice(0, ks.length - 40)) delete go[k];
  return { ok: true, night, gain: watchGain(s, secId) };
}
/** 这一段播过了吗（pre / post / night），没播过记上返回 true */
export function takePart(s, season, n, part) { const x = watchOf(s, season, n); if (!x || x.played[part]) return false; if (part === 'night' && !x.night) return false; x.played[part] = 1; return true; }

// ---------- 设计146 带秘书看重放：本赛季跑完的站；另记在 s.f1w.rp（key 跟直播分开，不占直播那站「已经选好人了」）；每次重放都重新选、都花 20 精力 ----------
export const replayOf = (s, season, n) => w(s).rp[keyOf(season, n)] || null;
/** 能不能重放这站：本赛季、已经跑完（正在直播的不行） */
export function whyReplayRace(s, season, n, t = Date.now()) {
  if (!F.hasTeam(s)) return '还没有车队'; const S = F.season(s); if (!S || S.no !== season) return '只能重放这个赛季的站';
  if (!(n >= 1 && n <= S.results.length) || t < F.raceEnd(S, n)) return '这站还没跑完'; return null;
}
export function whyReplay(s, secId, season, n, t = Date.now()) {
  const why = whyReplayRace(s, season, n, t); if (why) return why;
  if (!s.secs || !s.secs[secId]) return '没有这位秘书'; if (isTraining(s, secId)) return '她在上课';
  return whyEnergy(s, WATCH_ENERGY, t);
}
/** 开始重放：secId = null 不带秘书（清掉这站上次重放带的人）；带秘书花 20 精力、好感 / 爱慕跟看直播一样；这站原来是 22:30 夜场就过夜 */
export function replayWatch(s, secId, season, n, t = Date.now()) {
  const rp = w(s).rp; const k = keyOf(season, n);
  if (!secId) { const why = whyReplayRace(s, season, n, t); if (why) return { ok: false, why }; delete rp[k]; return { ok: true, sec: null }; }
  const why = whyReplay(s, secId, season, n, t); if (why) return { ok: false, why };
  doEnergy(s, WATCH_ENERGY, t); const night = isNight(F.raceAt(F.season(s), n));
  for (const x of Object.keys(rp)) if (!x.startsWith(`${season}-`)) delete rp[x];   // 换赛季以后上赛季的不留
  rp[k] = { sec: secId, night, played: {} };
  return { ok: true, sec: secId, night, gain: watchGain(s, secId) };
}
/** 重放这一段播过了吗（pre / post / night），没播过记上返回 true */
export function takeReplayPart(s, season, n, part) { const x = replayOf(s, season, n); if (!x || x.played[part]) return false; if (part === 'night' && !x.night) return false; x.played[part] = 1; return true; }

const pick = (a, rnd) => a[Math.floor(rnd() * a.length) % a.length];
/** 赛后那句看的结果：两台车里最好的（夺冠 1 / 领奖台 2～3 / 积分 4～10 / 没积分 11+ / 退赛 = 两台都退赛，或一台退赛另一台没积分） */
export function resultTier(me) {   // me = [{ pos, dnf }, { pos, dnf }]
  const fin = me.filter((x) => !x.dnf).map((x) => x.pos); const best = fin.length ? Math.min(...fin) : null;
  if (best == null) return '退赛'; if (me.some((x) => x.dnf) && best > 10) return '退赛';
  return best === 1 ? '夺冠' : best <= 3 ? '领奖台' : best <= 10 ? '积分' : '没积分';
}
/** 特别站：冠军（这站锁定）优先，其次上海 / 摩纳哥 / 阿布扎比 */
const SPECIAL = { 2: '上海', 8: '摩纳哥', 24: '阿布扎比' };
export function specialOf(s, n, lib) { const sp = (lib && lib.special) || {}; if (sp.冠军 && F.clinchedAt(s, n)) return '冠军'; const k = SPECIAL[n]; return k && sp[k] ? k : null; }
/** 这位秘书看这站的剧情：part = pre / post / night；返回 [行…]（{站} 已换）。me 只在 post 要 */
export function watchLines(s, secId, n, part, { me = null, rnd = Math.random } = {}) {
  const lib = WATCH_LIB[secId]; if (!lib) return [];
  const st = loveStage(ensureSec(s, secId).love || 0); const city = F.trackOf(n).city; const sub = (x) => (typeof x === 'string' ? x.replace(/\{站\}/g, city) : x);
  const sp = specialOf(s, n, lib);
  if (part === 'pre') return (sp ? lib.special[sp].pre : pick(lib.pre[String(st)] || lib.pre['0'], rnd)).map(sub);
  if (part === 'post') { const head = me ? [pick(lib.post.result[resultTier(me)], rnd)] : []; return [...head, ...(sp ? lib.special[sp].post : pick(lib.post.stages[String(st)] || lib.post.stages['0'], rnd))].map(sub); }
  // 夜场：open + mid + end 各一段，用过记存档，用完轮回
  const ns = String(Math.max(1, st)); const N = lib.night[ns]; const U = (w(s).used[secId] = w(s).used[secId] || {});
  const seg = (k) => { const key = `${ns}.${k}`; let used = U[key] || []; const all = N[k].map((_, i) => i); let left = all.filter((i) => !used.includes(i)); if (!left.length) { used = []; left = all; } const i = left[Math.floor(rnd() * left.length) % left.length]; U[key] = [...used, i]; return N[k][i]; };
  return [...seg('open'), ...seg('mid'), { morning: true }, ...seg('end')].map(sub);
}

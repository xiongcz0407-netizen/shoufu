// 设计122 首富结局（开发1）：升到「首富」（全球财富榜第一）那一刻播通用结局（#黑屏 前发射观礼台、后总裁办公室），
// 接着日程秘书（没有就爱慕最高的）播她的首富台词；其他已解锁的秘书之后第一次点开她时各播一次（s.flags.richSeen 记）
// 剧情：设计/剧情/首富结局.json（人物03）→ config/ending122.json
import END from '../config/ending122.json?v=5d7b1cc7' with { type: 'json' };
import { TITLES } from '../config/titles.js?v=5d7b1cc7';
import { scheduler } from './agenda.js?v=5d7b1cc7';
export { END as ENDING };

export const RICH_TITLE = TITLES.findIndex((x) => x.cond === 'globalTop');
export const isRich = (s) => (s.title || 0) >= RICH_TITLE && RICH_TITLE > 0;
/** 背景 key：json 里写「bg_office_3_总裁办公室」这种，assets 里是去掉中文的 bg_office_3 */
export const bgKey = (k) => String(k || '').replace(/_[^_a-zA-Z0-9][^_]*$/, '');
/** 结局的步骤（给 ui/scene.js playScene）：#黑屏 之后换 bg2 */
export function endingSteps() { const out = []; for (const x of END.ending.lines) { out.push(x); if (x === '#黑屏') out.push({ bg: bgKey(END.ending.bg2), sec: false }); } return out; }
/** 结局后接谁：日程秘书 → 爱慕最高的已解锁秘书 */
export function firstSec(s) { const sc = scheduler(s); if (sc && END[sc]) return sc; const ids = Object.keys(s.secs || {}).filter((id) => END[id]); ids.sort((a, b) => ((s.secs[b].love || 0) - (s.secs[a].love || 0))); return ids[0] || null; }
const seen = (s) => ((s.flags = s.flags || {}).richSeen = s.flags.richSeen || {});
/** 这位秘书的首富台词还没播过（首富以后、她有台词、她已解锁）：返回 lines，并记已播；播过 / 不该播返回 null */
export function takeSecLines(s, id) {
  if (!isRich(s) || !END[id] || !(s.secs && s.secs[id]) || seen(s)[id]) return null;
  seen(s)[id] = Date.now(); return END[id].lines.slice();
}
/** 结局播没播过 */
export const endingDone = (s) => !!(s.flags && s.flags.richEnding);
export const markEnding = (s, t) => { (s.flags = s.flags || {}).richEnding = t || Date.now(); };

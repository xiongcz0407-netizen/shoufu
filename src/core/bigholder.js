// 设计124（开发2）买满一只股票（每只最多 3%）时，秘书来告诉你「已经是 X 公司的大股东」：
// 谁说：坐「投资经理」的秘书；没人坐就日程秘书（陪着你、没职位的那位）；都没有就系统消息。台词按 8 种性格（stocks.json hold.bigLines），不写排第几。
// 一只股票只说一次（s.mkt.big[code]，卖掉再买满不再说）；走消息 + 弹框（界面从 s.mkt.bigPop 拿一次就清），不受「秘书只在看盘时间里说股票」限制。
import * as SK from './stocks.js?v=1bb4bdce';
import { capAdd } from './cap.js?v=1bb4bdce';
import { addMsg } from './inbox.js?v=1bb4bdce';
import { holder, isSec } from './posts.js?v=1bb4bdce';
import { scheduler } from './agenda.js?v=1bb4bdce';
import { SEC_BY_ID } from '../config/secretaries.js?v=1bb4bdce';
import { v1Line } from './v1lines.js?v=1bb4bdce';   // 人物03：按人写的大股东台词

const L = SK.HOLD.bigLines;
/** 谁来说：投资经理（秘书）→ 日程秘书 → 没人（''） */
export function teller(s) { const w = holder(s, 'invest'); if (isSec(w) && s.secs && s.secs[w]) return w; return scheduler(s) || ''; }
/** 人物03 V1台词「大股东」（按人、几句随机）；没有她的退回 8 种性格草稿 */
export const lineOf = (who, code, rnd = Math.random) => { const ty = (SEC_BY_ID[who] || {}).type; const name = SK.BY[code].name; return v1Line('大股东', null, who, { 股票: name }, (L[ty] || L['知性']).replace(/\{name\}/g, name), rnd); };
SK.addBigHook((s, code, t) => {
  const who = teller(s); const name = SK.BY[code].name; const line = who ? lineOf(who, code) : `已经是${name}的大股东了。`;
  addMsg(s, { kind: 'system', type: 'stock_big', from: who, title: `已成为${name}的大股东`, body: `${who ? `${SEC_BY_ID[who].name}：「${line}」\n` : ''}${name}买满了（每只最多持有总股本 ${SK.HOLD.maxPct * 100}%）。可以拿着每个月收分红，也可以卖掉。` }, t);
  capAdd(s, 'mkt.bigPop', (s.mkt.bigPop = s.mkt.bigPop || []), { code, who, line, t });
});
/** 界面：拿一次就清 */
export const takeBigPop = (s) => { const q = (s.mkt && s.mkt.bigPop) || []; if (s.mkt) s.mkt.bigPop = []; return q; };

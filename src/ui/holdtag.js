// 股票列表持有小标：长持（金色）/ 持仓（普通）/ 没有不标。窄屏只显示一个字
import * as SK from '../core/stocks.js?v=e05178b7';

const TXT = { long: ['长持', '长'], hold: ['持仓', '持'] };
export function holdTag(s, code) {
  const k = SK.holdKind(s, code); if (!k) return '';
  return `<i class="hold-tag ${k}"><span class="ht-full">${TXT[k][0]}</span><span class="ht-short">${TXT[k][1]}</span></i>`;
}

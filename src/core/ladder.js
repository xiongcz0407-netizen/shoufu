// 设计119 产业利润阶梯（开发1）：物流 / 科技 / 传媒 / 航天的每级基础净利、升级价、样子投资
// 只用配置（不 import economy），economy / logistics / tech / media / aerospace 都能 import
import LD from '../config/ladder.json?v=9b53c882' with { type: 'json' };
import LG from '../config/logistics.json?v=9b53c882' with { type: 'json' };
import T from '../config/tech.json?v=9b53c882' with { type: 'json' };
import M from '../config/media.json?v=9b53c882' with { type: 'json' };
export { LD as LADDER_CFG };

const lookAt = (cfg, level) => { let i = 0; cfg.looks.forEach((lv, k) => { if (level >= lv) i = k; }); return i; };
export const isLadder = (id) => !!LD[id] && typeof LD[id] === 'object' && 'fullYear' in LD[id];
/** 一份（一个网点 / 一个产品 / 一家公司）在 level 级、做满时的月基础净利 */
export const unitNet = (id, level) => LD[id].fullYear / 12 / LD[id].units * Math.max(0, Math.min(LD.maxLevel, level)) / LD.maxLevel;
/** 传媒：这个样子能签的最高档每月基础净利 */
export const kolTop = (look) => Math.max(...M.kol.tiers.filter((x) => x.look <= look).map((x) => x.net));
const mid = (cfg, look) => Math.round((cfg.looks[look] + ((cfg.looks[look + 1] ?? (LD.maxLevel + 1)) - 1)) / 2);
/** 这个样子一份的投资（换样子的差价用；物流 = 一个网点的开网点费，不含车） */
export function investAt(cfg, look) {
  const id = cfg.id; const n = LD.investMonths;
  if (id === 'media') return kolTop(look) * n * LD.media.investSlots;
  if (id === 'tech') return unitNet(id, mid(cfg, look)) * n * T.maxProducts[look];
  return unitNet(id, mid(cfg, look)) * n;
}
/** 升一级的价钱（不含车）：同一个样子 = 多出来的月基础净利 × 12 × 份数；换样子 = 投资差价 × 0.8 × 份数 */
export function upCost(cfg, level, branches = 1) {
  const id = cfg.id; const j = lookAt(cfg, level), k = lookAt(cfg, level + 1);
  const units = id === 'logistics' ? Math.max(1, branches) : 1;
  if (k !== j) return Math.ceil((investAt(cfg, k) - investAt(cfg, j)) * LD.lookUpRate * units);
  if (id === 'media') return Math.ceil(kolTop(j) * (LD.media.upPaybackMonths ?? LD.upPaybackMonths));
  const per = (unitNet(id, level + 1) - unitNet(id, level)) * LD.upPaybackMonths;
  return Math.ceil(per * (id === 'tech' ? T.maxProducts[j] : units));
}
/** 物流：一个网点在 level 级要几个运力单位、按这个样子的车配齐多少钱（含购置税） */
export function fleetUnitsAt(level) { return Math.ceil(level * LG.headsPerLevel / LG.fleet.headsPerUnit); }
export function fleetCostFor(look, unitsNeed) {
  const kind = LG.fleet.byLook[look] || 'truck'; const K = LG.fleet.kinds[kind]; const n = Math.max(0, Math.ceil(unitsNeed / K.units));
  return n * K.price * (1 + LG.fleet.purchaseTax / LG.fleet.vatDiv);
}

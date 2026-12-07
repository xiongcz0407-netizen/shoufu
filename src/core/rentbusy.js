// 设计137：约会 / 私密约会 / 出差用了哪件房、飞机、游艇，那一件这个游戏月不收租（不挡约会）。s.rentBusy = { 资产 id: 游戏月序号 }
import { monthIndex } from './gametime.js?v=e05178b7';
export function markUsed(s, id, t) { if (!id || !s || s.createdAt == null) return; (s.rentBusy = s.rentBusy || {})[id] = monthIndex(s, t); }
export const usedIn = (s, id, mi) => !!(s.rentBusy && s.rentBusy[id] === mi);

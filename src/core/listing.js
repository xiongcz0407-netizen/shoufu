// 设计117：上市整块去掉（上市流程、自己公司那只股票、减持、市值进身价）。只留几个空接口给老代码 / 老存档用，读档时把上市进度清掉
import { addLoadFix } from './loadfix.js?v=0f4123e7';
export const STAGE = {};
export const BOARDS = {};
export const listed = () => false;
export const marketCap = () => 0;
export const tick = () => [];
addLoadFix((s) => { if (!s) return; if (s.listing) delete s.listing; if (s.positions && s.positions.ipo) delete s.positions.ipo; }); // 坐投融资总监的秘书变成没职位

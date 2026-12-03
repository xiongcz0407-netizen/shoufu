// 人物03（V1.0.0）新台词取用（开发2 放共用处）：设计/剧情/V1台词.json → src/config/story/v1_lines.json（story_sync 的 V1_LINES）
// 每项 { <秘书id>: [句子…] }，几句里随机挑一句；没有这个 id（以后的新秘书）就用调用方给的 fallback（按 8 种性格写的草稿）。
// 占位：{股票} {判断} {项目} {网红}。开发2 用：大股东、赌石（看石 / 好绿 / 裂 / 帝王绿）；开发1 挂钩用：航天（发射成功 / 发射失败 / 首次回收 / 研发完成）、顶流。
import { V1_LINES } from '../config/story/index.js?v=9b53c882';

export const V1 = V1_LINES || {};
/** 这一类这位秘书的全部句子：cat 大股东 / 顶流，或 cat + sub（赌石.看石、航天.发射成功…）；没有 → [] */
export function v1List(cat, sub, who) { const c = V1[cat]; if (!c || !who) return []; const m = sub ? c[sub] : c; const a = m && m[who]; return Array.isArray(a) ? a : []; }
/** 占位换掉：vars = { 股票, 判断, 项目, 网红 } */
export const fill = (x, vars = {}) => String(x).replace(/\{(股票|判断|项目|网红)\}/g, (all, k) => (vars[k] != null ? vars[k] : all));
/** 随机一句（换好占位）；没有她的就 fallback（也换占位）；fallback 也没有返回 null */
export function v1Line(cat, sub, who, vars = {}, fallback = null, rnd = Math.random) {
  const a = v1List(cat, sub, who); if (a.length) return fill(a[Math.floor(rnd() * a.length)], vars);
  return fallback == null ? null : fill(fallback, vars);
}
/** 按顺序全部（赌石「帝王绿」第一次开出时播完）；没有她的就 [fallback] */
export function v1Seq(cat, sub, who, vars = {}, fallback = null) {
  const a = v1List(cat, sub, who); if (a.length) return a.map((x) => fill(x, vars));
  return fallback == null ? [] : [fill(fallback, vars)];
}
// 开发1 用法（航天 / 顶流）：v1Line('航天', '发射成功', 总经理id, {}, 草稿)；v1Line('航天', '研发完成', id, { 项目: '重型火箭首飞' }, 草稿)；v1Line('顶流', null, id, { 网红: name }, 草稿)

// 设计139 第六节（开发2）：赛道线的几何——闭合 Catmull-Rom 平滑、按长度取点（直播里的点按跑了多少圈放到线上）、SVG path
const N = 360;   // 每条赛道取多少个点
const CACHE = new Map();
function smooth(pts) {
  const n = pts.length; const out = [];
  const per = Math.max(4, Math.ceil(N / n));
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}
/** 一条赛道算好的线：{ pts（平滑后的点）, len（每个点到起点的累计长度）, total } */
export function geo(track) {
  const k = track.idx; if (CACHE.has(k)) return CACHE.get(k);
  const pts = smooth(track.pts); const len = [0];
  for (let i = 1; i <= pts.length; i++) { const a = pts[i - 1], b = pts[i % pts.length]; len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const g = { pts, len, total: len[pts.length] }; CACHE.set(k, g); return g;
}
/** 跑到这一圈的 frac（0～1）时在线上的位置 [x, y] */
export function pointAt(track, frac) {
  const g = geo(track); const d = ((frac % 1) + 1) % 1 * g.total; let lo = 0, hi = g.pts.length;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g.len[m] <= d) lo = m; else hi = m; }
  const a = g.pts[lo], b = g.pts[(lo + 1) % g.pts.length]; const seg = g.len[lo + 1] - g.len[lo] || 1; const u = (d - g.len[lo]) / seg;
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}
const f2 = (v) => Math.round(v * 10) / 10;
/** 闭合的 SVG path */
export const pathOf = (track) => { const g = geo(track); return `M${g.pts.map((p) => `${f2(p[0])},${f2(p[1])}`).join('L')}Z`; };
/** 起点线：起点的位置和跑的方向（单位向量） */
export function startOf(track) { const g = geo(track); const a = g.pts[0], b = g.pts[3]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x: a[0], y: a[1], dx: (b[0] - a[0]) / L, dy: (b[1] - a[1]) / L }; }

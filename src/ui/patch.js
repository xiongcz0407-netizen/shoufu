// 页面每秒 tick 都重画：先画到没挂上的 box，再只把内容变了的块换上去，没变的节点不动（图片不重新挂，不闪）。不 import 任何东西，方便测
/** 把 box 里新画的块换到 root 上：块数一样时只换内容变了的块（没变的节点不摘不挂，图片不闪）；块数不一样整页换 */
export function patchKids(root, box) {
  const olds = [...root.children]; const news = [...box.children];
  if (olds.length !== news.length) { root.replaceChildren(...news); return 'all'; }
  let n = 0;
  news.forEach((x, i) => { const o = olds[i]; if (o.outerHTML !== x.outerHTML) { o.replaceWith(x); n++; } });
  return n;
}

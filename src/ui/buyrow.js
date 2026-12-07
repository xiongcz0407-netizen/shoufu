// 资产页各页签「买东西」的入口：放在列表最上面（汇总下面、已有物品上面），一行排开，多了换行
import { h } from './dom.js?v=e05178b7';

/** btns：[[文字, 点了做什么], ...] */
export function buyRow(btns) {
  const row = h('div', 'as-buyrow');
  for (const [txt, fn] of btns) { const b = h('button', 'btn gold', txt); b.onclick = fn; row.appendChild(b); }
  return row;
}

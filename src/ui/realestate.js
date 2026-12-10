// 地产详情（公司 → 产业 → 地产，全屏）：土地市场 | 我的项目 | 持有物业；举牌在底部抽屉
import { openNegotiate } from './negotiate.js?v=5d7b1cc7'; // V2-07 谈地（开发2 的谈判）
import { bigBonus } from '../core/manage.js?v=5d7b1cc7';
import * as RE from '../core/realestate.js?v=5d7b1cc7';
import * as ST from '../core/staff.js?v=5d7b1cc7';
import * as PO from '../core/posts.js?v=5d7b1cc7';
import { SEC_BY_ID } from '../config/secretaries.js?v=5d7b1cc7';
import { fmtMoney, fmtDuration } from '../core/format.js?v=5d7b1cc7';
import { now } from '../core/clock.js?v=5d7b1cc7';
import { game } from '../game.js?v=5d7b1cc7';
import { h, openPanel, toast, liveRender } from './dom.js?v=5d7b1cc7';
import { openFull } from './shell.js?v=5d7b1cc7';
import { openHire, cityRows, bindCityRows, okToSpend } from './company.js?v=5d7b1cc7';
import { LOCK_WHY } from '../core/cashflow.js?v=5d7b1cc7';   // 设计112
import { CITY_IDS } from '../core/cities.js?v=5d7b1cc7';   // 设计92 小修：城市分公司（N/7）
import { openPost } from './posts.js?v=5d7b1cc7';
import { asset, hasAsset } from '../platform/assets.js?v=5d7b1cc7';
import { MONTH_MS } from '../core/gametime.js?v=5d7b1cc7';
import { gm } from '../core/calib.js?v=5d7b1cc7';
import * as LMK from '../core/landmark.js?v=5d7b1cc7'; // 设计130：持有物业也列地标
import { goLandmark } from './landmark.js?v=5d7b1cc7';
import { unitAmount } from './unitamt.js?v=5d7b1cc7';   // 设计103 补：出价上限用单位按钮
import { hint } from './guide.js?v=5d7b1cc7';
import { hintLater } from './guide2.js?v=5d7b1cc7';
import { confirmBox } from './confirm.js?v=5d7b1cc7'; // 设计143 上限超了先问

const C = RE.RE_CFG;
const city = (k) => C.cities[k].name;
const wan = (x) => fmtMoney(x);
let seg = 'market'; let citiesOpen = false;

export function openRealEstate() {
  const p = openFull('地产');
  const bar = h('div', 'seg-bar'); const body = h('div', 'page-body');
  p.body.append(bar, body);
  const draw = () => {
    const s = game.state; const t = now(); RE.refreshMarket(s, t);
    bar.innerHTML = '';
    for (const [k, name] of [['market', '土地市场'], ['projects', '我的项目'], ['held', '持有物业']]) {
      const n = k === 'projects' ? RE.activeProjects(s).length : k === 'held' ? RE.re(s).projects.filter((x) => x.stage === 'held').length + LMK.mine(s).length /* 设计130：算上地标 */ : RE.re(s).listings.filter((l) => l.status === 'open').length;
      const b = h('button', 'seg' + (k === seg ? ' on' : ''), `${name}${n ? ` <i class="segn">${n}</i>` : ''}`); b.onclick = () => { seg = k; draw(); }; bar.appendChild(b);
    }
    body.innerHTML = '';
    summary(body, s, t);
    if (seg === 'market') market(body, s, t); else if (seg === 'projects') projects(body, s, t); else held(body, s, t);
  };
  liveRender(body, draw, (fn) => game.onChange(fn));
  setTimeout(() => hint('realestate'), 400);
}

function summary(body, s, t) {
  const R = RE.re(s); const H = RE.heatOf(s); const act = RE.activeProjects(s);
  const esc = act.reduce((a, p) => a + p.escrow, 0);
  const mgr = PO.holder(s, 'manager_realestate');
  body.appendChild(h('div', 'sum-card', `<div><small>楼市</small><b class="${R.heat === 'hot' ? 'pos' : R.heat === 'cold' ? 'neg' : ''}">${H.name}</b></div>
    <div><small>在做项目</small><b>${act.length} / ${RE.maxProjects(s)}</b></div>
    <div><small>监管账户</small><b>${wan(esc)}</b></div>
    <div><small>项目公司在岗</small><b class="${ST.staffFactor(s, 'realestate') < 1 ? 'neg' : ''}">${ST.onDuty(s, 'realestate')} / ${ST.estTotal(s, 'realestate')}</b></div>`));
  const row = h('div', 'ind-btns');
  row.innerHTML = `<button class="btn mgr">地产经理：${PO.isSec(mgr) ? SEC_BY_ID[mgr].name : mgr ? '职业经理人' : '空缺'} ›</button><button class="btn hire">招聘${Object.keys(ST.shortage(s, 'realestate')).length ? '（缺人）' : ''}</button>`;
  row.querySelector('.mgr').onclick = () => openPost('manager_realestate');
  row.querySelector('.hire').onclick = () => openHire('realestate');
  body.appendChild(row);
  cityRows.ind = null; { const c = h('details', 'cities', `<summary class="tr-gain">城市分公司（${Object.keys(s.cities || {}).length}/${CITY_IDS.length}）：要在哪个城市拿地，先注册那里的分公司 ›</summary>${cityRows(s, null)}`); c.open = citiesOpen; c.ontoggle = () => { citiesOpen = c.open; }; bindCityRows(c, s, null, () => {}); body.appendChild(c); }
  body.appendChild(h('div', 'tr-gain', `去化率 = 楼市 ${Math.round(H.sell * 100)}% × 在岗 × 经理加成，现在约 <b>${Math.round(RE.sellRate(s) * 100)}%</b>。每个在做的项目一套班子（项目经理 1、工程 5、置业顾问 8、财务 2）；施工外包给总包，算成本不算员工。`));
}

const imgOf = (type) => { const k = `assets/ind/ind_realestate_${type === 'residential' ? 1 : 2}.webp`; return hasAsset(k) ? `<img class="ind-img" src="${asset(k)}" alt="">` : `<div class="ind-img ph">${C.types[type].name}</div>`; };

function market(body, s, t) {
  const R = RE.re(s); const open = R.listings.filter((l) => l.status === 'open');
  body.appendChild(h('div', 'tr-gain', `每个游戏月挂一批地（下一批 ${fmtDuration(((R.listMonth + 1) * MONTH_MS + s.createdAt - t) / 1000)} 后）。挂牌竞价：起拍价报名，别的开发商会举牌，最多 3 轮。<b>土地款只能用自有资金</b>（公司账户），成交另付契税 3% + 印花税。`));
  if (!open.length) body.appendChild(h('div', 'empty', '这个月的地都挂完了'));
  for (const l of open) {
    const T = C.types[l.type]; const poor = RE.whyNoMoney(s, l); /* 设计143：起拍价都付不起 → 灰卡，点开只能看 */
    const c = h('button', 'ind-card line' + (poor ? ' dim' : ''), `${imgOf(l.type)}<div class="ind-info"><div class="ind-name">${city(l.city)} · ${l.district}<small>${T.name}</small></div>
      <div class="ind-line">${T.use} ${l.landArea.toLocaleString()} ㎡ · 容积率 ${l.far} · 可建 ${l.gfa.toLocaleString()} ㎡</div>
      <div class="ind-line">起拍楼面价 ${l.floorPrice.toLocaleString()} 元/㎡ · 起拍 ${wan(l.start)}</div>
      <div class="ind-line">${l.leader === 'npc' ? `<span class="neg">${l.npcName} 举牌 ${wan(l.cur)}</span>` : l.leader === 'me' ? `<span class="pos">你最高 ${wan(l.cur)}</span>` : '还没人报名'}</div>${poor ? `<div class="ind-line neg">${poor}</div>` : ''}</div>`);
    c.onclick = () => openBid(l.id);
    body.appendChild(c);
  }
}

function openBid(id) {
  const p = openPanel('挂牌竞价'); hintLater('land');
  const render = () => {
    const s = game.state; const l = RE.re(s).listings.find((x) => x.id === id);
    if (!l || l.status !== 'open') { p.close(); return; }
    const T = C.types[l.type]; const first = l.leader == null;
    const opts = first ? [[0, `按起拍价报名 ${wan(l.start)}`]] : C.market.raiseStep.map((k) => [k, `加价 ${Math.round(k * 100)}%：${wan(Math.round(l.cur * (1 + k)))}`]);
    const est = RE.priceOf(s, { floorPrice: l.floorPrice, type: l.type });
    const mxB = RE.maxBid(s); const poor = RE.whyNoMoney(s, l); const noNego = RE.whyNoNego(s, id); /* 设计143 */
    p.body.innerHTML = `<div class="tr-gain re-maxbid">你最多能出 <b>${wan(mxB)}</b>（土地款 + 契税，只能用自有资金）${poor ? `<br><span class="neg">${poor}</span>` : ''}</div><div class="tr-gain">${city(l.city)} ${l.district} · ${T.name} · 可建 ${l.gfa.toLocaleString()} ㎡　预计售价约 ${est.toLocaleString()} 元/㎡，建安 ${T.buildCost} 元/㎡</div>
      <div class="sum-card"><div><small>现在最高</small><b>${l.leader ? wan(l.cur) : '—'}</b></div><div><small>谁</small><b>${l.leader === 'npc' ? l.npcName : l.leader === 'me' ? '你' : '没人'}</b></div>
      <div><small>折合楼面价</small><b>${Math.round(l.cur / l.gfa).toLocaleString()}</b></div><div><small>别人还能举几次</small><b>${C.market.npcRounds - l.npcRaises}</b></div></div>
      ${opts.map(([k, label]) => { const price = first ? l.start : Math.round(l.cur * (1 + k)); const why = RE.whyNotBid(s, l, price, now()); return `<button class="tr-course go" data-k="${k}" ${why ? 'disabled' : ''}><div><b>${label}</b><div class="tr-gain">${why || `成交要付 ${wan(RE.landTotal(price))}（含契税 3%、印花税）`}</div></div></button>`; }).join('')}
      ${poor ? '' : '<div class="sd-rec-title">出价上限</div><div class="re-max-ua"></div>'}<div class="ind-btns" style="margin-top:6px"><button class="btn re-up" style="flex:1" ${poor ? 'disabled' : ''}>定上限自动举牌</button></div>
      ${l.leader === 'npc' ? '<button class="btn quit" style="width:100%;margin-top:6px">不跟了</button>' : ''}
      <button class="btn re-nego" style="width:100%;margin-top:6px" ${noNego ? 'disabled' : ''}>找${l.npcName}私下谈（谈成它不举牌，按谈下来的价拿地）${noNego ? `<small>${noNego}</small>` : ''}</button>`;
    p.body.querySelectorAll('.go').forEach((b) => (b.onclick = async () => {
      { const l0 = RE.re(game.state).listings.find((x) => x.id === id); const price = l0.leader == null ? l0.start : Math.round(l0.cur * (1 + +b.dataset.k)); if (!(await okToSpend(game.state, RE.landTotal(price), '拿地'))) return; } /* 设计143：软锁 */
      const r = RE.bid(game.state, id, +b.dataset.k, now());
      if (!r.ok) { toast(r.why); return; }
      if (r.won) { toast(`拿下了！${r.project.name}，去办四证（${gm(C.time.permit)} 个游戏月）`, 3000, { top: true }); seg = 'projects'; game.changed(); game.save(); p.close(); return; }
      toast(`${l.npcName} 跟了：${wan(r.npc)}`); game.changed(); game.save(); render();
    }));
    /* 设计103 补：出价上限用单位按钮（万 / 十万 / 百万 / 千万 / 亿 + 只填数字），默认现价 × 1.15（不超过你能出的） */
    const ua = poor ? null : unitAmount({ max: () => RE.maxBid(game.state), overText: (m) => `你最多能出 ${wan(m)}` }); if (ua) { p.body.querySelector('.re-max-ua').appendChild(ua.el); ua.set(Math.max(0, Math.min(Math.round(l.cur * 1.15), mxB))); }
    const up = p.body.querySelector('.re-up'); if (up) up.onclick = async () => { let mx = ua ? ua.state().v : 0; const top = RE.maxBid(game.state); if (!(mx >= 1)) { toast('先填出价上限'); return; }
      if (mx > top) { if (!(await confirmBox({ title: '上限超过你能出的', body: `你最多能出 ${wan(top)}（土地款 + 契税，只能用自有资金），上限改成 ${wan(top)}？`, ok: `改成 ${wan(top)}`, cancel: '算了' }))) return; mx = top; ua.set(top); } /* 设计143 */
      if (!(await okToSpend(game.state, RE.landTotal(mx), '拿地'))) return;
      const r = RE.bidUpTo(game.state, id, mx, now()); if (!r.ok) { toast(r.why); return; } if (r.won) { toast(`拿下了！${r.project.name}，去办四证`, 3000, { top: true }); seg = 'projects'; game.changed(); game.save(); p.close(); return; } toast(r.stopped ? (r.atMax ? `到你能出的最高价了（现在 ${wan(r.cur)}），再加要先往公司账户补钱` : `到上限了，现在 ${wan(r.cur)}，${l.npcName}还在跟`) : '出价了', 3200); game.changed(); game.save(); render(); }; /* V2-09 */
    const ng = p.body.querySelector('.re-nego'); if (ng) ng.onclick = () => openNegotiate({ title: `跟${l.npcName}谈这块地`, who: l.npcName, fmt: (v) => wan(v), secs: Object.keys(s.secs), opts: { ...RE.landNegoOpts(s, id, null, bigBonus(s, 'deal') > 0), cap: RE.maxBid(s) }, capNote: '拿地只能用公司自有资金，含契税', onDone: async (res) => { if (res.deal == null) { render(); return; } if (!(await okToSpend(game.state, RE.landTotal(res.deal), '拿地'))) { render(); return; } const r = RE.winByDeal(game.state, id, res.deal, now()); if (!r.ok) { toast(r.why); render(); return; } toast(`谈成拿下：${r.project.name}（${wan(res.deal)}），去办四证`, 3000, { top: true }); seg = 'projects'; game.changed(); game.save(); p.close(); } }); /* V2-07 谈地 */
    const q = p.body.querySelector('.quit'); if (q) q.onclick = () => { RE.giveUp(game.state, id); toast(`这块地给了${l.npcName}`); game.changed(); p.close(); };
  };
  render();
}

const bar = (f) => `<div class="bar" style="margin-top:4px"><i style="width:${Math.max(0, Math.min(100, f * 100))}%"></i></div>`;
/** V2-09 住宅开工前定位：刚需 / 改善 / 豪宅（地段决定哪个最合适，秘书给建议） */
function openPosition(pid) {
  const s = game.state; const p = RE.re(s).projects.find((x) => x.id === pid); const D = C.decide; const P = openPanel(`${p.name} · 定位`);
  const ad = RE.posAdvice(s, p, () => ((pid * 7919) % 97) / 97);
  P.body.innerHTML = `<div class="tr-gain">${city(p.city)} ${p.district}，可建 ${p.gfa.toLocaleString()} ㎡。定位决定建安成本、售价和卖得快不快；地段跟定位对路去化 ×${D.fitSell}，不对路 ×${D.missSell}。</div>
    ${ad ? `<div class="tr-gain">💬 ${SEC_BY_ID[ad.sec] ? SEC_BY_ID[ad.sec].name : ''}：「这个地段，我看做${D.pos[ad.pos].name}。」</div>` : ''}
    ${Object.entries(D.pos).map(([k, v]) => { const why = RE.whyNotStart(s, p, k); return `<button class="tr-course pos-go" data-k="${k}" ${why ? 'disabled' : ''}><div><b>${v.name}</b><div class="tr-gain">建安 ×${v.build} · 售价 ×${v.price} · 去化 ×${v.sell}　开工预付 ${wan(Math.round(p.build * v.build * C.buildPrepay))}${why ? `<br><span class="sc-cond">${why}</span>` : ''}</div></div></button>`; }).join('')}`;
  P.body.querySelectorAll('.pos-go').forEach((b) => (b.onclick = () => { const r = RE.startBuild(game.state, pid, now(), b.dataset.k); if (!r.ok) { toast(r.why); return; } toast(`开工了（${D.pos[b.dataset.k].name}），开盘定价、营销方案在消息里定`, 3000); game.changed(); game.save(); P.close(); }));
}
function projects(body, s, t) {
  const list = RE.re(s).projects.filter((p) => p.stage !== 'held').slice().reverse();
  if (!list.length) body.appendChild(h('div', 'empty', '还没有项目，去「土地市场」拿地'));
  for (const p of list) {
    const T = C.types[p.type]; const left = p.at ? Math.max(0, (p.at - t) / 1000) : 0;
    const bm = RE.buildMonths(p) * MONTH_MS; const prog = p.stage === 'build' && p.buildEnd ? 1 - (p.buildEnd - t) / bm : null; // 建设进度
    let act = '';
    if (p.stage === 'ready') { const why0 = RE.whyNotStart(s, p); const why = why0 === LOCK_WHY ? null : why0; /* 设计112：要动工资的钱不灰，点了问 */ act = `<button class="btn gold start" ${why ? 'disabled' : ''}>开工（总包预付 50%：${wan(Math.round(p.build * C.buildPrepay))}）</button>${why ? `<div class="sc-cond">${why}</div>` : ''}`; }
    if (p.stage === 'built') act = `<div class="ind-btns"><button class="btn gold sell">开盘卖掉</button><button class="btn hold">自己持有收租（估值 ${wan(RE.totalInvest(p) * C.hold.valueK)}，年租约 ${wan(RE.totalInvest(p) * C.hold.valueK * RE.holdYield())}）</button></div>`;
    const R = p.result;
    const c = h('div', 'ind-card', `${imgOf(p.type)}<div class="ind-info"><div class="ind-name">${p.name}<small>${city(p.city)} · ${T.name} · ${p.gfa.toLocaleString()} ㎡</small></div>
      <div class="ind-line"><b>${RE.STAGE[p.stage]}</b>${p.stage === 'presale' || (p.stage === 'build' && p.batch) ? `（已开盘 ${p.batch}/${C.batches} 批）` : ''}${left ? `　下一步还剩 ${(left * 1000 / MONTH_MS).toFixed(1)} 个游戏月（${fmtDuration(left)}）` : ''}</div>${prog != null ? bar(Math.max(0, Math.min(1, prog))) : ''}
      <div class="ind-line">总投资 ${wan(RE.totalInvest(p))}（地 ${wan(p.land)} + 建安 ${wan(p.build)}）</div>
      ${p.dec ? `<div class="ind-line">${[p.dec.pos && `定位 ${C.decide.pos[p.dec.pos].name}${p.dec.pos === RE.bestPos(p) ? '（对路）' : ''}`, p.dec.price && C.decide.price[p.dec.price].name, p.dec.mkt && C.decide.mkt[p.dec.mkt].name].filter(Boolean).join(' · ')}${(p.pend || []).length ? `　<b class="neg">${p.pend.length} 件事等你拿主意（消息里）</b>` : ''}</div>` : ''}
      ${p.batch ? `<div class="ind-line">已售 ${p.sold.toLocaleString()} / ${p.gfa.toLocaleString()} ㎡ · 回款 ${wan(p.received)} · 监管 ${wan(p.escrow)}</div><div class="tr-gain">${p.batches.map((b, i) => `第${i + 1}批 ${b.area.toLocaleString()} ㎡ × ${b.price.toLocaleString()}（去化 ${Math.round(b.rate * 100)}%）`).join('；')}${p.tail ? `；尾盘特价 ${p.tail.area.toLocaleString()} ㎡ × ${p.tail.price.toLocaleString()}` : ''}</div>` : ''}
      ${R ? `<div class="tr-gain">清算：销售额 ${wan(R.sales)}，增值税 ${wan(R.vat)}，附加 ${wan(R.surcharge)}，土地增值税 ${R.latExempt ? '免征（普通住宅增值率 ≤ 20%，预征的退回）' : `${wan(R.lat)}（增值率 ${Math.round(R.latRatio * 100)}%，税率 ${Math.round(R.latRate * 100)}%）`}，所得税约 ${wan(R.citEst)}（进本季度）<br><b class="${R.net >= 0 ? 'pos' : 'neg'}">净赚约 ${wan(R.net)}（${(R.net / R.sales * 100).toFixed(1)}%）</b></div>` : ''}
      ${act}</div>`);
    const st = c.querySelector('.start'); if (st && p.type === 'residential') st.onclick = () => openPosition(p.id); /* V2-09 住宅开工先定位 */ else if (st) st.onclick = async () => { if (!(await okToSpend(game.state, Math.round(p.build * C.buildPrepay), `${p.name}开工预付`))) return; /* 设计112 */ const r = RE.startBuild(game.state, p.id, now()); if (!r.ok) toast(r.why); else { toast(`开工了，${RE.buildMonths(p)} 个游戏月竣工${C.types[p.type].canHold ? '' : `，满 ${gm(C.time.presaleFrom)} 个月开盘`}`); game.changed(); game.save(); } };
    const se = c.querySelector('.sell'); if (se) se.onclick = () => { const r = RE.chooseHold(game.state, p.id, false, now()); if (r.asked) toast('开盘定价、营销方案去消息中心定（没定的话停在这一步）', 2800); /* 设计147 */ game.changed(); game.save(); };
    const ho = c.querySelector('.hold'); if (ho) ho.onclick = () => { RE.chooseHold(game.state, p.id, true, now()); toast('转为持有，每个游戏月收租'); seg = 'held'; game.changed(); game.save(); };
    body.appendChild(c);
  }
}

function held(body, s) {
  const list = RE.re(s).projects.filter((p) => p.stage === 'held');
  body.appendChild(h('div', 'tr-gain', `商业综合体（企业家）竣工后可以不卖、自己持有：每个游戏月收租（年回报 ${+(RE.holdYield() * 100).toFixed(1)}% = 真实 ${C.hold.rentYield * 100}% × 4，游戏里赚钱快 4 倍），房产税按租金 12%，物业外包 10%；按估值算进身价。`));
  if (!list.length && !LMK.mine(s).length) body.appendChild(h('div', 'empty', '还没有持有的物业'));
  for (const p of list) {
    const rent = RE.holdRentMonth(p.value);
    body.appendChild(h('div', 'ind-card', `${imgOf(p.type)}<div class="ind-info"><div class="ind-name">${p.name}<small>${city(p.city)} · ${p.gfa.toLocaleString()} ㎡</small></div>
      <div class="ind-line">估值 ${wan(p.value)} · 月租 ${wan(rent)}</div><div class="ind-line">房产税 ${wan(rent * C.tax.propertyTaxRent)}/月 · 累计收租 ${wan(p.rentTotal || 0)}</div></div>`));
  }
  /* 设计130：下面列地标（公司持有），点了跳「资产 → 地标」那座（这里不放卖的按钮，只在资产页） */
  const own = LMK.mine(s); if (!own.length) return;
  body.appendChild(h('div', 'sd-rec-title', `地标（公司持有 ${own.length}）`));
  for (const id of own) {
    const x = LMK.LM[id]; const m = LMK.monthly(s, id); const k = `assets/landmark/${id}.webp`;
    const c = h('button', 'ind-card lm-held', `${hasAsset(k) ? `<img class="ind-img" src="${asset(k)}" alt="">` : `<div class="ind-img ph">${x.name}</div>`}<div class="ind-info"><div class="ind-name">${x.name}<small>${x.city}</small></div>
      <div class="ind-line">每月净收 ${fmtMoney(m.net)}<small>（收租 ${fmtMoney(m.rent)}，扣掉运营和房产税）</small></div><div class="ind-line">点开去「资产 → 地标」看</div></div>`);
    c.dataset.lm = id; c.onclick = () => goLandmark(id); body.appendChild(c);
  }
}

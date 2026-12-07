// 「公司 → 职位」（设计16 第六节、设计18 第四节 1）：组织架构图（你在最上，下面一排职位卡：头像 / 空缺 / 外包），
// 点职位卡 → 底部抽屉：选人（最适合的打星）、外包、撤职、授权额度、店长托管（月预算 + 回本期）、资产管家出租、看她的月报
import * as ADS from '../core/ads.js?v=e05178b7'; // V0.2.5 自动升级广告
import { SECRETARIES, SEC_BY_ID, ATTRS } from '../config/secretaries.js?v=e05178b7';
import { IND_BY_ID } from '../config/industries.js?v=e05178b7';
import * as PO from '../core/posts.js?v=e05178b7';
import * as MG from '../core/manage.js?v=e05178b7';
import { noteUp } from '../core/upnote.js?v=e05178b7'; // V0.2.5 升级框
import * as PW from '../core/postwork.js?v=e05178b7';
import * as T from '../core/training.js?v=e05178b7';
import { fmtMoney } from '../core/format.js?v=e05178b7';
import { asset, hasAsset } from '../platform/assets.js?v=e05178b7';
import { now } from '../core/clock.js?v=e05178b7';
import { game } from '../game.js?v=e05178b7';
import { h, openPanel, toast, liveRender } from './dom.js?v=e05178b7';
import { avatarKey } from './main-screen.js?v=e05178b7';
import { okToSpend } from './company.js?v=e05178b7'; // 设计136 加档先看可用余额
import { bizBattle } from '../core/rivalry.js?v=e05178b7'; // 设计137 职位卡
import { quotaMult } from '../core/luxury.js?v=e05178b7';
import { ability as jadeAbility } from '../core/jade.js?v=e05178b7';
import * as F1 from '../core/f1.js?v=e05178b7'; // 设计139 车队经理

const AN = Object.fromEntries(ATTRS.map((a) => [a.key, a.name]));
const icon = (k, cls = 'pc-ic') => (hasAsset(`assets/ui/${k}.webp`) ? `<img class="${cls}" src="${asset(`assets/ui/${k}.webp`)}" alt="">` : '');
const attrText = (key) => PO.postAttrs(key).map((a) => AN[a]).join(' + '); // 设计100：科技 / 娱乐传媒店长看别的属性
const BOOST = `对口 +${Math.round(((PO.POSTS_CFG.bestBoost || 1) - 1) * 100)}%`; // 设计99
/** V0.2.5（设计37 第三节）上任 / 换人：职位效率前 → 后（交接期过了以后的） */
const effAt = (s, key) => PO.power(s, key, now() + (PO.POSTS_CFG.handoverMin || 0) * 60e3 + 1);
const effSnap = (s, key) => { const id = PO.indOf(key); return { p: effAt(s, key), rev: id ? PO.managerRevMult(s, id) : 0, auto: id && s.inds[id] ? MG.autoEff(s, id) : 0 }; };
function effNote(s, key, who, a) {
  const id = PO.indOf(key); const kind = PO.kindOf(key); const pct = (x) => `${Math.round(x * 100)}%`; const fx = [];
  const nm = who === PO.OUT ? '外包' : `${SEC_BY_ID[who].name}（${attrText(key)} ${Math.round(PO.mainAttr(s, who, key))}）`;
  if (id && s.inds[id]) { fx.push(`${IND_BY_ID[id].name}营业额 +${pct(a.rev - 1)} → +${pct(PO.managerRevMult(s, id) - 1)}`); fx.push(`这条线自动经营效率 ${pct(a.auto)} → ${pct(MG.autoEff(s, id))}`); }
  else fx.push(`职位效率 ${pct(a.p)} → ${pct(effAt(s, key))}`);
  return { title: '上任', what: `${PO.postName(key)}：${nm}`, fx, next: who === PO.OUT ? '换成秘书能做得更好' : '她上课练属性，效率还能涨' };
}
/** 设计136：工资三档「月薪 ¥X（正常）」+ 加一档 / 降一档；加档先 okToSpend（按多出来的一个月工资），弹升级框写前 → 后 */
export function tierBlock(s, id, redraw) {
  const k = PO.payTier(s, id); const up = PO.tierPreview(s, id, 1); const dn = PO.tierPreview(s, id, -1);
  const el = h('div', 'pay-tier', `<div class="tr-gain">月薪 <b>${fmtMoney(PO.salaryOf(s, id))}</b>（${PO.tierName(k)}，效率 ×${PO.POSTS_CFG.pay.tiers[k][1]}）。工资三档：正常 ×1、高薪 ×2（效率 ×1.05）、顶薪 ×3（效率 ×1.1）。</div>
    <div class="ind-btns"><button class="btn gold t-up" ${up.ok ? '' : 'disabled'}>${up.ok ? `加一档（月薪 → ${fmtMoney(up.sal1)}，效率 ×${up.eff1}）` : '已经是顶薪'}</button><button class="btn t-dn" ${dn.ok ? '' : 'disabled'}>降一档</button></div>`);
  const go = async (d) => {
    const q = PO.tierPreview(s, id, d); if (!q.ok) { toast(q.why); return; }
    const nm = SEC_BY_ID[id].name;
    if (d > 0 && !(await okToSpend(s, q.extra, `给${nm}加到${PO.tierName(q.to)}（每月多 ${fmtMoney(q.extra)}）`))) return;
    PO.setTier(s, id, d);
    noteUp(s, { title: d > 0 ? '加薪' : '降薪', what: `${nm}：${PO.tierName(q.from)} → ${PO.tierName(q.to)}`, fx: [`月薪 ${fmtMoney(q.sal0)} → ${fmtMoney(q.sal1)}`, `效率 ×${q.eff0} → ×${q.eff1}`], next: q.to < 2 ? '再加一档效率还能涨' : '已经是顶薪' }, now());
    game.changed(); game.save(); redraw && redraw();
  };
  el.querySelector('.t-up').onclick = () => go(1); el.querySelector('.t-dn').onclick = () => go(-1);
  return el;
}
/** 设计137：职位卡写「她这个月替你做了什么、值多少钱」（没有「省」）；返回 [行, …]，红字的行以 '!' 开头 */
export function workLines(s, key, t = now()) {
  const kind = PO.kindOf(key); const st = PO.stat(s, key); const pc = (x) => `${Math.round(x * 1000) / 10}%`;
  if (kind === 'manager') return [`加成 +${pc(PO.managerBonus(s, PO.indOf(key)))}`, `本月替你多赚 ${fmtMoney(st.gain)}`];
  if (kind === 'cfo') return [`本月替你报税 ${st.filed} 笔、共 ${fmtMoney(st.filedAmt)}`, st.late >= 0.01 ? `!滞纳金 ${fmtMoney(st.late)}` : '没有滞纳金'];
  if (kind === 'steward') { const r = PW.rentSoFar(s, t); return [`出租 ${r.n} 件`, `本月预计租金 ${fmtMoney(r.month)}`]; }
  if (kind === 'invest') { const v = (s.mkt && s.mkt.mgr && s.mkt.mgr.value) || 0; return [`本月看盘提示 ${st.hints} 条`, v > 0 ? `投资账户代管 ${fmtMoney(v)}` : '没有代管']; }
  if (kind === 'collector') { const a = Math.round(jadeAbility(s)); return [`看石能力 ${a}`, ...(a >= 100 ? ['一眼看出真实价钱'] : [])]; }
  if (kind === 'f1') { const S = F1.season(s); return [`升套件少花 ${pc(F1.discount(s, t))}`, S ? `本赛季升了 ${S.upPts} 点、花了 ${fmtMoney(S.spent)}` : '还没开赛季']; } // 设计139
  if (kind === 'biz') return [`商战胜率 +${pc(bizBattle(s))}`, `配货额度 ×${(Math.round(quotaMult(s) * 100) / 100).toFixed(2)}`];
  return [];
}
const workHtml = (s, key) => workLines(s, key).map((x) => (x[0] === '!' ? `<small class="pc-gain neg">${x.slice(1)}</small>` : `<small class="pc-gain">${x}</small>`)).join('');
const lastReport = (s, key) => (s.inbox || []).find((m) => m.type === 'post_report' && m.data && m.data.key === key);

function card(s, key) {
  const kind = PO.kindOf(key); const who = PO.holder(s, key); const lk = PO.postLocked(s, key); const st = PO.stat(s, key);
  const c = h('button', 'post-card' + (lk ? ' locked' : '') + (who ? '' : ' vacant'));
  let body;
  if (lk) body = `<div class="pc-who">🔒</div><small>${lk}</small>`;
  else if (PO.isSec(who)) {
    const e = PO.efficiency(s, who, key, now());
    body = `<img class="pc-av" src="${asset(`assets/sec/${who}/${s.secs[who].outfit}.webp`)}" alt=""><div class="pc-who">${SEC_BY_ID[who].name}${PO.bestFor(who, key) ? ` ★<em class="pc-best">${BOOST}</em>` : ''}</div>
      <small>${attrText(key)} ${Math.round(PO.mainAttr(s, who, key))} · 效率 ${Math.round(e * 100)}%</small>
      <small>本事 ${Math.round(PO.power(s, key, now()) * 100)}${PO.bestFor(who, key) ? '（含对口）' : ''}</small>
      ${workHtml(s, key)}`; // 设计137
  } else if (who === PO.OUT) body = `${icon('icon_outsource', 'pc-av ic')}<div class="pc-who">外包</div><small>${PO.POSTS_CFG.outsource[kind].name}</small>`;
  else body = `<div class="pc-av ph">？</div><div class="pc-who">空缺</div><small>${kind === 'cfo' ? '税要你自己申报' : kind === 'manager' ? '你自己管' : kind === 'biz' ? '对手反击没预警' : kind === 'ipo' ? '融资自己谈' : '没人打理'}</small>`;
  c.innerHTML = `<div class="pc-head">${icon(PO.POSTS_CFG.posts[kind].icon)}<b>${PO.postName(key)}</b>${kind === 'manager' && PO.postMeta(s, key).host.on && who ? '<em class="pc-host">托管</em>' : ''}</div>${body}`;
  if (!lk) c.onclick = () => openPost(key);
  return c;
}

export function renderPosts(body, ctx) {
  const wrap = h('div'); body.appendChild(wrap);
  ctx.onCleanup(liveRender(wrap, () => {
    const s = game.state; wrap.innerHTML = '';
    const me = `assets/me/${avatarKey(s.title)}.webp`;
    wrap.appendChild(h('div', 'org-top', `${icon('icon_orgchart', 'org-ic')}<div class="org-boss">${hasAsset(me) ? `<img src="${asset(me)}" alt="">` : ''}<b>${s.bossName || '老板'}</b><small>${s.companyName || ''} 董事长</small></div>`));
    wrap.appendChild(h('div', 'org-line'));
    const grid = h('div', 'post-grid');
    for (const key of PO.postKeys(s)) grid.appendChild(card(s, key));
    wrap.appendChild(grid);
    const pay = Object.keys(s.secs).reduce((a, id) => a + PO.salaryOf(s, id), 0);
    wrap.appendChild(h('div', 'tr-gain', `秘书月薪合计 ${fmtMoney(pay)}（另付社保 30%），从公司账户发。每人同时只担一个职位；上课时效率减半，刚换人头 10 分钟减半。没人担任可以交给外包：代账公司（每月 2000，只报税）、职业经理人（拿利润 10%）、物业托管（不打折、不出租）。`));
  }, (fn) => game.onChange(fn), body));
}

/** 职位抽屉 */
export function openPost(key) {
  const kind = PO.kindOf(key);
  const p = openPanel(PO.postName(key));
  const render = () => {
    const s = game.state; const who = PO.holder(s, key); const m = PO.postMeta(s, key); const cfg = PO.POSTS_CFG.posts[kind];
    p.body.innerHTML = '';
    p.body.appendChild(h('div', 'tr-gain', ({ manager: `管这条线：总经理加成 = 本事 × 100%（本事 = ${attrText(key)} ÷ 100 × 效率，坐对口职位再 ×1.1），加在这条线的利润上；拉熟客护口碑；打开托管后按预算和回本期自己升级、开分店；每月经营月报。管理低于 30 每月可能出小事故。`, cfo: '自动申报纳税（没人管要你自己点申报，过期有滞纳金）；现金流预警；分红建议；智慧 ≥ 40 提醒小型微利企业线；智慧低于 30 申报偶尔算错要补税。', biz: '商务总监：带去商战胜率最多 +6%、谈收购价最多便宜 3%（看交际 + 魅力）；对手挖人、抢地时一半以上能提前稳住；找银行贷款利率低一点；名表 / 名包配货额度攒得快（交际 100 → ×1.3）。', steward: '有她在（秘书），闲置的豪宅、飞机、游艇自动出租：你住的那套、这个月拿去约会 / 出差的那件不租；租金月底进个人现金、代扣 20% 个税，她拿 5% 提成；维护费打折；卖东西议价到最高 80%；代办验资排队；每月资产月报。外包物业托管不出租。', invest: '投资经理：看盘（低于合理价提醒买满 3%、要跌提醒）；把钱交给她代管，按轮次买卖，赚了拿提成。看智慧，越高看得越多、越准。', collector: '收藏顾问：赌石看原石（看石能力 = 智慧，对口 ×1.1，100 一眼看出真实价钱）；古董代拍（交际越高对手少抬价）。', f1: '车队经理：看智慧 + 管理，谁都能坐（宋糖糖对口 ×1.1）。有预算就按冠军线把 6 个套件均衡升（先补离冠军线最远的），升同样点数少花 本事 × 15%（满分 15%）；空着就自己一个个点，原价。没有外包。'})[kind] + `<br>看「${attrText(key)}」；月薪 = 市场价（跟称号、属性走）× 工资档`));
    // 选人
    p.body.appendChild(h('div', 'sd-rec-title', '谁来当'));
    const list = h('div', 'pick-list');
    for (const c of SECRETARIES) {
      if (!s.secs[c.id]) continue;
      const cur = PO.postOfSec(s, c.id); const on = who === c.id;
      const b = h('button', 'pick' + (on ? ' on' : ''), `<img src="${asset(`assets/sec/${c.id}/${s.secs[c.id].outfit}.webp`)}" alt=""><div><b>${c.name}${PO.bestFor(c.id, key) ? ` <span class="star">★ ${BOOST}</span>` : ''}</b><small>${attrText(key)} ${Math.round(PO.mainAttr(s, c.id, key))}${T.isTraining(s, c.id) ? ' · 上课中' : ''}</small><small>${on ? '现在是她' : cur ? '在当' + PO.postName(cur) : '没职位'} · 月薪约 ${fmtMoney(salaryIf(s, c.id, key))}</small></div>`);
      b.onclick = () => { if (on) return; const b0 = effSnap(s, key); PO.assign(s, key, c.id, now()); noteUp(s, effNote(s, key, c.id, b0), now()); toast(`${c.name}当${PO.postName(key)}了`); game.changed(); game.save(); render(); };
      list.appendChild(b);
    }
    const out = PO.POSTS_CFG.outsource[kind];
    if (out) { // 设计139：车队经理没有外包
      const ob = h('button', 'pick' + (who === PO.OUT ? ' on' : ''), `${icon('icon_outsource', 'ic')}<div><b>外包：${out.name}</b><small>${kind === 'cfo' ? `每月 ${fmtMoney(out.fee)}，只报税不节税` : kind === 'biz' || kind === 'ipo' ? `每月 ${fmtMoney(out.fee)}，按本事 30 算` : kind === 'manager' ? '按管理 50 算，每月拿这条线利润的 10%' : kind === 'collector' ? `每月 ${fmtMoney(out.fee)}，只挂名：不代拍、不看石` : kind === 'invest' ? `每月 ${fmtMoney(out.fee)}，按智慧 50 算，不看盘提醒` : '维护费不打折、不帮你出租'}</small></div>`);
      ob.onclick = () => { const b0 = effSnap(s, key); PO.assign(s, key, PO.OUT, now()); noteUp(s, effNote(s, key, PO.OUT, b0), now()); game.changed(); game.save(); render(); };
      list.appendChild(ob);
    }
    { const lk = PO.postLocked(s, key); if (lk) { list.querySelectorAll('button').forEach((b) => { b.disabled = true; b.classList.add('locked'); }); list.before(h('div', 'tr-gain neg', `${lk}：${kind === 'manager' ? '开了第一家店才能派总经理' : '现在还不能安排'}`)); } } /* 设计58：还没开店，选人框灰掉 */
    p.body.appendChild(list);
    if (PO.isSec(who)) p.body.appendChild(tierBlock(s, who, render)); // 设计136
    if (who) { const x = h('button', 'btn', '撤职（空着）'); x.onclick = () => { PO.assign(s, key, null, now()); game.changed(); game.save(); render(); }; p.body.appendChild(x); }
    // 授权额度
    if (kind !== 'cfo' && who) {
      const steps = [1e4, 5e4, 1e5, 5e5, 1e6, 5e6, 1e7];
      p.body.appendChild(h('div', 'sd-rec-title', '授权额度（她一次能花的上限，超过来请示）'));
      const t = h('div', 'tabs'); for (const v of steps) { const b = h('button', 'tab' + (m.auth === v ? ' on' : ''), fmtMoney(v)); b.onclick = () => { m.auth = v; game.save(); render(); }; t.appendChild(b); }
      p.body.appendChild(t);
    }
    // 店长托管
    if (kind === 'manager' && who) {
      p.body.appendChild(h('div', 'sd-rec-title', '托管'));
      const sw = h('button', 'btn ' + (m.host.on ? 'gold' : ''), m.host.on ? '托管中（点一下关掉）' : '打开托管（她自己升级、开分店）');
      sw.onclick = () => { m.host.on = !m.host.on; game.save(); render(); };
      p.body.appendChild(sw);
      const bt = h('div', 'tabs'); for (const v of [5e4, 2e5, 1e6, 5e6, 2e7]) { const b = h('button', 'tab' + (m.host.budget === v ? ' on' : ''), `月预算 ${fmtMoney(v)}`); b.onclick = () => { m.host.budget = v; game.save(); render(); }; bt.appendChild(b); }
      const pt = h('div', 'tabs'); for (const v of [1, 3, 8, 24]) { const b = h('button', 'tab' + (m.host.paybackH === v ? ' on' : ''), `回本 ≤ ${v} 小时`); b.onclick = () => { m.host.paybackH = v; game.save(); render(); }; pt.appendChild(b); }
      p.body.append(bt, pt, h('div', 'tr-gain', `本月已花预算 ${fmtMoney(m.host.spent || 0)}；只花公司「可用余额」的钱（已经留够 2 个月工资房租）`));
    }
    // V0.2.5 自动升级广告（设计37 第二节 6）：默认开，跟托管放一起
    if (kind === 'manager' && who && ADS.isAdLine(s, PO.indOf(key))) {
      const id = PO.indOf(key); const on = ADS.autoOn(s, id);
      const sw = h('button', 'btn ' + (on ? 'gold' : ''), on ? '自动升级广告：开（点一下关掉）' : '自动升级广告：关（点一下打开）'); sw.onclick = () => { ADS.setAuto(s, id, !on); game.save(); render(); };
      p.body.append(sw, h('div', 'tr-gain', PO.isSec(who) ? '钱够（留够两个月工资）就自动升人流、口碑，先升便宜的；升了写进月报。' : '职业经理人只会发传单、点评运营：人流升到 +25%、口碑升到 60 为止。'));
    }
    // 设计137：资产管家出租（只读，自动出租）
    if (kind === 'steward') {
      const rows = PW.rentList(s, now());
      p.body.appendChild(h('div', 'sd-rec-title', '出租中的资产（自动）'));
      if (!PW.canRent(s)) p.body.appendChild(h('div', 'tr-gain', '要有资产管家（秘书）才出租；外包物业托管不出租。'));
      else if (!rows.length) p.body.appendChild(h('div', 'tr-gain', '还没有豪宅、飞机、游艇。买了以后她会自动出租。'));
      for (const x of rows) p.body.appendChild(h('div', 'tr-course', `<div style="flex:1"><b>${x.name}</b><div class="tr-gain">年租金约 ${fmtMoney(x.year)}（${x.kind === 'house' ? x.it.city : x.kind === 'plane' ? '托管包机' : '游艇包租'}）</div></div><em class="${x.on ? 'pos' : 'neg'}">${x.on ? '出租中' : x.home ? '自住' : '约会占用'}</em>`));
    }
    const rep = lastReport(s, key);
    if (rep) p.body.append(h('div', 'sd-rec-title', '上个月的汇报'), h('div', 'tr-gain', `<b>${rep.title}</b><br>${rep.body}`));
  };
  render();
}
/** 让她当这个职位大概多少月薪 */
function salaryIf(s, id, key) {
  const old = s.positions[key]; const oldPost = PO.postOfSec(s, id);
  if (oldPost) delete s.positions[oldPost]; s.positions[key] = id;
  const v = PO.marketSalary(s, id);
  delete s.positions[key]; if (old) s.positions[key] = old; if (oldPost) s.positions[oldPost] = id;
  return v;
}

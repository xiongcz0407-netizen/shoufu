// 设计146 F1 重放（开发2）：本赛季已经跑完的站（车队页「重放上一场」、历史记录每站「重放」）；画面跟直播共用 mountRace，顶上标「重放」、倍速 ×1 / ×4 / ×16（放的时候能换），能中途关掉。
// 每圈数据、结果都是核心现有的 F.laps / F.resultOf 按种子重算，不改存档：不加积分、不改积分榜、不发奖金、不播冠军剧情、不弹颁奖框。
// 带秘书看重放：开始前选一位或不带；20 精力、赛前 / 赛后一段（这站真实结果 + 她现在的爱慕阶段）、夜场过夜，跟看直播一样；记在 s.f1w.rp，跟直播分开
import * as F from '../core/f1api.js?v=5d7b1cc7';
import * as FW from '../core/f1watch.js?v=5d7b1cc7';
import { energy } from '../core/manage.js?v=5d7b1cc7';
import { SEC_BY_ID } from '../config/secretaries.js?v=5d7b1cc7';
import { game } from '../game.js?v=5d7b1cc7';
import { now } from '../core/clock.js?v=5d7b1cc7';
import { h, openPanel, toast } from './dom.js?v=5d7b1cc7';
import { openFull } from './shell.js?v=5d7b1cc7';
import { mountRace, openResult, playWatch } from './f1live.js?v=5d7b1cc7';
import { mountQuali } from './f1quali.js?v=5d7b1cc7';

export const SPEEDS = [1, 4, 16];
const secName = (id) => (SEC_BY_ID[id] ? SEC_BY_ID[id].name : id);
const stationName = (m) => `第 ${m.n} 站 ${m.track.city}`;

/** 重放的虚拟时钟：从开跑那刻起，按倍速走；换倍速从当前位置接着走 */
export function replayClock(at, speed = 1, real = () => Date.now()) {
  let base = real(), vt0 = at, sp = speed;
  return { now: () => vt0 + (real() - base) * sp, speed: () => sp, set(x) { const t = this.now(); base = real(); vt0 = t; sp = x; } };
}

/** 开始前：带谁看（也可以不带） */
export function openReplayPick(n, done) {
  const s = game.state; const t = now(); const m = F.raceMeta(s, n); const why = FW.whyReplayRace(s, m.season, n, t); if (why) { toast(why); return null; }
  const p = openPanel(`重放 · ${stationName(m)}`); const secs = Object.keys(s.secs || {}); const hasQ = !!F.qualiView(s, n);   // 设计151：有排位数据的可以先看排位；老比赛没有就直接正赛
  p.body.innerHTML = `<div class="tr-gain">重放${stationName(m)}（${m.track.name}${m.night ? '，原来是 22:30 夜场' : ''}）。不加积分、不改积分榜。可以带一位秘书一起看：花 ${FW.WATCH_ENERGY} 精力（现在 ${Math.floor(energy(s, t))}）；赛前、赛后各一段${m.night ? '；<b>夜场，看完在赛道边的酒店过夜</b>' : ''}。</div>
    <div class="f1-secs">${secs.map((id) => { const w = FW.whyReplay(s, id, m.season, n, t); return `<button class="tp-sec f1-sec" data-s="${id}" ${w ? 'disabled' : ''}><b>${secName(id)}</b>${w ? `<small>${w}</small>` : ''}</button>`; }).join('')}</div>
    ${hasQ ? '<label class="f1-rp-q"><input type="checkbox" class="f1-rp-qc" checked> 先看排位赛（不勾 = 跳过排位，直接看正赛）</label>' : ''}
    <button class="btn big f1-rp-solo" style="width:100%">不带秘书，直接看</button>`;
  const go = (secId) => { const withQ = hasQ && p.body.querySelector('.f1-rp-qc').checked; const r = FW.replayWatch(game.state, secId, m.season, n, now()); if (!r.ok) { toast(r.why); return; } game.changed(); game.save(); p.close(); done && done(); startReplay(n, 1, { quali: withQ }); };
  p.body.querySelectorAll('.f1-sec').forEach((b) => (b.onclick = () => go(b.dataset.s)));
  p.body.querySelector('.f1-rp-solo').onclick = () => go(null);
  return p;
}

/** 重放画面：设计151 先看排位赛（可以中途「跳过排位」），排位完直接接正赛（不等发车前那 5 分钟）；带了秘书正赛开始前播赛前一段；放完弹单站结果（标「重放」），关掉后赛后一段 / 夜场过夜。
 *  倍速一直是同一个，排位、正赛都管 */
let rpOpen = null;
export async function startReplay(n, speed = 1, { quali = false } = {}) {
  const s = game.state; const m = F.raceMeta(s, n); if (FW.whyReplayRace(s, m.season, n, now())) return null;
  if (rpOpen) rpOpen.close();
  const q = quali ? F.qualiView(s, n) : null; let sp = speed; let clk = null; let cur = null;
  const r = F.raceView(s, n, m.end + 1); if (!r) return null;
  const p = openFull(`重放 · 第 ${n} 站 · ${m.track.city}`, { onClose: () => { rpOpen = null; if (cur) cur.stop(); } }); rpOpen = p;
  const bar = (skip) => `<div class="f1-rp-bar"><b class="f1-rp-tag">重放</b>${skip ? '<button class="f1-rp-skip">跳过排位</button>' : ''}<span>倍速</span>${SPEEDS.map((x) => `<button class="f1-rp-sp${x === sp ? ' on' : ''}" data-x="${x}">×${x}</button>`).join('')}</div>`;
  const bindSp = () => p.body.querySelectorAll('.f1-rp-sp').forEach((b) => (b.onclick = () => { sp = +b.dataset.x; clk.set(sp); p.body.querySelectorAll('.f1-rp-sp').forEach((x) => x.classList.toggle('on', x === b)); }));
  const race = async () => {
    if (cur) cur.stop(); cur = null; if (!p.body.isConnected) return;
    if (FW.replayOf(s, m.season, n) && FW.takeReplayPart(s, m.season, n, 'pre')) { game.save(); await playWatch(s, n, 'pre', null, true); }
    if (!p.body.isConnected) return; p.body.classList.remove('f1-quali');
    clk = replayClock(m.at, sp); cur = mountRace(p, s, n, { clock: clk.now, r, top: bar(false), onDone: () => openResult(n, p, false, true) }); bindSp();
  };
  if (q) {
    clk = replayClock(q.sessions[0].start, sp); cur = mountQuali(p, s, n, { clock: clk.now, q, top: bar(true), onRace: race }); bindSp();
    p.body.querySelector('.f1-rp-skip').onclick = () => race();
  } else await race();
  return p;
}

// 设计146 F1 重放（开发2）：本赛季已经跑完的站（车队页「重放上一场」、历史记录每站「重放」）；画面跟直播共用 mountRace，顶上标「重放」、倍速 ×1 / ×4 / ×16（放的时候能换），能中途关掉。
// 每圈数据、结果都是核心现有的 F.laps / F.resultOf 按种子重算，不改存档：不加积分、不改积分榜、不发奖金、不播冠军剧情、不弹颁奖框。
// 带秘书看重放：开始前选一位或不带；20 精力、赛前 / 赛后一段（这站真实结果 + 她现在的爱慕阶段）、夜场过夜，跟看直播一样；记在 s.f1w.rp，跟直播分开
import * as F from '../core/f1api.js?v=0f4123e7';
import * as FW from '../core/f1watch.js?v=0f4123e7';
import { energy } from '../core/manage.js?v=0f4123e7';
import { SEC_BY_ID } from '../config/secretaries.js?v=0f4123e7';
import { game } from '../game.js?v=0f4123e7';
import { now } from '../core/clock.js?v=0f4123e7';
import { h, openPanel, toast } from './dom.js?v=0f4123e7';
import { openFull } from './shell.js?v=0f4123e7';
import { mountRace, openResult, playWatch } from './f1live.js?v=0f4123e7';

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
  const p = openPanel(`重放 · ${stationName(m)}`); const secs = Object.keys(s.secs || {});
  p.body.innerHTML = `<div class="tr-gain">重放${stationName(m)}（${m.track.name}${m.night ? '，原来是 22:30 夜场' : ''}）。不加积分、不改积分榜。可以带一位秘书一起看：花 ${FW.WATCH_ENERGY} 精力（现在 ${Math.floor(energy(s, t))}）；赛前、赛后各一段${m.night ? '；<b>夜场，看完在赛道边的酒店过夜</b>' : ''}。</div>
    <div class="f1-secs">${secs.map((id) => { const w = FW.whyReplay(s, id, m.season, n, t); return `<button class="tp-sec f1-sec" data-s="${id}" ${w ? 'disabled' : ''}><b>${secName(id)}</b>${w ? `<small>${w}</small>` : ''}</button>`; }).join('')}</div>
    <button class="btn big f1-rp-solo" style="width:100%">不带秘书，直接看</button>`;
  const go = (secId) => { const r = FW.replayWatch(game.state, secId, m.season, n, now()); if (!r.ok) { toast(r.why); return; } game.changed(); game.save(); p.close(); done && done(); startReplay(n); };
  p.body.querySelectorAll('.f1-sec').forEach((b) => (b.onclick = () => go(b.dataset.s)));
  p.body.querySelector('.f1-rp-solo').onclick = () => go(null);
  return p;
}

/** 重放画面：带了秘书先播赛前一段；放完弹单站结果（标「重放」），关掉后赛后一段 / 夜场过夜 */
let rpOpen = null;
export async function startReplay(n, speed = 1) {
  const s = game.state; const m = F.raceMeta(s, n); if (FW.whyReplayRace(s, m.season, n, now())) return null;
  if (rpOpen) rpOpen.close();
  if (FW.replayOf(s, m.season, n) && FW.takeReplayPart(s, m.season, n, 'pre')) { game.save(); await playWatch(s, n, 'pre', null, true); }
  const r = F.raceView(s, n, m.end + 1); if (!r) return null;
  const clk = replayClock(m.at, speed);
  const p = openFull(`重放 · 第 ${n} 站 · ${m.track.city}`, { onClose: () => { rpOpen = null; } }); rpOpen = p;
  const top = `<div class="f1-rp-bar"><b class="f1-rp-tag">重放</b><span>倍速</span>${SPEEDS.map((x) => `<button class="f1-rp-sp${x === speed ? ' on' : ''}" data-x="${x}">×${x}</button>`).join('')}</div>`;
  mountRace(p, s, n, { clock: clk.now, r, top, onDone: () => openResult(n, p, false, true) });
  p.body.querySelectorAll('.f1-rp-sp').forEach((b) => (b.onclick = () => { clk.set(+b.dataset.x); p.body.querySelectorAll('.f1-rp-sp').forEach((x) => x.classList.toggle('on', x === b)); }));
  return p;
}

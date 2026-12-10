// 第 2-16a 项：阶段二新功能第一次打开的提示（加进 guide.js 的 HINTS，只出一次）
import { HINTS, hint } from './guide.js?v=5d7b1cc7';
import { game } from '../game.js?v=5d7b1cc7';

Object.assign(HINTS, {
  land: '拿地是挂牌竞价：每次加 5%，开发商会跟。地款只能用公司自有资金（不能贷款），成交另交 3% 契税。拿到地先办四证，四证齐了才能开工、才能贷开发贷。',
  devloan: '开发贷只给四证齐全的地产项目，专款专用在这个项目上；预售款先还贷。利率比经营贷高，逾期罚息 1.5 倍、征信变差。',
  city: '第一次在一个城市开店，要先注册分公司（营业执照、税务登记，要等一会）。一线城市客单价高，但工资和房租也贵。',
  stocks: '股票用投资账户的钱买（个人现金先转进去），涨跌跟着大盘和新闻走。每只股票最多持有总股本 3%，买满就是大股东；所有持仓每个游戏月发一次分红，直接进个人账户。卖出交印花税，分红代扣个税，都进「财务 → 纳税」。派秘书看盘：她每 2.5 分钟看一次，最多 5 分钟一定有一条；低点至少 1 分钟后才到，提示上写「还能跟几分钟」，给的单 5 分钟内买进卖出。不想盯盘，交给投资经理（秘书职位）。',
  offshore: '香港和海外的房子到「老板」就能买，跟国内一样用个人现金付；当地对外国买家的税费照收，新加坡、澳洲、瑞士要先过当地审批。',
  auction: '拍卖会按场次开：预展时看拍品，开拍后出价或委托代拍。成交另付佣金；境外拍品还有进口税。收藏顾问能替你代拍，对手少抬价。',
  group: '集团架构：成立控股公司以后每条产业线一家子公司，企业所得税各算（各自能拿小型微利 5%），子公司之间分红免税；科技子公司能单独认定高新 15%；要上港股、纳斯达克先搭红筹架构。',
  installment: '收购可以分期：先付首付（30%，商务总监在任 20%）就能交割，余款 12 个游戏月每月底从公司账户付。逾期按日 0.05% 付违约金，连续 3 期付不上对方可以解除协议、收回股权。没付完的在资产负债表里记「应付股权转让款」。',
});

const seen = (key) => !!(game.state.flags.hints && game.state.flags.hints[key]);
/** 晚一点出（等界面画好），同一个提示只出一次；屏幕上已经有一个提示，就等它关了再出 */
const pending = new Set();
export function hintLater(key, ms = 400) {
  if (seen(key) || pending.has(key)) return; pending.add(key);
  const go = () => { if (seen(key)) { pending.delete(key); return; } if (document.querySelector('.hint')) { setTimeout(go, 1500); return; } hint(key); pending.delete(key); };
  setTimeout(go, ms);
}

// Generals' skill text (English for docs/generals.md, Korean for the in-game tooltip) built from the numbers in
// BALANCE.skills, so the text can never drift from the balance. docs/generals.md tables are regenerated from
// this file:  npx tsx scripts/gen-generals-doc.ts   (test/generals-doc.test.ts fails when the doc is stale)

import { BALANCE } from './balance';
import { KITS, kitText } from './kits';
import { KT } from './k';

const K = BALANCE.skills;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const B = BALANCE.boss;

export interface GeneralText {
  en: string; // skill, English (doc)
  ko: string; // skill, Korean (tooltip)
  fx: string; // what you see
}

export const GENERAL_TEXT: Record<string, GeneralText> = {
  // ancient
  caocao: {
    en: `간웅의 호령 (active ${K.caocao.cooldown}s): all allied units in his zone +${pct(K.caocao.haste)} attack speed for ${K.caocao.seconds}s`,
    ko: KT`간웅의 호령 (${K.caocao.cooldown}초마다): 같은 구역의 아군 전원 공격 속도 +${pct(K.caocao.haste)}, ${K.caocao.seconds}초`,
    fx: 'a black-and-gold dragon war banner unfurls above him, golden ripple rings spread across the zone',
  },
  guanyu: {
    en: `청룡언월도 (proc: every ${K.guanyu.every} hits): crescent sweep hits all enemies in a cone (range +${K.guanyu.reach}), x${K.guanyu.mult} damage`,
    ko: KT`청룡언월도 (${K.guanyu.every}번째 공격마다): 앞쪽 부채꼴 범위의 적 전부에게 ${K.guanyu.mult}배 피해`,
    fx: 'a green crescent slash shaped like a flying dragon, green sparks',
  },
  xiangyu: {
    en: `역발산기개세 (passive): every hit sweeps ALL enemies in his range in a 90-degree cone; 파부침주 (passive): the lower the castle HP, the harder he hits (up to +${Math.round(K.xiangyu.lowCastle * 100)}% at 0)`,
    ko: KT`역발산기개세 (상시): 공격마다 사거리 안 앞쪽 부채꼴의 적 전부를 벱니다 · 파부침주 (상시): 성 체력이 낮을수록 피해 증가 (성이 비면 +${Math.round(K.xiangyu.lowCastle * 100)}%)`,
    fx: 'a wide crescent sweep of steel and red wind in front of him on every hit',
  },
  lubu: {
    en: `천하무쌍 (passive + active ${K.lubu.cooldown}s): normal hits strike ${K.lubu.targets} targets; active = charge along the road (${K.lubu.chargeRange} tiles) for x${K.lubu.chargeMult} damage`,
    ko: KT`천하무쌍 (상시 + ${K.lubu.cooldown}초마다): 일반 공격이 적 ${K.lubu.targets}명을 동시에 공격, 발동 시 길을 따라 돌진해 ${K.lubu.chargeMult}배 피해`,
    fx: 'red horse afterimages along the charge line, crimson shockwave on impact',
  },
  zhouyu: {
    en: `적벽 화공 (active ${K.zhouyu.cooldown}s): 3 volleys of fire arrows along the road (x${K.zhouyu.mult} damage), burning ground for ${K.zhouyu.burnSeconds}s (${pct(K.zhouyu.burnDps)} of his attack per second)`,
    ko: KT`적벽 화공 (${K.zhouyu.cooldown}초마다): 길 한 구간에 불화살 일제 사격 (${K.zhouyu.mult}배 피해), ${K.zhouyu.burnSeconds}초 동안 불타는 땅`,
    fx: 'arc of flaming arrows, the road catches fire (flame tiles)',
  },
  yisunsin: {
    en: `천자총통 · 거북선 돌격 (active ${K.yisunsin.cooldown}s): an iron cannonball on the densest group in range (x${K.yisunsin.cannonMult} damage, radius ${K.yisunsin.cannonRadius}); every ${K.yisunsin.chargeEvery}th shot the turtle ship also rams down the road (${K.yisunsin.chargeRange} tiles, x${K.yisunsin.chargeMult} damage, pushes enemies back ${K.yisunsin.knockback} tiles)`,
    ko: KT`천자총통 · 거북선 돌격 (${K.yisunsin.cooldown}초마다): 적이 가장 몰린 곳에 쇠 포탄 (${K.yisunsin.cannonMult}배 범위 피해), ${K.yisunsin.chargeEvery}번째마다 거북선이 길을 따라 돌격해 ${K.yisunsin.chargeMult}배 피해 + 뒤로 밀침`,
    fx: 'a dark iron cannonball arcs from the ship and lands with a boom, smoke and dirt; the ship charge leaves a wake of spray and dust',
  },
  zhugeliang: {
    en: `팔진도 (active ${K.zhugeliang.cooldown}s): freezes all enemies in a large area (radius ${K.zhugeliang.radius}) for ${K.zhugeliang.seconds}s`,
    ko: KT`팔진도 (${K.zhugeliang.cooldown}초마다): 넓은 범위의 적 전부를 ${K.zhugeliang.seconds}초 동안 얼림`,
    fx: 'a glowing blue octagonal bagua diagram on the ground, rotating, enemies tinted blue',
  },
  // legend
  liubei: {
    en: `인덕 (passive): adjacent allies +${pct(K.liubei.allyDamage)} damage`,
    ko: KT`인덕 (상시): 주변 아군 피해량 +${pct(K.liubei.allyDamage)}`,
    fx: 'soft gold-green aura with drifting peach-blossom petals around him and buffed allies',
  },
  zhangliao: {
    en: `소요진 돌격 (passive): first ${K.zhangliao.seconds}s of each round damage x${K.zhangliao.mult}, hits slow enemies ${pct(K.zhangliao.slow)} for ${K.zhangliao.slowSeconds}s`,
    ko: KT`소요진 돌격 (상시): 라운드 시작 후 ${K.zhangliao.seconds}초 동안 피해 ${K.zhangliao.mult}배, 공격한 적을 느리게 함`,
    fx: 'storm of blue slashes, faint phantom horsemen silhouettes',
  },
  zhangfei: {
    en: `장판교 일갈 (active ${K.zhangfei.cooldown}s): roar stuns enemies in range for ${K.zhangfei.seconds}s`,
    ko: KT`장판교 일갈 (${K.zhangfei.cooldown}초마다): 범위 안의 적을 ${K.zhangfei.seconds}초 기절`,
    fx: 'expanding dark shockwave rings, screen shake, dust',
  },
  sunce: {
    en: `소패왕 (proc ${pct(K.sunce.chance)}): critical arrow x${K.sunce.mult} (crit-chance bonuses add to this chance)`,
    ko: KT`소패왕 (${pct(K.sunce.chance)} 확률): 치명타 화살, ${K.sunce.mult}배 피해 (치명타 확률 보너스도 이 확률에 더해짐)`,
    fx: 'golden-red arrow trail and a burst on impact',
  },
  zhaoyun: {
    en: `단기돌파 (passive): attacks pierce through all enemies within ${K.zhaoyun.width} tiles of the line`,
    ko: '단기돌파 (상시): 공격이 일직선의 적 전부를 관통',
    fx: 'silver spear dash line with white light streak',
  },
  machao: {
    en: `서량 철기 (passive): x${K.machao.mult} damage to elite, legend and boss enemies`,
    ko: KT`서량 철기 (상시): 정예·전설·보스 적에게 피해 ${K.machao.mult}배`,
    fx: 'a roaring lion-head phantom on each hit',
  },
  simayi: {
    en: `응시낭고 (active ${K.simayi.cooldown}s): marks enemies in area (radius ${K.simayi.radius}); marked take +${pct(K.simayi.vuln)} damage from everyone for ${K.simayi.seconds}s`,
    ko: KT`응시낭고 (${K.simayi.cooldown}초마다): 범위의 적에게 표식, 표식 대상은 ${K.simayi.seconds}초 동안 받는 피해 증가 +${pct(K.simayi.vuln)}`,
    fx: 'purple wolf-eye glyph floating above marked enemies',
  },
  luxun: {
    en: `이릉 화계 (proc ${pct(K.luxun.chance)}): sets the target burning (${pct(K.luxun.burnDps)} of his attack per second, ${K.luxun.burnSeconds}s), spreading to nearby enemies (chain up to ${K.luxun.chain})`,
    ko: KT`이릉 화계 (${pct(K.luxun.chance)} 확률): 화상이 주변 적에게 옮겨 붙음 (최대 ${K.luxun.chain}명 연쇄)`,
    fx: 'fire jumping between enemies like a chain',
  },
  // rare
  xiahoudun: {
    en: `발시담목 (passive): enemies below ${pct(K.xiahoudun.below)} HP are executed (not bosses)`,
    ko: KT`발시담목 (상시): 체력 ${pct(K.xiahoudun.below)} 미만의 적을 즉시 처치 (보스 제외)`,
    fx: 'big red X slash',
  },
  xuchu: {
    en: `호치 (passive): ${K.xuchu.cooldownMult}x slower attacks that hit x${K.xuchu.mult}, small knockback (${K.xuchu.knockback} tiles)`,
    ko: KT`호치 (상시): 공격은 ${K.xuchu.cooldownMult}배 느리지만 한 방이 ${K.xuchu.mult}배, 적을 조금 밀쳐냄`,
    fx: 'heavy ground crack under the target',
  },
  weiyan: {
    en: `자오곡 기습 (passive): targets the highest-HP enemy, +${pct(K.weiyan.mult - 1)} vs rare and above`,
    ko: KT`자오곡 기습 (상시): 체력이 가장 많은 적을 노림, 희귀 이상 적에게 피해 +${pct(K.weiyan.mult - 1)}`,
    fx: 'dark red diagonal slash with smoke',
  },
  ganning: {
    en: `금범적 (proc ${pct(K.ganning.chance)}): stun ${K.ganning.seconds}s`,
    ko: KT`금범적 (${pct(K.ganning.chance)} 확률): 적을 ${K.ganning.seconds}초 기절`,
    fx: 'golden bell ripple ring',
  },
  dianwei: {
    en: `쌍극 (passive): every attack hits ${K.dianwei.hits} times; the second hit deals ${pct(K.dianwei.second)}`,
    ko: KT`쌍극 (상시): 모든 공격이 ${K.dianwei.hits}번 적중 (두 번째는 ${pct(K.dianwei.second)} 피해)`,
    fx: 'two crossing halberd slashes (X), orange',
  },
  zhanghe: {
    en: `교병 (passive): +${pct(K.zhanghe.perStack)} damage per consecutive hit on the same target (max ${K.zhanghe.maxStacks})`,
    ko: KT`교병 (상시): 같은 적을 연속 공격할 때마다 피해 +${pct(K.zhanghe.perStack)} (최대 ${K.zhanghe.maxStacks}번)`,
    fx: 'stacking green spear marks on the target',
  },
  xuhuang: {
    en: `장구직입 (proc ${pct(K.xuhuang.chance)}): target takes +${pct(K.xuhuang.vuln)} damage for ${K.xuhuang.seconds}s`,
    ko: KT`장구직입 (${pct(K.xuhuang.chance)} 확률): 대상이 ${K.xuhuang.seconds}초 동안 받는 피해 증가 +${pct(K.xuhuang.vuln)}`,
    fx: 'axe crack with flying shards',
  },
  xiahouyuan: {
    en: `신속 (passive): +${pct(K.xiahouyuan.speed)} attack speed`,
    ko: KT`신속 (상시): 공격 속도 +${pct(K.xiahouyuan.speed)}`,
    fx: 'rapid thin blue arrow streaks',
  },
  huangzhong: {
    en: `백보천양 (passive + proc ${pct(K.huangzhong.chance)}): range +${K.huangzhong.range}, sniper crit x${K.huangzhong.mult} (crit-chance bonuses add to this chance)`,
    ko: KT`백보천양 (${pct(K.huangzhong.chance)} 확률): 사거리 +${K.huangzhong.range}, 먼 거리 저격 치명타 ${K.huangzhong.mult}배 피해 (치명타 확률 보너스도 이 확률에 더해짐)`,
    fx: 'golden piercing arrow with a bright flash',
  },
  taishici: {
    en: `신궁 (passive): each arrow splits to ${K.taishici.extra} extra targets (${pct(K.taishici.mult)} damage)`,
    ko: KT`신궁 (상시): 화살이 갈라져 적 ${K.taishici.extra}명을 추가로 맞힘 (${pct(K.taishici.mult)} 피해)`,
    fx: 'arrow splitting into three',
  },
  yanliang: {
    en: `하북 맹장 (passive): first hit on each enemy x${K.yanliang.mult}`,
    ko: KT`하북 맹장 (상시): 각 적에게 주는 첫 공격 피해 ${K.yanliang.mult}배`,
    fx: 'orange dust burst',
  },
  gongsunzan: {
    en: `백마의종 (active ${K.gongsunzan.cooldown}s): phantom white horsemen gallop along the road (${K.gongsunzan.range} tiles), x${K.gongsunzan.mult} damage`,
    ko: KT`백마의종 (${K.gongsunzan.cooldown}초마다): 백마 기병 환영이 길을 따라 달려 적에게 ${K.gongsunzan.mult}배 피해`,
    fx: 'white horse silhouettes galloping in a line',
  },
  sunjian: {
    en: `강동의 맹호 (passive): +${K.sunjian.coins} coin per enemy he kills (a clump shares it), at most +${K.sunjian.maxPerRound} a round for the team (more 손견 do not add)`,
    ko: KT`강동의 맹호 (상시): 적을 처치하면 팀 코인 +${K.sunjian.coins} (무리는 나눠서), 라운드당 팀 전체 최대 +${K.sunjian.maxPerRound} (손견이 여럿이어도 중복 안 됨)`,
    fx: 'tiger claw marks + a small coin pop',
  },
  lumeng: {
    en: `괄목상대 (passive): +${pct(K.lumeng.perRound)} damage per round survived (max +${pct(K.lumeng.max)})`,
    ko: KT`괄목상대 (상시): 살아남은 라운드마다 피해 +${pct(K.lumeng.perRound)} (최대 +${pct(K.lumeng.max)})`,
    fx: 'a glowing book page that brightens each round',
  },
  lusu: {
    en: `군량 지원 (passive): at round end the team gets +${K.lusu.coins} coins`,
    ko: KT`군량 지원 (상시): 라운드가 끝날 때 팀에 코인 +${K.lusu.coins}`,
    fx: 'grain sacks and a coin shower',
  },
  guojia: {
    en: `십승십패 (aura): enemies in range move ${pct(K.guojia.slow)} slower; next wave preview shows exact enemy counts`,
    ko: KT`십승십패 (오라): 범위 안 적의 이동 속도 -${pct(K.guojia.slow)}, 다음 웨이브의 정확한 적 수를 미리 보여 줌`,
    fx: 'ghostly green wind swirling from a folding fan',
  },
  // ---- 2026-10-27: 22 more generals
  // legend
  jiangwei: {
    en: `일기당천 (active ${K.jiangwei.cooldown}s): a spear thrust along a line (${K.jiangwei.len} tiles) for x${K.jiangwei.mult} damage, +${pct(K.xuhuang.vuln)} damage taken for ${K.jiangwei.breakSeconds}s`,
    ko: KT`일기당천 (${K.jiangwei.cooldown}초마다): 창으로 한 줄(${K.jiangwei.len}칸)을 꿰뚫어 ${K.jiangwei.mult}배 피해, ${K.jiangwei.breakSeconds}초 동안 받는 피해 증가 +${pct(K.xuhuang.vuln)}`,
    fx: 'a long blue spear streak through the line, cracked armor marks',
  },
  sunquan: {
    en: `강동의 주인 (passive): every bow ally in his zone (him too) +${pct(K.sunquan.bowBonus)} damage; his own hits x${K.sunquan.mult}`,
    ko: KT`강동의 주인 (상시): 같은 구역의 궁병·궁 장수 전원 피해 +${pct(K.sunquan.bowBonus)} (본인 포함), 본인 피해 ${K.sunquan.mult}배`,
    fx: 'purple-gold arrows',
  },
  jiaxu: {
    en: `독계 (active ${K.jiaxu.cooldown}s): a poison cloud on the thickest group (radius ${K.jiaxu.radius}): they take +${pct(K.simayi.vuln)} damage and lose ${pct(K.jiaxu.burnDps)} of his attack per second for ${K.jiaxu.seconds}s`,
    ko: KT`독계 (${K.jiaxu.cooldown}초마다): 적이 가장 몰린 곳에 독안개 (반경 ${K.jiaxu.radius}): ${K.jiaxu.seconds}초 동안 받는 피해 증가 +${pct(K.simayi.vuln)}, 초당 공격력의 ${pct(K.jiaxu.burnDps)} 독 피해`,
    fx: 'a sickly green cloud, skull wisps',
  },
  // rare
  pangde: {
    en: `결사 (passive): +${pct(K.pangde.base)} damage, up to +${pct(K.pangde.max)} more as the castle loses HP`,
    ko: KT`결사 (상시): 피해 +${pct(K.pangde.base)}, 성 체력이 줄수록 최대 +${pct(K.pangde.max)} 더`,
    fx: 'white-hot cavalry streaks',
  },
  caoren: {
    en: `철벽 (passive): every hit slows ${pct(K.caoren.slow)} for ${K.caoren.seconds}s; hits x${K.caoren.mult}`,
    ko: KT`철벽 (상시): 맞힌 적 전부 ${K.caoren.seconds}초 동안 ${pct(K.caoren.slow)} 감속, 피해 ${K.caoren.mult}배`,
    fx: 'grey shield ripple on the target',
  },
  xunyu: {
    en: `왕좌지재 (passive): allies in his 8 neighbours attack ${pct(K.xunyu.haste)} faster; his hits x${K.xunyu.mult}`,
    ko: KT`왕좌지재 (상시): 주변 8칸의 아군 공격 속도 +${pct(K.xunyu.haste)}, 본인 피해 ${K.xunyu.mult}배`,
    fx: 'soft gold glow on the neighbours',
  },
  pangtong: {
    en: `연환계 (passive): each hit runs along a chain to ${K.pangtong.link} more enemies nearby (${pct(K.pangtong.share)} damage); his hits x${K.pangtong.base}`,
    ko: KT`연환계 (상시): 공격이 사슬로 이어져 가까운 적 ${K.pangtong.link}명에게 ${pct(K.pangtong.share)} 피해, 평소 피해 ${K.pangtong.base}배`,
    fx: 'iron chain links between the enemies',
  },
  madai: {
    en: `기습 (passive): the first hit on each enemy stuns it ${K.madai.seconds}s; hits x${K.madai.mult}`,
    ko: KT`기습 (상시): 적마다 첫 공격에 ${K.madai.seconds}초 기절, 피해 ${K.madai.mult}배`,
    fx: 'a quick cut and a stun star',
  },
  yanyan: {
    en: `노익장 (passive): range +${K.yanyan.range}; hits x${K.yanyan.mult}`,
    ko: KT`노익장 (상시): 사거리 +${K.yanyan.range}, 피해 ${K.yanyan.mult}배`,
    fx: 'long arrows',
  },
  fazheng: {
    en: `정군산 계책 (active ${K.fazheng.cooldown}s): a burst on the nearest enemy's spot (radius ${K.fazheng.radius}) for x${K.fazheng.mult} damage, +${pct(K.fazheng.armor)} damage taken for ${K.fazheng.seconds}s; his hits x${K.fazheng.base}`,
    ko: KT`정군산 계책 (${K.fazheng.cooldown}초마다): 가장 가까운 적 주변 (반경 ${K.fazheng.radius})에 ${K.fazheng.mult}배 피해, ${K.fazheng.seconds}초 동안 받는 피해 증가 +${pct(K.fazheng.armor)}, 평소 피해 ${K.fazheng.base}배`,
    fx: 'a signal-flag flash and a purple burst',
  },
  zhoutai: {
    en: `호위 (passive): enemies he hit deal ${pct(1 - K.zhoutai.guard)} castle damage when they get through (not bosses); hits x${K.zhoutai.mult}`,
    ko: KT`호위 (상시): 그가 맞힌 적은 성에 닿아도 피해 ${pct(1 - K.zhoutai.guard)}만 줌 (보스 제외), 피해 ${K.zhoutai.mult}배`,
    fx: 'a red guard mark on the enemy',
  },
  huanggai: {
    en: `고육계 화공 (passive): every hit sets the target on fire for ${K.huanggai.burnSeconds}s (${pct(K.huanggai.burnDps)} of his attack per second); his hits x${K.huanggai.base}`,
    ko: KT`고육계 화공 (상시): 맞힌 적에 불을 붙임 (${K.huanggai.burnSeconds}초, 초당 공격력의 ${pct(K.huanggai.burnDps)}), 평소 피해 ${K.huanggai.base}배`,
    fx: 'flames on the target',
  },
  lingtong: {
    en: `결사대 (passive): never at a counter disadvantage (weak matchups deal full damage); hits x${K.lingtong.mult}`,
    ko: KT`결사대 (상시): 상성이 불리해도 피해가 줄지 않음, 피해 ${K.lingtong.mult}배`,
    fx: 'green spear thrust',
  },
  sunshangxiang: {
    en: `궁요희 (every ${K.sunshangxiang.every}th shot): ${K.sunshangxiang.extra} more arrows into the nearest other enemies (${pct(K.sunshangxiang.mult)} damage)`,
    ko: KT`궁요희 (${K.sunshangxiang.every}번째 공격마다): 가까운 다른 적 ${K.sunshangxiang.extra}명에게도 화살 (${pct(K.sunshangxiang.mult)} 피해)`,
    fx: 'a fan of pink arrows',
  },
  huaxiong: {
    en: `효용 (passive): +${pct(K.huaxiong.perKill)} damage per kill this round (max +${pct(K.huaxiong.max)}); his hits x${K.huaxiong.base}`,
    ko: KT`효용 (상시): 이번 라운드에 처치할 때마다 피해 +${pct(K.huaxiong.perKill)} (최대 +${pct(K.huaxiong.max)}), 평소 피해 ${K.huaxiong.base}배`,
    fx: 'a growing red aura',
  },
  gaoshun: {
    en: `함진영 (passive): his spear goes through ${K.gaoshun.pierce} more enemies, and every hit: +${pct(K.xuhuang.vuln)} damage taken for ${K.gaoshun.breakSeconds}s; hits x${K.gaoshun.mult}`,
    ko: KT`함진영 (상시): 창이 적 ${K.gaoshun.pierce}명을 더 꿰뚫고, 맞힌 적은 ${K.gaoshun.breakSeconds}초 동안 받는 피해 증가 +${pct(K.xuhuang.vuln)}, 피해 ${K.gaoshun.mult}배`,
    fx: 'shield-wall spear thrust, cracked armor',
  },
  zhangxiu: {
    en: `북지창왕 (passive): hits x${K.zhangxiu.base}, and x${K.zhangxiu.mult} more to enemies below ${pct(K.zhangxiu.below)} HP`,
    ko: KT`북지창왕 (상시): 피해 ${K.zhangxiu.base}배, 체력이 ${pct(K.zhangxiu.below)} 아래인 적에게는 ${K.zhangxiu.mult}배 더`,
    fx: 'silver spear flash',
  },
  wenchou: {
    en: `맹장 (passive): hits x${K.wenchou.base}; a kill bursts around the fallen enemy (radius ${K.wenchou.radius}, ${pct(K.wenchou.mult)} damage)`,
    ko: KT`맹장 (상시): 피해 ${K.wenchou.base}배, 적을 쓰러뜨리면 그 자리에서 충격파 (반경 ${K.wenchou.radius}, ${pct(K.wenchou.mult)} 피해)`,
    fx: 'a shockwave ring where the enemy fell',
  },
  mateng: {
    en: `서량철기 (proc ${pct(K.mateng.chance)}): a second full hit on the target; his hits x${K.mateng.base}`,
    ko: KT`서량철기 (${pct(K.mateng.chance)} 확률): 같은 적을 한 번 더 공격, 평소 피해 ${K.mateng.base}배`,
    fx: 'a double cavalry streak',
  },
  zhangren: {
    en: `낙봉파 매복 (passive): x${K.zhangren.mult} damage to strategist enemies; his hits x${K.zhangren.base}`,
    ko: KT`낙봉파 매복 (상시): 책략 적에게 ${K.zhangren.mult}배 피해, 평소 피해 ${K.zhangren.base}배`,
    fx: 'dark ambush arrows',
  },
  huangzu: {
    en: `현산 매복 (passive): x${K.huangzu.mult} damage to cavalry enemies; his hits x${K.huangzu.base}`,
    ko: KT`현산 매복 (상시): 기병 적에게 ${K.huangzu.mult}배 피해, 평소 피해 ${K.huangzu.base}배`,
    fx: 'arrows from cover',
  },
  chengong: {
    en: `지략 (passive): his splash is ${pct(K.chengong.splash - 1)} wider; hits x${K.chengong.mult}`,
    ko: KT`지략 (상시): 범위 공격 반경 +${pct(K.chengong.splash - 1)}, 피해 ${K.chengong.mult}배`,
    fx: 'a wide purple burst',
  },
};

/** Boss rules for the doc (same numbers as BALANCE.boss). */
// 2026-11-01: the generals of 조선 and 일본 (config/kits.ts)
for (const k of KITS) GENERAL_TEXT[k.id] = { ...kitText(k), fx: k.look };

export const BOSS_RULES_EN = [
  KT`Bosses take only **${pct(B.controlFactor)}** of any stop / freeze / stun / slow — both the duration and the strength (\`BALANCE.boss.controlFactor = ${B.controlFactor}\`). In the sim every control effect must go through \`applyControl()\`; it applies the factor and emits a \`resist\` event, shown as a small "보스 저항" text.`,
  'Bosses are **immune to execute** effects (instant kill below an HP threshold, "처형"): check `canExecute(enemy)` first.',
  `Counters are **${B.counterScale}x as strong** against a boss: the counter bonus or penalty of \`BALANCE.counter\` is multiplied by ${B.counterScale} (+60% -> +${Math.round(0.6 * B.counterScale * 100)}%, -40% -> -${Math.round(0.4 * B.counterScale * 100)}%), never below ${pct(B.counterFloor)} damage (\`BALANCE.boss.counterScale\`, \`counterFloor\`).`,
  KT`Examples: 제갈량's 팔진도 freezes a boss for ${+(K.zhugeliang.seconds * B.controlFactor).toFixed(2)} s instead of ${K.zhugeliang.seconds} s; 장비's roar stuns a boss for ${+(K.zhangfei.seconds * B.controlFactor).toFixed(2)} s; slows on a boss are ${pct(B.controlFactor)} as strong and last ${pct(B.controlFactor)} as long.`,
];

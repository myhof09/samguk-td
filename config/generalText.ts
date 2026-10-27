// Generals' skill text (English for docs/generals.md, Korean for the in-game tooltip) built from the numbers in
// BALANCE.skills, so the text can never drift from the balance. docs/generals.md tables are regenerated from
// this file:  npx tsx scripts/gen-generals-doc.ts   (test/generals-doc.test.ts fails when the doc is stale)

import { BALANCE } from './balance';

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
    ko: `간웅의 호령 (${K.caocao.cooldown}초마다): 같은 구역의 아군 전원 공격 속도 +${pct(K.caocao.haste)}, ${K.caocao.seconds}초`,
    fx: 'a black-and-gold dragon war banner unfurls above him, golden ripple rings spread across the zone',
  },
  guanyu: {
    en: `청룡언월도 (proc: every ${K.guanyu.every} hits): crescent sweep hits all enemies in a cone (range +${K.guanyu.reach}), x${K.guanyu.mult} damage`,
    ko: `청룡언월도 (${K.guanyu.every}번째 공격마다): 앞쪽 부채꼴 범위의 적 전부에게 ${K.guanyu.mult}배 피해`,
    fx: 'a green crescent slash shaped like a flying dragon, green sparks',
  },
  lubu: {
    en: `천하무쌍 (passive + active ${K.lubu.cooldown}s): normal hits strike ${K.lubu.targets} targets; active = charge along the road (${K.lubu.chargeRange} tiles) for x${K.lubu.chargeMult} damage`,
    ko: `천하무쌍 (상시 + ${K.lubu.cooldown}초마다): 일반 공격이 적 ${K.lubu.targets}명을 동시에 공격, 발동 시 길을 따라 돌진해 ${K.lubu.chargeMult}배 피해`,
    fx: 'red horse afterimages along the charge line, crimson shockwave on impact',
  },
  zhouyu: {
    en: `적벽 화공 (active ${K.zhouyu.cooldown}s): 3 volleys of fire arrows along the road (x${K.zhouyu.mult} damage), burning ground for ${K.zhouyu.burnSeconds}s (${pct(K.zhouyu.burnDps)} of his attack per second)`,
    ko: `적벽 화공 (${K.zhouyu.cooldown}초마다): 길 한 구간에 불화살 일제 사격 (${K.zhouyu.mult}배 피해), ${K.zhouyu.burnSeconds}초 동안 불타는 땅`,
    fx: 'arc of flaming arrows, the road catches fire (flame tiles)',
  },
  yisunsin: {
    en: `천자총통 · 거북선 돌격 (active ${K.yisunsin.cooldown}s): an iron cannonball on the densest group in range (x${K.yisunsin.cannonMult} damage, radius ${K.yisunsin.cannonRadius}); every ${K.yisunsin.chargeEvery}th shot the turtle ship also rams down the road (${K.yisunsin.chargeRange} tiles, x${K.yisunsin.chargeMult} damage, pushes enemies back ${K.yisunsin.knockback} tiles)`,
    ko: `천자총통 · 거북선 돌격 (${K.yisunsin.cooldown}초마다): 적이 가장 몰린 곳에 쇠 포탄 (${K.yisunsin.cannonMult}배 범위 피해), ${K.yisunsin.chargeEvery}번째마다 거북선이 길을 따라 돌격해 ${K.yisunsin.chargeMult}배 피해 + 뒤로 밀침`,
    fx: 'a dark iron cannonball arcs from the ship and lands with a boom, smoke and dirt; the ship charge leaves a wake of spray and dust',
  },
  zhugeliang: {
    en: `팔진도 (active ${K.zhugeliang.cooldown}s): freezes all enemies in a large area (radius ${K.zhugeliang.radius}) for ${K.zhugeliang.seconds}s`,
    ko: `팔진도 (${K.zhugeliang.cooldown}초마다): 넓은 범위의 적 전부를 ${K.zhugeliang.seconds}초 동안 얼림`,
    fx: 'a glowing blue octagonal bagua diagram on the ground, rotating, enemies tinted blue',
  },
  // legend
  liubei: {
    en: `인덕 (passive): adjacent allies +${pct(K.liubei.allyDamage)} damage`,
    ko: `인덕 (상시): 주변 아군 피해량 +${pct(K.liubei.allyDamage)}`,
    fx: 'soft gold-green aura with drifting peach-blossom petals around him and buffed allies',
  },
  zhangliao: {
    en: `소요진 돌격 (passive): first ${K.zhangliao.seconds}s of each round damage x${K.zhangliao.mult}, hits slow enemies ${pct(K.zhangliao.slow)} for ${K.zhangliao.slowSeconds}s`,
    ko: `소요진 돌격 (상시): 라운드 시작 후 ${K.zhangliao.seconds}초 동안 피해 ${K.zhangliao.mult}배, 공격한 적을 느리게 함`,
    fx: 'storm of blue slashes, faint phantom horsemen silhouettes',
  },
  zhangfei: {
    en: `장판교 일갈 (active ${K.zhangfei.cooldown}s): roar stuns enemies in range for ${K.zhangfei.seconds}s`,
    ko: `장판교 일갈 (${K.zhangfei.cooldown}초마다): 범위 안의 적을 ${K.zhangfei.seconds}초 기절`,
    fx: 'expanding dark shockwave rings, screen shake, dust',
  },
  sunce: {
    en: `소패왕 (proc ${pct(K.sunce.chance)}): critical arrow x${K.sunce.mult}`,
    ko: `소패왕 (${pct(K.sunce.chance)} 확률): 치명타 화살, ${K.sunce.mult}배 피해`,
    fx: 'golden-red arrow trail and a burst on impact',
  },
  zhaoyun: {
    en: `단기돌파 (passive): attacks pierce through all enemies within ${K.zhaoyun.width} tiles of the line`,
    ko: '단기돌파 (상시): 공격이 일직선의 적 전부를 관통',
    fx: 'silver spear dash line with white light streak',
  },
  machao: {
    en: `서량 철기 (passive): x${K.machao.mult} damage to elite, legend and boss enemies`,
    ko: `서량 철기 (상시): 정예·전설·보스 적에게 피해 ${K.machao.mult}배`,
    fx: 'a roaring lion-head phantom on each hit',
  },
  simayi: {
    en: `응시낭고 (active ${K.simayi.cooldown}s): marks enemies in area (radius ${K.simayi.radius}); marked take +${pct(K.simayi.vuln)} damage from everyone for ${K.simayi.seconds}s`,
    ko: `응시낭고 (${K.simayi.cooldown}초마다): 범위의 적에게 표식, 표식 대상은 ${K.simayi.seconds}초 동안 모든 피해 +${pct(K.simayi.vuln)}`,
    fx: 'purple wolf-eye glyph floating above marked enemies',
  },
  luxun: {
    en: `이릉 화계 (proc ${pct(K.luxun.chance)}): sets the target burning (${pct(K.luxun.burnDps)} of his attack per second, ${K.luxun.burnSeconds}s), spreading to nearby enemies (chain up to ${K.luxun.chain})`,
    ko: `이릉 화계 (${pct(K.luxun.chance)} 확률): 화상이 주변 적에게 옮겨 붙음 (최대 ${K.luxun.chain}명 연쇄)`,
    fx: 'fire jumping between enemies like a chain',
  },
  // rare
  xiahoudun: {
    en: `발시담목 (passive): enemies below ${pct(K.xiahoudun.below)} HP are executed (not bosses)`,
    ko: `발시담목 (상시): 체력 ${pct(K.xiahoudun.below)} 미만의 적을 즉시 처치 (보스 제외)`,
    fx: 'big red X slash',
  },
  xuchu: {
    en: `호치 (passive): ${K.xuchu.cooldownMult}x slower attacks that hit x${K.xuchu.mult}, small knockback (${K.xuchu.knockback} tiles)`,
    ko: `호치 (상시): 공격은 ${K.xuchu.cooldownMult}배 느리지만 한 방이 ${K.xuchu.mult}배, 적을 조금 밀쳐냄`,
    fx: 'heavy ground crack under the target',
  },
  weiyan: {
    en: `자오곡 기습 (passive): targets the highest-HP enemy, +${pct(K.weiyan.mult - 1)} vs rare and above`,
    ko: `자오곡 기습 (상시): 체력이 가장 많은 적을 노림, 희귀 이상 적에게 피해 +${pct(K.weiyan.mult - 1)}`,
    fx: 'dark red diagonal slash with smoke',
  },
  ganning: {
    en: `금범적 (proc ${pct(K.ganning.chance)}): stun ${K.ganning.seconds}s`,
    ko: `금범적 (${pct(K.ganning.chance)} 확률): 적을 ${K.ganning.seconds}초 기절`,
    fx: 'golden bell ripple ring',
  },
  dianwei: {
    en: `쌍극 (passive): every attack hits ${K.dianwei.hits} times; the second hit deals ${pct(K.dianwei.second)}`,
    ko: `쌍극 (상시): 모든 공격이 ${K.dianwei.hits}번 적중 (두 번째는 ${pct(K.dianwei.second)} 피해)`,
    fx: 'two crossing halberd slashes (X), orange',
  },
  zhanghe: {
    en: `교병 (passive): +${pct(K.zhanghe.perStack)} damage per consecutive hit on the same target (max ${K.zhanghe.maxStacks})`,
    ko: `교병 (상시): 같은 적을 연속 공격할 때마다 피해 +${pct(K.zhanghe.perStack)} (최대 ${K.zhanghe.maxStacks}번)`,
    fx: 'stacking green spear marks on the target',
  },
  xuhuang: {
    en: `장구직입 (proc ${pct(K.xuhuang.chance)}): armor break, target takes +${pct(K.xuhuang.vuln)} damage for ${K.xuhuang.seconds}s`,
    ko: `장구직입 (${pct(K.xuhuang.chance)} 확률): 방어 파괴, 대상이 ${K.xuhuang.seconds}초 동안 받는 피해 +${pct(K.xuhuang.vuln)}`,
    fx: 'axe crack with flying shards',
  },
  xiahouyuan: {
    en: `신속 (passive): +${pct(K.xiahouyuan.speed)} attack speed`,
    ko: `신속 (상시): 공격 속도 +${pct(K.xiahouyuan.speed)}`,
    fx: 'rapid thin blue arrow streaks',
  },
  huangzhong: {
    en: `백보천양 (passive + proc ${pct(K.huangzhong.chance)}): range +${K.huangzhong.range}, sniper crit x${K.huangzhong.mult}`,
    ko: `백보천양 (${pct(K.huangzhong.chance)} 확률): 사거리 +${K.huangzhong.range}, 먼 거리 저격 치명타 ${K.huangzhong.mult}배 피해`,
    fx: 'golden piercing arrow with a bright flash',
  },
  taishici: {
    en: `신궁 (passive): each arrow splits to ${K.taishici.extra} extra targets (${pct(K.taishici.mult)} damage)`,
    ko: `신궁 (상시): 화살이 갈라져 적 ${K.taishici.extra}명을 추가로 맞힘 (${pct(K.taishici.mult)} 피해)`,
    fx: 'arrow splitting into three',
  },
  yanliang: {
    en: `하북 맹장 (passive): first hit on each enemy x${K.yanliang.mult}`,
    ko: `하북 맹장 (상시): 각 적에게 주는 첫 공격 피해 ${K.yanliang.mult}배`,
    fx: 'orange dust burst',
  },
  gongsunzan: {
    en: `백마의종 (active ${K.gongsunzan.cooldown}s): phantom white horsemen gallop along the road (${K.gongsunzan.range} tiles), x${K.gongsunzan.mult} damage`,
    ko: `백마의종 (${K.gongsunzan.cooldown}초마다): 백마 기병 환영이 길을 따라 달려 적에게 ${K.gongsunzan.mult}배 피해`,
    fx: 'white horse silhouettes galloping in a line',
  },
  sunjian: {
    en: `강동의 호랑이 (passive): each kill gives +${K.sunjian.coins} coin(s) to the team`,
    ko: `강동의 호랑이 (상시): 적을 처치할 때마다 팀 코인 +${K.sunjian.coins}`,
    fx: 'tiger claw marks + a small coin pop',
  },
  lumeng: {
    en: `괄목상대 (passive): +${pct(K.lumeng.perRound)} damage per round survived (max +${pct(K.lumeng.max)})`,
    ko: `괄목상대 (상시): 살아남은 라운드마다 피해 +${pct(K.lumeng.perRound)} (최대 +${pct(K.lumeng.max)})`,
    fx: 'a glowing book page that brightens each round',
  },
  lusu: {
    en: `군량 지원 (passive): at round end the team gets +${K.lusu.coins} coins`,
    ko: `군량 지원 (상시): 라운드가 끝날 때 팀에 코인 +${K.lusu.coins}`,
    fx: 'grain sacks and a coin shower',
  },
  guojia: {
    en: `십승십패 (aura): enemies in range move ${pct(K.guojia.slow)} slower; next wave preview shows exact enemy counts`,
    ko: `십승십패 (오라): 범위 안 적의 이동 속도 -${pct(K.guojia.slow)}, 다음 웨이브의 정확한 적 수를 미리 보여 줌`,
    fx: 'ghostly green wind swirling from a folding fan',
  },
};

/** Boss rules for the doc (same numbers as BALANCE.boss). */
export const BOSS_RULES_EN = [
  `Bosses take only **${pct(B.controlFactor)}** of any stop / freeze / stun / slow — both the duration and the strength (\`BALANCE.boss.controlFactor = ${B.controlFactor}\`). In the sim every control effect must go through \`applyControl()\`; it applies the factor and emits a \`resist\` event, shown as a small "보스 저항" text.`,
  'Bosses are **immune to execute** effects (instant kill below an HP threshold, "처형"): check `canExecute(enemy)` first.',
  `Counters are **${B.counterScale}x as strong** against a boss: the counter bonus or penalty of \`BALANCE.counter\` is multiplied by ${B.counterScale} (+60% -> +${Math.round(0.6 * B.counterScale * 100)}%, -40% -> -${Math.round(0.4 * B.counterScale * 100)}%), never below ${pct(B.counterFloor)} damage (\`BALANCE.boss.counterScale\`, \`counterFloor\`).`,
  `Examples: 제갈량's 팔진도 freezes a boss for ${+(K.zhugeliang.seconds * B.controlFactor).toFixed(2)} s instead of ${K.zhugeliang.seconds} s; 장비's roar stuns a boss for ${+(K.zhangfei.seconds * B.controlFactor).toFixed(2)} s; slows on a boss are ${pct(B.controlFactor)} as strong and last ${pct(B.controlFactor)} as long.`,
];

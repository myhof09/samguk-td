// 증강 개인: each block's effect line (Korean / English) with a card's numbers. The card texts (src/data/aug-text/*.json)
// keep their numbers as {0} {1} ... in the order of these lines' numbers; the game fills them from the card's current
// blocks (cardNums), so a balance change never leaves a stale number in a text. Pure (no DOM).
import { type AugCard, DICE_LO, DICE_SPAN } from '../../config/augment';

const pct = (v: number) => `${Math.abs(v) < 0.01 ? Math.round(v * 10000) / 100 : Math.round(v * 1000) / 10}%`; // (under 1%: two decimals)
/** A multiplier of the hit: shown as a percent of it ("35%", "300%"; under 10%: one decimal). The texts' "x{i}" become
 *  "{i}%" at fill time (fillNums). X_STYLE 'raw' gives the old "x0.35" (the placeholder check: what kind each number is). */
let X_STYLE: 'pct' | 'raw' = 'pct';
const x = (v: number) => (X_STYLE === 'raw' ? `x${Math.round(v * 100) / 100}` : `${Math.abs(v) < 0.1 ? Math.round(v * 1000) / 10 : Math.round(v * 100)}%`);
/** A multiplier as a signed change from normal: x0.5 -> "-50%", x2.3 -> "+130%" (주사위: never "증가" for a range that drops). */
export const chg = (m: number) => `${m < 1 ? '-' : '+'}${pct(Math.abs(m - 1))}`;
/** Tiles and seconds: one decimal at most (0.255칸 -> 0.3칸). */
const r1 = (v: number) => Math.round(v * 10) / 10;
/** fn's FX lines with the multipliers as "x0.35" (what the texts' placeholders were written against). */
export function rawMultipliers<T>(fn: () => T): T {
  X_STYLE = 'raw';
  try {
    return fn();
  } finally {
    X_STYLE = 'pct';
  }
}
/** Each block's effect: Korean and English, with the card's numbers. */
export const FX: Record<string, (v: number, n?: number) => [string, string]> = {
  atk: (v) => [`공격력 +${pct(v)}`, `Attack +${pct(v)}`],
  aspd: (v) => [`공격 속도 +${pct(v)}`, `Attack speed +${pct(v)}`],
  crit: (v) => [`치명타 확률 +${pct(v)}`, `Crit chance +${pct(v)}`],
  critdmg: (v) => [`치명타 피해 +${pct(v)}`, `Crit damage +${pct(v)}`],
  final: (v) => [`모든 피해 +${pct(v)}`, `All damage +${pct(v)}`],
  arrows: (v) => [`한 번에 쏘는 화살 +${v}발`, `+${v} arrows per volley`], // (a fraction: its hint is added where it is shown: fracHint)
  split: (v) => [`적중하면 화살 ${v}개가 갈라져 주변 적에게 (각 50%)`, `On hit, ${v} arrows split to nearby enemies (50% each)`],
  pierce: (v) => [`화살이 적 ${v}명을 더 관통 (관통마다 80%)`, `Arrows pierce ${v} more enemies (80% each)`],
  bounce: (v) => [`화살이 다른 적에게 ${v}번 튕김 (튕길 때마다 70%)`, `Arrows bounce to ${v} more enemies (70% each)`],
  boomerang: (v) => [`화살이 돌아오며 한 번 더 적중 (${x(v)})`, `Arrows return and hit again (${x(v)})`],
  homing: (v) => [`목표가 사라지면 새 목표를 찾아가고, 피해 +${pct(v)}`, `Arrows find a new target if theirs is gone, damage +${pct(v)}`],
  burst: (v) => [`연노: 공격마다 3연발 (각 ${x(v)}), 라운드 동안 공격 속도가 점점 빨라짐`, `Repeating crossbow: each attack fires 3 shots (${x(v)} each); attack speed builds up during a round`],
  rain: (v, n) => [`화살비: 화살 ${n}발마다 주변에 화살비 (${x(v)})`, `Arrow rain: every ${n}th arrow rains on an area (${x(v)})`],
  giant: (v, n) => [`화살 ${n}발마다 날아가며 커지는 거대 화살 (${x(v)}, 모두 관통)`, `Every ${n}th arrow is a giant arrow that grows as it flies (${x(v)}, pierces all)`],
  twin: (v) => [`쌍궁: 두 번째 활이 다른 적을 쏨 (${x(v)})`, `Twin bows: a second bow shoots another enemy (${x(v)})`],
  store: (v, n) => [`초선차전: 맞힌 화살을 모아 ${n}발이 되면 한꺼번에 되쏨 (각 ${x(v)})`, `Straw boats: hit arrows are stored; at ${n} they all fire back (${x(v)} each)`],
  fan: (v) => [`갈라지는 화살 피해 +${pct(v)}`, `Split arrows deal +${pct(v)}`],
  beam: (v, n) => [`천궁 광선: ${n}초마다 전장을 쓸고 지나가는 광선 (${x(v)}씩 계속)`, `Heavenly beam: every ${n}s a laser sweeps the field (${x(v)} per tick)`],
  railgun: (v, n) => [`레일건: ${n}초마다 충전 후 맵 끝까지 꿰뚫는 일격 (${x(v)})`, `Railgun: every ${n}s a charged shot pierces the whole map (${x(v)})`],
  lasernet: (v) => [`광선 그물: 방금 맞힌 적들 사이를 광선이 이음 (${x(v)}씩 계속)`, `Laser net: lasers link recently hit enemies (${x(v)} per tick)`],
  meteor: (v, n) => [`유성우: ${n}초마다 적이 가장 많은 곳에 유성 (${x(v)})`, `Meteor shower: every ${n}s meteors hit the densest spots (${x(v)})`],
  dragon: (v, n) => [`용 화살: ${n}초마다 용이 적 사이를 누비며 물어뜯음 (적마다 ${x(v)})`, `Dragon arrow: every ${n}s a dragon weaves through enemies (${x(v)} each)`],
  phoenix: (v, n) => [`불새: 치명타 ${n}번마다 불새가 맵을 가로지름 (${x(v)})`, `Phoenix: every ${n}th crit a phoenix crosses the map (${x(v)})`],
  tornado: (v, n) => [`회오리: ${n}초마다 적을 빨아들이는 회오리 (${x(v)}씩 계속)`, `Tornado: every ${n}s a tornado pulls enemies in (${x(v)} per tick)`],
  blackhole: (v, n) => [`블랙홀: 화살 ${n}발마다 적을 모은 뒤 터짐 (${x(v)})`, `Black hole: every ${n}th arrow gathers enemies, then bursts (${x(v)})`],
  orbs: (v, n) => [`궤도 구슬 ${n}개가 성 주위를 돌며 적을 침 (${x(v)})`, `${n} orbs circle the castle and strike enemies (${x(v)})`],
  shadow: (v) => [`그림자 궁수: 분신이 함께 쏨 (${x(v)}, 모양 효과도 같이)`, `Shadow archer: a clone shoots too (${x(v)}, with the same arrow shapes)`],
  pillar: (v, n) => [`번개 기둥: ${n}초마다 가장 강한 적에게 번개 (${x(v)})`, `Lightning pillar: every ${n}s lightning strikes the strongest enemy (${x(v)})`],
  skystrike: (v, n) => [`천뢰: ${n}초마다 하늘의 번개가 무작위 적을 강타 (${x(v)})`, `Heaven's thunder: every ${n}s a bolt from the sky strikes a random enemy (${x(v)})`],
  storm: (v, n) => [`뇌우: ${n}라운드마다 3초 동안 맵 전체에 번개 폭풍 (번개마다 ${x(v)})`, `Thunderstorm: every ${n} rounds a 3s storm of bolts over the whole map (${x(v)} each)`],
  chakram: (v, n) => [`차크람: ${n}초마다 길을 따라 날아갔다 돌아옴 (오갈 때마다 ${x(v)})`, `Chakram: every ${n}s a chakram flies along the road and back (${x(v)} each way)`],
  quake: (v, n) => [`지진 균열: ${n}초마다 길을 따라 땅이 갈라짐 (${x(v)}, 잠깐 기절)`, `Ground crack: every ${n}s the road cracks open (${x(v)}, brief stun)`],
  burn: (v) => [`적벽: 맞은 적이 3초 동안 불탐 (초당 적중 피해의 ${pct(v)}), 불탄 채 죽으면 옮겨붙음`, `Red Cliffs fire: hit enemies burn for 3s (${pct(v)} of the hit per second); it spreads when they die`],
  link: (v, n) => [`연환계: 적 ${n}명을 묶어 한 명이 받은 피해의 ${pct(v)}를 나머지도 받음`, `Chain links: ${n} enemies are linked; each takes ${pct(v)} of the damage dealt to another`],
  critbolt: (v) => [`치명타가 번개로 적 3명에게 이어짐 (${x(v)})`, `Crits chain lightning to 3 enemies (${x(v)})`],
  corpse: (v) => [`처치한 적이 폭발: 최대 체력의 ${pct(v)} (보스는 10%만)`, `Slain enemies explode for ${pct(v)} of their max HP (bosses 10% of it)`],
  frost: (v) => [`냉기: 느려지고, 3번째 적중에 얼어붙으며, 언 적을 다시 맞히면 산산조각 (${x(v)})`, `Frost: slows; the 3rd hit freezes; hitting a frozen enemy shatters it (${x(v)})`],
  poison: (v) => [`독: 적중마다 독이 쌓임 (초당 적중 피해의 ${pct(v)}), 10번 쌓이면 터짐`, `Poison: each hit adds a stack (${pct(v)} of the hit per second); 10 stacks burst`],
  mark: (v) => [`가장 강한 적에게 표식, 화살이 표식으로 튕기고 표식 적 피해 +${pct(v)}`, `Marks the strongest enemy; arrows bounce to it and deal +${pct(v)} to it`],
  armorbreak: (v) => [`적중마다 적이 받는 피해 +${pct(v)} (최대 5번)`, `Each hit makes the enemy take +${pct(v)} damage (up to 5 times)`],
  knock: (v) => [`맞은 적을 ${r1(v)}칸 밀어냄 (보스 제외)`, `Hits push enemies back ${r1(v)} tiles (not bosses)`],
  stun: (v) => [`${pct(v)} 확률로 0.5초 기절 (보스 제외)`, `${pct(v)} chance to stun for 0.5s (not bosses)`],
  chain: (v) => [`4번째 적중마다 번개가 적 2명에게 이어짐 (${x(v)})`, `Every 4th hit chains lightning to 2 enemies (${x(v)})`],
  bleed: (v) => [`출혈: 움직이는 동안 초당 적중 피해의 ${pct(v)}`, `Bleed: ${pct(v)} of the hit per second while the enemy moves`],
  overkill: (v) => [`넘친 피해의 ${pct(v)}가 가장 가까운 적에게`, `${pct(v)} of overkill damage carries to the nearest enemy`],
  lowcastle: (v) => [`배수진: 성 체력이 잃은 만큼 피해 증가 (최대 +${pct(v)})`, `Last stand: damage rises with the castle's lost HP (up to +${pct(v)})`],
  execute: (v) => [`체력 10% 아래의 적은 바로 쓰러뜨림 (보스는 피해 +${pct(v)})`, `Enemies under 10% HP die at once (bosses take +${pct(v)} instead)`],
  firstcrit: (v) => [`라운드 첫 화살 3발은 반드시 치명타, 피해 +${pct(v)}`, `The round's first 3 arrows always crit and deal +${pct(v)}`],
  lastx3: (v) => [`라운드 마지막 적에게 피해 ${x(2 + v)}`, `The round's last enemy takes ${x(2 + v)} damage`],
  boss: (v) => [`보스에게 피해 +${pct(v)}`, `+${pct(v)} damage to bosses`],
  swift: (v) => [`빠른 적에게 피해 +${pct(v)}`, `+${pct(v)} damage to fast enemies`],
  focus: (v) => [`정조준: 같은 적을 계속 맞히면 적중마다 +${pct(v)} (최대 10번)`, `Steady aim: +${pct(v)} per hit on the same enemy (up to 10)`],
  elite: (v) => [`정예·전설 적에게 피해 +${pct(v)}`, `+${pct(v)} damage to elite and legend enemies`],
  crowd: (v) => [`필드의 적 하나마다 피해 +${pct(v)} (최대 50명)`, `+${pct(v)} damage per enemy on the field (up to 50)`],
  clean: (v) => [`지난 라운드에 적을 놓치지 않았으면 이번 라운드 피해 +${pct(v)}`, `If no enemy got through last round, +${pct(v)} damage this round`],
  opener: (v) => [`라운드 시작 5초 동안 피해 +${pct(v)}`, `+${pct(v)} damage in the first 5s of a round`],
  momentum: (v) => [`라운드가 진행될수록 5초마다 공격 속도 +${pct(v)} (최대 10번)`, `Attack speed +${pct(v)} every 5s of a round (up to 10)`],
  hundred: (_v, n) => [`백발백중: 적중 ${n}번을 채우면 한 번에 쏘는 화살 +1 (반복)`, `Never miss: every ${n} hits, +1 arrow per volley`],
  manin: (v) => [`만인적: 적을 처치할 때마다 공격력 +${pct(v)} (영구)`, `One against ten thousand: +${pct(v)} attack per kill (permanent)`],
  seven: () => [`칠종칠금: 보스를 7번 처치하면 보스에게 주는 피해 2배`, `Seven captures: after 7 boss kills, bosses take double damage`],
  samgo: (_v, n = 1) => [`삼고초려: 증강 선택을 ${n}번 넘기면 다음 선택은 프리즘 3장`, `Three visits: skip ${n} pick${n > 1 ? 's' : ''} and the next offer is 3 prism cards`],
  critquest: (v, n) => [`치명타 ${n}번을 채우면 치명타 피해 +${pct(v)}`, `After ${n} crits, crit damage +${pct(v)}`],
  roundquest: (v, n) => [`적을 놓치지 않은 라운드 ${n}번을 채우면 공격력 +${pct(v)}`, `After ${n} rounds with no enemy through, attack +${pct(v)}`],
  siege: (v) => [`공성계: 라운드마다 한 번, 적이 성에 다가오면 모든 적이 ${r1(v)}초 얼어붙음`, `Empty fort: once a round, when an enemy nears the castle, every enemy freezes for ${r1(v)}s`],
  dice: (v) => [`주사위: 라운드마다 피해 ${chg(DICE_LO)} ~ ${chg(DICE_LO + DICE_SPAN + v)} (무작위)`, `Dice: damage each round ${chg(DICE_LO)} to ${chg(DICE_LO + DICE_SPAN + v)} (random)`],
  oddeven: (v) => [`홀짝: 홀수 라운드는 공격 속도, 짝수 라운드는 피해 +${pct(v)}`, `Odd/even: odd rounds attack speed, even rounds damage +${pct(v)}`],
  counter: (v) => [`역린: 성이 공격받으면 반격 화살 ${v}발 (${x(3)})`, `Wrath: when the castle is hit, ${v} counter arrows fly back (${x(3)})`],
  traps: (v, n) => [`팔진도: 길 위 함정 ${n}칸, 밟은 적에게 ${x(v)} (터지면 길 위 다른 곳에 1초 뒤 다시 생김)`, `Eight trigrams: ${n} trap tiles on the road (${x(v)}; a sprung trap reappears elsewhere on the road, armed in 1s)`],
  cursecastle: (v) => [`저주: 성이 받는 피해 +${pct(v)}`, `Curse: the castle takes +${pct(v)} damage`],
  cursespeed: (v) => [`저주: 공격 속도 -${pct(v)}`, `Curse: attack speed -${pct(v)}`],
  cursecrit: () => [`저주: 치명타가 나지 않음`, `Curse: no crits`],
  cursefewer: () => [`저주: 증강 선택이 2장만 나옴`, `Curse: offers show only 2 cards`],
  fireup: (v) => [`불 피해 +${pct(v)}`, `Fire damage +${pct(v)}`],
  frostup: (v) => [`냉기 피해 +${pct(v)}`, `Frost damage +${pct(v)}`],
  poisonup: (v) => [`독 피해 +${pct(v)}`, `Poison damage +${pct(v)}`],
  boltup: (v) => [`번개 피해 +${pct(v)}`, `Lightning damage +${pct(v)}`],
  rift: (v) => [`이간계: 맞은 적이 2초 동안 주변 적을 공격 (초당 ${x(v)}, 보스 제외, 적마다 6초에 한 번)`, `Sow discord: hit enemies turn on their neighbours for 2s (${x(v)} per second; not bosses; once per 6s each)`],
  convert: (v, n) => [`귀순: 적 ${n}명을 처치할 때마다 아군 병사가 되어 길을 거슬러 가며 공격 (0.5초마다 ${x(v)}, 4초)`, `Defection: every ${n}th kill rises as an ally that marches back up the road (${x(v)} every 0.5s for 4s)`],
  kongming: (v, n) => [`공명의 부채: ${n}라운드마다 모든 적이 2초 얼어붙고 (보스 1초), 그동안 받은 피해가 한 번 더 터짐 (${x(v)})`, `Kongming's fan: every ${n} rounds all enemies freeze for 2s (bosses 1s); the damage they took meanwhile bursts again (${x(v)})`],
  rewind: (v) => [`시간 역행: 라운드마다 한 번, 성이 공격받으면 그 피해를 되돌리고 적들이 ${r1(v)}초 전 자리로 (보스 제외)`, `Rewind: once a round, the castle hit is undone and enemies go back to where they were ${r1(v)}s ago (not bosses)`],
  warp: (v, n) => [`축지법: 맞은 적이 ${pct(v)} 확률로 ${n}칸 뒤로 순간이동 (보스 제외, 적마다 3초에 한 번)`, `Shrink the earth: hit enemies have a ${pct(v)} chance to be sent ${n} tiles back (not bosses; once per 3s each)`],
  gravity: (v, n) => [`중력 반전: ${n}초마다 모든 적이 ${r1(v)}초 동안 뒤로 걸음 (보스는 절반)`, `Gravity flip: every ${n}s all enemies walk backward for ${r1(v)}s (bosses half)`],
  musou: (v, n) => [`무쌍 게이지: 적중과 처치로 게이지를 채우면 ${n}초 동안 공격 속도 ${x(1 + v)}`, `Musou gauge: hits and kills fill it; when full, attack speed ${x(1 + v)} for ${n}s`],
  titan: (v) => [`거인 장수: 라운드가 지날 때마다 화살이 커지고 피해 +${pct(v)} (최대 30라운드)`, `Titan general: each round, bigger arrows and +${pct(v)} damage (up to 30 rounds)`],
  turret: (v, n) => [`꽂힌 화살 포탑: 빗나간 화살이 땅에 꽂혀 ${n}초 동안 0.5초마다 쏨 (${x(v)}, 최대 6개)`, `Arrow turrets: arrows that miss plant a turret that shoots every 0.5s for ${n}s (${x(v)}; up to 6)`],
  tame: (v) => [`보스 길들이기: 쓰러뜨린 보스가 10초 동안 주변 적을 공격 (0.5초마다 ${x(v)})`, `Boss taming: a slain boss fights for you for 10s (${x(v)} around it every 0.5s)`],
  constellation: (v) => [`별자리: 화살이 맞은 자리 5곳이 별자리를 이루면 그 안의 적이 폭발 (${x(v)})`, `Constellation: 5 arrow hit spots form a star shape; enemies inside it explode (${x(v)})`],
  drum: (v, n) => [`북소리: 최소 ${Math.round((n ?? 9) * 5) / 100}초마다 공격, 4번째 북소리마다 강타 (${x(1 + v)})`, `War drum: attacks at least every ${Math.round((n ?? 9) * 5) / 100}s; every 4th beat is a heavy hit (${x(1 + v)})`],
  swap: (v, n) => [`체력 바꾸기: ${n}초마다 가장 강한 적과 가장 약한 적의 체력 비율을 바꾸고 둘 다 공격 (${x(v)}, 보스 제외)`, `HP swap: every ${n}s the strongest and the weakest enemy swap HP %, then both are hit (${x(v)}; not bosses)`],
  chaos: (v) => [`혼돈: 라운드마다 대형 공격 하나가 무작위로 그 라운드 동안만 발동 (실버 카드 ${v}장 만큼)`, `Chaos: each round one random big attack is on for that round only (worth ${v} silver cards)`],
  lubu: (v) => [`인중여포: 여포가 적토마를 타고 적의 길을 오가며 0.5초마다 곁의 적을 모두 벰 (${x(v)}, 소환 단계마다 +15%)`, `Lü Bu among men: Lü Bu rides Red Hare up and down the enemy road, cutting down every enemy beside him every 0.5s (${x(v)}; +15% per Summon tier)`],
  mirror: (v) => [`거울 궁수: 맵 반대편의 거울 궁수가 같은 적을 쏨 (${x(v)})`, `Mirror archer: an archer across the map shoots the same enemies (${x(v)})`],
  wish: () => [`원하는 카드: 아직 고르지 않은 카드 하나를 직접 골라 가짐 (한 번)`, `Wish: choose any card you have not picked yet (once)`],
  gambler: () => [`도박사: 다음 증강 선택 1번을 건너뛰고, 그 뒤 프리즘 카드 2장을 한꺼번에 얻음`, `Gambler: the next 1 offer is skipped, then you get 2 prism cards at once`],
  // synergy / combo blocks (never on a card: config AUG_SYN_BLOCKS)
  wound: (v) => [`체력 절반 아래의 적에게 피해 +${pct(v)}`, `+${pct(v)} damage to enemies below half HP`],
  synfire: (v) => [`화상 피해 +${pct(v)}, 불타며 쓰러진 적의 불이 2배 멀리 번짐`, `Burn damage +${pct(v)}; a burning death spreads twice as far`],
  synfrost: (v) => [`빙결 시간 +${pct(v)}, 얼음이 깨질 때 주변에도 피해`, `Freezes last ${pct(v)} longer; a shatter also hits around`],
  synpoison: (v) => [`독이 터지면 독 중첩의 ${pct(v)}가 주변 적에게 옮음`, `A poison burst gives ${pct(v)} of its stacks to nearby enemies`],
  synbolt: (v) => [`번개가 ${v}번 더 튐`, `Lightning jumps ${v} more times`],
  steam: (v) => [`적이 얼면 증기가 터져 주변에 피해 (${x(v)})`, `A freeze bursts into steam around (${x(v)})`],
  toxic: () => [`번개가 독에 걸린 적의 독을 터뜨림`, `Lightning detonates poison`],
  ignite: (v) => [`번개 맞은 적이 불탐 (초당 ${pct(v)})`, `Lightning sets enemies burning (${pct(v)} per second)`],
  reroll: (v) => [`카드 바꾸기 +${v}회`, `Rerolls +${v}`],
  moon: (v) => [`달 떨어뜨리기: 보스 라운드마다 한 번, 3초 뒤 보스 주변에 거대한 달이 떨어짐 (${x(v)})`, `Moonfall: once each boss round, a giant moon falls on the boss area after 3s (${x(v)})`],
  streak: (v) => [`연쇄 처치: 1초 안에 이어서 처치하면 연쇄가 쌓이고, 한 단계마다 화살 +${v}발 (최대 15단계)`, `Kill streak: kills within 1s of each other build a streak; +${v} arrows per step (up to 15)`],
  inverse: (v) => [`화살 크기 반전: 필드의 적이 적을수록 화살 피해 증가 (적 30명 미만부터, 최대 +${pct(v)})`, `Inverse arrows: the fewer enemies on the field, the more arrow damage (below 30 enemies, up to +${pct(v)})`],
};
/** The effect lines of a card. */
export function cardFx(c: AugCard): { ko: string[]; en: string[] } {
  const ko: string[] = [];
  const en: string[] = [];
  for (const b of c.b) {
    const f = FX[b.id];
    if (!f) continue;
    const [k, e] = f(b.v, b.n);
    ko.push(k);
    en.push(e);
  }
  return { ko, en };
}

/** A card's numbers, in the order its texts' {0} {1} ... stand for. */
export const NUM_RE = /\d+(?:\.\d+)?/g;
export const cardNums = (c: AugCard): string[] => cardFx(c).ko.join(' ').match(NUM_RE) ?? [];

/** A number of the card as a value (a marked one too: aug-text.ts NUM_A / NUM_B around it). */
const valOf = (s: string | undefined) => parseFloat((s ?? '').replace(/[^\d.]/g, ''));

type HintLang = 'ko' | 'en' | 'zh' | 'ja';
/**
 * What a fractional arrow count means in play (the fraction adds up and fires as a whole arrow): "+0.425" -> about one
 * extra arrow every 2-3 volleys; "+1.25" -> 1 every volley plus one more every 4. per: 'shot' (a volley) or 'step' (연쇄
 * 처치: per streak step). A whole number: '' (nothing to explain).
 */
export function fracHint(v: number, per: 'shot' | 'step', lang: string): string {
  const w = Math.floor(v + 1e-9);
  const f = v - w;
  if (!(f > 0.01) || f > 0.99) return '';
  const e = 1 / f;
  const lo = Math.floor(e + 1e-9);
  const hi = Math.ceil(e - 1e-9);
  const L = (['ko', 'en', 'zh', 'ja'].includes(lang) ? lang : 'en') as HintLang;
  const one = lo === hi;
  const rng = (sep = '~') => (one ? `${lo}` : `${lo}${sep}${hi}`);
  const ab = { ko: one ? '' : '약 ', en: one ? '' : '~', zh: one ? '' : '约', ja: one ? '' : '約' }[L];
  if (per === 'shot')
    return w === 0
      ? { ko: `(${ab}${rng()}번 쏠 때마다 1발 추가)`, en: `(1 more every ${ab}${rng('–')} volleys)`, zh: `（${ab}每${rng()}次+1）`, ja: `（${ab}${rng()}回ごとに+1本）` }[L]
      : { ko: `(매번 ${w}발 + ${ab}${rng()}번마다 1발 더)`, en: `(${w} every volley + 1 more every ${ab}${rng('–')})`, zh: `（每次${w}支，${ab}每${rng()}次再+1）`, ja: `（毎回${w}本＋${ab}${rng()}回ごとに+1）` }[L];
  return w === 0
    ? { ko: `(${ab}${rng()}단계마다 1발)`, en: `(1 every ${ab}${rng('–')} steps)`, zh: `（${ab}每${rng()}层1支）`, ja: `（${ab}${rng()}段で+1本）` }[L]
    : { ko: `(단계마다 ${w}발 + ${ab}${rng()}단계마다 1발 더)`, en: `(${w} per step + 1 more every ${ab}${rng('–')} steps)`, zh: `（每层${w}支，${ab}每${rng()}层再多1支）`, ja: `（段毎${w}本＋${ab}${rng()}段で+1）` }[L];
}

/**
 * A fractional arrow count as players read it (the engine adds the fraction up and fires it as a whole arrow): the
 * whole phrase, no decimal. per 'shot' (a volley): 0.25 -> "4번 쏠 때마다 화살 1발 추가", 1 -> "화살 +1발", 1.25 -> "화살 +1발,
 * 4번마다 1발 더"; 'step' (연쇄 처치, per streak step) the same with 단계; 'total' (the stat panel's arrows a volley): 1.25 ->
 * "1발, 4번마다 1발 더". Not a whole 1/f: "약 2~3번".
 */
export function arrowPhrase(v: number, per: 'shot' | 'step' | 'total', lang: string): string {
  let w = Math.floor(v + 1e-9);
  let f = v - w;
  if (f > 0.99) ((w += 1), (f = 0));
  const L = (['ko', 'en', 'zh', 'ja'].includes(lang) ? lang : 'en') as HintLang;
  const n = (x: number) => String(Math.round(x * 100) / 100);
  if (!(f > 0.01)) {
    const T = { shot: { ko: `화살 +${w}발`, en: `+${w} arrow${w === 1 ? '' : 's'} per volley`, zh: `每轮箭+${w}支`, ja: `一度の矢 +${w}本` },
      step: { ko: `단계마다 화살 +${w}발`, en: `+${w} arrow${w === 1 ? '' : 's'} per step`, zh: `每层箭+${w}支`, ja: `段毎+${w}本` },
      total: { ko: `${n(w)}발`, en: `${n(w)}`, zh: `${n(w)}支`, ja: `${n(w)}本` } };
    return T[per][L];
  }
  const e = 1 / f;
  const lo = Math.floor(e + 1e-9);
  const hi = Math.ceil(e - 1e-9);
  const one = lo === hi;
  const r = (sep = '~') => (one ? `${lo}` : `${lo}${sep}${hi}`);
  const ab = { ko: one ? '' : '약 ', en: one ? '' : '~', zh: one ? '' : '约', ja: one ? '' : '約' }[L];
  if (per === 'step')
    return w === 0
      ? { ko: `${ab}${r()}단계마다 화살 1발 추가`, en: `1 extra arrow every ${ab}${r('–')} steps`, zh: `${ab}每${r()}层多1支箭`, ja: `${ab}${r()}段ごとに矢+1本` }[L]
      : { ko: `단계마다 화살 +${w}발, ${ab}${r()}단계마다 1발 더`, en: `+${w} arrow${w === 1 ? '' : 's'} per step, 1 more every ${ab}${r('–')} steps`, zh: `每层箭+${w}支，${ab}每${r()}层再+1支`, ja: `段毎+${w}本、${ab}${r()}段ごとにさらに+1本` }[L];
  if (per === 'total')
    return { ko: `${w}발, ${ab}${r()}번마다 1발 더`, en: `${w}, +1 every ${ab}${r('–')} volleys`, zh: `${w}支，${ab}每${r()}轮再+1支`, ja: `${w}本、${ab}${r()}回ごとに+1本` }[L];
  return w === 0
    ? { ko: `${ab}${r()}번 쏠 때마다 화살 1발 추가`, en: `1 extra arrow every ${ab}${r('–')} volleys`, zh: `${ab}每${r()}轮多射1支箭`, ja: `${ab}${r()}回ごとに矢+1本` }[L]
    : { ko: `화살 +${w}발, ${ab}${r()}번마다 1발 더`, en: `+${w} arrow${w === 1 ? '' : 's'} per volley, 1 more every ${ab}${r('–')} volleys`, zh: `每轮箭+${w}支，${ab}每${r()}轮再+1支`, ja: `一度の矢 +${w}本、${ab}${r()}回ごとにさらに+1本` }[L];
}

/**
 * A text with {i} filled from the card: "x{i}" / "×{i}" (a multiplier of the hit) as "{i}%" (the FX numbers are percents
 * now: "x0.35" -> "35%"); {haI} / {hsI}: the hint of number I as a per-volley / per-streak-step arrow count (fracHint;
 * '' for a whole number, the space before it dropped).
 */
export const fillNums = (text: string, nums: string[], lang = 'ko'): string =>
  text
    .replace(/(?<![A-Za-z])[x×]\s?\{(\d+)\}/g, '{$1}%') // (not the x of a word: 'max {2}')
    .replace(/\{a([as])(\d+)\}/g, (_m, k: string, i: string) => arrowPhrase(valOf(nums[Number(i)]), k === 'a' ? 'shot' : 'step', lang)) // {aaI} / {asI}: number I as the whole arrow phrase
    .replace(/(\s?)\{h([as])(\d+)\}/g, (_m, sp: string, k: string, i: string) => {
      const h = fracHint(valOf(nums[Number(i)]), k === 'a' ? 'shot' : 'step', lang);
      return h ? `${lang === 'zh' || lang === 'ja' ? '' : sp}${h}` : '';
    })
    .replace(/\{(\d+)\}/g, (m, i) => nums[Number(i)] ?? m);

/**
 * The key a card's text is filed under: its rarity, its blocks (ids and order) and its place among the cards of the same
 * make-up (by power, weakest first). Card ids and numbers may move with balance changes; the key stays as long as the
 * card's make-up does.
 */
export function textKeys(cards: AugCard[]): Map<string, string> {
  const groups = new Map<string, AugCard[]>();
  for (const c of cards) {
    const g = `${c.r}|${c.b.map((b) => b.id).join('+')}`;
    (groups.get(g) ?? groups.set(g, []).get(g)!).push(c);
  }
  const out = new Map<string, string>();
  for (const [g, list] of groups) {
    const sorted = [...list].sort((a, b) => a.b.reduce((p, x) => p + Math.abs(x.v), 0) - b.b.reduce((p, x) => p + Math.abs(x.v), 0) || (a.id < b.id ? -1 : 1));
    sorted.forEach((c, i) => out.set(c.id, `${g}#${i}`));
  }
  return out;
}

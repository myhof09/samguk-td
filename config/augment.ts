// 증강 개인 (augment solo, 2026-12-06): one archer general, augments only. The building blocks every card is made of
// (cards = blocks + numbers: src/data/augments.json), the offer rules and the general's traits. Pure data: the sim
// (src/sim/aug.ts and src/sim/aug/*) gives each block its meaning. No gold, no skills, no other system here.

export type AugRarity = 'silver' | 'gold' | 'prism';
export type AugElement = 'fire' | 'frost' | 'poison' | 'bolt';
/** (any synergy tag: the old name, kept for the HUD's tag counts) */
export type AugElem = AugTag;
export type AugKind = 'stat' | 'shape' | 'big' | 'hit' | 'cond' | 'quest' | 'odd' | 'elem';

/**
 * One building block. `v`: its main number on a card; `unit`: the amount of `v` worth one "silver power" (a silver card
 * is about 1 power, gold ~2.5, prism ~6: scripts/aug-cards.ts builds the cards from it, scripts/aug-validate.ts checks
 * the limits). `max`: the most a single card may carry (validation). `n`: an optional second number (every Nth arrow,
 * seconds, stacks). `curse`: a drawback block (its v is the cost; only on curse cards, paired with a big bonus).
 */
export interface AugBlockDef {
  id: string;
  kind: AugKind;
  label: 'basic' | 'shape' | 'big' | 'hit' | 'cond' | 'quest' | 'odd' | 'elem'; // the card's [기본 공격]-type label
  icon: string; // an existing icon (src/game/augicons.ts maps it to art)
  unit: number;
  max: number;
  n?: [number, number]; // allowed range of the second number
  tags?: AugElement[]; // (old element tags; synergy tags: AUG_BLOCK_TAGS)
  curse?: true;
  prismOnly?: true; // a build-defining shape: only on prism cards
  int?: true; // v is a whole number (arrows, enemies, seconds)
}

const B = (id: string, kind: AugKind, unit: number, max: number, icon: string, o: Partial<AugBlockDef> = {}): AugBlockDef => ({
  id,
  kind,
  label: kind === 'stat' ? 'basic' : kind,
  icon,
  unit,
  max,
  ...o,
});

/** Every block (95).Numbers are fractions (0.2 = +20%) unless noted. */
export const AUG_BLOCKS: AugBlockDef[] = [
  // ---- stats
  B('atk', 'stat', 0.25, 4, 'atk'), // attack +v
  B('aspd', 'stat', 0.18, 2.5, 'speed'), // attack speed +v
  B('crit', 'stat', 0.08, 0.6, 'crit'), // crit chance +v
  B('critdmg', 'stat', 0.6, 5, 'critdmg'), // crit damage +v (base x2)
  B('final', 'stat', 0.12, 2, 'final'), // all damage x(1+v)
  B('arrows', 'stat', 0.5, 4, 'arrows'), // +v arrows per volley (fractions accumulate)
  // ---- shapes
  B('split', 'shape', 1, 6, 'split', { int: true }), // on hit: v arrows fan out from the target (each x0.5)
  B('pierce', 'shape', 1, 6, 'pierce', { int: true }), // goes through v more enemies (each x0.8)
  B('bounce', 'shape', 1, 6, 'bounce', { int: true }), // bounces to v more enemies (each x0.7)
  B('boomerang', 'shape', 0.5, 2, 'boomerang'), // comes back: hits again on the way back at x v
  B('homing', 'shape', 0.5, 1, 'homing'), // a miss (target gone) finds a new target; + v damage
  B('burst', 'shape', 0.5, 2, 'burst', { n: [3, 3] }), // 연노: every attack is a 3-shot burst at x v each; speed stacks in a round
  B('rain', 'shape', 0.6, 4, 'rain', { n: [3, 8] }), // 화살비: every nth arrow rains on an area (x v)
  B('giant', 'shape', 0.5, 3, 'giant', { n: [4, 10] }), // every nth arrow is a giant arrow that grows as it flies (x v, pierces all)
  B('twin', 'shape', 0.5, 1.5, 'twin'), // 쌍궁: a second bow shoots another target at x v
  B('store', 'shape', 0.75, 2, 'store', { n: [10, 40] }), // 초선차전: hit arrows are stored; at n they fire back in a burst (x v)
  B('fan', 'shape', 0.25, 1, 'split'), // split arrows x(1+v)
  // ---- big attack shapes (mostly prism; continuous ones tick on the sim clock)
  B('beam', 'big', 0.17, 3, 'beam', { n: [6, 12], prismOnly: true }), // 천궁 광선: every n s a sweeping laser (x v of attack per tick)
  B('railgun', 'big', 1.5, 12, 'railgun', { n: [5, 10], prismOnly: true }), // 레일건: charged map-piercing line every n s (x v)
  B('lasernet', 'big', 0.07, 2.5, 'lasernet', { n: [4, 8], prismOnly: true }), // 광선 그물: lasers between hit enemies (x v)
  B('meteor', 'big', 0.28, 10, 'meteor', { n: [6, 12] }), // 유성우: every n s meteors on the densest spots (x v)
  B('dragon', 'big', 0.6, 5, 'dragon', { n: [8, 14], prismOnly: true }), // 용 화살: a dragon weaves through enemies (x v per enemy)
  B('phoenix', 'big', 0.15, 8, 'phoenix', { n: [5, 12], prismOnly: true }), // 불새: every nth crit a phoenix crosses the map (x v)
  B('tornado', 'big', 0.076, 2, 'tornado', { n: [8, 14], prismOnly: true }), // 회오리: a tornado pulls enemies (x v per tick)
  B('blackhole', 'big', 0.22, 12, 'blackhole', { n: [15, 40], prismOnly: true }), // 블랙홀: every nth arrow gathers then bursts (x v)
  B('orbs', 'big', 0.065, 2.5, 'orbs', { n: [2, 5] }), // 궤도 구슬: n orbs circle the castle (x v per touch)
  B('shadow', 'big', 0.09, 1, 'shadow', { prismOnly: true }), // 그림자 궁수: a clone shoots too at x v (copies the shapes)
  B('pillar', 'big', 2.1, 17, 'pillar', { n: [5, 12] }), // 번개 기둥: every n s a lightning pillar on the strongest enemy (x v)
  B('skystrike', 'big', 1.5, 16, 'pillar', { n: [5, 12] }), // 천뢰 (2026-12-09): every n s a bolt from the sky on a random enemy (x v)
  B('storm', 'big', 2.0, 16, 'pillar', { n: [1, 3], prismOnly: true }), // 뇌우 (2026-12-09): every n rounds a 3 s storm of sky bolts over the whole map (x v each)
  B('chakram', 'big', 0.15, 4, 'chakram', { n: [4, 9] }), // 차크람: every n s a chakram flies out and back (x v)
  B('quake', 'big', 0.23, 6, 'quake', { n: [8, 15], prismOnly: true }), // 지진 균열: every n s a crack runs along the road (x v)
  // ---- on hit
  B('burn', 'hit', 0.15, 1.5, 'fire', { tags: ['fire'] }), // 적벽: burns v of the hit per s for 3 s; a burning death spreads it
  B('link', 'hit', 0.12, 1, 'link', { n: [3, 6] }), // 연환계: n enemies linked: each takes v of the damage dealt to another
  B('critbolt', 'hit', 0.3, 3, 'bolt', { tags: ['bolt'] }), // a crit chains lightning to 3 enemies (x v)
  B('corpse', 'hit', 0.2, 2, 'corpse'), // a kill explodes: v of the enemy's max HP around (boss: x0.1)
  B('frost', 'hit', 0.12, 1, 'frost', { tags: ['frost'] }), // slows; the 3rd hit freezes 1 s; a frozen enemy hit again shatters (x v)
  B('poison', 'hit', 0.06, 0.6, 'poison', { tags: ['poison'] }), // stacks of v of the hit per s; at 10 stacks bursts (x stacks)
  B('mark', 'hit', 0.3, 2, 'mark'), // marks the strongest enemy; arrows bounce to it (+v damage on the mark)
  B('armorbreak', 'hit', 0.06, 0.5, 'armor'), // each hit: the enemy takes +v more damage (up to 5 stacks)
  B('knock', 'hit', 0.3, 1.5, 'knock'), // hits push enemies back v tiles (bosses: none)
  B('stun', 'hit', 0.04, 0.3, 'stun'), // v chance to stun 0.5 s (bosses: none)
  B('chain', 'hit', 0.2, 1.5, 'bolt', { tags: ['bolt'] }), // every 4th hit chains lightning to 2 enemies (x v)
  B('bleed', 'hit', 0.1, 1, 'bleed'), // the hit enemy bleeds v of the hit per s while it moves
  // ---- conditional
  B('lowcastle', 'cond', 0.5, 4, 'castle'), // 배수진: + v x (missing castle HP %)
  B('execute', 'cond', 0.5, 1, 'execute'), // below 10% HP: dies (boss: x(1+v) instead)
  B('firstcrit', 'cond', 2, 8, 'crit'), // the round's first arrows crit for x(1+v)
  B('lastx3', 'cond', 2, 6, 'last'), // the round's last enemy takes x(2+v)
  B('boss', 'cond', 0.6, 4, 'boss'), // bosses take +v
  B('swift', 'cond', 0.3, 3, 'speed'), // enemies faster than the base pace (cavalry, fast rounds) take +v (2026-12-08: 아탈란테's trait)
  B('focus', 'cond', 0.04, 0.3, 'focus'), // 정조준: + v per hit on the same target (up to 10)
  B('elite', 'cond', 0.45, 3, 'elite'), // elites / legends take +v
  B('crowd', 'cond', 0.01, 0.08, 'crowd'), // + v per enemy on the field (up to 50)
  B('clean', 'cond', 0.3, 2, 'clean'), // after a round with no leak: +v this round
  B('opener', 'cond', 0.5, 4, 'opener'), // the round's first 5 s: +v
  B('momentum', 'cond', 0.02, 0.15, 'speed'), // attack speed + v per 5 s of the round (up to 10)
  B('overkill', 'cond', 0.3, 1, 'overkill'), // overkill damage x v carries to the nearest enemy
  // ---- growth / quests (a progress bar)
  B('hundred', 'quest', 1, 1, 'quest', { n: [600, 1200] }), // 백발백중: n hits -> +1 arrow
  B('manin', 'quest', 0.0007, 0.02, 'quest'), // 만인적: every kill +v attack (forever)
  B('seven', 'quest', 1, 1, 'quest', { n: [7, 7] }), // 칠종칠금: 7 boss kills -> bosses take x2
  B('samgo', 'quest', 1, 1, 'quest', { n: [1, 1] }), // 삼고초려: skip 1 pick (3 until offers came every 10 rounds) -> the next offer is 3 prisms
  B('critquest', 'quest', 0.5, 2, 'quest', { n: [300, 800] }), // n crits -> crit damage +v
  B('roundquest', 'quest', 0.4, 2, 'quest', { n: [5, 12] }), // n rounds with no leak -> attack +v
  // ---- gamble / odd
  B('siege', 'odd', 1, 6, 'castle', { int: true }), // 공성계: once a round an enemy near the castle freezes every enemy v s
  B('dice', 'odd', 0.5, 2, 'dice'), // each round's damage rolls x0.5..x1.5 (+v to the top): DICE_LO / DICE_SPAN
  B('oddeven', 'odd', 0.4, 3, 'dice'), // 홀짝: odd rounds attack speed +v, even rounds attack +v
  B('counter', 'odd', 1, 8, 'counter', { int: true }), // 역린: the castle hit -> v counter arrows at x3
  B('traps', 'odd', 0.4, 3, 'trap', { n: [2, 6] }), // 팔진도: n trap tiles on the road (x v per enemy, re-arm 3 s)
  B('cursecastle', 'odd', 0.5, 1, 'curse', { curse: true }), // curse: the castle takes x(1+v) from leaks
  B('cursespeed', 'odd', 0.15, 0.5, 'curse', { curse: true }), // curse: attack speed -v
  B('cursecrit', 'odd', 1, 1, 'curse', { curse: true }), // curse: no crits
  B('cursefewer', 'odd', 1, 1, 'curse', { curse: true }), // curse: offers show 2 cards
  // ---- elements (3 cards of a tag: a hidden set; two-tag combos: hidden effects)
  B('fireup', 'elem', 0.3, 2, 'fire', { tags: ['fire'] }),
  B('frostup', 'elem', 0.3, 2, 'frost', { tags: ['frost'] }),
  B('poisonup', 'elem', 0.3, 2, 'poison', { tags: ['poison'] }),
  B('boltup', 'elem', 0.3, 2, 'bolt', { tags: ['bolt'] }),
  // ---- gimmicks (prism only: src/sim/aug/gimmick.ts). A prism card ~6 units of v.
  B('rift', 'odd', 0.25, 2.5, 'link', { prismOnly: true }), // 이간계: hit enemies turn 2 s, hitting neighbours x v of the hit per s (bosses never)
  B('convert', 'odd', 0.3, 3, 'counter', { n: [6, 15], prismOnly: true }), // 귀순: every nth kill rises as an ally walking back up the road (x v per 0.5 s)
  B('kongming', 'odd', 0.2, 2, 'frost', { n: [2, 4], prismOnly: true }), // 공명의 부채: every n rounds all enemies freeze 2 s; damage meanwhile bursts again x v
  B('rewind', 'odd', 1, 8, 'castle', { int: true, prismOnly: true }), // 시간 역행: once a round the castle hit is refunded and enemies go back v s of road
  B('warp', 'odd', 0.04, 0.35, 'knock', { n: [3, 8], prismOnly: true }), // 축지법: v chance a hit enemy is sent n tiles back (not bosses)
  B('gravity', 'odd', 0.25, 2.5, 'knock', { n: [6, 12], prismOnly: true }), // 중력 반전: every n s all enemies walk backward v s (bosses half)
  B('musou', 'odd', 0.25, 2.5, 'speed', { n: [4, 8], prismOnly: true }), // 무쌍 게이지: hits / kills fill a gauge; full: attack speed x(1+v) for n s
  B('titan', 'big', 0.02, 0.2, 'giant', { prismOnly: true }), // 거인 장수: arrows +v damage per round held (up to 30 rounds)
  B('turret', 'big', 0.3, 3, 'trap', { n: [4, 10], prismOnly: true }), // 꽂힌 화살 포탑: arrows that miss plant a turret (x v every 0.5 s for n s)
  B('tame', 'big', 0.4, 4, 'boss', { prismOnly: true }), // 보스 길들이기: a killed boss fights for you 10 s (x v around it every 0.5 s)
  B('constellation', 'big', 0.5, 5, 'mark', { prismOnly: true }), // 별자리: 5 hit points make a star shape; enemies inside take x v
  B('drum', 'odd', 0.5, 5, 'speed', { n: [6, 12], prismOnly: true }), // 북소리: a volley at least every n ticks; every 4th beat x(1+v)
  B('swap', 'odd', 0.6, 6, 'dice', { n: [5, 12], prismOnly: true }), // 체력 바꾸기: every n s the strongest and the weakest swap HP %; both take x v
  B('chaos', 'big', 1, 8, 'dice', { prismOnly: true }), // 혼돈: each round one big attack at v silver cards' strength (that round only)
  B('mirror', 'big', 0.075, 0.9, 'shadow', { prismOnly: true }), // 거울 궁수: a mirrored archer across the map shoots too (x v)
  B('wish', 'odd', 0.17, 1, 'quest', { int: true, prismOnly: true }), // 원하는 카드: choose any card not picked yet (once)
  B('gambler', 'odd', 0.17, 1, 'dice', { int: true, prismOnly: true }), // 도박사: the next offer is skipped (3 until offers came every 10 rounds), then 2 prism cards at once
  B('moon', 'big', 1.2, 12, 'meteor', { prismOnly: true }), // 달 떨어뜨리기: once a boss round, a moon falls on the boss area (x v)
  B('streak', 'odd', 0.06, 0.6, 'arrows', { prismOnly: true }), // 연쇄 처치: kills within 1 s build a streak: +v arrows per step
  B('inverse', 'stat', 0.3, 3, 'giant', { prismOnly: true }), // 화살 크기 반전: arrows x(1 + v x (1 - enemies / 30))
  // 인중여포 (2026-12-11): 여포 rides the enemies' road all game like 신화 여포's 적토마 질주 (src/sim/sim.ts rideStep: up and
  // down it, after the strongest when only a few are left); every LUBU.every s he hits every enemy within LUBU.r of him
  // (x v of the general's hit; + LUBU.perTier a 소환 tier). src/sim/aug/gimmick.ts
  B('lubu', 'big', 0.12, 1.5, 'counter', { prismOnly: true }),
];

export const AUG_BLOCK = Object.fromEntries(AUG_BLOCKS.map((b) => [b.id, b])) as Record<string, AugBlockDef>;

/** One card (src/data/augments.json). `b`: its blocks with numbers; tags: its synergy tags. */
export interface AugCard {
  id: string;
  r: AugRarity;
  b: { id: string; v: number; n?: number }[];
  tags?: AugTag[]; // its synergy tags (1-2, from its blocks: AUG_BLOCK_TAGS)
}

export const AUG = {
  generalDef: 'g:황충', // every archer uses exactly 황충's attack stats
  baseMult: 4, // the general's hit x this (tuned with scripts/aug-bal.ts: the mode has no other upgrades)
  baseSpeed: 2, // its attacks x this faster than 황충's (one archer must keep up with a whole wave)
  hp: { mult: 1, growth: 1.03, flatFrom: 30, late: 1.05, late2From: 40, late2: 1.06, twin: 0.8 }, // (2026-12-08, with the gold economy: smart bot median 41 / p90 66 / p99 93, drafts/econ T) // (from flatFrom on x late a round: the base HP climbs on its own) // the mode's enemy HP: x mult x growth^(round - 1) (tuned: scripts/aug-bal.ts)
  offerCards: 3,
  offerEvery: 10, // an offer at the start (round 1) and after every 10th round (rounds 11, 21, ...: ~11 a game)
  pickSeconds: 60, // then a random card is taken (from the seed); 2026-12-09: 30 -> 60 (the user: too short on phones)
  rerolls: 5, // rerolls a game, all told (each flips one card to another of its rarity)
  flipTicks: 8, // the pick clock stops this long for a flip (~0.4 s)
  // the rarity of an offer (all 3 cards share it): prism / gold chance; due: [by round, at least n prism offers]
  offer: { prism: 0.24, gold: 0.25, due: [[20, 1], [40, 2], [60, 3], [80, 4], [100, 5]] as [number, number][] }, // (due: a little before the promise - the never-two-in-a-row rule may delay one)
  power: { silver: 1, gold: 2.5, prism: 6 } as Record<AugRarity, number>,
  powerSlack: 0.35, // a card's power within this of its rarity's (validation)
  counts: { silver: 300, gold: 151, prism: 102 } as Record<AugRarity, number>, // (2026-12-09: + 천뢰 g151, 뇌우 p101, after the 550; 2026-12-11: + 인중여포 p102)
  // rarity weights of a card slot by round (linear between the points); at most one prism per offer
  weights: [
    { r: 1, silver: 85, gold: 14, prism: 1 },
    { r: 20, silver: 70, gold: 25, prism: 5 },
    { r: 50, silver: 55, gold: 33, prism: 12 },
    { r: 100, silver: 45, gold: 38, prism: 17 },
  ],
  // gold (2026-12-08): every kill of the general (its secondary hits too) gives gold by the enemy's tier; gold buys 강화 (augUp):
  // up[k] = { v: per level, cost0 x grow^level, max levels }: atk x(1 + v) a level, speed x(1 + v) (capped by max), crit chance + v
  gold: { normal: 1, rare: 2, elite: 3, legend: 5, boss: 20 } as Record<string, number>,
  randomGold: 200, // (랜덤으로 시작: a random general and this much gold at the start, 2026-12-09 the user)
  // (2026-12-09, the user: every 강화 x1.5 a level, the percent rounded to 0.1: 4 -> 6, 2.5 -> 3.8, 2 -> 3, 8 -> 12 %)
  up: [
    { id: 'atk', v: 0.06, cost0: 15, grow: 1.6, max: 60 },
    { id: 'spd', v: 0.038, cost0: 20, grow: 1.6, max: 30 },
    { id: 'crit', v: 0.03, cost0: 25, grow: 1.6, max: 25 }, // (chance +3% a level: 5% -> 80% at most)
    { id: 'critdmg', v: 0.12, cost0: 30, grow: 1.6, max: 30 }, // (crit damage +12% a level)
  ] as { id: 'atk' | 'spd' | 'crit' | 'critdmg'; v: number; cost0: number; grow: number; max: number }[],
  // 증강 구매: gold for an offer of a chosen rarity (the normal 3-card offer rules); each purchase of a rarity raises that rarity's price
  // (2026-12-08: a bought card is worth far more than its price suggests - cards snowball through synergies - so each
  // purchase of a rarity costs a lot more than the last: silver 80 / 240 / 720, gold 350 / 1225, prism 1200 / 3000)
  buy: { silver: { cost0: 80, grow: 3 }, gold: { cost0: 350, grow: 3.5 }, prism: { cost0: 1200, grow: 2.5 } } as Record<AugRarity, { cost0: number; grow: number }>,
  bossGold: true, // after a boss kill: the next offer has at least one gold-or-better card
  // performance caps: live objects; past them the effect is dealt as damage at once (no new object)
  caps: { shots: 96, zones: 24, blasts: 40, field: 300 }, // field: living enemies at once (the rest wait at the spawn)
  // crowd control (stun / freeze, knockback, warp, pulls, gravity) on the SAME enemy weakens on repeat: its n-th use in a
  // window (from its first use) counts x step^n (1, 0.5, 0.25 ...) but never below `floor` (a boss: bossFloor), no effect after `max` uses (a boss: bossMax)
  cc: { window: 4, step: 0.5, floor: 0.25, max: 12, bossFloor: 0.15, bossMax: 4 },
  // a round with no time limit (60) not cleared after rushRounds x a normal round's seconds: everything left (field +
  // queued) charges the castle (nothing holds it, rushSpeed x pace, the field cap lifted) and leaks as usual
  rushRounds: 3,
  rushSpeed: 3,
  genSeconds: 60, // round 1 waits this long past the prep for the general's pick (then 황충)
  arrowSpeed: 14, // tiles per second
  setNeed: 3, // (the old hidden element sets, now AUG_SYNERGY: kept only for the HUD until the UI moves)
} as const;

/** The pick screen's region tabs (the order of the tabs). */
export const AUG_REGIONS = ['중국', '해동', '일본', '서양'] as const;
export type AugRegion = (typeof AUG_REGIONS)[number];

/** The archer generals of the mode (category bow): each with one small trait made of blocks (a trade-off or flavour).
 *  New ones go at the END (the 업적 keep a bit per general in this order: src/net/achieve.ts augGenBit). */
export const AUG_GENERALS: { name: string; region: AugRegion; trait: { id: string; v: number; n?: number }[] }[] = [
  { name: '황충', region: '중국', trait: [{ id: 'execute', v: 0.25 }, { id: 'atk', v: 0.119 }] },
  { name: '하후연', region: '중국', trait: [{ id: 'aspd', v: 0.15 }, { id: 'atk', v: 0.013 }] },
  { name: '태사자', region: '중국', trait: [{ id: 'boss', v: 0.2 }, { id: 'atk', v: 0.127 }] },
  { name: '엄안', region: '중국', trait: [{ id: 'lowcastle', v: 0.6 }, { id: 'atk', v: 0.143 }] },
  { name: '손상향', region: '중국', trait: [{ id: 'twin', v: 0.1 }, { id: 'atk', v: 0.069 }] },
  { name: '장임', region: '중국', trait: [{ id: 'focus', v: 0.03 }, { id: 'atk', v: 0.06 }] },
  { name: '황조', region: '중국', trait: [{ id: 'crowd', v: 0.004 }, { id: 'atk', v: 0.007 }] },
  { name: '김시민', region: '해동', trait: [{ id: 'counter', v: 1 }, { id: 'atk', v: -0.435 }] },
  { name: '이억기', region: '해동', trait: [{ id: 'pierce', v: 1 }, { id: 'atk', v: -0.292 }] },
  { name: '변이중', region: '해동', trait: [{ id: 'burst', v: 0.3, n: 3 }, { id: 'aspd', v: -0.18 }, { id: 'atk', v: 0.098 }] },
  { name: '사이카 마고이치', region: '일본', trait: [{ id: 'critdmg', v: 0.4 }, { id: 'aspd', v: -0.08 }, { id: 'atk', v: 0.213 }] },
  { name: '황월영', region: '중국', trait: [{ id: 'traps', v: 0.1, n: 2 }, { id: 'atk', v: 0.118 }] },
  { name: '아케치 미쓰히데', region: '일본', trait: [{ id: 'dice', v: 0.25 }, { id: 'atk', v: 0.034 }] },
  { name: '손책', region: '중국', trait: [{ id: 'opener', v: 0.6 }, { id: 'atk', v: 0.067 }] },
  { name: '손권', region: '중국', trait: [{ id: 'clean', v: 0.15 }, { id: 'atk', v: 0.132 }] },
  { name: '이성계', region: '해동', trait: [{ id: 'crit', v: 0.06 }, { id: 'atk', v: 0.1 }] },
  { name: '주유', region: '중국', trait: [{ id: 'burn', v: 0.15 }, { id: 'atk', v: 0.063 }] },
  { name: '이순신', region: '해동', trait: [{ id: 'bounce', v: 1 }, { id: 'atk', v: -0.197 }] },
  { name: '오다 노부나가', region: '일본', trait: [{ id: 'firstcrit', v: 1 }, { id: 'atk', v: 0.119 }] },
  { name: '육항', region: '중국', trait: [{ id: 'corpse', v: 0.1 }, { id: 'atk', v: 0.095 }] },
  // 2026-12-08: the Western legends (증강 개인 only: AUG_ONLY below; no normal mode knows them)
  { name: '로빈 후드', region: '서양', trait: [{ id: 'split', v: 1 }, { id: 'atk', v: -0.116 }] },
  { name: '빌헬름 텔', region: '서양', trait: [{ id: 'firstcrit', v: 0.6 }, { id: 'atk', v: 0.109 }] },
  { name: '오디세우스', region: '서양', trait: [{ id: 'pierce', v: 1 }, { id: 'atk', v: -0.292 }] },
  { name: '테우크로스', region: '서양', trait: [{ id: 'aspd', v: 0.1 }, { id: 'atk', v: 0 }] },
  { name: '파리스', region: '서양', trait: [{ id: 'boss', v: 0.3 }, { id: 'atk', v: 0.111 }] },
  { name: '필록테테스', region: '서양', trait: [{ id: 'poison', v: 0.08 }, { id: 'atk', v: -0.05 }] },
  { name: '아탈란테', region: '서양', trait: [{ id: 'swift', v: 0.3 }, { id: 'atk', v: 0.047 }] },
  { name: '펜테실레이아', region: '서양', trait: [{ id: 'lowcastle', v: 0.5 }, { id: 'atk', v: 0.135 }] },
  { name: '아라시', region: '서양', trait: [{ id: 'giant', v: 0.5, n: 6 }, { id: 'atk', v: -0.197 }] },
  { name: '에길', region: '서양', trait: [{ id: 'execute', v: 0.2 }, { id: 'atk', v: 0.096 }] },
];

/** The Western legends as unit defs (the field sprite art/sprites/generals/<id>.png, the portrait
 *  src/assets/portraits/<id>.webp): known by getDef, in NO normal-mode list (draw / merge pools, 도감, synergies, combos,
 *  일기토, records of the other modes) - src/sim/defs.ts registers them apart, like MYTH_ONLY. */
export const AUG_ONLY: { id: string; name: string; short: string }[] = [
  { id: 'robinhood', name: '로빈 후드', short: '로빈' },
  { id: 'tell', name: '빌헬름 텔', short: '텔' },
  { id: 'odysseus', name: '오디세우스', short: '오디' },
  { id: 'teucer', name: '테우크로스', short: '테우' },
  { id: 'paris', name: '파리스', short: '파리' },
  { id: 'philoctetes', name: '필록테테스', short: '필록' },
  { id: 'atalanta', name: '아탈란테', short: '아탈' },
  { id: 'penthesilea', name: '펜테실레이아', short: '펜테' },
  { id: 'arash', name: '아라시', short: '아라' },
  { id: 'egil', name: '에길', short: '에길' },
];

// ---------------------------------------------------------------- synergies (2026-12-06)
// Every card carries 1-2 synergy tags (scripts/aug-cards.ts takes them from AUG_BLOCK_TAGS: its blocks' main tags
// first, then their second ones). 2 / 3 / 4 picked cards of one tag -> tier 1 / 2 / 3 (TFT-style; 2026-12-09: was 2 / 4 / 6 - offers come every 10 rounds, tier 3 must be reachable): each tier adds its
// blocks on top of the last (src/sim/aug/synergy.ts). Named two-block combos (AUG_COMBOS) are hidden until both blocks
// are held on picked cards.

export type AugTag = AugElement | 'rapid' | 'pierce' | 'blast' | 'bounce' | 'growth' | 'gamble' | 'execute' | 'summon';
export const AUG_TAGS: AugTag[] = ['fire', 'frost', 'poison', 'bolt', 'rapid', 'pierce', 'blast', 'bounce', 'growth', 'gamble', 'execute', 'summon'];

/** Each block's synergy tags (the first: its main tag). Every block of AUG_BLOCKS has an entry (validation). */
export const AUG_BLOCK_TAGS: Record<string, AugTag[]> = {
  atk: ['growth'], aspd: ['rapid'], crit: ['gamble', 'execute'], critdmg: ['execute'], final: ['growth'], arrows: ['rapid'],
  split: ['bounce', 'blast'], pierce: ['pierce'], bounce: ['bounce'], boomerang: ['pierce', 'bounce'], homing: ['bounce', 'rapid'],
  burst: ['rapid'], rain: ['blast'], giant: ['pierce'], twin: ['summon', 'rapid'], store: ['rapid', 'summon'], fan: ['bounce'],
  beam: ['fire', 'pierce'] /* (천궁 광선: 불꽃 first, 관통 second - AUG_BLOCK_BOTH: both where there is room; 2026-12-11) */, railgun: ['pierce', 'bolt'], lasernet: ['bolt', 'bounce'], meteor: ['blast', 'fire'], dragon: ['summon', 'fire'],
  phoenix: ['fire', 'summon'], tornado: ['blast', 'frost'], blackhole: ['blast', 'execute'], orbs: ['summon'], shadow: ['summon'],
  pillar: ['bolt'], skystrike: ['bolt'], storm: ['bolt'], chakram: ['bounce', 'pierce'], quake: ['blast'],
  burn: ['fire'], link: ['bounce', 'execute'], critbolt: ['bolt', 'execute'], corpse: ['blast', 'execute'], frost: ['frost'], poison: ['poison'],
  mark: ['execute'], armorbreak: ['pierce', 'poison'] /* (파갑: armour piercing - 관통 first, 2026-12-11; the 관통 synergy's own tier 1 gives it) */, knock: ['frost'], stun: ['bolt', 'frost'], chain: ['bolt'], bleed: ['poison'],
  lowcastle: ['gamble'], execute: ['execute'], firstcrit: ['execute', 'fire'], lastx3: ['execute'], boss: ['execute'], swift: ['execute'], focus: ['pierce', 'execute'],
  elite: ['execute'], crowd: ['blast'], clean: ['growth'], opener: ['rapid', 'fire'], momentum: ['rapid', 'growth'], overkill: ['execute', 'blast'],
  hundred: ['growth', 'rapid'], manin: ['growth'], seven: ['growth', 'execute'], samgo: ['gamble'], critquest: ['growth', 'execute'], roundquest: ['growth'],
  siege: ['frost'], dice: ['gamble'], oddeven: ['gamble', 'rapid'], counter: ['summon'], traps: ['summon', 'blast'],
  cursecastle: ['gamble'], cursespeed: ['gamble'], cursecrit: ['gamble'], cursefewer: ['gamble'],
  fireup: ['fire'], frostup: ['frost'], poisonup: ['poison'], boltup: ['bolt'],
  rift: ['summon', 'poison'], convert: ['summon'], kongming: ['frost'], rewind: ['frost', 'gamble'], warp: ['gamble', 'frost'], gravity: ['frost', 'blast'],
  musou: ['rapid', 'growth'], titan: ['growth', 'pierce'], turret: ['summon', 'rapid'], tame: ['summon', 'execute'], constellation: ['bolt', 'execute'],
  drum: ['rapid'], swap: ['gamble', 'execute'], chaos: ['gamble'], mirror: ['summon'], wish: ['gamble'], gambler: ['gamble'], moon: ['blast', 'execute'],
  streak: ['execute', 'rapid'], inverse: ['pierce', 'growth'], lubu: ['summon'],
};
/** Blocks whose card counts for BOTH their tags (room permitting: 2 tags a card). 2026-12-11: 파갑 became 관통 first (독
 *  second), 천궁 광선 counts 관통 second (불꽃 first): without the second tag 독 / 불꽃 tier 3 fell from 27 / 19 to 8 / 0 of
 *  40 focused bot runs. scripts/aug-cards.ts */
export const AUG_BLOCK_BOTH = ['armorbreak', 'beam'];

/** Blocks only synergies / combos give (never on a card): the old hidden sets and element combos, now data. */
export const AUG_SYN_BLOCKS: AugBlockDef[] = [
  B('synfire', 'elem', 0.5, 1, 'fire'), // burns x(1+v); a burning death spreads them twice as far
  B('synfrost', 'elem', 1, 2, 'frost'), // freezes last x(1+v); a shatter hits around
  B('synpoison', 'elem', 0.5, 1, 'poison'), // a poison burst gives v of its stacks to each neighbour
  B('synbolt', 'elem', 2, 4, 'bolt', { int: true }), // every lightning chain jumps v more times
  B('steam', 'elem', 1.5, 3, 'frost'), // a freeze bursts into steam around (x v)
  B('toxic', 'elem', 1, 1, 'poison'), // lightning detonates poison
  B('wound', 'cond', 0.3, 1, 'execute'), // (처형 synergy, 2026-12-09) enemies below half HP take +v
  B('ignite', 'elem', 0.12, 0.5, 'fire'), // lightning sets enemies burning (v of the hit per s)
  B('reroll', 'odd', 2, 3, 'dice', { int: true }), // +v rerolls (given once)
];
for (const b of AUG_SYN_BLOCKS) AUG_BLOCK[b.id] = b;

export interface AugSynTier {
  need: number;
  blocks: { id: string; v: number; n?: number }[];
}
const T = (need: number, ...blocks: AugSynTier['blocks']): AugSynTier => ({ need, blocks });
/** Each tag's tiers (each adds its blocks on top of the last). Tier 3: strong and build-defining, never round 110 alone. */
/** Each tag's tier strength (2026-12-09, scripts/aug-tags.ts tune: the tiers' power evened out): a tier block's v x k
 *  (not whole-number blocks - counts, jumps, on / off -, not the elements' syn* switches, and never n); all x0.5 after
 *  tier 3 got easier to reach (2 / 3 / 4 cards): the smart bot's reached round back near its old level. */
export const AUG_SYN_K: Record<AugTag, number> = { fire: 1.1, frost: 1.0, poison: 0.15, bolt: 1.0, rapid: 0.15, pierce: 0.175, blast: 0.55, bounce: 0.1, growth: 0.35, gamble: 0.975, execute: 1.1, summon: 0.1 };
const SYN_RAW: Record<AugTag, { ko: string; en: string; tiers: AugSynTier[] }> = {
  // (power in silver units, v / unit: about 0.3 / 0.6 / 1.6 a tier - all three ~ 2.5. Cards are never lost and a long
  // game reaches tier 3 in several tags: scripts/aug-syn.ts --sys measures the whole system, on vs off)
  fire: { ko: '불꽃', en: 'Fire', tiers: [T(2, { id: 'burn', v: 0.03 }, { id: 'fireup', v: 0.03 }), T(3, { id: 'burn', v: 0.03 }, { id: 'fireup', v: 0.03 }, { id: 'synfire', v: 0.15 }), T(4, { id: 'fireup', v: 0.1 }, { id: 'meteor', v: 0.36, n: 9 })] },
  frost: { ko: '서리', en: 'Frost', tiers: [T(2, { id: 'frost', v: 0.025 }, { id: 'frostup', v: 0.03 }), T(3, { id: 'frost', v: 0.03 }, { id: 'synfrost', v: 0.35 }), T(4, { id: 'frostup', v: 0.1 }, { id: 'frost', v: 0.06 }, { id: 'siege', v: 1 })] },
  poison: { ko: '독', en: 'Poison', tiers: [T(2, { id: 'poison', v: 0.012 }, { id: 'poisonup', v: 0.03 }), T(3, { id: 'poison', v: 0.015 }, { id: 'synpoison', v: 0.3 }), T(4, { id: 'poisonup', v: 0.25 }, { id: 'bleed', v: 0.06 }, { id: 'armorbreak', v: 0.04 })] },
  bolt: { ko: '번개', en: 'Lightning', tiers: [T(2, { id: 'chain', v: 0.04 }, { id: 'boltup', v: 0.03 }), T(3, { id: 'chain', v: 0.05 }, { id: 'synbolt', v: 1 }), T(4, { id: 'boltup', v: 0.1 }, { id: 'skystrike', v: 2.67, n: 8 })] }, // (tier 3: sky strikes, the old pillar's power)
  rapid: { ko: '연사', en: 'Rapid fire', tiers: [T(2, { id: 'aspd', v: 0.055 }), T(3, { id: 'aspd', v: 0.06 }, { id: 'arrows', v: 0.15 }), T(4, { id: 'aspd', v: 0.1 }, { id: 'arrows', v: 0.35 }, { id: 'momentum', v: 0.007 })] },
  pierce: { ko: '관통', en: 'Pierce', tiers: [T(2, { id: 'armorbreak', v: 0.02 }), T(3, { id: 'focus', v: 0.025 }), T(4, { id: 'pierce', v: 1 }, { id: 'giant', v: 0.3, n: 6 })] },
  blast: { ko: '폭발', en: 'Blast', tiers: [T(2, { id: 'rain', v: 0.18, n: 7 }), T(3, { id: 'rain', v: 0.18 }, { id: 'corpse', v: 0.06 }), T(4, { id: 'quake', v: 0.28, n: 10 }, { id: 'crowd', v: 0.004 })] },
  bounce: { ko: '튕김', en: 'Bounce', tiers: [T(2, { id: 'homing', v: 0.15 }), T(3, { id: 'bounce', v: 1 }), T(4, { id: 'chakram', v: 0.1, n: 6 })] }, // (2026-12-09: tier 3 no longer adds a whole split - it outweighed every other tag's tier 3)
  growth: { ko: '성장', en: 'Growth', tiers: [T(2, { id: 'atk', v: 0.075 }), T(3, { id: 'atk', v: 0.075 }, { id: 'manin', v: 0.0002 }), T(4, { id: 'final', v: 0.1 }, { id: 'manin', v: 0.0005 })] },
  gamble: { ko: '도박', en: 'Gamble', tiers: [T(2, { id: 'dice', v: 0.15 }), T(3, { id: 'crit', v: 0.025 }, { id: 'dice', v: 0.15 }, { id: 'reroll', v: 1 }), T(4, { id: 'dice', v: 0.3 }, { id: 'critdmg', v: 0.4 }, { id: 'reroll', v: 1 })] },
  execute: { ko: '처형', en: 'Execute', tiers: [T(2, { id: 'crit', v: 0.15 }, { id: 'overkill', v: 0.5 }), T(3, { id: 'overkill', v: 0.3 }, { id: 'wound', v: 0.15 }), T(4, { id: 'execute', v: 0.2 })] }, // (2026-12-09: overkill carries kills on - the swarm rounds were the execute build's wall)
  summon: { ko: '소환', en: 'Summon', tiers: [T(2, { id: 'twin', v: 0.15 }), T(3, { id: 'orbs', v: 0.04, n: 3 }), T(4, { id: 'shadow', v: 0.1 }, { id: 'orbs', v: 0.03 })] },
};
const synK = (tag: AugTag, b: { id: string; v: number; n?: number }) => {
  const d = AUG_BLOCK[b.id];
  return d && !d.int && !(d.unit === 1 && d.max === 1) && !b.id.startsWith('syn') ? { ...b, v: Math.round(b.v * AUG_SYN_K[tag] * 1e4) / 1e4 } : b; // (syn*: the elements' switches, e.g. the freeze length, stay)
};
export const AUG_SYNERGY = Object.fromEntries(
  (Object.keys(SYN_RAW) as AugTag[]).map((tag) => [tag, { ...SYN_RAW[tag], tiers: SYN_RAW[tag].tiers.map((t) => ({ need: t.need, blocks: t.blocks.map((b) => synK(tag, b)) })) }]),
) as Record<AugTag, { ko: string; en: string; tiers: AugSynTier[] }>;

/** A named two-block combo: active (found) while both blocks are on picked cards; adds its blocks once and multiplies
 *  the damage of its `amp` sources by (1 + v) (a hit's src: the block id - beam, burn, shadow, ...). */
export interface AugCombo {
  id: string;
  ko: string;
  en: string;
  needs: [string, string];
  blocks?: { id: string; v: number; n?: number }[];
  amp?: { src: string[]; v: number };
}
const C = (id: string, ko: string, en: string, needs: [string, string], blocks?: AugCombo['blocks'], amp?: AugCombo['amp']): AugCombo => ({ id, ko, en, needs, ...(blocks?.length ? { blocks } : {}), ...(amp ? { amp } : {}) });
const amp = (v: number, ...src: string[]) => ({ src, v });
export const AUG_COMBOS: AugCombo[] = [
  // the element combos (were the hidden two-tag combos of onhit.ts)
  C('steam', '증기 폭발', 'Steam Burst', ['frost', 'burn'], [{ id: 'steam', v: 1.5 }]),
  C('toxicbolt', '독전류', 'Toxic Current', ['poison', 'chain'], [{ id: 'toxic', v: 1 }]),
  C('thunderfire', '뇌화', 'Thunderfire', ['burn', 'critbolt'], [{ id: 'ignite', v: 0.12 }]),
  // the big shapes (several also read the other block themselves: src/sim/aug/big.ts COMBO)
  C('firesea', '불바다', 'Sea of Flames', ['phoenix', 'burn'], [{ id: 'fireup', v: 0.3 }], amp(0.5, 'phoenix', 'burn')),
  C('horizon', '사건의 지평선', 'Event Horizon', ['blackhole', 'corpse'], [], amp(0.4, 'blackhole', 'corpse')),
  C('skyfan', '천궁 부채', 'Heaven Fan', ['beam', 'split'], [], amp(0.3, 'beam')),
  C('sunray', '태양 광선', 'Sunray', ['beam', 'burn'], [], amp(0.4, 'beam', 'burn')),
  C('railpierce', '관통 레일', 'Piercing Rail', ['railgun', 'pierce'], [], amp(0.3, 'railgun')),
  C('sniper', '저격', 'Sniper', ['railgun', 'execute'], [{ id: 'critdmg', v: 0.3 }], amp(0.3, 'railgun')),
  C('netbounce', '빛의 그물망', 'Web of Light', ['lasernet', 'bounce'], [], amp(0.5, 'lasernet')),
  C('skyfall', '하늘이 무너진다', 'Falling Sky', ['meteor', 'rain'], [], amp(0.4, 'meteor', 'rain')),
  C('dragonbreath', '용의 숨결', "Dragon's Breath", ['dragon', 'burn'], [{ id: 'burn', v: 0.1 }], amp(0.5, 'dragon')),
  C('blizzard', '눈보라', 'Blizzard', ['tornado', 'frost'], [{ id: 'frostup', v: 0.3 }], amp(0.5, 'tornado')),
  C('collapse', '대붕괴', 'Great Collapse', ['blackhole', 'tornado'], [], amp(0.4, 'blackhole', 'tornado')),
  C('ringblade', '궤도 칼날', 'Ring Blades', ['orbs', 'chakram'], [], amp(0.4, 'orbs', 'chakram')),
  C('twinshadow', '쌍둥이 그림자', 'Twin Shadows', ['shadow', 'twin'], [], amp(0.4, 'shadow', 'twin')),
  C('jumpbolt', '도약 뇌격', 'Leaping Thunder', ['pillar', 'bounce'], [], amp(0.3, 'pillar')),
  C('thundergod', '뇌신', 'Thunder God', ['pillar', 'chain'], [], amp(0.4, 'pillar', 'bolt')),
  C('bladestorm', '회전 칼날', 'Blade Storm', ['chakram', 'split'], [], amp(0.3, 'chakram')),
  C('landslide', '산사태', 'Landslide', ['quake', 'knock'], [], amp(0.5, 'quake')),
  // the gimmick prisms
  C('chainrift', '연환 이간', 'Chained Discord', ['rift', 'link'], [], amp(0.5, 'rift', 'link')),
  C('deadmarch', '망자의 행렬', 'March of the Dead', ['convert', 'corpse'], [], amp(0.5, 'convert', 'corpse')),
  C('icefan', '얼음 부채', 'Frozen Fan', ['kongming', 'frost'], [], amp(0.5, 'kongming', 'shatter')),
  C('arrowforest', '화살 숲', 'Arrow Forest', ['turret', 'split'], [], amp(0.5, 'turret')),
  C('bigdipper', '북두칠성', 'Big Dipper', ['constellation', 'mark'], [], amp(0.5, 'constellation')),
  C('wardrum', '진군 북', 'War Drums', ['drum', 'burst'], [{ id: 'aspd', v: 0.15 }]),
  C('kaleido', '만화경', 'Kaleidoscope', ['mirror', 'shadow'], [], amp(0.4, 'mirror', 'shadow')),
  C('moonblade', '월하 참수', 'Moonlit Beheading', ['moon', 'boss'], [{ id: 'boss', v: 0.3 }], amp(0.4, 'moon')),
  C('rampage', '폭주', 'Rampage', ['musou', 'momentum'], [{ id: 'aspd', v: 0.1 }, { id: 'momentum', v: 0.01 }]),
  C('giantarrow', '거인의 화살', "Giant's Arrow", ['titan', 'giant'], [], amp(0.6, 'giant')),
  C('tamedseven', '맹획 길들이기', 'Taming Menghuo', ['tame', 'seven'], [{ id: 'boss', v: 0.3 }], amp(0.6, 'tame')),
  C('redhare', '마중적토', 'Red Hare Among Horses', ['lubu', 'momentum'], [], amp(0.4, 'lubu')), // (2026-12-11: 人中呂布 馬中赤兎 - 인중여포 + 가속)
  C('chaosdice', '혼돈의 주사위', 'Dice of Chaos', ['chaos', 'dice'], [{ id: 'dice', v: 0.3 }, { id: 'final', v: 0.05 }]),
  C('timestop', '시간 정지', 'Time Stop', ['rewind', 'siege'], [{ id: 'siege', v: 1 }]),
  C('backflow', '역류 진법', 'Backflow Formation', ['gravity', 'traps'], [], amp(0.6, 'traps')),
  C('farbleed', '천리 출혈', 'Thousand-Li Bleed', ['warp', 'bleed'], [], amp(0.6, 'bleed')),
  C('domino', '도미노', 'Domino', ['streak', 'overkill'], [], amp(0.5, 'overkill')),
  C('lastshot', '단 한 발', 'One Last Shot', ['inverse', 'lastx3'], [{ id: 'lastx3', v: 1 }]),
  C('lifeswap', '생사역전', 'Life and Death', ['swap', 'execute'], [{ id: 'execute', v: 0.3 }], amp(0.5, 'swap')),
  // 2026-12-09: the sky strikes (appended: the 업적 keep a bit per combo in this order)
  C('stormchain', '뇌운 연환', 'Chained Storm', ['storm', 'link'], [], amp(0.4, 'storm')),
  C('skychain', '천뢰 연쇄', 'Chain of Heaven', ['skystrike', 'chain'], [], amp(0.4, 'skystrike')),
];

/** Offers: a card sharing a tag the player already holds weighs this much inside its rarity (not guaranteed). */
export const AUG_SYN_WEIGHT = 1.5;

/** 주사위: each round's damage multiplier rolls DICE_LO .. DICE_LO + DICE_SPAN + v (the sim and the card texts both use these). */
export const DICE_LO = 0.5;
export const DICE_SPAN = 1;

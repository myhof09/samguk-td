// 증강 개인 (augment solo, 2026-12-06): one archer general, augments only. The building blocks every card is made of
// (cards = blocks + numbers: src/data/augments.json), the offer rules and the general's traits. Pure data: the sim
// (src/sim/aug.ts and src/sim/aug/*) gives each block its meaning. No gold, no skills, no other system here.

export type AugRarity = 'silver' | 'gold' | 'prism';
export type AugElem = 'fire' | 'frost' | 'poison' | 'bolt';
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
  tags?: AugElem[];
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
  B('critdmg', 'stat', 0.4, 5, 'critdmg'), // crit damage +v (base x2)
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
  B('chakram', 'big', 0.15, 4, 'chakram', { n: [4, 9] }), // 차크람: every n s a chakram flies out and back (x v)
  B('quake', 'big', 0.23, 6, 'quake', { n: [8, 15], prismOnly: true }), // 지진 균열: every n s a crack runs along the road (x v)
  // ---- on hit
  B('burn', 'hit', 0.15, 1.5, 'fire', { tags: ['fire'] }), // 적벽: burns v of the hit per s for 3 s; a burning death spreads it
  B('link', 'hit', 0.12, 1, 'link', { n: [3, 6] }), // 연환계: n enemies linked: each takes v of the damage dealt to another
  B('critbolt', 'hit', 0.3, 3, 'bolt', { tags: ['bolt'] }), // a crit chains lightning to 3 enemies (x v)
  B('corpse', 'hit', 0.2, 2, 'corpse'), // a kill explodes: v of the enemy's max HP around (boss: x0.1)
  B('frost', 'hit', 0.12, 1, 'frost', { tags: ['frost'] }), // slows; the 3rd hit freezes 1 s; a frozen enemy hit again shatters (x v)
  B('poison', 'hit', 0.06, 0.6, 'poison', { tags: ['poison'] }), // stacks of v of the hit per s; at 10 stacks bursts (x stacks)
  B('mark', 'hit', 0.2, 2, 'mark'), // marks the strongest enemy; arrows bounce to it (+v damage on the mark)
  B('armorbreak', 'hit', 0.06, 0.5, 'armor'), // each hit: the enemy takes +v more damage (up to 5 stacks)
  B('knock', 'hit', 0.3, 1.5, 'knock'), // hits push enemies back v tiles (bosses: none)
  B('stun', 'hit', 0.04, 0.3, 'stun'), // v chance to stun 0.5 s (bosses: none)
  B('chain', 'hit', 0.2, 1.5, 'bolt', { tags: ['bolt'] }), // every 4th hit chains lightning to 2 enemies (x v)
  B('bleed', 'hit', 0.1, 1, 'bleed'), // the hit enemy bleeds v of the hit per s while it moves
  // ---- conditional
  B('lowcastle', 'cond', 0.5, 4, 'castle'), // 배수진: + v x (missing castle HP %)
  B('execute', 'cond', 0.5, 1, 'execute'), // below 10% HP: dies (boss: x(1+v) instead)
  B('firstcrit', 'cond', 1, 8, 'crit'), // the round's first arrows crit for x(1+v)
  B('lastx3', 'cond', 1, 6, 'last'), // the round's last enemy takes x(2+v)
  B('boss', 'cond', 0.4, 4, 'boss'), // bosses take +v
  B('focus', 'cond', 0.04, 0.3, 'focus'), // 정조준: + v per hit on the same target (up to 10)
  B('elite', 'cond', 0.3, 3, 'elite'), // elites / legends take +v
  B('crowd', 'cond', 0.01, 0.08, 'crowd'), // + v per enemy on the field (up to 50)
  B('clean', 'cond', 0.3, 2, 'clean'), // after a round with no leak: +v this round
  B('opener', 'cond', 0.5, 4, 'opener'), // the round's first 5 s: +v
  B('momentum', 'cond', 0.02, 0.15, 'speed'), // attack speed + v per 5 s of the round (up to 10)
  B('overkill', 'cond', 0.3, 1, 'overkill'), // overkill damage x v carries to the nearest enemy
  // ---- growth / quests (a progress bar)
  B('hundred', 'quest', 1, 1, 'quest', { n: [600, 1200] }), // 백발백중: n hits -> +1 arrow
  B('manin', 'quest', 0.0007, 0.02, 'quest'), // 만인적: every kill +v attack (forever)
  B('seven', 'quest', 1, 1, 'quest', { n: [7, 7] }), // 칠종칠금: 7 boss kills -> bosses take x2
  B('samgo', 'quest', 1, 1, 'quest', { n: [3, 3] }), // 삼고초려: skip 3 picks -> the next offer is 3 prisms
  B('critquest', 'quest', 0.5, 2, 'quest', { n: [300, 800] }), // n crits -> crit damage +v
  B('roundquest', 'quest', 0.4, 2, 'quest', { n: [5, 12] }), // n rounds with no leak -> attack +v
  // ---- gamble / odd
  B('siege', 'odd', 1, 6, 'castle', { int: true }), // 공성계: once a round an enemy near the castle freezes every enemy v s
  B('dice', 'odd', 0.5, 2, 'dice'), // each round's damage rolls x0.5..x3 (+v to the top)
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
  B('gambler', 'odd', 0.17, 1, 'dice', { int: true, prismOnly: true }), // 도박사: the next 3 offers are skipped, then 2 prism cards at once
  B('moon', 'big', 1.2, 12, 'meteor', { prismOnly: true }), // 달 떨어뜨리기: once a boss round, a moon falls on the boss area (x v)
  B('streak', 'odd', 0.06, 0.6, 'arrows', { prismOnly: true }), // 연쇄 처치: kills within 1 s build a streak: +v arrows per step
  B('inverse', 'stat', 0.3, 3, 'giant', { prismOnly: true }), // 화살 크기 반전: arrows x(1 + v x (1 - enemies / 30))
];

export const AUG_BLOCK = Object.fromEntries(AUG_BLOCKS.map((b) => [b.id, b])) as Record<string, AugBlockDef>;

/** One card (src/data/augments.json). `b`: its blocks with numbers; tags: its element tags (the blocks' and its own). */
export interface AugCard {
  id: string;
  r: AugRarity;
  b: { id: string; v: number; n?: number }[];
  tags?: AugElem[];
}

export const AUG = {
  generalDef: 'g:황충', // every archer uses exactly 황충's attack stats
  baseMult: 4, // the general's hit x this (tuned with scripts/aug-bal.ts: the mode has no other upgrades)
  baseSpeed: 2, // its attacks x this faster than 황충's (one archer must keep up with a whole wave)
  hp: { mult: 1, growth: 1.2 }, // the mode's enemy HP: x mult x growth^(round - 1) (tuned: scripts/aug-bal.ts)
  offerCards: 3,
  pickSeconds: 15, // then a random card is taken (from the seed)
  rerolls: 5, // rerolls a game, all told (each flips one card to another of its rarity)
  flipTicks: 8, // the pick clock stops this long for a flip (~0.4 s)
  // the rarity of an offer (all 3 cards share it): prism / gold chance; due: [by round, at least n prism offers]
  offer: { prism: 0.24, gold: 0.25, due: [[8, 1], [16, 3], [26, 5], [36, 7], [46, 9]] as [number, number][] }, // (due: a little before the promise - the never-two-in-a-row rule may delay one)
  power: { silver: 1, gold: 2.5, prism: 6 } as Record<AugRarity, number>,
  powerSlack: 0.35, // a card's power within this of its rarity's (validation)
  counts: { silver: 300, gold: 150, prism: 100 } as Record<AugRarity, number>,
  // rarity weights of a card slot by round (linear between the points); at most one prism per offer
  weights: [
    { r: 1, silver: 85, gold: 14, prism: 1 },
    { r: 20, silver: 70, gold: 25, prism: 5 },
    { r: 50, silver: 55, gold: 33, prism: 12 },
    { r: 100, silver: 45, gold: 38, prism: 17 },
  ],
  bossGold: true, // after a boss kill: the next offer has at least one gold-or-better card
  // performance caps: live objects; past them the effect is dealt as damage at once (no new object)
  caps: { shots: 160, zones: 24, blasts: 40 },
  arrowSpeed: 14, // tiles per second
  setNeed: 3, // cards of one element tag for its hidden set
} as const;

/** The archer generals of the mode (category bow): each with one small trait made of blocks (a trade-off or flavour). */
export const AUG_GENERALS: { name: string; trait: { id: string; v: number; n?: number }[] }[] = [
  { name: '황충', trait: [{ id: 'execute', v: 0.25 }, { id: 'atk', v: 0.052 }] },
  { name: '하후연', trait: [{ id: 'aspd', v: 0.15 }, { id: 'atk', v: -0.009 }] },
  { name: '태사자', trait: [{ id: 'boss', v: 0.2 }, { id: 'atk', v: 0.074 }] },
  { name: '엄안', trait: [{ id: 'lowcastle', v: 0.6 }, { id: 'atk', v: 0.073 }] },
  { name: '손상향', trait: [{ id: 'twin', v: 0.1 }, { id: 'atk', v: 0.057 }] },
  { name: '장임', trait: [{ id: 'focus', v: 0.03 }, { id: 'atk', v: 0.064 }] },
  { name: '황조', trait: [{ id: 'crowd', v: 0.004 }, { id: 'atk', v: -0.156 }] },
  { name: '김시민', trait: [{ id: 'counter', v: 1 }, { id: 'atk', v: -0.16 }] },
  { name: '이억기', trait: [{ id: 'pierce', v: 1 }, { id: 'atk', v: -0.18 }] },
  { name: '변이중', trait: [{ id: 'burst', v: 0.3, n: 3 }, { id: 'aspd', v: -0.18 }, { id: 'atk', v: -0.12 }] },
  { name: '사이카 마고이치', trait: [{ id: 'critdmg', v: 0.4 }, { id: 'aspd', v: -0.08 }, { id: 'atk', v: 0.076 }] },
  { name: '황월영', trait: [{ id: 'traps', v: 0.1, n: 2 }, { id: 'atk', v: 0.056 }] },
  { name: '아케치 미쓰히데', trait: [{ id: 'dice', v: 0.25 }, { id: 'atk', v: -0.03 }] },
  { name: '손책', trait: [{ id: 'opener', v: 0.6 }] },
  { name: '손권', trait: [{ id: 'clean', v: 0.15 }, { id: 'atk', v: 0.078 }] },
  { name: '이성계', trait: [{ id: 'crit', v: 0.06 }] },
  { name: '주유', trait: [{ id: 'burn', v: 0.15 }, { id: 'atk', v: -0.109 }] },
  { name: '이순신', trait: [{ id: 'bounce', v: 1 }, { id: 'atk', v: -0.12 }] },
  { name: '오다 노부나가', trait: [{ id: 'firstcrit', v: 1 }, { id: 'atk', v: 0.071 }] },
  { name: '육항', trait: [{ id: 'corpse', v: 0.1 }, { id: 'atk', v: 0.077 }] },
];

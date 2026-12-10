// 증강 개인: the state of a game's general and its augments (inside SimState.ag; absent in every other game). Plain data
// only (snapshots, hashes, replays). See src/sim/aug.ts for the engine and docs/augment-solo.md for the contract.

export interface AugShot {
  x: number; // where it flies from (tiles)
  y: number;
  t: number; // target enemy id (homing: a new one if it is gone)
  tx: number; // the target's place when fired (a shot whose target died lands there)
  ty: number;
  at: number; // the tick it lands
  m: number; // damage x the general's hit
  k: AugShotKind;
  pr?: number; // pierce left
  bo?: number; // bounces left
  sp?: number; // split arrows on impact
  bm?: number; // boomerang: hits again on the way back at x bm (0 = on its way back)
  hm?: 1; // homing
  hit?: number[]; // enemies it already hit (pierce / bounce / boomerang)
  nf?: 1; // no on-hit procs (a secondary arrow)
}

export type AugShotKind = 'arrow' | 'split' | 'bounce' | 'giant' | 'rain' | 'twin' | 'shadow' | 'store' | 'counter' | 'burst' | 'back' | 'mirror';

/** A live big effect (beam, tornado, black hole, orbs, trap, ...): it acts on its own clock (`next`), until `end`. */
export interface AugZone {
  k: string; // the block id
  x: number;
  y: number;
  a?: number; // angle / path distance / phase
  r: number; // radius (tiles)
  m: number; // damage x the general's hit per act
  next: number; // the tick it acts next
  every: number; // ticks between acts
  end: number; // the tick it goes
  t?: number; // a target enemy id
  n?: number; // a counter (stored arrows, pulls, ...)
  h?: number; // 인중여포: the tick he strikes next (the zone moves every tick)
}

export interface AugState {
  gen: string; // the general's name ('' until picked)
  tgt: 0 | 1 | 2; // 맨 앞 / 체력 높은 적 / 보스
  cards: string[]; // picked, in order
  off?: { c: string[]; at: number; n: number; three?: 1; b?: 1; r?: 'silver' | 'gold' | 'prism'; seen?: string[] }; // b: bought (증강 구매: no pick clock, not a free offer); r: the offer's one rarity; seen: every card shown in it (rerolls) // the open offer: its cards, the tick it opened, its number; three: 삼고초려's 3 prisms
  owed: number; // offers still to come (one per finished round)
  offers: number; // offers opened so far (the seed key of each)
  rr: number; // rerolls left
  rrN: number; // rerolls used (a reroll's seed key)
  st: Record<string, number>; // every picked block's v, summed (the trait's too)
  sn: Record<string, number>; // a block's n: the best one picked (every Nth: the smallest)
  q: Record<string, number>; // counters (hits, crits, kills, boss kills, quests done, ...)
  cd: number; // ticks to the next volley
  af: number; // fraction of an extra arrow carried (st.arrows)
  shotN: number; // arrows fired (every Nth arrow)
  sh: AugShot[];
  zn: AugZone[];
  rng: number; // its own RNG (crits, dice, procs): the waves never move with the picks
  bossGold?: 1; // the next offer has a gold-or-better card (a boss was killed)
  rd: { leaked: number; first: number; dice: number; focus: number; focusN: number }; // this round: leaks, arrows fired, dice roll, 정조준 target / stacks
  unit: number; // the general's unit id on the field
  gold: number; // gold from kills (config AUG.gold), spent on 강화 (augUp)
  up: number[]; // 강화 levels: [attack, speed, crit chance, crit damage] (config AUG.up)
  buyC: number[]; // 증강 구매: offers bought so far per rarity [silver, gold, prism] (the price rises with it)
  buyQ: string[]; // bought offers not shown yet (rarities, in order)
  buyN: number; // bought offers opened (their keyed RNG)
  // per-enemy state of src/sim/aug/onhit.ts (plain maps keyed by enemy id; cleaned when the enemy is gone)
  bn?: Record<number, [number, number, number?]>; // burn: [damage per second, end tick, spread generation (0: lit by a hit)]
  bns?: Record<number, number>; // the tick a spread last lit this enemy (no re-lighting by a spread for a while)
  pc?: { x: number; y: number; r: number; end: number; per: number; hit: number[] }[]; // poison clouds (2026-12-09): where, how far, until, one stack's damage / s, who it poisoned already
  ec?: Record<number, [number, number]>; // freezes on an enemy: [count, window end tick]
  es?: Record<number, [number, number]>; // staggers on an enemy: [count, window end tick]
  ps?: Record<number, [number, number, number]>; // poison: [stacks, damage per second (all stacks), end tick]
  ab?: Record<number, [number, number]>; // armorbreak: [stacks, end tick]
  bl?: Record<number, [number, number, number]>; // bleed: [damage per second, end tick, last road distance]
  fz?: Record<number, number>; // frost hits counted toward the freeze
  fzu?: Record<number, number>; // frozen until this tick (the next hit shatters)
  lk?: number[]; // linked enemy ids (연환계)
  mk?: number; // the marked enemy's id
  bg?: AugBig; // big.ts / odd.ts state (created on first use)
  gm?: AugGim; // gimmick.ts state (created on first use)
  // synergy.ts: the tier applied per tag (tags at tier >= 1), picked cards per tag, found combos (in order), the
  // combos' damage factor per hit source
  syn?: Record<string, number>;
  synN?: Record<string, number>;
  combos?: string[];
  camp?: Record<string, number>;
}

/** One hit about to land / that landed (the hooks read and change it). */
export interface AugHit {
  e: import('../sim').Enemy;
  base: number; // the general's hit x the source's multiplier
  mult: number; // conditional multipliers so far
  crit: boolean;
  src: AugShotKind | string; // what dealt it (arrow, burn, beam, ...)
  elem?: 'fire' | 'frost' | 'poison' | 'bolt';
  nf?: boolean; // a secondary hit: no on-hit procs
  ex?: 1; // an execution (x1e9): its number is not a hit (업적 일격필살's biggest hit leaves it out)
  dealt: number; // filled after it landed
  killed: boolean;
}

/** big.ts (beam ... quake) and odd.ts: block clocks and the live effects' own data (plain data, hashed). */
export interface AugBig {
  at: Record<string, number>; // a block's next fire tick (beam, railgun, meteor, ...)
  c: Record<string, number>; // counters (crits to the next phoenix, arrows to the next black hole, ...)
  id: number; // the last zone id given (AugZone.n of a big zone)
  zd: Record<string, number[]>; // a big zone's own numbers by its id ('h' + id: the enemies it already hit)
  ln: number[]; // 광선 그물: [enemy id, tick of its last hit, ...] (the last ~1 s)
  siege?: number; // 공성계: the round it was used
  trapN?: number; // 팔진도: traps laid (the n they were laid for)
}

/** gimmick.ts (prism gimmicks): per-enemy maps keyed by enemy id (cleaned when the enemy is gone) and block clocks. */
export interface AugGim {
  rift: Record<number, number>; // 이간계: turned until this tick
  riftCd: Record<number, number>; // 이간계: can turn again at this tick
  warpCd: Record<number, number>; // 축지법: can be sent back again at this tick
  fanSt: Record<number, number>; // 공명의 부채: damage stored while frozen
  at: Record<string, number>; // a block's next tick (gravity, swap, fan arm / end, moon fall, rewind round, ...)
  c: Record<string, number>; // counters (convert kills, musou gauge, titan rounds, drum beats, streak, ...)
  cs: number[]; // 별자리: the remembered hit points [x, y, ...]
  chaos?: [string, number, number]; // 혼돈: [block id, v added, 1 = its n was set by chaos]
  moonT?: number; // 달: the boss it falls on
}

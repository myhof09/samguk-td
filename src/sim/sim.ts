// Pure, deterministic game simulation. No Phaser, no DOM, no Date/Math.random.
// Only + - * / sqrt floor round are used on numbers so results are bit-identical
// across JS engines (needed for lockstep co-op later).

import { BALANCE, CATEGORIES, FIRST_GENERAL_TIER, GENERALS, TIERS, type Category, type EnemyTier } from '../../config/balance';
import { counterIndex, counterMultiplier, GENERALS_BY_TIER, getDef, soldierKey, type UnitDef } from './defs';
import { MAP4 } from '../map4/geo4';
import { AREA_A, AREA_CORRIDOR, AREA_DUEL, DUEL_BASE, areaOfZone, buildMap, buildMap4Geo, buildMapHex, buildMapSolo, buildMapVs, cellNextToRoad, cellPos, hexAt, isCenterCell, isValidCell, pointAt, type Area, type MapGeo } from './map';
import { hexAlong, hexField, nextHex } from './hex';
import { keyed, keyedId, pickWeighted, rand, randInt } from './rng';
import { AWAKEN, type Awaken } from '../../config/weapons';
import { KIT, type Kit } from '../../config/kits';
import { DUEL } from '../../config/duel';
import { DUEL_ITEM, ITEM_BY_ID, type ItemDef, type ItemStat } from '../../config/items';
import { duelComesAt, duelCommand, duelGeo, openDuel, stepDuel, type ArenaKey, type Duel } from './duel';
import { MYTH, MYTH_ONLY } from '../../config/mythic';
import { INF } from '../../config/infinite';
import { AUG } from '../../config/augment';
import { augCommand, augFlush, augHp, augKilledBoss, augLeak, augRound, augTick, newAug } from './aug';
import type { AugState } from './aug/types';

export const TPS = BALANCE.ticksPerSecond;
const MAX_TIER = TIERS.length - 1;

/** A team = one player: 0 = 홍군, 1 = 청군 (the 4-player map also 2 = 황, 3 = 녹). */
export type TeamId = number;
/** One player per team: seat 1 = 홍군 (team 0), seat 2 = 청군 (team 1); 4-player map seats 3, 4 = teams 2, 3. */
export type Seat = number;
export const seatTeam = (seat: Seat): TeamId => seat - 1;

export type Phase = 'prep' | 'running' | 'lost' | 'won';

export interface Unit {
  id: number;
  team: TeamId;
  def: string;
  cell: number; // -1 when in barracks; >= CENTER_BASE = shared center cell
  slot: number; // barracks slot, -1 when on the field
  cooldown: number; // ticks until next attack
  lockUntil?: number; // tick until which a unit moved into the center is locked
  keep?: boolean; // padlock: never used as merge material (manual or auto)
  born?: number; // round it was drawn / merged (여몽)
  skillCd?: number; // ticks until the active skill is ready
  hits?: number; // hit counter (관우: every Nth hit)
  stackTarget?: number; // 장합: enemy id of the current streak
  stacks?: number;
  hasteTicks?: number; // 조조's 호령: attacks faster while > 0
  soakTicks?: number; // 갓파's 물보라: attacks slower while > 0 (BALANCE.yokai.skills.kappa.speed)
  sealTicks?: number; // 손오공's 여의봉 / 치우천왕's 안개: a general hit cannot attack (nor cast) while > 0
  awk?: number; // 무기 각성: attacks counted for an every-N-th-attack awakened skill
  awkAt?: number; // 무기 각성: the tick a timed awakened skill is next ready
  awkBuff?: { atk: number; haste: number; ticks: number }; // an awakened ally's aura on this unit
  dk?: number; // 오늘의 도전: the unit's identity for its keyed rolls (its summon / reward / merge; absent: the id)
  rc?: number; // ...its rolls so far (attacks, skills)
  hp?: number; // 축성: HP left on the field (absent = full, BALANCE.hex.unitHp by tier; full again at every round start)
  duelAtk?: number; // 일기토 only (a duel general): damage + this (a famous pair)
  item?: string; // 일기토 reward (config/items.ts id): this game only; a merge keeps the best of the three, a sale loses it
  itemHaste?: number; // its item's killHaste: ticks left
  itemN?: number; // its item's attack count (적토마 every 3rd, 절영 / 말방울 every 4th)
  itemK?: number; // 한혈마: kills this round
  itemKR?: number; // ...the round they are of
  itemC?: number; // 적토마: attacks counted (every 3rd strikes again)
  // 신화 (config/mythic.ts): a mythic general (an ancient's def; its name counts for 조합 / 진영 as before) and its state
  myth?: 1;
  mAwk?: 1; // awakened as a mythic (the highest awakening of the 4 merged), whatever its name's own awakening
  mGate?: number; // 관우: gates passed in a row
  mGateR?: number; // 관우: the round he last killed an elite / legend / boss enemy
  mLvl?: number; // 관우: levels done (the awakening boost)
  mL?: number; // 광개토대왕: rounds of land gained (영토 확장, rule < v5)
  mG?: number; // 광개토대왕 (rule v5): the stele's gauge (MYTH.stele.need = full)
  mF?: number; // 광개토대왕 (rule v5): the tick the last stele fell
  rD?: number; // 여포 (신화 v2): where he rides on his road (its distance)
  rDir?: number; // 여포 (신화 v2): which way he rides (1 / -1)
  mAt?: number; // 조조 / 노부나가 / 항우: the tick the mythic skill next starts
  mOn?: number; // 노부나가: the tick his volley ends
}

export interface Enemy {
  id: number;
  side: number; // spawn end, also the path index (4-player map: the zone)
  tier: EnemyTier;
  category: Category;
  faction: number;
  pace?: number; // speed factor of the round it came in (40-50 x1.1, 51-60 x1.2, 몽고군 61-70 x1.5; 2-player x1.1 from 51); none = x1
  hp: number;
  maxHp: number;
  dist: number;
  x: number; // cached path position (tiles), updated when the enemy moves
  y: number;
  area: Area; // loop A / loop B / bridge / corridor (units only shoot their own area)
  slowTicks: number;
  slow: number;
  // 받는 피해 증가 (enemies have no armor stat): per source (a general's def key; every 책략병 together = one), its
  // [size, ticks left]. One general: only its strongest counts. Several: the strongest x1, the next x0.5, then x0.25
  // ... (each half the one before), added (ampOf, BALANCE.amp)
  amp?: Record<string, [number, number]>;
  stunTicks?: number; // stun / freeze: does not move
  backTicks?: number; // 위의 모사: walks backward while > 0
  ccN?: number; // 증강 개인: crowd-control hits taken in the current window (AUG.cc)
  ccEnd?: number; // 증강 개인: tick the window ends
  revived?: boolean; // 병마용: already rose again once
  reviveTicks?: number; // 병마용: crumbled (0 HP, no target, not moving) until it rises with BALANCE.terracotta.revive of its HP
  mazeTicks?: number; // 촉한의 지낭: in the 팔진도 maze, slower on top of any other slow
  loyal?: boolean; // 강동의 충신: hit by one of the three, its castle damage is lower
  burnTicks?: number; // 육손: burning
  itemHit?: number[]; // units (ids) with a firstHit item that have hit it already
  burnDps?: number;
  burnTeam?: TeamId;
  hitBy?: number[]; // 안량 / 마대: unit ids that already landed their first hit
  r?: number; // 2인 경쟁: the round it came in (each player's waves are counted apart)
  kind?: EnemyKind; // 제천대성 (81-90) and 산해경 (91-100) rounds: which kind (EnemyKind)
  staffAt?: number; // 손오공: the tick his next 여의봉 warning starts
  staff?: { x: number; y: number; strike: number }; // 손오공: the warned circle (fixed) and its strike tick
  peached?: boolean; // 손오공: 반도 복숭아 used
  fogAt?: number; // 치우천왕: the tick his next 안개 warning starts
  fog?: { x: number; y: number; on: number; off: number }; // 치우천왕: the fog circle, from tick on (warned before) to off
  bros?: number; // 치우천왕: 청동 형제 calls used (BALANCE.shanhai.brothers.at)
  enraged?: true; // 치우천왕: 격노
  // 백귀야행 mini-bosses' skills (BALANCE.yokai.skills): the tick the next one winds up, the wind-up (acts at `at`; x / y:
  // its circle, if any), and what is on now (until the tick in each)
  skillAt?: number;
  cast?: { at: number; x: number; y: number };
  skillUsed?: true; // 장산범 / 슈텐도지: their once-only skill used
  ward?: number; // 백택: no damage until this tick
  hidden?: number; // 누에: nobody targets or hurts it until this tick
  iron?: number; // 불가사리: damage x armor until this tick
  rush?: { k: number; until: number }; // 텐구 / 이무기: speed x k until the tick
  burnDef?: string; // who set it burning (육손, 황개, 가후): the damage meter
  guarded?: true; // 주태 hit it: half castle damage if it gets through (not bosses)
  supBy?: Record<string, number>; // 무기 각성: "team:name" of a support general whose slow / debuff is on it -> until tick
  coins?: number; // kill reward (dense waves split it); default BALANCE.enemies.killCoins[tier]
  share?: number; // part of the round's income (hundredths of a coin): to the killer; a boss's to its side's team
  leak?: number; // castle damage when it gets through; default BALANCE.castle.damageByEnemyTier[tier]
  // 축성 only: the hex it walks to (-2: the castle itself; absent: the flag's first hex), the hex it came from, and
  // while it is cut off and next to a blocker: that wall / unit's hex and the tick of its next blow
  hc?: number;
  pc?: number;
  atk?: number;
  atkAt?: number;
  zy?: TeamId; // 신화 주유: burning with his fire (the spread on death; his player's)
  lk?: TeamId; // 신화 육항: hit by him (it bursts when it dies; his player's)
  ig?: number; // 용린 마갑: hit by its general: its castle damage x (1 - ig)
  stk?: Record<number, number>; // 쇠 등자: hits on it per unit (id)
}

/** 축성: a wall on a hex (HP left). */
export interface Wall {
  cell: number;
  hp: number;
}

/** Burning ground (주유). */
export interface Fire {
  area: Area;
  x: number;
  y: number;
  r: number;
  ticks: number;
  dps: number;
  team: TeamId;
}

/** A skill that stays on the road (config/kits.ts): a cloud (damage over time + slow), a marked rain of arrows, a mine. */
export interface Zone {
  k: 'cloud' | 'rain' | 'mine';
  id: string; // the general's id (the view's effect)
  area: Area;
  x: number;
  y: number;
  r: number;
  team: TeamId;
  uid: number; // the unit that made it
  by: string; // its def key (the damage meter)
  ticks: number; // cloud: left; mine: fuse left
  dps?: number; // cloud: per second
  slow?: number; // cloud
  at?: number; // rain: the tick of the next barrage
  left?: number; // rain: barrages left
  gap?: number; // rain: ticks between barrages
  mult?: number; // rain / mine: x his hit
  trig?: number; // mine: goes off when an enemy is this close
  done?: true;
}

export interface Team {
  coins: number; // whole coins (what draws and upgrades spend)
  coinFrac: number; // + hundredths of a coin not yet whole (0..99): kill income is fixed point (addGold)
  rewards?: string[]; // 보상 보관함: boss reward units waiting for a free barracks slot (enter automatically)
  upgrades: [number, number, number];
  sunjianRound?: number; // 손견: the round of sunjianGot (absent until a 손견 of this team first kills)
  sunjianGot?: number; // 손견: bonus coins (hundredths) this team got this round, from all its 손견 together
  awakened?: string[]; // 무기 각성: this player's awakened generals (by name: merges keep it), in order
}

/**
 * 공동 창고 (4-player map only): gold a player puts in can be taken only by the other players, at most
 * BALANCE.coop4.takePerRound a round each. Every deposit / withdrawal is logged in the game state.
 */
export interface Storage {
  held: number[]; // per depositor: their gold still in the storage
  round: number; // the round of `taken`
  taken: number[]; // per player: taken this round
  put: number[]; // per player: deposited in all
  took: number[]; // per player: taken in all
  log: { r: number; t: TeamId; n: number }[]; // round, player, +deposit / -withdrawal
}

/** What a player may take from the storage now: the others' gold, within this round's limit. */
export function storageTakeable(s: SimState, team: TeamId): number {
  const st = s.storage;
  if (!st) return 0;
  const others = st.held.reduce((a, v, o) => a + (o === team ? 0 : v), 0);
  const taken = st.round === s.round ? st.taken[team] : 0;
  return Math.max(0, Math.min(others, BALANCE.coop4.takePerRound - taken));
}

/** 제천대성 enemies: 화과산 원숭이병, 소머리 요괴병, 둔갑 요괴, 우마왕, 작은 요괴 (BALANCE.wukong); 산해경: 구미호,
 *  삼족오, 필방, 상류, 불씨, 사흉 (도철 · 혼돈 · 도올 · 궁기), 치우천왕 and his 청동 형제 (BALANCE.shanhai). */
export type EnemyKind =
  | 'monkey' | 'ox' | 'trick' | 'bull' | 'imp' | 'wukong'
  | 'fox' | 'crow' | 'bifang' | 'xiangliu' | 'ember' | 'taotie' | 'hundun' | 'taowu' | 'qiongqi' | 'chiyou' | 'brother'
  | 'dokkaebi' | 'jiangshi' | 'oni' | 'kappa' | 'jangsan' | 'baize' | 'tengu' | 'imugi' | 'nue' | 'bulgasari' | 'kui' | 'shuten' | 'yeomra' | 'shade';

/** The 81-110 kinds rolled from the tier (HP / speed factors), 81-90's, 91-100's or 101-110's. */
export const kindDef = (k: EnemyKind | undefined) => (k ? BALANCE.wukong.kinds[k] ?? BALANCE.shanhai.kinds[k] ?? BALANCE.yokai.kinds[k] : undefined);
/** The mini-bosses' traits: the 사흉 of 91-99 and the 백귀야행 mini-bosses of 101-109 (BALANCE.yokai.traits). */
const FIEND_TRAIT: Record<string, 'glutton' | 'unstoppable' | 'armor' | 'fast' | 'regen'> = { taotie: 'glutton', hundun: 'unstoppable', taowu: 'armor', qiongqi: 'fast', ...BALANCE.yokai.traits };
export const traitOf = (e: { kind?: EnemyKind }) => (e.kind ? FIEND_TRAIT[e.kind] : undefined);
/** 사흉 (91-99) and the 백귀야행 mini-bosses (101-109). */
export const isFiend = (e: { kind?: EnemyKind }) => traitOf(e) !== undefined;
/** Damage taken x this at `tick`: 도올 / 불가사리 / 슈텐도지 (armor), 오니; 불가사리's 쇠 먹기 on top. */
export function armorOf(e: Enemy, tick: number): number {
  if ((e.iron ?? 0) > tick) return BALANCE.yokai.skills.bulgasari.armor; // 쇠 먹기: instead of its armor trait (not on top: x0.35 was too hard)
  if (e.kind === 'oni') return BALANCE.yokai.oniArmor;
  if (traitOf(e) !== 'armor') return 1;
  return e.kind === 'taowu' ? BALANCE.shanhai.fiend.taowuArmor : BALANCE.yokai.trait.armor;
}
/** 혼돈 / 백택 / 누에: nothing holds it. */
const unstoppable = (e: Enemy) => traitOf(e) === 'unstoppable';

export interface Spawn {
  tier: EnemyTier;
  category: Category;
  kind?: EnemyKind;
  at: number; // round tick it spawns at (both ends)
  hp: number; // this enemy's share of its base enemy's HP / coins / leak damage (integers)
  coins: number;
  leak: number;
  share: number; // this enemy's part of the round's income, in hundredths of a coin (each side: its team's)
}

export interface SimState {
  easy?: true; // 난이도 쉬움: enemy HP x BALANCE.enemies.easyHp (absent = 어려움)
  tick: number;
  rng: number;
  phase: Phase;
  round: number; // 0 during prep
  /** Alone while still in the match queue (onestore, solo only; never set in a room): prep does not end yet. */
  prepHold?: boolean;
  roundTick: number;
  castleHp: number;
  teams: Team[];
  units: Unit[];
  enemies: Enemy[];
  nextId: number;
  wave: Spawn[]; // current wave composition (spawned identically at both ends)
  nextWave: Spawn[]; // built one round ahead (곽가 shows its exact counts)
  fires: Fire[];
  zones?: Zone[]; // 조선 / 일본 skills that stay on the road: 독 안개, 화차 화살비, 진천뢰 (absent until the first)
  waveSpawned: number;
  advanceAt: number; // the round's wave is cleared: the next round starts at this tick (-1 = not yet)
  waveCategory: Category;
  nextCategory: Category;
  bossCategory: Record<number, Category>; // every boss round's category, rolled at game start (shown 3 rounds ahead)
  faction: number;
  rush?: true; // 증강 개인: round 60 ran too long (AUG.rushRounds): the rest charge the castle
  cleared?: true; // round 60 survived: a CLEAR for the records, the game goes on into the 몽고군 rounds
  mongolBeaten?: true; // 몽고 격퇴: a round-70 boss (징기스칸) killed; the game goes on into the 병마용 rounds (71-80)
  qinBeaten?: true; // 진시황 격파: a round-80 boss killed; the game goes on into the 제천대성 rounds (81-90)
  wukongBeaten?: true; // 손오공 격파: a round-90 boss killed; the game goes on into the 산해경 rounds (91-100)
  chiyouBeaten?: true; // 치우천왕 격파: a round-100 boss killed; the game goes on into the 백귀야행 rounds (101-110)
  mode?: SimMode; // 4: the 4-player co-op map (src/map4); 'vs': 2인 경쟁 (buildMapVs); 'solo': 1인 (buildMapSolo); absent = the 2-player co-op map
  // 1인 only: the enemies that the 2-player map sends in from the far end, spawned here at the tick they would have
  // reached this field (spawn tick + crossTicks), whatever round it is by then
  delayed?: { at: number; w: Spawn; pace: number; r: number; faction: number; born?: number }[];
  // 다음 웨이브 (or a round's time up) before its wave spawned in full: the rest of that wave keeps spawning on its own
  // timing (absolute ticks), as enemies of its round, while the next wave comes (waves stack; absent until the first)
  carry?: { at: number; w: Spawn; r: number; faction: number }[];
  // 2인 경쟁 only (absent otherwise): each player's own castle HP, the tick each player fell (-1 = standing), the result
  // (the winning team, or -1 = 무승부) once the first castle fell, each player's own draw RNG, 적벽대화 per player
  castles?: number[];
  fellAt?: number[];
  vsWinner?: number;
  drawRng?: number[];
  chibiVs?: number[];
  storage?: Storage; // 4-player map: 공동 창고
  walls?: Wall[]; // 축성: the walls standing (absent in every other mode)
  wallsBuilt?: number; // 축성: walls built so far (the first BALANCE.hex.freeWalls are free)
  oath?: number[]; // 도원결의 per team: 0 = never yet, 1 = on now, 2 = was on (absent until it first happens)
  guard?: number[]; // 악래와 호치 per team, the same way
  tiger?: number[]; // 강동의 호랑이 per team, the same way
  five?: number[]; // 오호대장군 per team, the same way
  upSolo?: 1; // 2-player game started with one seated player: individual upgrades at the base prices (absent = shared)
  upBuyers?: number[][]; // 2-player shared upgrades: per line, the buyer (team) of each level, bottom up (absent until the first)
  upTick?: number[]; // ...the tick of each line's last purchase (one level per line per tick)
  combo?: Record<string, number[]>; // 조합 per id (BALANCE.combos) per team: 0 / 1 / 2 as 도원결의 (absent until one first happens)
  comboAt?: Record<string, number[]>; // the next action tick per "id.member" timer per team (-1: off)
  realm?: number[]; // 진영 통일 per kingdom (BALANCE.realm.kingdoms order), the whole team: 0 / 1 / 2 as above
  chibiAt?: number; // 적벽대화: the tick of the next fire wave (-1 = off; absent until 오 first turns on)
  realmVs?: number[][]; // 2인 경쟁: 진영 통일 per player (each player's own field), per kingdom as `realm`
  mergeR?: number[]; // per team: the round of its first 합성 (0 = none yet; absent until the first; 업적)
  kills: number[];
  awRng?: number; // 무기 각성 rolls: their own RNG stream (from the seed), so they never shift the main one
  // 오늘의 도전 (from 2026-11-03): the day's seed. Every roll a player's play can move is keyed instead of drawn from
  // the running RNG (src/sim/rng.ts keyed): the N-th summon, the N-th merge of its exact units, a unit's N-th combat roll, a
  // general's N-th awakening roll, a boss round's reward. Only the waves draw from `rng` (round by round): the same
  // game for everyone that day. Absent in every other game.
  daily?: number;
  // 증강 개인 (2026-12-06, src/sim/aug.ts): the general and its augments; augSeed: the game's seed (its offers' key)
  ag?: AugState;
  augSeed?: number;
  dailyN?: number[]; // per team: summons so far
  dailyM?: Record<string, number>; // per exact merge (its units' defs): times done (the merged unit's identity)
  dailyAw?: Record<string, number>; // per "team:general": awakening rolls so far
  leaks: number;
  // 일기토 (1인 only; src/sim/duel.ts): the seed of its rolls, the tick the next one opens (absent: none coming), the
  // one under way (the world does not step meanwhile: s.tick stands still), the frames spent in duels so far (the input
  // clock: clockOf), the duels so far (n fought, w won, d declined, champions met / beaten); duelSyn: a duel's own sim only, the field's 진영
  // 시너지 (its generals still count on their cells)
  duelSeed?: number;
  duelAt?: number;
  ir?: 1; // 무한도전 in this game (rule v4, 2026-11-19; a log lv < 4 replays ending at 110)
  m2?: 1; // 신화 v2 (2026-11-21): 광개토대왕릉비 instead of 영토 확장, 육항 5%. Old records verify the old way by their build:
  // scripts/verify.ts replays each record in a checkout of its own build's commit (a build before this has no m2)
  conq?: number; // 무한도전: the input clock (clockOf) when round 110 was cleared (완전 정복; the game goes on)
  infB?: Record<number, number>; // 무한도전: the round (1-110) each round past 110 plays as
  mr?: 1; // 신화 in this game (rule v3, 2026-11-19; a log lv < 3 replays without it)
  my?: MythState; // 신화: absent until the first window
  duel?: Duel;
  duelT?: number;
  duels?: { n: number; w: number; d: number; m?: string[]; b?: string[]; o?: number }; // (m / b: the champions met / beaten, ids; o: 1v1 duels won)
  duelSyn?: Synergy;
  duelA?: ArenaKey; // a duel's own sim: its arena (absent: 1인's)
  duelCounter?: number; // a duel's own sim: its counters' strength (config/duel.ts counterK)
  // 일기토 items this game (ids): shown as a duel's prize (seen), given to a general (got); the record's 도감
  items?: { seen: string[]; got: string[] };
  // team damage meter: HP actually removed by each team's units (basic hits, skills, burning), per game and
  // per round, and per unit type (top general at the end). Integers: part of the deterministic state.
  dmg: TeamDamage;
  // per team, for the players' records: draws, the round of the first ancient unit (0 = none yet), and team
  // kills / draws at the start of each round (index = round), so a mid-game joiner is credited from its round
  stats: TeamStats;
}

/** 신화 per team (config/mythic.ts). */
export interface MythState {
  made: number[]; // mythics made so far (업적, the records)
  ids: string[][]; // the mythic generals made (skill ids; the 도감)
  wei: number[]; // 조조: the tick his 위 lasts until
  draft: ({ opts: string[]; until: number } | null)[]; // 제갈량: a pick-1-of-3 draw waiting
  charges: number[]; // 제갈량: pick-1-of-3 draws left
  chargeR: number[]; // 제갈량: the round the last charges came
  stele?: Stele[]; // 광개토대왕릉비 (rule v5): the steles falling / standing now
}

/** 광개토대왕릉비: one stele - its shadow until `land`, then a roadblock on path `side` at `dist` until `until`. */
export interface Stele {
  team: TeamId;
  unit: number;
  side: number;
  area: Area;
  dist: number; // on its path (-1: 축성, no roadblock)
  x: number;
  y: number;
  at: number; // the tick it was called
  land: number;
  until: number;
  landed?: 1;
}

export interface TeamStats {
  draws: number[];
  firstAncient: number[];
  killsAt: number[][];
  drawsAt: number[][];
}

export interface TeamDamage {
  total: number[];
  round: number[];
  byDef: Record<string, number>[];
  hist?: number[][]; // per team: each finished round's damage (round 1 first; the game details' graph; from 2026-11-02)
  len?: number[]; // each finished round's length in ticks (the same rounds as hist)
  field?: Record<string, number>[]; // per team: general def key -> ticks its copies stood on the field in running rounds (each copy counts; from 2026-11-02)
}

export type Command =
  | { t: 'draw'; seat: Seat }
  | { t: 'place'; seat: Seat; unit: number; cell: number }
  | { t: 'store'; seat: Seat; unit: number; slot?: number } // slot: that barracks slot (taken: swap); none = the first free one
  | { t: 'merge'; seat: Seat; unit: number; with?: number[] } // with: the 2 partners (else chosen by the sim)
  | { t: 'keep'; seat: Seat; unit: number; on: boolean }
  | { t: 'sell'; seat: Seat; unit: number }
  | { t: 'upgrade'; seat: Seat; group: number }
  | { t: 'mergeTier'; seat: Seat; tier: number } // 합성 panel row: every set of that tier at once
  | { t: 'refund'; seat: Seat; group: number; solo?: boolean } // undo the highest level of an upgrade line (for refundRate of its cost); solo: set by the room when one player is alone in the game
  // round flow: in a room the room seals these once every seated player voted (solo: at once)
  | { t: 'advance'; seat: Seat } // 다음 웨이브: the next round starts now (waves may overlap)
  | { t: 'surrender'; seat: Seat } // 항복: the game is lost now
  | { t: 'deposit'; seat: Seat; amount: number } // 4-player map: put own gold into the 공동 창고
  | { t: 'withdraw'; seat: Seat; amount: number } // 4-player map: take the others' gold (limit a round)
  | { t: 'upmode'; seat: Seat; solo: true } // set by the room / a practice game at tick 0: one seated player -> individual upgrades
  | { t: 'wall'; seat: Seat; cell: number } // 축성: build a wall on an empty hex
  | { t: 'unwall'; seat: Seat; cell: number } // 축성: pull a wall down (nothing back)
  // 일기토: send a field general to a duel cell (cell -1: back off it), start the fight, or say no
  | { t: 'duelPlace'; seat: Seat; unit: number; cell: number }
  | { t: 'duelStart'; seat: Seat }
  | { t: 'duelDecline'; seat: Seat }
  // 신화: pick one of 제갈량's 3
  | { t: 'mythPick'; seat: Seat; i: number }
  // 증강 개인: pick the general (before round 1), a card of the open offer (-1: skip), a free reroll, the target rule
  | { t: 'augGen'; seat: Seat; gen: string; rand?: boolean } // (rand: 랜덤으로 시작 - the sim draws the general, +AUG.randomGold)
  | { t: 'augPick'; seat: Seat; i: number }
  | { t: 'augReroll'; seat: Seat; i: number } // i: the card flipped to a new one of the same rarity
  | { t: 'augTarget'; seat: Seat; mode: 0 | 1 | 2 }
  | { t: 'augUp'; seat: Seat; k: 0 | 1 | 2 | 3 } // 강화 with gold: 0 attack, 1 speed, 2 crit chance, 3 crit damage
  | { t: 'augBuy'; seat: Seat; r: 'silver' | 'gold' | 'prism' } // 증강 구매: an offer of that rarity for gold
  | { t: 'augWish'; seat: Seat; card: string };

export type SimEvent =
  | { e: 'shot'; unit: number; enemy: number; x0: number; y0: number; x1: number; y1: number; category: Category }
  // team / by: whose general (def key) dealt it (the end-of-game summary: the biggest hit)
  | { e: 'dmg'; enemy: number; x: number; y: number; amount: number; dealt: number; counter: number; crit: boolean; category: Category; team: TeamId; by: string }
  // coins: whole coins the killer gained (fixed-point gold: often 0); side: a boss's round share to the other team; by: the killer's def key
  | { e: 'kill'; x: number; y: number; coins: number; team: TeamId; tier: EnemyTier; side?: { team: TeamId; coins: number }; by?: string }
  | { e: 'leak'; damage: number; side: number; tier: EnemyTier } // side: the path it came along (0 = A, 1 = B; 4P: the zone)
  | { e: 'resist'; enemy: number; x: number; y: number } // a boss shrugged off part of a control effect
  | { e: 'merge'; team: TeamId; from: string; to: string }
  | { e: 'refund'; team: TeamId; seat: Seat; group: number; coins: number; level: number } // level: after the refund
  | { e: 'upgraded'; team: TeamId; group: number; level: number; shared: boolean } // a level bought (shared: 2-player, both players' units)
  | { e: 'mergeBatch'; team: TeamId; tier: number; results: string[] } // a 합성 row: the result of every set
  | { e: 'draw'; team: TeamId; def: string }
  | { e: 'reject'; seat: Seat; reason: string }
  | { e: 'round'; round: number }
  | { e: 'raceClear'; team: number; round: number } // 2인 경쟁: this player (-1: both at once) cleared the round's wave first
  | { e: 'cleared'; round: number } // round 60 survived (CLEAR): the 몽고군 come next
  | { e: 'conquer' } // 무한도전: round 110 cleared (완전 정복), the endless rounds come next
  | { e: 'mongolBeaten' } // 징기스칸 killed: 몽고 격퇴 (the record), the 병마용 come next
  | { e: 'qinBeaten' } // 진시황 killed: 진시황 격파 (the record), the 제천대성 rounds come next
  | { e: 'wukongBeaten' } // 손오공 killed: 손오공 격파 (the record), the 산해경 rounds come next
  | { e: 'chiyouBeaten' } // 치우천왕 killed: the 백귀야행 rounds come next
  | { e: 'fogWarn'; enemy: number; x: number; y: number; r: number } // 치우천왕's 안개: the warning circle (tiles)
  | { e: 'fog'; enemy: number; units: number[] } // the fog falls: the generals blinded now
  | { e: 'brothers'; enemy: number; x: number; y: number; n: number } // 치우천왕 calls his 청동 형제
  | { e: 'enrage'; enemy: number; x: number; y: number } // 치우천왕: 격노
  | { e: 'split'; enemy: number; x: number; y: number } // a 둔갑 요괴 split into 작은 요괴
  | { e: 'awaken'; team: TeamId; name: string } // 무기 각성: a player's general (every copy of that name) awakened
  | { e: 'awkSkill'; unit: number; id: string; x0: number; y0: number; x: number; y: number; pts: number[] } // an awakened skill went off (pts: enemies hit)
  | { e: 'staffWarn'; enemy: number; x: number; y: number; r: number } // 손오공's 여의봉: the warning circle (tiles)
  | { e: 'staffStrike'; enemy: number; x: number; y: number; r: number; units: number[] } // the strike: the sealed generals
  | { e: 'peach'; enemy: number; x: number; y: number; amount: number } // 손오공's 반도 복숭아: healed
  | { e: 'yokaiWarn'; enemy: number; kind: EnemyKind; x: number; y: number; r: number } // a 백귀야행 mini-boss winds up its skill (r: its circle, 0 = none; x / y: the circle's centre or the boss)
  | { e: 'yokaiSkill'; enemy: number; kind: EnemyKind; x: number; y: number; r: number; units: number[] } // ...and uses it (units: the generals it hit)
  | { e: 'crumble'; enemy: number; x: number; y: number; rise: boolean } // 병마용: crumbled (rise false) / rose again (true)
  // a general's skill fired (active, proc or line/cone attack): position, optional points (x,y pairs) and radius
  | { e: 'skill'; unit: number; id: string; x: number; y: number; pts?: number[]; r?: number; target?: number } // target: aimed enemy (visual lead)
  | { e: 'bonus'; team: TeamId; coins: number; x: number; y: number } // 노숙's round-end coins
  | { e: 'startGold'; team: TeamId; coins: number; round: number } // the start gold's part for this round (BALANCE.duo.startGold)
  | { e: 'reward'; team: TeamId; def: string; round: number; waiting: boolean } // boss reward (waiting: 보상 보관함)
  | { e: 'oath'; team: TeamId; first: boolean } // 도원결의 turned on (first: the first time in this game for that player)
  | { e: 'guard'; team: TeamId; first: boolean } // 악래와 호치 turned on (the same)
  | { e: 'tiger'; team: TeamId; first: boolean } // 강동의 호랑이 turned on (the same)
  | { e: 'five'; team: TeamId; first: boolean } // 오호대장군 turned on (the same)
  | { e: 'combo'; id: string; team: TeamId; first: boolean } // a 조합 turned on (first: in this game for that player)
  // a 조합's effect, for the view (local): kind = the timer ('zhouyu', 'act', ...); pts = x, y pairs; x0, y0 = the source
  | { e: 'comboFx'; id: string; kind: string; team: TeamId; x0: number; y0: number; pts: number[]; r?: number }
  | { e: 'realm'; kingdom: number; first: boolean; team?: TeamId } // 진영 통일 turned on (BALANCE.realm.kingdoms index; first: in this game; team: 2인 경쟁, that player's)
  | { e: 'chibi'; team: TeamId; dmg: number } // 적벽대화: a fire wave (before its burn events); dmg = one normal enemy's hit
  // 축성: an enemy cut off from the castle struck a wall / unit (unit: its id; hp: left), a wall fell / a unit died
  | { e: 'blow'; enemy: number; cell: number; unit?: number; dmg: number; hp: number }
  | { e: 'wallDown'; cell: number }
  | { e: 'unitDown'; unit: number; def: string; cell: number; team: TeamId }
  // 일기토: it opens (the placement), the fight starts, it is over; a champion winds up / strikes (shape: its skill;
  // x / y the aim, x1 / y1 a line's end, r its size); a duel general hit (unit: the field unit's id; ko: down)
  | { e: 'duelOpen'; n: number; kind: string; champ?: string; champs?: string[]; cat: Category }
  | { e: 'duelFight' }
  | { e: 'duelEnd'; won: boolean; declined: boolean; champ?: string; champs?: string[] }
  | { e: 'duelWarn'; enemy: number; shape: string; x: number; y: number; r: number; x1?: number; y1?: number }
  | { e: 'duelCast'; enemy: number; shape: string; x: number; y: number; r: number; x1?: number; y1?: number; units: number[] }
  | { e: 'duelHit'; unit: number; dmg: number; x: number; y: number; ko: boolean }
  // 일기토 prize: given to that general (replaced: the item it had; none: every winner had a better one, 도감 only)
  | { e: 'duelItem'; item: string; unit?: number; replaced?: string; team?: number }
  // 신화: the merge (unit: the one that stays; used: the 3 used up), a mythic skill went off (id: its skill id; pts / r
  // as 'skill'; n: 관우's gate, 광개토대왕's lines), 제갈량's 3 to pick from, 항우 went berserk
  | { e: 'mythic'; team: TeamId; unit: number; def: string; used: string[] }
  | { e: 'mythSkill'; unit: number; id: string; x: number; y: number; pts?: number[]; r?: number; n?: number }
  | { e: 'mythDraft'; team: TeamId; opts: string[] }
  // 증강 개인
  | { e: 'augGen'; gen: string }
  | { e: 'augOffer'; cards: string[] }
  | { e: 'augPick'; card: string } // '' = skipped
  | { e: 'augSyn'; tag: string; tier: number } // a synergy tag reached a new tier (src/sim/aug/synergy.ts)
  | { e: 'augCombo'; id: string } // a named combo was found (once a game)
  | { e: 'augZone'; k: string; x: number; y: number; r: number; end: number }
  | { e: 'augFx'; k: string; x: number; y: number; x1?: number; y1?: number; r?: number; n?: number } // a one-off effect to draw (blocks)

export const GEO: MapGeo = buildMap();
/** The 4-player co-op map (src/map4/geo4.ts) as a MapGeo. */
export const GEO4: MapGeo = buildMap4Geo(MAP4);
/** 2인 경쟁: two separate halves, each player's own road and castle (src/sim/map.ts buildMapVs). */
export const GEOVS: MapGeo = buildMapVs();
/** 1인: one board and road (the left half of 2인 경쟁's layout). */
export const GEOSOLO: MapGeo = buildMapSolo();
/** 축성: the hex field. */
export const GEOHEX: MapGeo = buildMapHex();
/** The game modes: 2-player co-op, 4-player co-op, 2인 경쟁, 1인, 축성 (1인 on the hex field). */
export type SimMode = 4 | 'vs' | 'solo' | 'hex' | 'duel'; // ('duel': a 일기토's own sim, src/sim/duel.ts)
export type GameMode = 2 | SimMode;
export const modeOf = (s: { mode?: SimMode }): GameMode => (s.mode === 'duel' ? 'solo' : s.mode ?? 2);
/** The input clock: the world's ticks and every 일기토 frame (the world stands still in a duel). Commands, logs and
 *  replays are stamped with it; without a duel it is the tick. */
export const clockOf = (s: Pick<SimState, 'tick' | 'duelT'>): number => s.tick + (s.duelT ?? 0);
/** One player alone on one road: 1인 and 축성 (the same waves and rewards). */
export const oneRoad = (m: GameMode | undefined): boolean => m === 'solo' || m === 'hex';
/** The map a game is played on. */
export const geoOf = (s: { mode?: SimMode; duelA?: ArenaKey }): MapGeo => (s.mode === 'duel' ? duelGeo(s.duelA) : s.mode === 4 ? GEO4 : s.mode === 'vs' ? GEOVS : s.mode === 'solo' ? GEOSOLO : s.mode === 'hex' ? GEOHEX : GEO);

/**
 * 1인: ticks after its spawn tick that an enemy the 2-player map spawns at the FAR end (path 1: its own field, the
 * bridge, then ours) first stands on our field (area A), walking unhindered at its speed. The same running sum as
 * moveEnemies, so it is the exact tick the 2-player game shows it there.
 */
export function crossTicks(e: Pick<Enemy, 'tier' | 'pace'> & { category?: Category; kind?: EnemyKind }): number {
  const far = GEO.paths[1];
  const need = far.cum[far.areas.indexOf(AREA_A)]; // where our field's first segment begins
  const speed = enemySpeed(e);
  // 텐구 / 이무기: their rushes on the way (on a fixed clock from the spawn, so known ahead: yokaiClock)
  const R = e.kind === 'tengu' || e.kind === 'imugi' ? BALANCE.yokai.skills[e.kind] : undefined;
  let dist = 0;
  let k = 0;
  do {
    dist += R && yokaiClock(e.kind!, 0, k - 1).until! >= k && k > 0 ? speed * R.speed : speed; // (the move at tick k)
    k++;
  } while (dist <= need);
  return k - 1;
}

/**
 * A timed 백귀야행 mini-boss skill's clock (yokaiActs, unhindered: it runs on time whatever happens), as it stands
 * after tick `now` for one spawned at `born`: the next wind-up tick, a wind-up under way (acts at `cast`), and the last
 * act's effect end (`until`, the act tick + its seconds; -1 = none yet). 1인 uses it for the far end's twins.
 */
export function yokaiClock(kind: EnemyKind, born: number, now: number): { skillAt: number; cast?: number; until?: number } {
  const S = BALANCE.yokai.skills[kind as keyof typeof BALANCE.yokai.skills] as { every?: number; warn: number; seconds?: number };
  if (S?.every === undefined) return { skillAt: born };
  const E = secs(S.every), W = secs(S.warn), D = secs(S.seconds ?? 0);
  let w = born + E; // the first wind-up
  let until = -1;
  while (w + E <= now) ((until = w + W + D), (w += E)); // (every act before the last wind-up)
  if (w > now) return { skillAt: w, until };
  return w + W <= now ? { skillAt: w + E, until: w + W + D } : { skillAt: w + E, cast: w + W, until };
}
/** 2인 경쟁: this player's castle has fallen (they play no more). */
export const hasFallen = (s: SimState, team: TeamId): boolean => (s.fellAt?.[team] ?? -1) >= 0;
/** The castle HP a unit of `team` defends (2인 경쟁: its own player's; else the one castle). */
export const castleHpOf = (s: SimState, team: TeamId): number => s.castles?.[team] ?? s.castleHp;
/** Team ids of a game (2 or 4). */
export const teamIds = (s: SimState): TeamId[] => s.teams.map((_, i) => i);

// ---------------------------------------------------------------- setup

export function createSim(seed: number, mode: GameMode = 2, easy = false, daily = false, aug = false): SimState {
  const n = mode === 4 ? 4 : oneRoad(mode) ? 1 : 2;
  const per = <T>(f: () => T): T[] => Array.from({ length: n }, f);
  const s: SimState = {
    ...(easy ? { easy: true as const } : {}),
    ...(daily ? { daily: seed >>> 0 } : {}),
    tick: 0,
    rng: seed >>> 0,
    phase: 'prep',
    round: 0,
    roundTick: 0,
    castleHp: BALANCE.castle.hp,
    teams: per(() => newTeam(mode)),
    units: [],
    enemies: [],
    nextId: 1,
    wave: [],
    nextWave: [],
    fires: [],
    waveSpawned: 0,
    advanceAt: -1,
    waveCategory: 'sword',
    nextCategory: 'sword',
    bossCategory: {},
    faction: 0,
    kills: per(() => 0),
    awRng: Math.imul((seed ^ 0x7f4a7c15) >>> 0, 0x2c1b3c6d) >>> 0,
    leaks: 0,
    dmg: { total: per(() => 0), round: per(() => 0), byDef: per(() => ({})), field: per(() => ({})) },
    stats: { draws: per(() => 0), firstAncient: per(() => 0), killsAt: per(() => [0]), drawsAt: per(() => [0]) },
  };
  if (mode === 4) {
    s.mode = 4;
    s.storage = { held: per(() => 0), round: 0, taken: per(() => 0), put: per(() => 0), took: per(() => 0), log: [] };
  }
  if (mode === 'vs') {
    // 2인 경쟁: own castles; each player's draws from their own RNG (from the seed itself: no draw of the main RNG)
    s.mode = 'vs';
    s.castles = per(() => BALANCE.castle.hp);
    s.fellAt = per(() => -1);
    s.drawRng = [0, 1].map((t) => Math.imul((seed ^ Math.imul(t + 1, 0x9e3779b9)) >>> 0, 0x85ebca6b) >>> 0);
  }
  if (oneRoad(mode)) {
    s.mode = mode as 'solo' | 'hex';
    s.delayed = [];
  }
  if (aug && mode === 'solo') ((s.ag = newAug(seed >>> 0)), (s.augSeed = seed >>> 0)); // 증강 개인: no 일기토, no 신화
  else if (mode === 'solo' || mode === 2 || mode === 4) s.duelSeed = seed >>> 0; // 일기토: its own rolls (오늘의 도전: the day's seed; 2인 / 4인 협동 from 2026-11-20)
  if (!s.ag) s.mr = 1; // 신화 (rule v3)
  s.ir = 1; // 무한도전 (rule v4)
  s.m2 = 1; // 신화 v2
  if (mode === 'hex') {
    s.walls = [];
    s.wallsBuilt = 0;
  }
  for (let r = BALANCE.rounds.bossEvery; r <= BALANCE.rounds.clearRound; r += BALANCE.rounds.bossEvery) s.bossCategory[r] = CATEGORIES[randInt(s, CATEGORIES.length)];
  // the 몽고군 boss rounds from the seed itself (no RNG draw: rounds 1-60 play exactly as before)
  for (let r = BALANCE.rounds.clearRound + BALANCE.rounds.bossEvery; r < BALANCE.wukong.from; r += BALANCE.rounds.bossEvery)
    s.bossCategory[r] = CATEGORIES[(Math.imul((seed ^ Math.imul(r, 0x9e3779b9)) >>> 0, 0x85ebca6b) >>> 0) % CATEGORIES.length];
  s.nextCategory = CATEGORIES[randInt(s, CATEGORIES.length)];
  s.nextWave = buildWave(s, 1, s.nextCategory);
  return s;
}

function newTeam(mode: GameMode): Team {
  return { coins: mode === 4 ? Math.round(BALANCE.team.startCoins * BALANCE.coopStartMult) : 0, coinFrac: 0, upgrades: [0, 0, 0] }; // (the rest: giveStartGold)
}

/**
 * Gold in fixed point: `amount` hundredths of a coin onto the team; whole coins go to `coins`, the rest waits in
 * `coinFrac` (0..99). Integers only (deterministic). Returns the whole coins gained.
 */
export function addGold(s: SimState, team: TeamId, hundredths: number): number {
  const T = s.teams[team];
  if (s.mode === undefined || s.mode === 4) hundredths = Math.floor((hundredths * Math.round(BALANCE.coopGoldMult * 100)) / 100); // 2인 / 4인 협동
  const total = (T.coinFrac ?? 0) + hundredths;
  const whole = Math.floor(total / 100);
  T.coins += whole;
  T.coinFrac = total - whole * 100;
  return whole;
}

// ---------------------------------------------------------------- queries

export function unitDef(u: Unit): UnitDef {
  return getDef(u.def);
}

export function barracksOf(s: SimState, team: TeamId): (Unit | undefined)[] {
  const slots: (Unit | undefined)[] = new Array(BALANCE.team.barracksSlots).fill(undefined);
  for (const u of s.units) if (u.team === team && u.slot >= 0) slots[u.slot] = u;
  return slots;
}

/** Unit on a cell: zone cells are per team, center cells are shared by both teams. */
export function unitAtCell(s: SimState, team: TeamId, cell: number): Unit | undefined {
  return s.units.find((u) => u.cell === cell && (u.team === team || isCenterCell(cell)));
}

function freeSlot(s: SimState, team: TeamId): number {
  return barracksOf(s, team).findIndex((u) => !u);
}

/**
 * 축성: why a hex cannot take a wall or a unit now (empty = it can): the flag's and the castle's hexes stay open, a wall
 * is there, or an enemy stands on it or is about to step onto it. (A unit's own swap is checked by the caller.)
 */
export function hexBusy(s: SimState, cell: number): string {
  const h = GEOHEX.hex!;
  if (cell === h.spawnCell || cell === h.castleCell) return '깃발과 성 앞 칸은 비워 둬야 해요';
  if (s.walls?.some((w) => w.cell === cell)) return '성벽이 있어요';
  if (s.enemies.some((e) => e.hp > 0 && (e.hc === cell || hexAt(h, e.x, e.y) === cell))) return '적이 있는 칸이에요';
  return '';
}

/** 축성: a field unit's max HP (by tier). */
export const unitMaxHp = (u: Unit): number => BALANCE.hex.unitHp[unitDef(u).tier];

/** 축성: the gold the next wall costs (the first BALANCE.hex.freeWalls are free). */
export const wallCost = (s: SimState): number => ((s.wallsBuilt ?? 0) < BALANCE.hex.freeWalls ? 0 : BALANCE.hex.wallCost);

export function canStandOn(def: UnitDef, cell: number, geo: MapGeo = GEO): boolean {
  return !BALANCE.units.byCategory[def.category].melee || cellNextToRoad(geo, cell);
}

/** Base attack of a team's field units per upgrade group (what one level of that group multiplies). */
export function fieldPowerByGroup(s: SimState, team: TeamId): number[] {
  const g = [0, 0, 0];
  for (const u of s.units) if (u.team === team && u.cell >= 0) g[BALANCE.upgrades.groupOfTier[unitDef(u).tier]] += BALANCE.units.attackByTier[unitDef(u).tier];
  return g;
}

/** Average base attack a draw adds per coin (tier weights x tier attack / cost): what an upgrade must beat. */
export const DRAW_VALUE = BALANCE.draw.tierWeights.reduce((a, w, i) => a + (w / 100) * BALANCE.units.attackByTier[i], 0) / BALANCE.draw.cost;

/** 2-player games started with two seated players: the upgrade lines are the team's (BALANCE.upgrades.sharedPriceMult).
 *  Decided once at the start (upmode at tick 0) and kept for the whole game. */
export const sharedUpgrades = (s: Pick<SimState, 'mode' | 'upSolo'>) => s.mode === undefined && !s.upSolo; // 2인 경쟁: each player's own

/** Attack an upgrade level of `group` adds per coin right now (shared: both players' field units gain it). */
export function upgradeValue(s: SimState, team: TeamId, group: number): number {
  if (s.teams[team].upgrades[group] >= BALANCE.upgrades.maxLevel) return 0;
  const power = sharedUpgrades(s) ? teamIds(s).reduce((a, t) => a + fieldPowerByGroup(s, t)[group], 0) : fieldPowerByGroup(s, team)[group];
  return (BALANCE.upgrades.atkPerLevel[group] * power) / upgradeCost(s, team, group);
}

/** The price of a line's level `lvl` -> lvl + 1 (2-player: x sharedPriceMult, rounded to a whole coin). */
function levelPrice(s: Pick<SimState, 'mode' | 'upSolo'>, group: number, lvl: number): number {
  const U = BALANCE.upgrades;
  const p = U.baseCost[group] + U.costPerLevel[group] * lvl;
  return sharedUpgrades(s) ? Math.round(p * U.sharedPriceMult) : p;
}

export function upgradeCost(s: SimState, team: TeamId, group: number): number {
  return levelPrice(s, group, s.teams[team].upgrades[group]);
}

/** Coins back for refunding the highest level of an upgrade line (0 at level 0): refundRate of what it cost. */
export function refundValue(s: SimState, team: TeamId, group: number): number {
  const lvl = s.teams[team].upgrades[group];
  if (!lvl) return 0;
  return Math.floor(levelPrice(s, group, lvl - 1) * BALANCE.upgrades.refundRate);
}

/** 2-player shared upgrades: who bought each level of a line (teams, bottom up; [] when none). */
export const upgradeBuyers = (s: SimState, group: number): number[] => s.upBuyers?.[group] ?? [];

export function unitRange(def: UnitDef): number {
  const extra = def.skill === 'huangzhong' ? BALANCE.skills.huangzhong.range : def.skill === 'yanyan' ? BALANCE.skills.yanyan.range : 0;
  return BALANCE.units.byCategory[def.category].range + extra;
}

/** A unit's attack range now (오호대장군: 마초 longer; 조선's synergy and 임진대첩: everyone's). */
export function unitRangeOf(s: SimState, u: Unit, def = unitDef(u)): number {
  if (s.mode === 'duel') return DUEL.range[def.category] + itemVal(u, 'range'); // 일기토: the arena's ranges
  const extra = synFor(s, u.team).range + (realmOn(s, '조선', u.team) ? BALANCE.realm.range : 0);
  return unitRange(def) * (1 + fiveBuff(s, u, BALANCE.five.range)) * (1 + extra) * (u.myth && s.mr ? MYTH.range : 1) + itemVal(u, 'range'); // (신화: longer)
}

// The 진영 시너지 of the units' turn is worked out once per team (the field cannot change in the middle of it).
let ACTING: SimState | null = null;
let SYN: Synergy[] = [];
function synFor(s: SimState, team: TeamId): Synergy {
  return synergy(s, team);
}
/** 일본: extra damage to rare / elite / legend / boss enemies (the synergy and 천하포무). */
function huntOf(s: SimState, team: TeamId): number {
  return synFor(s, team).hunt + (realmOn(s, '일본', team) ? BALANCE.realm.hunt : 0);
}

export function unitAttack(s: SimState, u: Unit, def = unitDef(u)): number {
  const group = BALANCE.upgrades.groupOfTier[def.tier];
  const upg = 1 + BALANCE.upgrades.atkPerLevel[group] * s.teams[u.team].upgrades[group];
  const c = BALANCE.units.byCategory[def.category];
  // damage per hit: tier DPS * role ratio * seconds per hit * tuned category multiplier
  const perHit = BALANCE.units.attackByTier[def.tier] * c.dpsRatio * c.cooldown * BALANCE.units.categoryMult[def.category];
  // tier power: DPS x tierDps exactly; the faster cooldown (whole ticks) is made up for in each hit's damage
  const hitMult = (BALANCE.units.tierDps[def.tier] * baseTicks(def, BALANCE.units.tierSpeed[def.tier])) / baseTicks(def, 1);
  return perHit * hitMult * upg * (BALANCE.generalAtk[def.skill ?? ''] ?? 1) * (u.myth ? (MYTH.atk[unitDef(u).skill ?? ''] ?? 1) : 1); // (a general's own base attack; 신화)
}

/** Ticks between attacks without haste, at a tier speed factor (1 = the old cooldowns). */
function baseTicks(def: UnitDef, tierSpeed: number): number {
  const speed = (def.skill === 'xiahouyuan' ? 1 + BALANCE.skills.xiahouyuan.speed : 1) * tierSpeed;
  const slow = def.skill === 'xuchu' ? BALANCE.skills.xuchu.cooldownMult : 1;
  return Math.max(1, Math.round((BALANCE.units.byCategory[def.category].cooldown * slow * TPS) / speed));
}

export function cooldownTicks(def: UnitDef, u?: Unit): number {
  let speed = (def.skill === 'xiahouyuan' ? 1 + BALANCE.skills.xiahouyuan.speed : 1) * BALANCE.units.tierSpeed[def.tier];
  if (u?.hasteTicks) speed *= 1 + BALANCE.skills.caocao.haste;
  if (u?.soakTicks) speed *= BALANCE.yokai.skills.kappa.speed; // 갓파's 물보라
  const slow = def.skill === 'xuchu' ? BALANCE.skills.xuchu.cooldownMult : 1;
  return Math.max(1, Math.round((BALANCE.units.byCategory[def.category].cooldown * slow * TPS) / speed));
}

export function enemyPos(e: Enemy) {
  return { x: e.x, y: e.y };
}

/** Enemy area a placed unit can shoot: its own loop, or the corridor for center units. */
/** 일기토 item on a unit and its strength: a horse on a cavalry general x cavalryMult, a famous horse on its owner
 *  x ownerMult (both can apply), gear x1. */
export function itemOf(u: Pick<Unit, 'item' | 'def'>): { it: ItemDef; k: number } | undefined {
  const it = u.item ? ITEM_BY_ID[u.item] : undefined;
  if (!it) return undefined;
  const def = unitDef(u as Unit);
  const k = (it.kind === 'horse' && def.category === 'cavalry' ? DUEL_ITEM.cavalryMult : 1) * (it.owners?.includes(def.name) ? DUEL_ITEM.ownerMult : 1);
  return { it, k };
}
/** The item's value for one stat (0: another stat or none). */
export function itemVal(u: Pick<Unit, 'item' | 'def'>, stat: ItemStat): number {
  const o = itemOf(u);
  return o && o.it.stat === stat ? o.it.v * o.k : 0;
}
/** A skill went off: 안장 주머니 (skillHaste) speeds its general up for a while; 적로 (skillVolley) fires at every enemy in
 *  his range. */
function itemOnSkill(u: Unit, s?: SimState, ev?: SimEvent[]) {
  if (u.item && itemVal(u, 'skillHaste')) u.itemHaste = secs(ITEM_BY_ID[u.item]?.sec ?? 3);
  const vol = u.item && s && ev ? itemVal(u, 'skillVolley') : 0;
  if (vol && s && ev && u.cell >= 0) {
    const def = unitDef(u);
    const p = unitPos(s, u);
    const base = hitBase(s, u, def) * vol;
    for (const e of enemiesNear(s, unitArea(u), p.x, p.y, unitRangeOf(s, u, def))) hit(s, u, def, base, e, 1, false, ev);
  }
}
/** A horse makes a non-cavalry general count as cavalry too. */
export const horseOn = (u: Pick<Unit, 'item'>): boolean => !!u.item && ITEM_BY_ID[u.item]?.kind === 'horse';
/** The categories a unit counts as (its own; a horse adds cavalry). */
export const catsOf = (u: Unit, def = unitDef(u)): Category[] => (horseOn(u) && def.category !== 'cavalry' ? [def.category, 'cavalry'] : [def.category]);

// a basic attack's hits (the rest through hit() are skills): skillDmg / amp / splash items look at it
let BASIC_HIT = false;
// 적토마's second strike: its damage x (the item's v)
let GALLOP = 1;

export function unitArea(u: Unit): Area {
  if (u.cell >= DUEL_BASE) return AREA_DUEL;
  return isCenterCell(u.cell) ? AREA_CORRIDOR : areaOfZone(u.team);
}

export function isLocked(s: SimState, u: Unit): boolean {
  return (u.lockUntil ?? 0) > s.tick;
}

export function centerCount(s: SimState, team: TeamId): number {
  return s.units.filter((u) => u.team === team && isCenterCell(u.cell)).length;
}

/** Usable as merge material: not padlocked by the players and not locked in the center. */
export function canMerge(s: SimState, u: Unit): boolean {
  return !u.keep && !isLocked(s, u);
}

/**
 * Units of the same team that can merge with u (u included): any unit of the same tier, soldier or general,
 * whatever its category (ancients never merge: there is no higher tier).
 */
export function mergeCandidates(s: SimState, u: Unit): Unit[] {
  if (!canMerge(s, u)) return [];
  const t = unitDef(u).tier;
  if (t >= MAX_TIER) return [];
  return s.units.filter((o) => o.team === u.team && canMerge(s, o) && unitDef(o).tier === t);
}

/** Merge partners of u (the merge-ready hint): the same as mergeCandidates now that any 3 of a tier merge. */
export function mergeTwins(s: SimState, u: Unit): Unit[] {
  return mergeCandidates(s, u);
}

/**
 * 합성 by hand: the units of `team` that can be picked next. Nothing picked yet: the units whose tier has a full set
 * (BALANCE.merge.count units that can merge); after the first pick: the units of its tier. The merge rule itself is
 * unchanged (any 3 of one tier, not padlocked / center-locked, never ancient). `busy`: units already in a merge that
 * is on its way (a room's command not run yet).
 */
export function mergePickable(s: SimState, team: TeamId, picked: readonly number[], busy: ReadonlySet<number> = new Set()): Set<number> {
  const pool = s.units.filter((u) => u.team === team && !busy.has(u.id) && canMerge(s, u) && unitDef(u).tier < MAX_TIER);
  if (picked.length) {
    const first = pool.find((u) => u.id === picked[0]);
    if (!first) return new Set();
    const tier = unitDef(first).tier;
    return new Set(pool.filter((u) => unitDef(u).tier === tier).map((u) => u.id));
  }
  const per = new Map<number, number>();
  for (const u of pool) per.set(unitDef(u).tier, (per.get(unitDef(u).tier) ?? 0) + 1);
  return new Set(pool.filter((u) => (per.get(unitDef(u).tier) ?? 0) >= BALANCE.merge.count).map((u) => u.id));
}

/** The hand-picked units form a merge: exactly BALANCE.merge.count different ones, all pickable (one tier). */
export function mergePickReady(s: SimState, team: TeamId, picked: readonly number[], busy: ReadonlySet<number> = new Set()): boolean {
  if (picked.length !== BALANCE.merge.count || new Set(picked).size !== picked.length) return false;
  const ok = mergePickable(s, team, [picked[0]], busy);
  return picked.every((id) => ok.has(id));
}

/** The 2 partners the sim picks for u: closest tier first (same tier = no loss), then lowest id. */
export function mergePartners(s: SimState, u: Unit): Unit[] {
  const t = unitDef(u).tier;
  return mergeCandidates(s, u)
    .filter((o) => o !== u)
    .sort((a, b) => Math.abs(unitDef(a).tier - t) - Math.abs(unitDef(b).tier - t) || unitDef(a).tier - unitDef(b).tier || a.id - b.id)
    .slice(0, BALANCE.merge.count - 1);
}

/** CLEAR (records / results): round BALANCE.rounds.recordClearRound survived (the next round reached), or 완전 정복. */
export const isClear = (s: { phase: Phase; round: number }) => s.phase === 'won' || s.round > BALANCE.rounds.recordClearRound;

/** Execute effects must check this: bosses are immune. */
export function canExecute(e: Enemy): boolean {
  return !((e.tier === 'boss' || isFiend(e)) && BALANCE.boss.executeImmune);
}

export function enemyMaxHp(round: number, tier: EnemyTier): number {
  const b = BALANCE.enemies;
  return Math.round(enemyBaseHp(round, tier) * hpBandAt(round) * b.hpAll * (tier === 'boss' ? b.hpBoss : b.hpNormal) * lateHpOf(round, tier === 'boss'));
}

/** BALANCE.enemies.lateHp: from its round on, x normal (bosses: x boss); 1 before. */
export function lateHpOf(round: number, boss: boolean): number {
  const L = BALANCE.enemies.lateHp;
  return round >= L.from ? (boss ? L.boss : L.normal) : 1;
}

/** BALANCE.enemies.hpBand: the HP multiplier of a round (1 before the first band). */
export function hpBandAt(round: number): number {
  let m = 1;
  for (const [from, k] of BALANCE.enemies.hpBand) if (round >= from) m = k;
  return m;
}

/** An enemy's HP before the round band (the later eras are built from earlier rounds' base HP). */
export function enemyBaseHp(round: number, tier: EnemyTier): number {
  const YK = BALANCE.yokai;
  if (round >= YK.from) {
    // 백귀야행: round r - 10's HP x hpMult; 염라대왕 (110) = 치우천왕 (100) x bossMult
    if (tier === 'boss') return Math.round(enemyBaseHp(YK.from - 1, 'boss') * YK.bossMult);
    return Math.round(enemyBaseHp(round - YK.mirror, tier) * YK.hpMult);
  }
  const SH = BALANCE.shanhai;
  if (round >= SH.from) {
    // 산해경: round r - 10's HP x hpMult; 치우천왕 (100) = 손오공 (90) x bossMult
    if (tier === 'boss') return Math.round(enemyBaseHp(SH.from - 1, 'boss') * SH.bossMult);
    return Math.round(enemyBaseHp(round - SH.mirror, tier) * SH.hpMult);
  }
  const WK = BALANCE.wukong;
  if (round >= WK.from) {
    // 제천대성: round 80's HP x (1 + 0.05 x (round - 80)) (the kind's factor is applied in buildWave); 손오공 (90) =
    // 진시황 x bossMult
    if (tier === 'boss') return Math.round(enemyBaseHp(WK.from - 1, 'boss') * WK.bossMult);
    return Math.round(enemyBaseHp(WK.from - 1, tier) * (1 + WK.hpStep * (round - (WK.from - 1))));
  }
  const X = BALANCE.terracotta;
  if (round >= X.from) {
    // 병마용: round 69's HP x (1 + 0.05 x (round - 70)); 진시황 (80) = 징기스칸 (70) x bossMult
    if (tier === 'boss') return Math.round(enemyBaseHp(X.from - 1, 'boss') * X.bossMult); // (징기스칸: round 70)
    return Math.round(enemyBaseHp(X.base, tier) * (1 + X.hpStep * (round - (X.from - 1))));
  }
  const M = BALANCE.mongol;
  if (round >= M.from) return Math.round(enemyBaseHp(round - M.mirror, tier) * M.hpMult); // 몽고군: round r - 10 x1.5
  const r = round - 1;
  const b = BALANCE.enemies;
  return Math.round(b.baseHp * (1 + b.hpLinear * r + b.hpQuad * r * r) * b.tierHp[tier] * b.hpMult * hpCurveAt(round) * (b.hpFinal[round] ?? 1) * (round >= b.hpLateFrom ? b.hpLateMult : 1) * (round >= b.hpRampFrom ? 1 + b.hpRampStep * (round - b.hpRampFrom + 1) : 1) * (round >= b.midFrom ? b.midHpMult : 1) * (round >= b.hp41From ? b.hp41Mult : 1));
}

/** Per-round HP shaping (BALANCE.enemies.hpCurve: [round, multiplier] points, linear in between, ends held). */
export function hpCurveAt(round: number): number {
  const pts = BALANCE.enemies.hpCurve;
  if (round <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [r1, m1] = pts[i];
    if (round <= r1) {
      const [r0, m0] = pts[i - 1];
      return m0 + ((m1 - m0) * (round - r0)) / (r1 - r0);
    }
  }
  return pts[pts.length - 1][1];
}

/** Seconds of a round: the 4-player map has its own (BALANCE.coop4.roundSeconds). */
export function roundSeconds(s: { mode?: SimMode }): number {
  return s.mode === 4 ? BALANCE.coop4.roundSeconds : BALANCE.rounds.seconds;
}

export function roundAllowance(round: number, mode?: number | string): number {
  if (mode === 4) return BALANCE.coop4.allowance; // 4-player map: each player's round income
  // 2인 경쟁: each player gets the whole co-op wave, so both sides' shares (2 x the co-op side's)
  if (mode === 'vs') return 2 * (BALANCE.rounds.allowanceBase + BALANCE.rounds.allowancePerRound * (round - 1));
  return BALANCE.rounds.allowanceBase + BALANCE.rounds.allowancePerRound * (round - 1);
}

/** A boss round: every 10th up to 110; past it (무한도전) the round it plays as, when the game is given (else no). */
export const isBossRound = (round: number, s?: Pick<SimState, 'infB'>) =>
  round > BALANCE.rounds.total ? !!s && themeRound(s, round) % BALANCE.rounds.bossEvery === 0 : round % BALANCE.rounds.bossEvery === 0;

/** Enemy speed in tiles per tick (몽고군 faster, cavalry faster), before slows / stuns. */
export function enemySpeed(e: Pick<Enemy, 'tier' | 'pace'> & { category?: Category; rush?: Enemy['rush'] }): number {
  const cat = e.category ? (BALANCE.enemies.categorySpeed[e.category] ?? 1) : 1;
  return (BALANCE.enemies.speed[e.tier] * (e.pace ?? 1) * cat * (e.rush?.k ?? 1)) / TPS; // (텐구 / 이무기: their rush)
}

/** Speed factor of the enemies of a round (late rounds faster; 1 = base speed; x midSpeedMult from midFrom). */
export function roundPace(round: number): number {
  const mid = round >= BALANCE.enemies.midFrom ? BALANCE.enemies.midSpeedMult : 1;
  if (round >= BALANCE.mongol.from) return BALANCE.mongol.speedMult * mid;
  for (const [from, to, k] of BALANCE.enemies.speedByRound) if (round >= from && round <= to) return k * mid;
  return mid;
}

// ---------------------------------------------------------------- 무한도전 (config/infinite.ts)

/** The last round of this game: 110 (old rules) or INF.max. */
export const lastRound = (s: Pick<SimState, 'ir'>): number => (s.ir ? INF.max : BALANCE.rounds.total);

/** The round (1-110) a round plays as: itself, or past 110 the one rolled for it. */
export const themeRound = (s: Pick<SimState, 'infB'>, round: number): number => (round > BALANCE.rounds.total ? (s.infB?.[round] ?? BALANCE.rounds.total) : round);

/** 무한도전: roll the round `round` plays as: any of 1-110, bosses too (a boss can come in any endless round). */
function infBase(s: SimState, round: number): number {
  const m = (s.infB ??= {});
  if (m[round] === undefined) m[round] = 1 + randInt(s, BALANCE.rounds.total);
  return m[round];
}

/** 무한도전: round `round`'s wave: its base round's (enemies, kinds) at round 110's HP x INF.hpStep^(round - 110) and
 *  round 110's income. */
function infWave(s: SimState, round: number, main: Category): Spawn[] {
  const b = infBase(s, round);
  const total = BALANCE.rounds.total;
  const w = buildWave(s, b, main);
  const k = Math.pow(INF.hpStep, round - total);
  const hpAt = (r: number, tier: EnemyTier) => enemyMaxHp(r, tier) * (s.mode === 4 ? coop4HpStep(r) : (tier !== 'boss' ? duoHpMult(r) : 1) * (r >= BALANCE.duo.lateHpFrom ? BALANCE.duo.lateHpMult : 1));
  const income = roundAllowance(total, s.mode) * 100;
  return w.map((x, i) => ({ ...x, hp: Math.max(1, Math.round((x.hp * hpAt(total, x.tier) * k) / Math.max(1, hpAt(b, x.tier)))), share: splitInt(income, w.length, i) }));
}

/** 4-player games: late-round enemy HP factor (BALANCE.coop4.hpSteps; bosses too). */
export function coop4HpStep(round: number): number {
  let k = 1;
  for (const [from, m] of BALANCE.coop4.hpSteps) if (round >= from) k = m;
  return k;
}

/** 2-player games: enemy HP factor of a round (BALANCE.duo.hpSteps; not for bosses). */
export function duoHpMult(round: number): number {
  let k = 1;
  for (const [from, m] of BALANCE.duo.hpSteps) if (round >= from) k = m;
  return k;
}

/** Speed factor of a round's enemies in a game (2-player games: x BALANCE.duo.speedMult from duo.speedFrom; the
 *  4-player map: x coop4.speedMult every round). */
export function gamePace(s: { mode?: SimMode }, round: number): number {
  const k = roundPace(round);
  if (s.mode === 4) return k * BALANCE.coop4.speedMult;
  return round >= BALANCE.duo.speedFrom ? k * BALANCE.duo.speedMult : k;
}

/** The round whose wave plan (counts, density, tier chances) a round uses: 몽고군 rounds mirror r - 10. */
export const planRound = (round: number): number =>
  round >= BALANCE.terracotta.from ? planRound(BALANCE.terracotta.base) : round >= BALANCE.mongol.from ? round - BALANCE.mongol.mirror : round; // 병마용: round 69's

/**
 * The coming boss within `within` rounds (inRounds = 1 .. within), or this round's while it lives (inRounds = 0).
 * The HUD looks 3 rounds ahead; the smart bot prepares from the round before.
 */
export function bossAhead(s: SimState, within = 1): { round: number; category: Category; inRounds: number } | undefined {
  if (isBossRound(s.round, s) && s.round > 0 && (s.waveSpawned < s.wave.length || s.enemies.some((e) => e.tier === 'boss'))) return { round: s.round, category: s.waveCategory, inRounds: 0 };
  for (let k = 1; k <= within; k++) {
    const r = s.round + k;
    if (r <= BALANCE.rounds.total && isBossRound(r) && s.bossCategory[r]) return { round: r, category: s.bossCategory[r], inRounds: k };
  }
  return undefined;
}

// ---------------------------------------------------------------- random rolls (exported for tests)

/** A unit's combat roll (crit, proc): the running RNG, or (오늘의 도전) keyed by the unit and its roll count. */
export function unitRoll(s: SimState, u: Unit): number {
  if (s.daily === undefined) return rand(s);
  return rand(keyed(s.daily, 'unit', u.dk ?? u.id, (u.rc = (u.rc ?? 0) + 1)));
}

/** A draw for `team`: 2인 경쟁 rolls on that player's own RNG (the other player's draws never change it). */
function drawFor(s: SimState, team: TeamId): string {
  if (s.daily !== undefined) return rollDrawDef(keyed(s.daily, 'draw', team, (s.dailyN ??= s.teams.map(() => 0))[team]));
  if (!s.drawRng) return rollDrawDef(s);
  const keep = s.rng;
  s.rng = s.drawRng[team];
  const def = rollDrawDef(s);
  s.drawRng[team] = s.rng;
  s.rng = keep;
  return def;
}

export function rollDrawDef(s: { rng: number }): string {
  const tier = pickWeighted(s, BALANCE.draw.tierWeights);
  if (tier < FIRST_GENERAL_TIER) return soldierKey(CATEGORIES[randInt(s, CATEGORIES.length)], tier);
  const pool = GENERALS_BY_TIER[tier];
  return pool[randInt(s, pool.length)].key;
}

/** The boss reward of `round` for one team: rollBossReward's unit, or (신화 v2) at MYTH.sejong.reward.chance on the
 *  90 / 100 boss 세종대왕 instead (he arrives mythic: giveUnit). */
export function bossReward(s: Pick<SimState, 'm2'>, rr: { rng: number }, round: number): { def: string; sejong: boolean } | null {
  const def = rollBossReward(rr, round);
  if (!def) return null;
  const SJ = MYTH.sejong.reward;
  const sejong = !!s.m2 && (SJ.rounds as readonly number[]).includes(round) && pickWeighted(rr, [1 - SJ.chance, SJ.chance]) === 1;
  return { def: sejong ? `g:${MYTH_ONLY[0].name}` : def, sejong };
}

/** A boss reward unit for `round` (BALANCE.bossReward), or null when that round gives none. */
export function rollBossReward(s: { rng: number }, round: number): string | null {
  const w = BALANCE.bossReward[round];
  if (!w) return null;
  const tier = pickWeighted(s, w);
  if (tier < FIRST_GENERAL_TIER) return soldierKey(CATEGORIES[randInt(s, CATEGORIES.length)], tier);
  const pool = GENERALS_BY_TIER[tier];
  return pool[randInt(s, pool.length)].key;
}

/** A unit into the barracks, or the 보상 보관함 when it is full (it enters by itself later). */
function giveUnit(s: SimState, team: TeamId, def: string, dk?: number): boolean {
  const slot = freeSlot(s, team);
  if (slot < 0) {
    (s.teams[team].rewards ??= []).push(def);
    return false;
  }
  const only = MYTH_ONLY.some((g) => `g:${g.name}` === def);
  s.units.push({ id: s.nextId++, team, def, cell: -1, slot, cooldown: 0, born: s.round, ...(dk !== undefined ? { dk } : {}), ...(only ? { myth: 1 as const } : {}) });
  if (only) {
    const m = mythState(s);
    m.made[team]++;
    const id = getDef(def).skill ?? '';
    if (!m.ids[team].includes(id)) m.ids[team].push(id);
  } else noteAncient(s, team, def);
  return true;
}

/** Waiting rewards enter the barracks as slots free up (checked every tick). */
function enterRewards(s: SimState) {
  for (const team of teamIds(s)) {
    const q = s.teams[team].rewards;
    while (q?.length && freeSlot(s, team) >= 0) giveUnit(s, team, q.shift()!);
  }
}

/** Tier-gain weights (0, +1, +2, +3) of a merge of this tier's units. */
export function mergeGainWeights(tier: number): number[] {
  const rows = BALANCE.merge.tierGainByTier;
  return rows[Math.min(tier, rows.length - 1)];
}

/** Chance of each result tier (index = tier) of a merge of this tier's units, capped at 고대. */
export function mergeOdds(tier: number): number[] {
  const w = mergeGainWeights(tier);
  const total = w.reduce((a, b) => a + b, 0);
  const out = new Array(MAX_TIER + 1).fill(0);
  w.forEach((p, g) => (out[Math.min(MAX_TIER, tier + g)] += p / total));
  return out;
}

export function rollMergeDef(s: { rng: number }, from: UnitDef): string {
  const gain = pickWeighted(s, mergeGainWeights(from.tier));
  const tier = Math.min(MAX_TIER, from.tier + gain);
  const category = BALANCE.merge.keepCategory ? from.category : CATEGORIES[randInt(s, CATEGORIES.length)];
  if (tier < FIRST_GENERAL_TIER) return soldierKey(category, tier);
  const pool = GENERALS_BY_TIER[tier];
  const same = pool.filter((g) => g.category === category);
  const pick = same.length > 0 ? same : pool;
  return pick[randInt(s, pick.length)].key;
}

// ---------------------------------------------------------------- commands

function reject(events: SimEvent[], seat: Seat, reason: string) {
  events.push({ e: 'reject', seat, reason });
}

function ownUnit(s: SimState, seat: Seat, id: number): Unit | undefined {
  const u = s.units.find((x) => x.id === id);
  return u && u.team === seatTeam(seat) ? u : undefined;
}

function applyCommand(s: SimState, c: Command, ev: SimEvent[]) {
  if (s.phase === 'lost' || s.phase === 'won') return;
  const team = seatTeam(c.seat);
  if (s.mode === 'vs' && hasFallen(s, team)) return; // 2인 경쟁: a fallen player's commands do nothing
  const T = s.teams[team];
  if (!T) return; // 1인: only seat 1
  // 증강 개인: only its own commands and the round flow
  if (s.ag) {
    if (c.t === 'augGen' || c.t === 'augPick' || c.t === 'augReroll' || c.t === 'augTarget' || c.t === 'augWish' || c.t === 'augUp' || c.t === 'augBuy') return augCommand(s, c, ev);
    if (c.t === 'place') {
      // the general moves: dragged / tapped onto any free field cell (no cost, any time)
      const u = s.units.find((x) => x.id === s.ag!.unit);
      if (!u || c.unit !== u.id || !isValidCell(geoOf(s), c.cell) || u.cell === c.cell) return;
      if (s.units.some((x) => x !== u && x.cell === c.cell)) return reject(ev, c.seat, '잘못된 칸');
      u.cell = c.cell;
      return;
    }
    if (c.t !== 'advance' && c.t !== 'surrender') return;
  }
  if (c.t === 'duelPlace' || c.t === 'duelStart' || c.t === 'duelDecline') return duelCommand(s, c, ev);
  if (s.duel) return reject(ev, c.seat, '일기토 중');
  switch (c.t) {
    case 'draw': {
      if (T.coins < BALANCE.draw.cost) return reject(ev, c.seat, '코인 부족');
      if (s.my?.draft[team]) return reject(ev, c.seat, '천기누설: 먼저 하나를 고르세요');
      const slot = freeSlot(s, team);
      if (slot < 0) return reject(ev, c.seat, '병영이 가득 참');
      if (s.mr && (s.my?.charges[team] ?? 0) > 0 && mythOf(s, team, 'zhugeliang')) return draftDraw(s, team, ev); // 신화 제갈량
      T.coins -= BALANCE.draw.cost;
      const def = drawFor(s, team);
      s.units.push({ id: s.nextId++, team, def, cell: -1, slot, cooldown: 0, born: s.round, ...(s.dailyN ? { dk: keyedId('s', team, s.dailyN[team]++) } : {}) });
      ev.push({ e: 'draw', team, def });
      s.stats.draws[team]++;
      noteAncient(s, team, def);
      return;
    }
    case 'place': {
      const u = ownUnit(s, c.seat, c.unit);
      if (!u) return reject(ev, c.seat, '유닛 없음');
      if (!isValidCell(geoOf(s), c.cell)) return reject(ev, c.seat, '잘못된 칸');
      if (u.cell === c.cell) return;
      if (!canStandOn(unitDef(u), c.cell, geoOf(s))) return reject(ev, c.seat, '근접 병종은 길 옆에만');
      if (s.mode === 'hex' && !unitAtCell(s, team, c.cell)) {
        const why = hexBusy(s, c.cell);
        if (why) return reject(ev, c.seat, why);
      }
      const toCenter = isCenterCell(c.cell);
      const fromCenter = isCenterCell(u.cell);
      if (fromCenter && !toCenter && isLocked(s, u)) return reject(ev, c.seat, '중앙 배치 대기 중');
      const other = unitAtCell(s, team, c.cell);
      if (other && other.team !== team) return reject(ev, c.seat, '다른 팀 자리');
      if (other) {
        if (u.cell >= 0 && !canStandOn(unitDef(other), u.cell, geoOf(s))) return reject(ev, c.seat, '맞교환 불가 (근접)');
        if (toCenter && !fromCenter && isLocked(s, other)) return reject(ev, c.seat, '중앙 배치 대기 중');
      } else if (toCenter && !fromCenter && s.mode !== 4 && centerCount(s, team) >= BALANCE.center.maxUnitsPerTeam) {
        return reject(ev, c.seat, `중앙은 팀당 ${BALANCE.center.maxUnitsPerTeam}명까지`);
      }
      if (other) {
        other.cell = u.cell;
        other.slot = u.slot;
        if (fromCenter && !toCenter) other.lockUntil = s.tick + Math.round(BALANCE.center.lockSeconds * TPS);
      }
      u.cell = c.cell;
      u.slot = -1;
      if (toCenter && !fromCenter) u.lockUntil = s.tick + Math.round(BALANCE.center.lockSeconds * TPS);
      return;
    }
    case 'store': {
      const u = ownUnit(s, c.seat, c.unit);
      if (!u) return;
      if (c.slot !== undefined) {
        // to a chosen barracks slot (from the field or another slot); a taken slot swaps the two
        if (!Number.isInteger(c.slot) || c.slot < 0 || c.slot >= BALANCE.team.barracksSlots) return reject(ev, c.seat, '잘못된 칸');
        if (u.slot === c.slot) return;
        if (u.cell >= 0 && isLocked(s, u)) return reject(ev, c.seat, '중앙 배치 대기 중');
        const other = s.units.find((o) => o.team === team && o.slot === c.slot && o !== u);
        if (other && u.cell >= 0) {
          // field -> a taken slot: the one there takes the field cell (it must be able to stand there)
          if (!canStandOn(unitDef(other), u.cell, geoOf(s))) return reject(ev, c.seat, '맞교환 불가 (근접)');
          other.cell = u.cell;
          other.slot = -1;
          if (isCenterCell(u.cell)) other.lockUntil = s.tick + Math.round(BALANCE.center.lockSeconds * TPS);
        } else if (other) other.slot = u.slot; // barracks <-> barracks
        u.cell = -1;
        u.slot = c.slot;
        return;
      }
      if (u.slot >= 0) return;
      if (isLocked(s, u)) return reject(ev, c.seat, '중앙 배치 대기 중');
      const slot = freeSlot(s, team);
      if (slot < 0) return reject(ev, c.seat, '병영이 가득 참');
      u.cell = -1;
      u.slot = slot;
      return;
    }
    case 'merge': {
      const u = ownUnit(s, c.seat, c.unit);
      if (!u) return reject(ev, c.seat, '유닛 없음');
      if (isLocked(s, u)) return reject(ev, c.seat, '중앙 배치 대기 중');
      if (u.keep) return reject(ev, c.seat, '잠긴 유닛');
      let partners: Unit[] | undefined;
      if (c.with) {
        const ok = mergeCandidates(s, u);
        partners = c.with.map((id) => ok.find((o) => o.id === id && o !== u)).filter((o): o is Unit => !!o);
        if (new Set(partners).size !== BALANCE.merge.count - 1) return reject(ev, c.seat, '합성할 수 없는 조합');
      }
      if (!doMerge(s, u, ev, partners)) return reject(ev, c.seat, `같은 등급 ${BALANCE.merge.count}명 필요`);
      return;
    }
    case 'keep': {
      const u = ownUnit(s, c.seat, c.unit);
      if (!u) return;
      u.keep = !!c.on;
      return;
    }
    case 'mergeTier': {
      const tier = c.tier | 0;
      const sets = tierSets(s, team, tier);
      if (!sets.length) return reject(ev, c.seat, '합성할 묶음이 없어요');
      const results: string[] = [];
      for (const set of sets) if (doMerge(s, set[0], ev, set.slice(1))) results.push(set[0].def);
      ev.push({ e: 'mergeBatch', team, tier, results });
      return;
    }
    case 'sell': {
      const u = ownUnit(s, c.seat, c.unit);
      if (!u) return reject(ev, c.seat, '유닛 없음');
      if (isLocked(s, u)) return reject(ev, c.seat, '중앙 배치 대기 중');
      T.coins += BALANCE.units.sellRefundByTier[unitDef(u).tier] * (u.myth ? MYTH.sellMult : 1);
      s.units = s.units.filter((x) => x !== u);
      return;
    }
    case 'mythPick':
      return mythCommand(s, c, team, ev);
    case 'upgrade': {
      const g = c.group;
      if (g !== 0 && g !== 1 && g !== 2) return;
      if (T.upgrades[g] >= BALANCE.upgrades.maxLevel) return reject(ev, c.seat, '최대 레벨');
      const shared = sharedUpgrades(s);
      if (shared && s.upTick?.[g] === s.tick) return reject(ev, c.seat, '방금 강화됐어요'); // the partner bought it this tick
      const cost = upgradeCost(s, team, g);
      if (T.coins < cost) return reject(ev, c.seat, '코인 부족');
      T.coins -= cost;
      if (shared) {
        // the team's line: every player's level goes up; the buyer is remembered (refunds)
        for (const t of s.teams) t.upgrades[g]++;
        ((s.upBuyers ??= [[], [], []])[g]).push(team);
        (s.upTick ??= [-1, -1, -1])[g] = s.tick;
      } else T.upgrades[g]++;
      ev.push({ e: 'upgraded', team, group: g, level: T.upgrades[g], shared });
      return;
    }
    case 'wall': {
      if (s.mode !== 'hex' || !isValidCell(GEOHEX, c.cell)) return reject(ev, c.seat, '잘못된 칸');
      const why = unitAtCell(s, team, c.cell) ? '장수가 있는 칸이에요' : hexBusy(s, c.cell);
      if (why) return reject(ev, c.seat, why);
      const cost = wallCost(s);
      if (T.coins < cost) return reject(ev, c.seat, '코인 부족');
      T.coins -= cost;
      s.walls!.push({ cell: c.cell, hp: BALANCE.hex.wallHp });
      s.wallsBuilt = (s.wallsBuilt ?? 0) + 1;
      return;
    }
    case 'unwall': {
      const i = s.walls?.findIndex((w) => w.cell === c.cell) ?? -1;
      if (i < 0) return reject(ev, c.seat, '성벽이 없어요');
      s.walls!.splice(i, 1);
      return;
    }
    case 'upmode':
      // only before anything happened (the room sends it with the start); 4-player stays per player anyway
      if (s.tick > 0 || s.mode !== undefined || s.upBuyers) return;
      s.upSolo = 1;
      return;
    case 'advance':
      if (s.mode === 'vs') return; // 2인 경쟁: the rounds follow the race (no 다음 웨이브)
      if (s.phase === 'running' && s.round < lastRound(s)) startRound(s, ev);
      return;
    case 'surrender':
      if (s.mode === 'vs') return fall(s, team); // 2인 경쟁: this player loses now (the other plays on)
      s.phase = 'lost';
      return;
    case 'deposit': {
      const st = s.storage;
      const n = Math.floor(c.amount);
      if (!st) return reject(ev, c.seat, '4인 모드에만 있어요');
      if (!(n >= 1) || n > T.coins) return reject(ev, c.seat, '코인 부족');
      T.coins -= n;
      st.held[team] += n;
      st.put[team] += n;
      st.log.push({ r: s.round, t: team, n });
      return;
    }
    case 'withdraw': {
      const st = s.storage;
      const n = Math.floor(c.amount);
      if (!st) return reject(ev, c.seat, '4인 모드에만 있어요');
      if (st.round !== s.round) {
        st.round = s.round;
        st.taken = st.taken.map(() => 0);
      }
      if (!(n >= 1) || n > storageTakeable(s, team)) return reject(ev, c.seat, n > 0 && st.taken[team] + n > BALANCE.coop4.takePerRound ? `이번 라운드는 ${BALANCE.coop4.takePerRound}원까지` : '창고에 가져갈 금이 없어요');
      // from the other players' gold: the biggest holder first (ties: the lower team), never my own
      let left = n;
      while (left > 0) {
        let o = -1;
        for (let k = 0; k < st.held.length; k++) if (k !== team && st.held[k] > 0 && (o < 0 || st.held[k] > st.held[o])) o = k;
        const take = Math.min(left, st.held[o]);
        st.held[o] -= take;
        left -= take;
      }
      T.coins += n;
      st.taken[team] += n;
      st.took[team] += n;
      st.log.push({ r: s.round, t: team, n: -n });
      return;
    }
    case 'refund': {
      const g = c.group;
      if (g !== 0 && g !== 1 && g !== 2) return;
      const coins = refundValue(s, team, g);
      if (!T.upgrades[g]) return reject(ev, c.seat, '되돌릴 강화가 없어요');
      if (sharedUpgrades(s)) {
        // only the top level, only by its buyer (the coins go back to them)
        // (a player alone in the game - the partner left or never came - owns every level)
        const buyers = upgradeBuyers(s, g);
        if (!c.solo && buyers[buyers.length - 1] !== team) return reject(ev, c.seat, '맨 위 단계를 산 사람만 되돌릴 수 있어요');
        buyers.pop();
        for (const t of s.teams) t.upgrades[g]--;
      } else T.upgrades[g]--;
      T.coins += coins;
      ev.push({ e: 'refund', team, seat: c.seat, group: g, coins, level: T.upgrades[g] });
      return;
    }
  }
}

/**
 * Merge u with 2 partners (given, or chosen by mergePartners): any 3 of the same tier. The result's category is
 * the most common one among the 3 (all different: one of the three, a seeded roll); the tier rolls from their
 * tier; past elite it becomes a general of that category if the rolled tier has one. Returns false when not enough.
 */
export function doMerge(s: SimState, u: Unit, ev: SimEvent[], partners?: Unit[]): boolean {
  const team = u.team;
  if (!canMerge(s, u)) return false;
  const others = partners ?? mergePartners(s, u);
  if (others.length < BALANCE.merge.count - 1) return false;
  const fromDef = unitDef(u);
  const group = [u, ...others].map(unitDef);
  const minTier = Math.min(...group.map((d) => d.tier));
  const counts = CATEGORIES.map((c) => group.filter((d) => d.category === c).length);
  const top = Math.max(...counts);
  // 2 or 3 alike: that category; all different: one of the three, rolled (seeded, the same on every client)
  // 오늘의 도전: keyed by the exact units (their defs, in a fixed order) and how many times they were merged this game:
  // the N-th merge of the same 3 is the same for everyone that day, and the next one rolls anew (from 2026-11-24)
  const mkey = s.daily !== undefined ? group.map((d) => d.key).sort().join('+') : '';
  const mn = s.daily !== undefined ? ((s.dailyM ??= {})[mkey] = (s.dailyM[mkey] ?? 0) + 1) : 0;
  const r = s.daily !== undefined ? keyed(s.daily, 'merge', mkey, mn) : s;
  const category = top > 1 ? CATEGORIES[counts.indexOf(top)] : (s.daily !== undefined ? [...group].sort((a, b) => (a.key < b.key ? -1 : 1)) : group)[randInt(r, group.length)].category;
  const newDef = rollMergeDef(r, { ...fromDef, tier: minTier, category });
  const mr = (s.mergeR ??= s.teams.map(() => 0));
  if (!mr[team]) mr[team] = Math.max(1, s.round);
  const freed = others.map((o) => ({ cell: o.cell, slot: o.slot }));
  // 일기토 items: the result keeps the best of the three (equal grades: its own first)
  const best = [u, ...others].filter((o) => o.item && ITEM_BY_ID[o.item]).sort((a, b) => ITEM_BY_ID[b.item!].grade - ITEM_BY_ID[a.item!].grade || (a === u ? -1 : b === u ? 1 : 0))[0];
  if (best) u.item = best.item;
  delete u.itemHaste;
  s.units = s.units.filter((x) => !others.includes(x));
  u.def = newDef;
  u.cooldown = 0;
  u.born = s.round;
  if (s.daily !== undefined) {
    u.dk = keyedId('m', mkey, mn);
    u.rc = 0;
  }
  delete u.skillCd;
  delete u.hits;
  delete u.stackTarget;
  delete u.stacks;
  if (u.cell >= 0 && !canStandOn(getDef(newDef), u.cell)) {
    // e.g. a bow merged into a spear general: move somewhere legal
    const spot = freed.find((f) => f.slot >= 0) ?? freed.find((f) => f.cell >= 0 && canStandOn(getDef(newDef), f.cell));
    if (spot) {
      u.cell = spot.cell;
      u.slot = spot.slot;
    } else {
      const slot = freeSlot(s, team);
      if (slot >= 0) {
        u.cell = -1;
        u.slot = slot;
      }
    }
  }
  ev.push({ e: 'merge', team, from: fromDef.key, to: newDef });
  noteAncient(s, team, newDef);
  return true;
}

/**
 * Merge order: field cells top-left to bottom-right (zone A, then zone B, then the center cells), then the
 * barracks by slot. Deterministic: the same on every client.
 */
function mergeOrder(s: SimState, team: TeamId): Unit[] {
  const key = (u: Unit) => {
    if (u.cell < 0) return [1, 0, u.slot] as const;
    const p = cellPos(geoOf(s), team, u.cell);
    return [0, p.y, p.x] as const;
  };
  return s.units
    .filter((u) => u.team === team)
    .map((u) => ({ u, k: key(u) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.u.id - b.u.id)
    .map((x) => x.u);
}

/**
 * The sets a 합성 row merges: units of `tier` in merge order, padlocked / center-locked ones left out, any
 * category. Every BALANCE.merge.count of them form a set (the first one keeps its place and becomes the result);
 * leftovers stay. Ancients never merge.
 */
export function tierSets(s: SimState, team: TeamId, tier: number): Unit[][] {
  if (tier < 0 || tier >= MAX_TIER) return [];
  const sets: Unit[][] = [];
  let open: Unit[] = [];
  for (const u of mergeOrder(s, team)) {
    if (unitDef(u).tier !== tier || !canMerge(s, u)) continue;
    open.push(u);
    if (open.length === BALANCE.merge.count) {
      sets.push(open);
      open = [];
    }
  }
  return sets;
}

/** 합성 button: sets per tier for a team (only tiers that have any). */
export function mergeSets(s: SimState, team: TeamId): Map<number, Unit[][]> {
  const out = new Map<number, Unit[][]>();
  for (let t = 0; t < MAX_TIER; t++) {
    const sets = tierSets(s, team, t);
    if (sets.length) out.set(t, sets);
  }
  return out;
}

// ---------------------------------------------------------------- rounds & spawning

function startRound(s: SimState, ev: SimEvent[]) {
  // the current wave's enemies not out yet keep coming at their own times (this tick's spawn pass included)
  if (s.waveSpawned < s.wave.length) {
    const c = (s.carry ??= []);
    for (let i = s.waveSpawned; i < s.wave.length; i++) c.push({ at: s.tick + s.wave[i].at - s.roundTick, w: s.wave[i], r: s.round, faction: s.faction });
    s.waveSpawned = s.wave.length;
  }
  if (s.round >= 1) {
    // the finished round's damage and length (게임 상세: the per-round graph)
    const h = (s.dmg.hist ??= s.teams.map(() => []));
    s.teams.forEach((_, t) => (h[t] ??= []).push(s.dmg.round[t]));
    (s.dmg.len ??= []).push(s.roundTick);
  }
  if (s.mr && s.my) mythRoundEnd(s, ev);
  delete s.rush;
  s.round++;
  s.roundTick = 0;
  s.advanceAt = -1;
  // 일기토: a normal round from DUEL.from on may bring one, DUEL.delay s in (its own keyed roll: the same for everyone
  // in 오늘의 도전; a round cut short takes its duel with it)
  delete s.duelAt;
  if (s.duelSeed !== undefined && duelComesAt(s.duelSeed, s.round)) s.duelAt = s.tick + secs(DUEL.delay);
  if (s.mode === 'hex') for (const u of s.units) delete u.hp; // 축성: every unit back to full HP
  s.dmg.round = s.teams.map(() => 0);
  for (const t of teamIds(s)) {
    s.stats.killsAt[t][s.round] = s.kills[t];
    s.stats.drawsAt[t][s.round] = s.stats.draws[t];
  }
  s.waveCategory = s.nextCategory;
  s.wave = s.nextWave;
  s.nextCategory = CATEGORIES[randInt(s, CATEGORIES.length)];
  const nx = s.round + 1 > BALANCE.rounds.total && s.round < lastRound(s) ? infBase(s, s.round + 1) : s.round + 1; // (무한도전: the round it plays as)
  if (nx >= BALANCE.mongol.from && nx < BALANCE.terracotta.from) s.nextCategory = BALANCE.mongol.mainCategory; // 몽고군: cavalry
  if (isBossRound(nx)) s.nextCategory = s.bossCategory[nx] ?? s.nextCategory; // rolled at game start
  s.nextWave = s.round < lastRound(s) ? buildWave(s, s.round + 1, s.nextCategory) : [];
  const th = themeRound(s, s.round);
  s.faction = th >= BALANCE.yokai.from ? BALANCE.yokai.faction : th >= BALANCE.shanhai.from ? BALANCE.shanhai.faction : th >= BALANCE.wukong.from ? BALANCE.wukong.faction : th >= BALANCE.terracotta.from ? BALANCE.terracotta.faction : th >= BALANCE.mongol.from ? BALANCE.mongol.faction : (th - 1) % BALANCE.factionCycle;
  // early rounds: the round's income at its start (later rounds pay it with the kills, see buildWave)
  if (s.round <= BALANCE.rounds.flatAllowanceRounds) for (const t of teamIds(s)) addGold(s, t, roundAllowance(s.round, s.mode) * 100);
  if (s.round > 1) {
    // 노숙: bonus coins at the end of every round he spent on the field
    for (const u of s.units) {
      if (u.cell < 0 || unitDef(u).skill !== 'lusu') continue;
      s.teams[u.team].coins += SK.lusu.coins;
      const p = cellPos(geoOf(s), u.team, u.cell);
      ev.push({ e: 'bonus', team: u.team, coins: SK.lusu.coins, x: p.x, y: p.y });
    }
  }
  if (s.round > 1) giveStartGold(s, s.round, ev);
  s.waveSpawned = 0;
  ev.push({ e: 'round', round: s.round });
  if (s.ag) augRound(s, ev); // 증강 개인: the offer for the round just finished
}

/** The start gold's part for `round` (BALANCE.duo.startGold; round 1's as the game starts), every team; not 4인. */
function giveStartGold(s: SimState, round: number, ev: SimEvent[]) {
  const part = s.mode === 4 ? 0 : (BALANCE.duo.startGold[round - 1] ?? 0);
  const n = s.mode === undefined ? Math.round(part * BALANCE.coopStartMult) : part; // (2인 협동: x coopStartMult)
  if (n <= 0) return;
  for (const t of teamIds(s)) {
    s.teams[t].coins += n;
    ev.push({ e: 'startGold', team: t, coins: n, round });
  }
}

/** Enemies per base enemy in this round (config table, last value holds). */
export function waveDensity(round: number): number {
  const d = BALANCE.rounds.waveDensity;
  return d[Math.min(d.length, Math.max(1, round)) - 1];
}

/** total split into n integer shares (deterministic: the first `total % n` get one more). */
export function splitInt(total: number, n: number, i: number): number {
  return Math.floor(total / n) + (i < total % n ? 1 : 0);
}

export function buildWave(s: SimState, round: number, main: Category): Spawn[] { // (exported for the balance scripts)
  if (round > BALANCE.rounds.total) return infWave(s, round, main);
  const one = (tier: EnemyTier, category: Category, at: number): Spawn => ({
    tier,
    category,
    at,
    // 2-player: x duoHpMult (not bosses), from duo.lateHpFrom x duo.lateHpMult (bosses too); 4-player: x coop4.hpMult
    // x coop4HpStep (bosses too; their bossHpMult on top at spawn)
    // 쉬움: x easyHp on top (every enemy)
    hp: Math.round(
      (s.mode === 4
        ? enemyMaxHp(round, tier) * BALANCE.coop4.hpMult * coop4HpStep(round)
        : enemyMaxHp(round, tier) * (tier !== 'boss' ? duoHpMult(round) : 1) * (round >= BALANCE.duo.lateHpFrom ? BALANCE.duo.lateHpMult : 1)) * (s.easy ? BALANCE.enemies.easyHp : 1) * (s.mode === 'hex' ? BALANCE.hex.enemyHp : 1),
    ),
    coins: BALANCE.enemies.killCoins[tier],
    leak: BALANCE.castle.damageByEnemyTier[tier],
    share: 0,
  });
  // the round's income (hundredths) spread over its spawns: every spawn is one enemy per side
  const income = round > BALANCE.rounds.flatAllowanceRounds ? roundAllowance(round, s.mode) * 100 : 0;
  const withShares = (w: Spawn[]) => w.map((x, k) => ({ ...x, share: splitInt(income, w.length, k) }));
  if (isBossRound(round)) return withShares([{ ...one('boss', main, 0), ...(round >= BALANCE.yokai.from ? { kind: 'yeomra' as EnemyKind } : round >= BALANCE.shanhai.from ? { kind: 'chiyou' as EnemyKind } : round >= BALANCE.wukong.from ? { kind: 'wukong' as EnemyKind } : {}) }]);
  if (s.mode === 'vs') {
    // 2인 경쟁: each player gets BOTH sides of the co-op wave: the co-op wave twice, the second copy half a spawn
    // interval later (counts, HP, tiers, density as co-op; both copies drawn from one co-op wave of the same RNG)
    s.mode = undefined;
    const coop = buildWave(s, round, main);
    s.mode = 'vs';
    const half = Math.round((BALANCE.rounds.spawnIntervalSeconds * TPS) / 2);
    const both = [...coop, ...coop.map((x) => ({ ...x, at: x.at + half }))].sort((a, b) => a.at - b.at);
    return withShares(both);
  }
  const R = BALANCE.rounds;
  const plan = planRound(round); // 몽고군 rounds: the counts, density and tier chances of round r - 10
  const n2 = R.enemiesBase + Math.floor(R.enemiesPerRound * (plan - 1));
  const n = s.mode === 4 ? Math.max(1, Math.round(n2 * BALANCE.coop4.waveShare)) : n2; // 4-player: per zone
  const base: { tier: EnemyTier; category: Category; kind?: EnemyKind }[] = [];
  for (let i = 0; i < n; i++) {
    const category = rand(s) < R.mainCategoryShare ? main : CATEGORIES[randInt(s, CATEGORIES.length)];
    let tier: EnemyTier = 'normal';
    const r = rand(s);
    let acc = 0;
    for (const t of ['legend', 'elite', 'rare'] as const) {
      const c = R.tierChance[t];
      if (plan < c.fromRound) continue;
      acc += c.base + c.perRound * (plan - c.fromRound);
      if (r < acc) {
        tier = t;
        break;
      }
    }
    // 제천대성: the tier roll picks the kind (normal: 원숭이병 / 소머리 half each, rare: 둔갑 요괴, elite and legend: 우마왕)
    // 산해경 the same way (normal: 구미호 / 삼족오, rare: 필방, elite and legend: 상류); 백귀야행 (normal: 도깨비, rare:
    // 강시, elite and legend: 오니; no extra RNG draw)
    if (round >= BALANCE.yokai.from) {
      const kind: EnemyKind = tier === 'normal' ? 'dokkaebi' : tier === 'rare' ? 'jiangshi' : 'oni';
      base.push({ tier: BALANCE.yokai.kinds[kind].tier, category, kind });
    } else if (round >= BALANCE.shanhai.from) {
      const kind: EnemyKind = tier === 'normal' ? (rand(s) < 0.5 ? 'fox' : 'crow') : tier === 'rare' ? 'bifang' : 'xiangliu';
      base.push({ tier: BALANCE.shanhai.kinds[kind].tier, category, kind });
    } else if (round >= BALANCE.wukong.from) {
      const kind: EnemyKind = tier === 'normal' ? (rand(s) < 0.5 ? 'monkey' : 'ox') : tier === 'rare' ? 'trick' : 'bull';
      base.push({ tier: BALANCE.wukong.kinds[kind].tier, category, kind });
    } else base.push({ tier, category });
  }
  // dense waves: base enemy i becomes a clump of sizes[i] (the wave totals n * density, rounded),
  // spawned at the base enemy's time, R.clumpGapTicks apart; HP and coins split exactly (castle damage is not:
  // each enemy deals its tier's amount)
  const total = Math.max(n, Math.round(n * waveDensity(plan)));
  const interval = Math.round(R.spawnIntervalSeconds * TPS);
  const wave: Spawn[] = [];
  base.forEach((b, i) => {
    const size = Math.floor(((i + 1) * total) / n) - Math.floor((i * total) / n);
    const gap = Math.max(1, Math.min(R.clumpGapTicks, Math.floor(interval / size)));
    const full = one(b.tier, b.category, 0);
    if (b.kind) full.hp = Math.round(full.hp * kindDef(b.kind)!.hp);
    for (let j = 0; j < size; j++) {
      wave.push({
        tier: b.tier,
        category: b.category,
        ...(b.kind ? { kind: b.kind } : {}),
        at: i * interval + j * gap,
        hp: Math.max(1, splitInt(full.hp, size, j)),
        coins: splitInt(full.coins, size, j),
        leak: full.leak, // castle damage is not split: each enemy of the clump deals its tier's amount
        share: 0,
      });
    }
  });
  // 사흉: this round's mini-boss, one (per road), after fiend.at of the wave: the round's legend HP x fiend.hp, with
  // enemies.hpBoss in place of hpNormal (no RNG draw: the wave plays as it did)
  const fiend = BALANCE.shanhai.fiends[round] as EnemyKind | undefined;
  if (fiend) {
    const F = BALANCE.shanhai.fiend;
    const leg = one('legend', main, 0);
    const at = wave.length ? wave[Math.min(wave.length - 1, Math.floor(wave.length * F.at))].at : 0;
    const hp = Math.round(((leg.hp / BALANCE.enemies.hpNormal) * BALANCE.enemies.hpBoss * F.hp * lateHpOf(round, true)) / lateHpOf(round, false)); // (a boss)
    const leak = F.leak * (fiend === 'taotie' ? F.taotieLeak : 1);
    wave.push({ tier: 'legend', category: main, kind: fiend, at, hp, coins: BALANCE.enemies.killCoins.boss, leak, share: 0 });
    wave.sort((a, b) => a.at - b.at);
  }
  // 백귀야행 (101-109): the round's mini-boss after its grunts (one interval after the last), HP as a 사흉's
  const yb = BALANCE.yokai.bosses[round] as EnemyKind | undefined;
  if (yb) {
    const Y = BALANCE.yokai;
    const leg = one('legend', main, 0);
    const at = wave.reduce((m, x) => Math.max(m, x.at), 0) + interval;
    const hp = Math.round(((leg.hp / BALANCE.enemies.hpNormal) * BALANCE.enemies.hpBoss * Y.boss.hp * (Y.bossHp[yb] ?? 1) * lateHpOf(round, true)) / lateHpOf(round, false)); // (a boss)
    const leak = Y.boss.leak * (Y.traits[yb] === 'glutton' ? Y.trait.gluttonLeak : 1);
    wave.push({ tier: 'legend', category: main, kind: yb, at, hp, coins: BALANCE.enemies.killCoins.boss, leak, share: 0 });
  }
  return withShares(wave);
}

/** Round ticks until the last enemy of a round's wave has spawned (the timing does not depend on the RNG). */
export function waveSpanTicks(round: number, mode: GameMode = 2): number {
  const w = buildWave(createSim(1, mode), round, CATEGORIES[0]);
  return w.reduce((m, x) => Math.max(m, x.at), 0);
}

function spawn(s: SimState) {
  // 증강 개인: at most AUG.caps.field enemies on the field (phones: one archer can hold thousands back); the rest wait at
  // the spawn in order (s.carry) and come as room frees up; a boss never waits
  const full = (w: Spawn) => s.ag !== undefined && !s.rush && w.tier !== 'boss' && s.enemies.length >= AUG.caps.field;
  // the earlier waves' rest first (they were due first), in order
  const c = s.carry;
  if (c?.length) {
    let k = 0;
    for (const x of c) if (x.at <= s.tick && !full(x.w)) spawnOne(s, x.w, undefined, x);
    else c[k++] = x;
    c.length = k;
  }
  while (s.waveSpawned < s.wave.length && s.wave[s.waveSpawned].at <= s.roundTick) {
    const w = s.wave[s.waveSpawned++];
    if (full(w)) (s.carry ??= []).push({ at: s.tick, w, r: s.round, faction: s.faction });
    else spawnOne(s, w);
  }
  // 1인: the far end's enemies of the 2-player map arrive now (they come in whatever round it is)
  const d = s.delayed;
  if (d?.length) {
    let k = 0;
    for (const x of d) if (x.at <= s.tick && !full(x.w)) spawnOne(s, x.w, x);
    else d[k++] = x;
    d.length = k;
  }
}

/** 1인: all of this game's enemies are out and gone (the wave's spawns and the ones still on their way). */
const waveGone = (s: SimState) => s.waveSpawned >= s.wave.length && s.enemies.length === 0 && !s.delayed?.length && !s.carry?.length;

/** `from`: a carried spawn of an earlier round (its round's pace, faction and round tag). */
function spawnOne(s: SimState, w: Spawn, late?: NonNullable<SimState['delayed']>[number], from?: { r: number; faction: number }) {
  const round = from ? from.r : s.round;
  const faction = from ? from.faction : s.faction;
  // a boss round has ONE boss: it enters at A and walks path 0 (A loop, the bridge, B loop, then the corridor),
  // with the HP of the two bosses there used to be (one per side). 4-player map: every zone its own boss with half of
  // that (one side's HP), x coop4.bossHpMult and faster by coop4.bossSpeedMult
  const boss = w.tier === 'boss';
  const four = s.mode === 4;
  const vs = s.mode === 'vs';
  const solo = oneRoad(s.mode);
  const hexStart = s.mode === 'hex' ? { hc: GEOHEX.hex!.spawnCell } : {};
  const sides = boss && !four && !vs ? [0] : geoOf(s).paths.map((_, i) => i);
  for (const side of sides) {
    if (vs && hasFallen(s, side)) continue; // 2인 경쟁: a fallen player's road stays empty
    const hp0 = boss ? (four ? Math.round(w.hp * BALANCE.coop4.bossHpMult) : w.hp * 2) : w.hp;
    const hp = s.ag ? Math.max(1, Math.round(hp0 * augHp(round) * (solo && !boss ? AUG.hp.twin : 1))) : hp0; // 증강 개인: its own HP curve (AUG.hp); no far-end twins here: each enemy carries its twin's HP too
    const pace = late ? late.pace : gamePace(s, round) * (boss && four ? BALANCE.coop4.bossSpeedMult : 1) * (kindDef(w.kind)?.speed ?? 1) * (w.kind === 'qiongqi' ? BALANCE.shanhai.fiend.qiongqiSpeed : traitOf(w) === 'fast' ? BALANCE.yokai.trait.fastSpeed : 1);
    const start = geoOf(s).paths[side].points[0];
    s.enemies.push({
      id: s.nextId++,
      side,
      tier: w.tier,
      category: w.category,
      faction: late ? late.faction : faction,
      ...(pace !== 1 ? { pace } : {}),
      hp,
      maxHp: hp,
      dist: 0,
      x: start.x,
      y: start.y,
      area: geoOf(s).paths[side].areas[0],
      ...hexStart,
      ...(vs || solo ? { r: late ? late.r : round } : {}),
      ...(w.kind ? { kind: w.kind } : {}),
      ...(w.kind === 'wukong' ? { staffAt: s.tick + secs(BALANCE.wukong.staff.every) } : {}),
      ...(w.kind === 'chiyou' ? { fogAt: s.tick + secs(BALANCE.shanhai.fog.every) } : {}),
      ...(w.kind === 'yeomra' ? { fogAt: s.tick + secs(BALANCE.yokai.judge.every) } : {}),
      ...(late?.born !== undefined && w.kind ? yokaiTwin(s, w.kind, late.born) : {}),
      slowTicks: 0,
      slow: 0,
      coins: w.coins,
      leak: w.leak,
      share: w.share,
    });
    if (s.mr && s.my) dengaiAmbush(s, s.enemies[s.enemies.length - 1]); // 신화 등애: struck the moment it appears
    // 1인: the far end's twin of this enemy (not the boss: it only ever comes in at our end) shows up when it would
    // have crossed over, with this enemy's own speed and faction
    if (solo && !late && !boss && !s.ag) s.delayed!.push({ at: s.tick + crossTicks({ tier: w.tier, category: w.category, pace, kind: w.kind }), w, pace, r: round, faction, born: s.tick });
  }
}

// ---------------------------------------------------------------- combat

const SK = BALANCE.skills;
/** Seconds -> whole ticks (at least 1). */
export const secs = (x: number) => Math.max(1, Math.round(x * TPS));
const RARE_UP: readonly EnemyTier[] = ['rare', 'elite', 'legend', 'boss'];
const ELITE_UP: readonly EnemyTier[] = ['elite', 'legend', 'boss'];
const BURN_EVERY = 10; // burning enemies / burning ground deal damage every N ticks

function within(e: Enemy, x: number, y: number, r: number): boolean {
  const dx = e.x - x;
  const dy = e.y - y;
  return dx * dx + dy * dy <= r * r;
}

const d2 = (e: Enemy, x: number, y: number) => (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);

/** Living enemies of one area within r of (x, y), in spawn order (the fixed target order). */
function enemiesNear(s: SimState, area: Area, x: number, y: number, r: number): Enemy[] {
  return s.enemies.filter((e) => e.hp > 0 && e.area === area && within(e, x, y, r) && !((e.hidden ?? 0) > s.tick)); // (누에's 먹구름: not a target)
}

/** 백택's 벽사 부적 / 누에's 먹구름: no damage gets through now. */
export const shielded = (s: SimState, e: Enemy) => (e.ward ?? 0) > s.tick || (e.hidden ?? 0) > s.tick;

/** Nearest first, ties by spawn order. */
function byDistance(list: Enemy[], x: number, y: number): Enemy[] {
  return list.map((e, i) => [e, d2(e, x, y), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((t) => t[0]);
}

/** 유비's 인덕: allies next to him (8 neighbours) deal more damage. */
function allyBonus(s: SimState, u: Unit): number {
  const p = cellPos(geoOf(s), u.team, u.cell);
  for (const o of s.units) {
    if (o === u || o.team !== u.team || o.cell < 0 || unitDef(o).skill !== 'liubei') continue;
    const q = cellPos(geoOf(s), o.team, o.cell);
    if (Math.abs(q.x - p.x) <= 1 && Math.abs(q.y - p.y) <= 1) return SK.liubei.allyDamage;
  }
  return 0;
}

// updateTrios / updateCombos test many member lists against one field (nothing moves in between): each team's
// generals on the field (their skill ids) are gathered once for them instead of once per list
let FIELD: { s: SimState; by: Map<TeamId, Set<string>> } | null = null;
function withField(s: SimState, f: () => void) {
  FIELD = { s, by: new Map() };
  try {
    f();
  } finally {
    FIELD = null;
  }
}

/** Every general of `need` on the team's field (any tier, center line included). */
function trioOnField(s: SimState, team: TeamId, need: readonly string[]): boolean {
  if (FIELD?.s === s) {
    let on = FIELD.by.get(team);
    if (!on) {
      on = new Set();
      for (const o of s.units) if (o.team === team && o.cell >= 0) on.add(unitDef(o).skill ?? '');
      FIELD.by.set(team, on);
    }
    // (the same answer as the scan below: a list of distinct ids, all of them on the field)
    return need.every((k) => on.has(k)) && new Set(need).size === need.length;
  }
  let got = 0;
  for (const o of s.units) {
    if (o.team !== team || o.cell < 0) continue;
    const k = need.indexOf(unitDef(o).skill ?? '');
    if (k >= 0) got |= 1 << k;
  }
  return got === (1 << need.length) - 1;
}

/** 도원결의: 유비, 관우 and 장비 all on the team's field (any tier, center line included). */
export const oathTrio = (s: SimState, team: TeamId) => trioOnField(s, team, BALANCE.oath.generals);

/** 도원결의 in effect for this unit (one of the three, on the field, while the oath is on). */
export function oathOn(s: SimState, u: Unit): boolean {
  return u.cell >= 0 && s.oath?.[u.team] === 1 && BALANCE.oath.generals.includes(unitDef(u).skill ?? '');
}

/** 악래와 호치: 조조, 전위 and 허저 all on the team's field (any tier, center line included). */
export const guardTrio = (s: SimState, team: TeamId) => trioOnField(s, team, BALANCE.guard.generals);

/** 악래와 호치 in effect for this unit (one of the three, on the field, while it is on). */
export function guardOn(s: SimState, u: Unit): boolean {
  return u.cell >= 0 && s.guard?.[u.team] === 1 && BALANCE.guard.generals.includes(unitDef(u).skill ?? '');
}

/** 강동의 호랑이: 손견, 손책 and 손권 all on the team's field (any tier, center line included). */
export const tigerTrio = (s: SimState, team: TeamId) => trioOnField(s, team, BALANCE.tiger.generals);

/** 강동의 호랑이 in effect for this unit (one of the three, on the field, while it is on). */
export function tigerOn(s: SimState, u: Unit): boolean {
  return u.cell >= 0 && s.tiger?.[u.team] === 1 && BALANCE.tiger.generals.includes(unitDef(u).skill ?? '');
}

/** 오호대장군: 관우, 장비, 조운, 마초 and 황충 all on the team's field (any tier, center line included). */
export const fiveTrio = (s: SimState, team: TeamId) => trioOnField(s, team, BALANCE.five.generals);

/** 오호대장군 in effect for this unit (one of the five, on the field, while it is on). */
export function fiveOn(s: SimState, u: Unit): boolean {
  return u.cell >= 0 && s.five?.[u.team] === 1 && BALANCE.five.generals.includes(unitDef(u).skill ?? '');
}

/** This unit's own 오호대장군 buff from one of the BALANCE.five tables (0 when off or not his). */
export function fiveBuff(s: SimState, u: Unit, table: Record<string, number>): number {
  return fiveOn(s, u) ? (table[unitDef(u).skill ?? ''] ?? 0) : 0;
}

/** Turn 도원결의, 악래와 호치, 강동의 호랑이 and 오호대장군 on / off per team after the field changed (commands). The
 *  state keys stay absent until one first happens (older replays hash the same). */
function updateTrios(s: SimState, ev: SimEvent[]) {
  withField(s, () => updateTriosOn(s, ev));
}
function updateTriosOn(s: SimState, ev: SimEvent[]) {
  for (const [key, has] of [['oath', oathTrio], ['guard', guardTrio], ['tiger', tigerTrio], ['five', fiveTrio]] as const) {
    for (const team of teamIds(s)) {
      const on = has(s, team);
      const was = s[key]?.[team] ?? 0;
      if (on === (was === 1)) continue;
      const list = (s[key] ??= s.teams.map(() => 0));
      list[team] = on ? 1 : 2;
      if (on) ev.push({ e: key, team, first: was === 0 });
    }
  }
}

// ---------------------------------------------------------------- 조합 (BALANCE.combos)

const CB = BALANCE.combos;
type ComboId = keyof typeof CB;
const COMBO_IDS = Object.keys(CB) as ComboId[];
/** scripts/dummy-combos.ts: every 조합 off (the dummy check's "without"), or only one effect ("id.member") on. */
export const COMBO_TEST: { off: boolean; only?: string } = { off: false };

/**
 * 기여 피해량 (balance analysis ONLY: scripts set ASSIST.on; never on in a game, not in state, records or UI): damage
 * another general made possible, credited to him apart from the dealer's own (which stays the dealer's, as always).
 * - a debuff (받는 피해 증가) on the target: the extra part of each hit, A / (1 + A) of it (A = ampOf), split between
 *   the sources by their weight in ampOf (strongest x1, next x falloff, ...); the dealer's own debuff is his own;
 * - a buff on the dealer from another general (attack or attack speed: allyBuffs, an aura of a kit / 무기 각성):
 *   (B - 1) / B of each hit (B = the product of 1 + each buff), split in proportion to each buff's size.
 * Faction synergies and 조합 / events are the whole group's, not one general's: not credited. Burns: their setter's.
 * direct: damage dealt (as s.dmg.byDef), assist: the contribution, field: ticks on the field; all by def key, all games
 * of the run added up. Off: one boolean test per hit, nothing else.
 */
export const ASSIST: { on: boolean; direct: Map<string, number>; assist: Map<string, number>; field: Map<string, number> } = {
  on: false,
  direct: new Map(),
  assist: new Map(),
  field: new Map(),
};
const assistAdd = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

/** One hit's contribution (ASSIST.on): the debuffers' and the buffers' parts of `dealt`. */
function assistHit(s: SimState, u: Unit, e: Enemy, dealt: number, amp: number) {
  if (dealt <= 0) return;
  // debuffs on the target
  if (amp > 0 && e.amp) {
    const parts = Object.entries(e.amp).map(([src, x]) => [src, x[0]] as [string, number]).sort((a, b) => b[1] - a[1]);
    const share = (dealt * amp) / (1 + amp);
    let w = 1;
    for (const [src, v] of parts) {
      if (src !== u.def) assistAdd(ASSIST.assist, src, (share * v * w) / amp);
      w *= BALANCE.amp.falloff;
    }
  }
  // buffs on the dealer (attack / attack speed), from other generals
  const buffs: [string, number][] = allyBuffs(s, u).map((b) => [s.units.find((o) => o.id === b.giver)?.def ?? '', b.v]);
  const ab = u.awkBuff as (Unit['awkBuff'] & { by?: string }) | undefined;
  if (ab?.by && ab.by !== u.def) buffs.push([ab.by, (1 + ab.atk) * (1 + ab.haste) - 1]);
  if (!buffs.length) return;
  const B = buffs.reduce((m, [, v]) => m * (1 + v), 1);
  const sum = buffs.reduce((t, [, v]) => t + v, 0);
  const share = (dealt / (1 + amp)) * ((B - 1) / B);
  for (const [src, v] of buffs) if (src) assistAdd(ASSIST.assist, src, (share * v) / sum);
}
const comboEffect = (key: string) => !COMBO_TEST.only || COMBO_TEST.only === key;

/** Every member of a 조합 on this player's field. */
export const comboOnField = (s: SimState, team: TeamId, id: ComboId) => trioOnField(s, team, CB[id].members);

/** A 조합 in effect for this player. */
export const comboOn = (s: SimState, team: TeamId, id: ComboId) => s.combo?.[id]?.[team] === 1;

/** ...and this unit is one of its members (on the field). */
export function comboOnUnit(s: SimState, u: Unit, id: ComboId): boolean {
  return u.cell >= 0 && comboOn(s, u.team, id) && (CB[id].members as readonly string[]).includes(unitDef(u).skill ?? '');
}

/** The 조합 a general belongs to. */
export const combosOf = (skill: string): ComboId[] => COMBO_IDS.filter((id) => (CB[id].members as readonly string[]).includes(skill));

/** A 조합's timers: "id.member" (4-member ones: each member's own) or "id.act", with its period in seconds. */
function comboTimers(id: ComboId): [string, number][] {
  const c = CB[id] as unknown as Record<string, unknown>;
  if (typeof c.every === 'number') return [[`${id}.act`, c.every]];
  return (CB[id].members as readonly string[]).filter((m) => typeof (c[m] as { every?: number } | undefined)?.every === 'number').map((m) => [`${id}.${m}`, (c[m] as { every: number }).every]);
}

/** Turn the 조합 on / off per player after the field changed; their timers start one period later. */
function updateCombos(s: SimState, ev: SimEvent[]) {
  withField(s, () => updateCombosOn(s, ev));
}
function updateCombosOn(s: SimState, ev: SimEvent[]) {
  for (const id of COMBO_IDS) {
    for (const team of teamIds(s)) {
      const on = !COMBO_TEST.off && comboOnField(s, team, id);
      const was = s.combo?.[id]?.[team] ?? 0;
      if (on === (was === 1)) continue;
      const list = ((s.combo ??= {})[id] ??= s.teams.map(() => 0));
      list[team] = on ? 1 : 2;
      if (on) ev.push({ e: 'combo', id, team, first: was === 0 });
      for (const [key, every] of comboTimers(id)) ((s.comboAt ??= {})[key] ??= s.teams.map(() => -1))[team] = on ? s.tick + secs(every) : -1;
    }
  }
}

/** The 조합 timers that are due (every running tick): an effect with nobody to reach stays ready and goes off as soon
 *  as someone is in reach; the next period counts from then. */
function comboActs(s: SimState, ev: SimEvent[]) {
  if (!s.comboAt) return;
  for (const [key, list] of Object.entries(s.comboAt)) {
    list.forEach((at, team) => {
      if (at < 0 || s.tick < at) return;
      const [id, kind] = key.split('.') as [ComboId, string];
      const every = comboTimers(id).find(([k]) => k === key)![1];
      if (!comboEffect(key)) return void (list[team] = s.tick + secs(every));
      if (comboAction(s, team, id, kind, ev)) list[team] = s.tick + secs(every);
    });
  }
}

const member = (s: SimState, team: TeamId, skill: string) => s.units.find((o) => o.team === team && o.cell >= 0 && unitDef(o).skill === skill);
/** The 4-member 조합 of 2026-11-14: each member his own burst (comboAction). */
const BURST4 = new Set<string>(['shuijing', 'hanzhong', 'jingzhou', 'junfa', 'dongzhuo', 'oda', 'hoiimou']);
const alive = (list: Enemy[]) => list.filter((e) => e.hp > 0);

/** The enemy in `list` with the most others within r (ties: farthest along the road). */
function densest(s: SimState, area: Area, list: Enemy[], r: number): Enemy | undefined {
  let best: Enemy | undefined;
  let n = -1;
  for (const e of list) {
    const k = enemiesNear(s, area, e.x, e.y, r).length;
    if (k > n || (k === n && best && e.dist > best.dist)) {
      n = k;
      best = e;
    }
  }
  return best;
}

/**
 * The point at road distance `d` of enemy `e`'s way (its path; 축성: along its way on the hex field from where it is,
 * d - e.dist tiles ahead or back).
 */
function roadAt(s: SimState, e: Enemy, d: number): { x: number; y: number; area: Area } {
  if (s.mode === 'hex') return { ...hexAlong(s, GEOHEX.hex!, GEOHEX.castle, e, d - e.dist), area: e.area };
  return pointAt(geoOf(s).paths[e.side], d);
}

/** Enemies on the road stretch [from, to] (the way of `t`), within `width`, in `area`. */
function stretch(s: SimState, area: Area, t: Enemy, from: number, to: number, width: number): { hit: Enemy[]; pts: number[] } {
  const hit = new Set<Enemy>();
  const pts: number[] = [];
  for (let d = Math.max(0, from); d <= to; d += 0.5) {
    const p = roadAt(s, t, d);
    if (p.area !== area) continue;
    pts.push(p.x, p.y);
    for (const e of enemiesNear(s, area, p.x, p.y, width)) hit.add(e);
  }
  return { hit: [...hit], pts };
}

/** One member hits a victim for `mult` x his own hit (no crit). */
function memberHit(s: SimState, u: Unit, e: Enemy, mult: number, ev: SimEvent[]) {
  const def = unitDef(u);
  hit(s, u, def, hitBase(s, u, def), e, mult, false, ev);
}

/** One 조합 effect; false when it had nobody to reach (it stays ready). */
function comboAction(s: SimState, team: TeamId, id: ComboId, kind: string, ev: SimEvent[]): boolean {
  const fx = (u: Unit, pts: number[], r?: number) => {
    const p = cellPos(geoOf(s), u.team, u.cell);
    ev.push({ e: 'comboFx', id, kind, team, x0: p.x, y0: p.y, pts, ...(r ? { r } : {}) });
  };
  const inRange = (u: Unit) => {
    const p = cellPos(geoOf(s), u.team, u.cell);
    return alive(enemiesNear(s, unitArea(u), p.x, p.y, unitRangeOf(s, u, unitDef(u))));
  };
  const inZone = (u: Unit) => alive(s.enemies.filter((e) => e.area === unitArea(u)));
  const strongest = (list: Enemy[], n: number) => [...list].sort((a, b) => b.hp - a.hp || a.id - b.id).slice(0, n);
  const members = (CB[id].members as readonly string[]).map((m) => member(s, team, m)).filter((u): u is Unit => !!u);
  if (members.length < CB[id].members.length) return false;
  // 2026-11-14: the new 조합 by kind (config fx), the same mechanics as the older ones named in BALANCE.combos
  const G = CB[id] as unknown as { fx?: string; every: number; mult: number; radius: number; len: number; width: number; n: number; bolts: number; vuln: number; seconds: number } & Record<string, unknown>;
  if (G.fx) {
    const lead = members[0];
    switch (G.fx) {
      case 'line': {
        const far = members.reduce((a, u) => (unitRangeOf(s, u, unitDef(u)) > unitRangeOf(s, a, unitDef(a)) ? u : a));
        const list = inRange(far);
        if (!list.length) return false;
        const t = list.reduce((a, e) => (e.dist > a.dist ? e : a));
        const { hit: victims, pts } = stretch(s, unitArea(far), t, t.dist - G.len, t.dist + 0.5, G.width);
        for (const e of victims) for (const u of members) memberHit(s, u, e, G.mult, ev);
        fx(far, pts, G.width);
        return true;
      }
      case 'burst': {
        const c = densest(s, unitArea(lead), members.flatMap(inRange), G.radius);
        if (!c) return false;
        for (const e of alive(enemiesNear(s, c.area, c.x, c.y, G.radius))) for (const m of members) memberHit(s, m, e, G.mult, ev);
        fx(lead, [c.x, c.y], G.radius);
        return true;
      }
      case 'strongest': {
        const struck = strongest(inZone(lead), G.n);
        for (const e of struck) for (const m of members) memberHit(s, m, e, G.mult, ev);
        if (!struck.length) return false;
        fx(lead, struck.flatMap((e) => [e.x, e.y]));
        return true;
      }
      case 'volley': {
        const targets = [...new Set(members.flatMap(inRange))].sort((a, b) => b.dist - a.dist || a.id - b.id);
        if (!targets.length) return false;
        const pts: number[] = [];
        for (let i = 0; i < G.bolts; i++) {
          const e = targets[i % targets.length];
          memberHit(s, members[i % members.length], e, G.mult, ev);
          pts.push(e.x, e.y);
        }
        fx(lead, pts);
        return true;
      }
      case 'amp': {
        const marked = inRange(lead);
        for (const e of marked) addAmp(e, lead.def, G.vuln, secs(G.seconds));
        if (!marked.length) return false;
        fx(lead, marked.flatMap((e) => [e.x, e.y]), unitRangeOf(s, lead, unitDef(lead)));
        return true;
      }
    }
    return false;
  }
  if (BURST4.has(id)) {
    // 4 members: this member's own burst on the thickest group in his range (as 행주의 화약)
    const K = G[kind] as { mult: number; radius: number };
    const u = member(s, team, kind)!;
    const c = densest(s, unitArea(u), inRange(u), K.radius);
    if (!c) return false;
    for (const e of alive(enemiesNear(s, unitArea(u), c.x, c.y, K.radius))) memberHit(s, u, e, K.mult, ev);
    fx(u, [c.x, c.y], K.radius);
    return true;
  }
  switch (`${id}.${kind}`) {
    case 'dudu.zhouyu': {
      const K = CB.dudu.zhouyu;
      const u = member(s, team, 'zhouyu')!;
      const list = inRange(u);
      if (!list.length) return false;
      const t = list.reduce((a, e) => (e.dist > a.dist ? e : a));
      const half = Math.floor(K.points / 2) * K.step;
      const { hit: victims, pts } = stretch(s, unitArea(u), t, t.dist - half, t.dist + half, K.radius);
      for (const e of victims) memberHit(s, u, e, K.mult, ev);
      fx(u, pts, K.radius);
      return true;
    }
    case 'dudu.lusu': {
      const K = CB.dudu.lusu;
      const u = member(s, team, 'lusu')!;
      const marked = strongest(inZone(u), K.n);
      for (const e of marked) addAmp(e, u.def, K.vuln, secs(K.seconds));
      if (!marked.length) return false;
      fx(u, marked.flatMap((e) => [e.x, e.y]));
      return true;
    }
    case 'dudu.lumeng': {
      const u = member(s, team, 'lumeng')!;
      const t = strongest(inRange(u), 1)[0];
      if (!t) return false;
      memberHit(s, u, t, CB.dudu.lumeng.mult, ev);
      fx(u, [t.x, t.y]);
      return true;
    }
    case 'zongqin.caocao': {
      const K = CB.zongqin.caocao;
      const u = member(s, team, 'caocao')!;
      const struck = strongest(inZone(u), K.n);
      for (const e of struck) memberHit(s, u, e, K.mult, ev);
      if (!struck.length) return false;
      fx(u, struck.flatMap((e) => [e.x, e.y]));
      return true;
    }
    case 'zongqin.xiahouyuan': {
      const K = CB.zongqin.xiahouyuan;
      const u = member(s, team, 'xiahouyuan')!;
      const c = densest(s, unitArea(u), inRange(u), K.radius);
      if (!c) return false;
      for (const e of alive(enemiesNear(s, unitArea(u), c.x, c.y, K.radius))) memberHit(s, u, e, K.mult, ev);
      fx(u, [c.x, c.y], K.radius);
      return true;
    }
    case 'zongqin.caoren': {
      const K = CB.zongqin.caoren;
      const u = member(s, team, 'caoren')!;
      const c = densest(s, unitArea(u), inRange(u), K.radius);
      if (!c) return false;
      for (const e of alive(enemiesNear(s, unitArea(u), c.x, c.y, K.radius))) e.stunTicks = Math.max(e.stunTicks ?? 0, secs(e.tier === 'boss' ? K.bossSeconds : K.seconds));
      fx(u, [c.x, c.y], K.radius);
      return true;
    }
    case 'wuzi.act':
    case 'haojie.act':
    case 'imjin.act':
    case 'samdo.act':
    case 'sengoku.act': {
      // 오자양장: a golden slash down the road behind the front enemy; 강동의 호걸: ghost cavalry sweeping it;
      // 임진 3대첩 / 삼도 수군: a broadside of cannons; 전국의 창: a spear charge
      const K = CB[id] as unknown as { len: number; width: number; mult: number };
      const lead = members.reduce((a, u) => (unitRangeOf(s, u, unitDef(u)) > unitRangeOf(s, a, unitDef(a)) ? u : a));
      const list = inRange(lead);
      if (!list.length) return false;
      const t = list.reduce((a, e) => (e.dist > a.dist ? e : a));
      const { hit: victims, pts } = stretch(s, unitArea(lead), t, t.dist - K.len, t.dist + 0.5, K.width);
      for (const e of victims) for (const u of members) memberHit(s, u, e, K.mult, ev);
      fx(lead, pts, K.width);
      return true;
    }
    case 'haengju.gwonyul':
    case 'haengju.byeonijung':
    case 'haengju.ijangson':
    case 'haengju.gimsimin':
    case 'tokugawa.tadakatsu':
    case 'tokugawa.naomasa': {
      // 4-member 조합 of 조선 / 일본: each member bursts on the thickest group in his range
      const K = (CB[id] as unknown as Record<string, { mult: number; radius: number }>)[kind];
      const u = member(s, team, kind)!;
      const c = densest(s, unitArea(u), inRange(u), K.radius);
      if (!c) return false;
      for (const e of alive(enemiesNear(s, unitArea(u), c.x, c.y, K.radius))) memberHit(s, u, e, K.mult, ev);
      fx(u, [c.x, c.y], K.radius);
      return true;
    }
    case 'tokugawa.ieyasu': {
      const K = CB.tokugawa.ieyasu;
      const u = member(s, team, 'ieyasu')!;
      const marked = strongest(inZone(u), K.n);
      for (const e of marked) addAmp(e, u.def, K.vuln, secs(K.seconds));
      if (!marked.length) return false;
      fx(u, marked.flatMap((e) => [e.x, e.y]));
      return true;
    }
    case 'tokugawa.hanzo': {
      const K = CB.tokugawa.hanzo;
      const u = member(s, team, 'hanzo')!;
      const c = densest(s, unitArea(u), inRange(u), K.radius);
      if (!c) return false;
      for (const e of alive(enemiesNear(s, unitArea(u), c.x, c.y, K.radius))) e.stunTicks = Math.max(e.stunTicks ?? 0, secs(e.tier === 'boss' ? K.bossSeconds : K.seconds));
      fx(u, [c.x, c.y], K.radius);
      return true;
    }
    case 'uibyeong.act': {
      // 홍의장군과 의병: an ambush on the thickest group: slowed, they take more damage
      const K = CB.uibyeong;
      const u = member(s, team, 'gwakjaeu')!;
      const c = densest(s, unitArea(u), members.flatMap(inRange), K.radius);
      if (!c) return false;
      for (const e of alive(enemiesNear(s, c.area, c.x, c.y, K.radius))) {
        applyControl(e, K.slow, secs(K.seconds), ev);
        addAmp(e, u.def, K.vuln, secs(K.seconds));
      }
      fx(u, [c.x, c.y], K.radius);
      return true;
    }
    case 'kawanakajima.act': {
      // 가와나카지마: the three highest-HP enemies in the zone are struck by all three
      const K = CB.kawanakajima;
      const u = member(s, team, 'shingen')!;
      const struck = strongest(inZone(u), K.n);
      for (const e of struck) for (const m of members) memberHit(s, m, e, K.mult, ev);
      if (!struck.length) return false;
      fx(u, struck.flatMap((e) => [e.x, e.y]));
      return true;
    }
    case 'nagashino.act': {
      // 나가시노: matchlock volleys down the road
      const K = CB.nagashino;
      const targets = [...new Set(members.flatMap(inRange))].sort((a, b) => b.dist - a.dist || a.id - b.id);
      if (!targets.length) return false;
      const pts: number[] = [];
      for (let i = 0; i < K.bolts; i++) {
        const e = targets[i % targets.length];
        memberHit(s, members[i % members.length], e, K.mult, ev);
        pts.push(e.x, e.y);
      }
      fx(members[0], pts);
      return true;
    }
    case 'weimou.act': {
      const K = CB.weimou;
      const u = member(s, team, 'simayi')!;
      const c = densest(s, unitArea(u), members.flatMap(inRange), K.radius);
      if (!c) return false;
      const pushed = alive(enemiesNear(s, c.area, c.x, c.y, K.radius)).filter((e) => e.tier !== 'boss');
      for (const e of pushed) e.backTicks = Math.max(e.backTicks ?? 0, secs(K.seconds));
      fx(u, [c.x, c.y], K.radius);
      return true;
    }
    case 'zhinang.act': {
      const K = CB.zhinang;
      const u = member(s, team, 'zhugeliang')!;
      const c = densest(s, unitArea(u), members.flatMap(inRange), K.radius);
      if (!c) return false;
      for (const e of alive(enemiesNear(s, c.area, c.x, c.y, K.radius))) if (e.tier !== 'boss') e.mazeTicks = Math.max(e.mazeTicks ?? 0, secs(K.seconds));
      fx(u, [c.x, c.y], K.radius);
      return true;
    }
    case 'beifa.act': {
      const K = CB.beifa;
      const targets = [...new Set(members.flatMap(inRange))].sort((a, b) => b.dist - a.dist || a.id - b.id);
      if (!targets.length) return false;
      const pts: number[] = [];
      for (let i = 0; i < K.bolts; i++) {
        const e = targets[i % targets.length];
        memberHit(s, members[i % members.length], e, K.mult, ev);
        pts.push(e.x, e.y);
      }
      fx(members[0], pts);
      return true;
    }
    case 'xiapi.act': {
      const K = CB.xiapi;
      const u = member(s, team, 'lubu')!;
      const marked = inRange(u);
      for (const e of marked) addAmp(e, u.def, K.vuln, secs(K.seconds));
      if (!marked.length) return false;
      fx(u, marked.flatMap((e) => [e.x, e.y]), unitRangeOf(s, u, unitDef(u)));
      return true;
    }
    case 'hebei.act': {
      const K = CB.hebei;
      const u = member(s, team, 'gongsunzan')!;
      const c = densest(s, unitArea(u), members.flatMap(inRange), K.radius);
      if (!c) return false;
      const victims = alive(enemiesNear(s, c.area, c.x, c.y, K.radius));
      for (const e of victims) for (const m of members) memberHit(s, m, e, K.mult, ev);
      fx(u, [c.x, c.y], K.radius);
      return true;
    }
    case 'xiliang.act': {
      const K = CB.xiliang;
      const victims = [...new Set(members.flatMap(inRange))];
      if (!victims.length) return false;
      const u = member(s, team, 'jiaxu')!;
      for (const e of victims) {
        if (e.tier !== 'boss') applyControl(e, K.slow, secs(K.seconds), ev);
        memberHit(s, u, e, K.mult, ev);
      }
      fx(u, victims.flatMap((e) => [e.x, e.y]));
      return true;
    }
  }
  return false;
}

/** 진영 통일: the generals of a kingdom in the roster (every tier; BALANCE.realm.need of them unite it). */
const REALM_ROSTER: Record<string, string[]> = Object.fromEntries(
  BALANCE.realm.kingdoms.map((k) => [k, Object.values(GENERALS).flat().filter((g) => g.faction === k).map((g) => g.id)]),
);

/** How many different generals of a kingdom stand on the fields of the whole team (every player, center line and
 *  4-player shared road included), and who is missing. */
export function realmCount(s: SimState, kingdom: string, team?: TeamId): { n: number; of: number; missing: string[] } {
  const roster = REALM_ROSTER[kingdom] ?? [];
  const got = new Set<string>();
  const only = team === undefined ? undefined : ownScope(s, team); // 2인 경쟁: that player's field only
  for (const o of s.units) {
    if (o.cell < 0 || (only !== undefined && o.team !== only)) continue;
    const k = unitDef(o).skill ?? '';
    if (roster.includes(k)) got.add(k);
  }
  return { n: got.size, of: roster.length, missing: roster.filter((k) => !got.has(k)) };
}

/** 진영 통일 of this kingdom in effect (co-op: every unit of every player; 2인 경쟁: that player's units, by their own
 *  field). */
export function realmOn(s: SimState, kingdom: (typeof BALANCE.realm.kingdoms)[number], team: TeamId = 0): boolean {
  const i = BALANCE.realm.kingdoms.indexOf(kingdom);
  if (s.mode === 'vs') return s.realmVs?.[team]?.[i] === 1;
  return s.realm?.[i] === 1;
}

/** Turn the 진영 통일 on / off after the field changed; 적벽대화 starts / stops its fire-wave clock. */
function updateRealms(s: SimState, ev: SimEvent[]) {
  if (s.mode === 'vs') {
    // 2인 경쟁: each player's own 13 on their own field; 적벽대화 burns that player's road
    for (const team of teamIds(s)) {
      BALANCE.realm.kingdoms.forEach((k, i) => {
        const c = realmCount(s, k, team);
        const on = (c.n >= Math.min(BALANCE.realm.need, c.of) && c.of > 0) || (k === '위' && weiForced(s, team));
        const was = s.realmVs?.[team]?.[i] ?? 0;
        if (on === (was === 1)) return;
        const all = (s.realmVs ??= teamIds(s).map(() => BALANCE.realm.kingdoms.map(() => 0)));
        all[team][i] = on ? 1 : 2;
        if (on) ev.push({ e: 'realm', kingdom: i, first: was === 0, team });
        if (k === '오') (s.chibiVs ??= teamIds(s).map(() => -1))[team] = on ? s.tick + secs(BALANCE.realm.fire.first) : -1;
      });
    }
    return;
  }
  BALANCE.realm.kingdoms.forEach((k, i) => {
    const c = realmCount(s, k);
    const on = (c.n >= Math.min(BALANCE.realm.need, c.of) && c.of > 0) || (k === '위' && teamIds(s).some((t) => weiForced(s, t)));
    const was = s.realm?.[i] ?? 0;
    if (on === (was === 1)) return;
    const list = (s.realm ??= BALANCE.realm.kingdoms.map(() => 0));
    list[i] = on ? 1 : 2;
    if (on) ev.push({ e: 'realm', kingdom: i, first: was === 0 });
    if (k === '오') s.chibiAt = on ? s.tick + secs(BALANCE.realm.fire.first) : -1;
  });
}

/**
 * 적벽대화: one fire wave over every enemy on the map: BALANCE.realm.fire.mult x a 주유 skill hit (his own hit, every
 * factor on him, no counters), bosses x bossMult; credited to 주유 (the meter, the kill coins: his player).
 */
function chibiWave(s: SimState, ev: SimEvent[], only?: TeamId) {
  const z = s.units.find((o) => o.cell >= 0 && unitDef(o).skill === 'zhouyu' && (only === undefined || o.team === only));
  if (!z) return;
  const dmg = hitBase(s, z, unitDef(z)) * SK.zhouyu.mult * BALANCE.realm.fire.mult;
  ev.push({ e: 'chibi', team: z.team, dmg: Math.round(dmg) });
  for (const e of [...s.enemies]) if (only === undefined || e.side === only) burn(s, e, e.tier === 'boss' ? dmg * BALANCE.realm.fire.bossMult : dmg, z.team, z.def, ev);
}

/** Flat damage factors of some generals' kits (the rest of their skill is an effect). */
const OWN_MULT: Record<string, number> = {
  sunquan: SK.sunquan.mult,
  xiangyu: SK.xiangyu.mult,
  jiaxu: SK.jiaxu.mult,
  caoren: SK.caoren.mult,
  xunyu: SK.xunyu.mult,
  madai: SK.madai.mult,
  yanyan: SK.yanyan.mult,
  zhoutai: SK.zhoutai.mult,
  lingtong: SK.lingtong.mult,
  chengong: SK.chengong.mult,
  gaoshun: SK.gaoshun.mult,
  zhangxiu: SK.zhangxiu.base,
  wenchou: SK.wenchou.base,
  fazheng: SK.fazheng.base,
  huanggai: SK.huanggai.base,
  huangzu: SK.huangzu.base,
  mateng: SK.mateng.base,
  pangtong: SK.pangtong.base,
  zhangren: SK.zhangren.base,
  huaxiong: SK.huaxiong.base,
};

/** Generals of one kingdom on a team's field (center line included); BALANCE.synergy.anyKingdom count in every kingdom. */
export function kingdomCount(s: SimState, team: TeamId, faction: string): number {
  const any = BALANCE.synergy.anyKingdom;
  const wild = BALANCE.synergy.kingdoms.includes(faction);
  let n = 0;
  for (const o of s.units) {
    if (o.team !== team || o.cell < 0) continue;
    const f = unitDef(o).faction ?? '';
    if (f === faction || (wild && any.includes(f))) n++;
  }
  return n;
}

export interface Synergy {
  atk: number; // 촉: + attack
  speed: number; // 위: + attack speed
  skill: number; // 오: active skills come back this much faster, proc chances x (1 + skill)
  crit: number; // 군웅: chance of a x critMult hit
  range: number; // 조선: attack range + this
  hunt: number; // 일본: damage to rare / elite / legend / boss enemies + this
}

/** One 진영 시너지 switched on: a player's field with BALANCE.synergy.from+ generals of a kingdom (이순신 included). */
export interface ActiveSynergy {
  team: TeamId;
  kingdom: string;
  n: number;
  effect: keyof Synergy;
  value: number; // n * perGeneral
}

/**
 * The 진영 시너지 in effect, one per kingdom: when several players' fields switch the same kingdom on, only the
 * highest count applies (ties: the lower team). Kingdom order of BALANCE.synergy.kingdoms.
 */
export function activeSynergies(s: SimState, only?: TeamId): ActiveSynergy[] {
  const S = BALANCE.synergy;
  const out: ActiveSynergy[] = [];
  // one pass over the units per team (a kingdom's count = kingdomCount())
  const counts = new Map<TeamId, Map<string, number>>();
  for (const team of teamIds(s)) {
    if (only !== undefined && team !== only) continue;
    const c = new Map<string, number>();
    const wei = weiForced(s, team);
    for (const o of s.units) {
      if (o.team !== team || o.cell < 0) continue;
      const f = wei && unitDef(o).skill ? '위' : unitDef(o).faction; // (신화 조조's 천하통일: every general is 위)
      if (f) c.set(f, (c.get(f) ?? 0) + 1);
    }
    counts.set(team, c);
  }
  for (const kingdom of S.kingdoms) {
    let best: ActiveSynergy | undefined;
    for (const team of teamIds(s)) {
      if (only !== undefined && team !== only) continue;
      const c = counts.get(team)!;
      const n = (c.get(kingdom) ?? 0) + S.anyKingdom.reduce((a, f) => a + (c.get(f) ?? 0), 0);
      if (n >= S.from && (!best || n > best.n)) best = { team, kingdom, n, effect: S.effect[kingdom], value: n * S.perGeneral };
    }
    if (best) out.push(best);
  }
  return out;
}

/** The player whose field alone counts for a unit of `team` (2인 경쟁: their own; co-op: everyone's, undefined). */
export const ownScope = (s: SimState, team: TeamId): TeamId | undefined => (s.mode === 'vs' ? team : undefined);

/** 진영 시너지 in effect for a unit of `team` (co-op: the map's, every player; 2인 경쟁: that player's own field):
 *  each kingdom's highest, the kingdoms added up. */
export function synergy(s: SimState, team: TeamId = 0): Synergy {
  // the units' turn: once per team (every attack, crit and proc asks; the field cannot change in the middle of it)
  if (ACTING === s) return (SYN[team] ??= synergyNow(s, team));
  return synergyNow(s, team);
}
function synergyNow(s: SimState, team: TeamId): Synergy {
  if (s.duelSyn) return s.duelSyn; // 일기토: the field's
  const out: Synergy = { atk: 0, speed: 0, skill: 0, crit: 0, range: 0, hunt: 0 };
  for (const a of activeSynergies(s, ownScope(s, team))) out[a.effect] += a.value;
  return out;
}

/** A proc chance with 오's synergy. */
function procChance(s: SimState, chance: number, team: TeamId): number {
  return Math.min(1, chance * (1 + synergy(s, team).skill));
}

/** Every critical-hit chance bonus this unit has, added: 군웅 synergy, 강동의 호랑이, 오호대장군 (장비), 군웅할거. */
export function critBonus(s: SimState, u: Unit): number {
  return synergy(s, u.team).crit + (tigerOn(s, u) ? BALANCE.tiger.crit : 0) + fiveBuff(s, u, BALANCE.five.crit) + (realmOn(s, '군웅', u.team) ? BALANCE.realm.crit : 0) + itemVal(u, 'crit');
}

/** The proc-crit generals (손책 소패왕, 황충 백보천양): their crit chance in ONE roll - the skill's chance (x 오 synergy)
 *  plus every crit bonus, at most 100%; a hit deals the skill's multiplier (no second x2 roll for them). */
export const PROC_CRIT = ['sunce', 'huangzhong'];
export function procCritChance(s: SimState, u: Unit): number {
  const skill = unitDef(u).skill === 'sunce' ? SK.sunce : SK.huangzhong;
  return Math.min(1, procChance(s, skill.chance, u.team) + critBonus(s, u));
}

/** procCritChance in parts (the info card / tooltip): the skill's base chance, then each bonus that applies now. */
export function procCritParts(s: SimState, u: Unit): { base: number; total: number; bonus: { what: string; v: number }[] } {
  const base = (unitDef(u).skill === 'sunce' ? SK.sunce : SK.huangzhong).chance;
  const syn = synergy(s, u.team);
  const bonus = [
    { what: '오 시너지', v: procChance(s, base, u.team) - base },
    { what: '군웅 시너지', v: syn.crit },
    { what: '강동의 호랑이', v: tigerOn(s, u) ? BALANCE.tiger.crit : 0 },
    { what: '오호대장군', v: fiveBuff(s, u, BALANCE.five.crit) },
    { what: '군웅할거', v: realmOn(s, '군웅', u.team) ? BALANCE.realm.crit : 0 },
  ].filter((b) => b.v > 0);
  return { base, total: procCritChance(s, u), bonus };
}

/** 손권 on the field in this unit's zone (the left / right half, or the center line). */
function sunquanZone(s: SimState, u: Unit): boolean {
  const center = isCenterCell(u.cell);
  return s.units.some((o) => o.team === u.team && o.cell >= 0 && isCenterCell(o.cell) === center && unitDef(o).skill === 'sunquan');
}

/** 순욱 in this unit's 8 neighbours (not himself): it attacks faster. */
function xunyuNear(s: SimState, u: Unit): boolean {
  if (isCenterCell(u.cell)) return false;
  const p = cellPos(geoOf(s), u.team, u.cell);
  return s.units.some((o) => {
    if (o === u || o.team !== u.team || o.cell < 0 || isCenterCell(o.cell) || unitDef(o).skill !== 'xunyu') return false;
    const q = cellPos(geoOf(s), o.team, o.cell);
    return Math.abs(q.x - p.x) <= 1 && Math.abs(q.y - p.y) <= 1;
  });
}

/** A buff one general's skill gives other units (the info cards): damage or attack speed, by how much. */
export type AllyBuff = { skill: 'liubei' | 'caocao' | 'sunquan' | 'xunyu'; giver: number; what: 'atk' | 'speed'; v: number };

/** The generals whose skills buff OTHER units (the same tests as the sim's own: allyBonus, hasteTicks, sunquanZone,
 *  xunyuNear): 유비 인덕 (8 neighbours, damage), 조조 간웅의 호령 (his zone, attack speed while it lasts), 손권 강동의
 *  주인 (bow allies in his zone, damage), 순욱 (8 neighbours, attack speed). */
export const ALLY_BUFF_SKILLS = ['liubei', 'caocao', 'sunquan', 'xunyu'] as const;

const neighbours = (s: SimState, a: Unit, b: Unit) => {
  const p = cellPos(geoOf(s), a.team, a.cell);
  const q = cellPos(geoOf(s), b.team, b.cell);
  return Math.abs(q.x - p.x) <= 1 && Math.abs(q.y - p.y) <= 1;
};
const sameZone = (a: Unit, b: Unit) => isCenterCell(a.cell) === isCenterCell(b.cell);

/** The buffs this unit gets from other generals right now (one per skill: they do not stack in the sim either). */
export function allyBuffs(s: SimState, u: Unit): AllyBuff[] {
  if (u.cell < 0) return [];
  const def = unitDef(u);
  const out: AllyBuff[] = [];
  const mates = s.units.filter((o) => o !== u && o.team === u.team && o.cell >= 0);
  const by = (skill: string, ok: (o: Unit) => boolean) => mates.find((o) => unitDef(o).skill === skill && ok(o));
  const liubei = allyBonus(s, u) ? by('liubei', (o) => neighbours(s, u, o)) : undefined;
  if (liubei) out.push({ skill: 'liubei', giver: liubei.id, what: 'atk', v: SK.liubei.allyDamage });
  if (u.hasteTicks) {
    const cao = by('caocao', (o) => sameZone(u, o)) ?? (def.skill === 'caocao' ? undefined : mates.find((o) => unitDef(o).skill === 'caocao'));
    if (cao) out.push({ skill: 'caocao', giver: cao.id, what: 'speed', v: SK.caocao.haste });
  }
  const sun = def.category === 'bow' && sunquanZone(s, u) ? by('sunquan', (o) => sameZone(u, o)) : undefined;
  if (sun) out.push({ skill: 'sunquan', giver: sun.id, what: 'atk', v: SK.sunquan.bowBonus });
  const xun = xunyuNear(s, u) ? by('xunyu', (o) => !isCenterCell(o.cell) && neighbours(s, u, o)) : undefined;
  if (xun) out.push({ skill: 'xunyu', giver: xun.id, what: 'speed', v: SK.xunyu.haste });
  return out;
}

/** What this general's skill gives other units right now: the buff and how many units get it from him (조조: while
 *  호령 lasts; `active` false = between casts, `n` = the allies in his zone that would get it). */
export function buffGiven(s: SimState, u: Unit): { skill: AllyBuff['skill']; what: AllyBuff['what']; v: number; n: number; active: boolean } | null {
  const skill = unitDef(u).skill as AllyBuff['skill'];
  if (u.cell < 0 || !ALLY_BUFF_SKILLS.includes(skill)) return null;
  const others = s.units.filter((o) => o !== u && o.team === u.team && o.cell >= 0);
  const gets = (o: Unit) => allyBuffs(s, o).some((b) => b.skill === skill && b.giver === u.id);
  if (skill === 'caocao') {
    const zone = others.filter((o) => sameZone(u, o));
    const on = zone.filter((o) => o.hasteTicks).length;
    return { skill, what: 'speed', v: SK.caocao.haste, n: on || zone.length, active: on > 0 };
  }
  const b = { liubei: ['atk', SK.liubei.allyDamage], sunquan: ['atk', SK.sunquan.bowBonus], xunyu: ['speed', SK.xunyu.haste] }[skill] as [AllyBuff['what'], number];
  return { skill, what: b[0], v: b[1], n: others.filter(gets).length, active: true };
}

/** Damage of one hit before target-specific factors (upgrades, ally aura, the unit's own passives). */
function hitBase(s: SimState, u: Unit, def: UnitDef): number {
  let m = 1 + allyBonus(s, u);
  if (def.skill === 'lumeng') m *= 1 + Math.min(SK.lumeng.max, SK.lumeng.perRound * Math.max(0, s.round - (u.born ?? s.round)));
  if (def.skill === 'zhangliao' && s.roundTick < secs(SK.zhangliao.seconds)) m *= SK.zhangliao.mult;
  m *= OWN_MULT[def.skill ?? ''] ?? KIT.get(def.skill ?? '')?.base ?? 1; // (조선 / 일본: config/kits.ts)
  if (awakeOn(s, u, def)) m *= 1 + BALANCE.awaken.atk[TIERS[def.tier] as 'rare']; // 무기 각성
  if (u.myth && s.mode !== 'duel') m *= mythMult(u, def); // 신화: 관우's gates
  if (u.awkBuff) m *= 1 + u.awkBuff.atk; // an awakened ally's aura
  if (u.duelAtk) m *= 1 + u.duelAtk; // 일기토: a famous pair
  if (u.item) m *= 1 + itemVal(u, 'atk'); // 일기토 item
  m *= 1 + itemAura(s, u, 'auraAtk'); // 가죽 안장 on an ally next to him
  if (def.skill === 'pangde') m *= 1 + SK.pangde.base + SK.pangde.max * Math.max(0, 1 - castleHpOf(s, u.team) / BALANCE.castle.hp);
  if (def.skill === 'xiangyu') m *= 1 + SK.xiangyu.lowCastle * Math.min(1, Math.max(0, 1 - castleHpOf(s, u.team) / BALANCE.castle.hp)); // 파부침주
  if (def.skill === 'huaxiong' && u.stackTarget === -s.round) m *= 1 + Math.min(SK.huaxiong.max, SK.huaxiong.perKill * (u.stacks ?? 0));
  if (def.category === 'bow' && sunquanZone(s, u)) m *= 1 + SK.sunquan.bowBonus;
  m *= 1 + synergy(s, u.team).atk; // 촉
  if (oathOn(s, u)) m *= 1 + BALANCE.oath.atk; // 도원결의
  m *= 1 + fiveBuff(s, u, BALANCE.five.atk); // 오호대장군 (관우)
  if (realmOn(s, '촉', u.team)) m *= 1 + BALANCE.realm.atk; // 한실 부흥
  m *= BALANCE.generalDmg[def.skill ?? ''] ?? 1;
  if (def.skill) m *= Math.max(...catsOf(u, def).map((c) => BALANCE.generalCategoryDmg[c] ?? 1)); // (a horse: the better)
  return unitAttack(s, u, def) * m;
}

/** Target-specific factors of a general's passive. */
function versus(u: Unit, def: UnitDef, e: Enemy): number {
  switch (def.skill) {
    case 'machao':
      return ELITE_UP.includes(e.tier) ? SK.machao.mult : 1;
    case 'weiyan':
      return RARE_UP.includes(e.tier) ? SK.weiyan.mult : 1;
    case 'yanliang':
      if ((e.hitBy ?? []).includes(u.id)) return 1;
      (e.hitBy ??= []).push(u.id);
      return SK.yanliang.mult;
    case 'zhangxiu':
      return e.hp < e.maxHp * SK.zhangxiu.below ? SK.zhangxiu.mult : 1;
    case 'zhangren':
      return e.category === 'strategist' ? SK.zhangren.mult : 1;
    case 'huangzu':
      return e.category === 'cavalry' ? SK.huangzu.mult : 1;
    default:
      return 1;
  }
}

/** First ancient unit of a team (draw or merge): its round, for the records. */
function noteAncient(s: SimState, team: TeamId, def: string) {
  if (!s.stats.firstAncient[team] && getDef(def).tier === 5) s.stats.firstAncient[team] = Math.max(1, s.round);
}

/** 필드 시간: one tick for every general standing on the field (a merged / sold / stored copy stops counting). */
function fieldTime(s: SimState) {
  const f = (s.dmg.field ??= s.teams.map((): Record<string, number> => ({}))); // (a state from before 2026-11-02)
  for (const u of s.units) {
    if (u.cell < 0 || !u.def.startsWith('g:')) continue;
    const m: Record<string, number> = (f[u.team] ??= {});
    m[u.def] = (m[u.def] ?? 0) + 1;
  }
}

/** Team damage meter: `dealt` = HP actually removed (never more than the enemy had left). */
export function credit(s: SimState, team: TeamId, def: string, dealt: number) {
  if (dealt <= 0) return;
  s.dmg.total[team] += dealt;
  s.dmg.round[team] += dealt;
  s.dmg.byDef[team][def] = (s.dmg.byDef[team][def] ?? 0) + dealt;
  if (ASSIST.on) assistAdd(ASSIST.direct, def, dealt);
}

/**
 * 손견's coin for a kill, in hundredths: one coin per enemy of the wave plan (a clump of N shares it, 1/N each), at
 * most maxPerRound coins a round per team: a second 손견 on the field does not add to it (the cap is shared).
 */
function sunjianBonus(s: SimState, u: Unit, e: Enemy): number {
  const K = SK.sunjian;
  const T = s.teams[u.team];
  if (T.sunjianRound !== s.round) {
    T.sunjianRound = s.round;
    T.sunjianGot = 0;
  }
  const per = Math.round((K.coins * 100) / (e.tier === 'boss' ? 1 : waveDensity(planRound(s.round))));
  const give = Math.max(0, Math.min(per, K.maxPerRound * 100 - (T.sunjianGot ?? 0)));
  T.sunjianGot = (T.sunjianGot ?? 0) + give;
  return give;
}

/** 병마용 (rounds 71-80): a non-boss soldier's first death is not one - it crumbles and rises again (see moveEnemies).
 *  강시 (101-110) the same way. */
function crumbles(e: Enemy): boolean {
  return ((e.faction === BALANCE.terracotta.faction && e.tier !== 'boss') || e.kind === 'jiangshi') && !e.revived;
}

export function killed(s: SimState, team: TeamId, e: Enemy, bonus: number, ev: SimEvent[], by?: string) {
  if (crumbles(e)) {
    // no coins, no kill yet: it lies there (no target) and rises after reviveSeconds
    e.revived = true;
    e.reviveTicks = secs(e.kind === 'jiangshi' ? BALANCE.yokai.jiangshi.seconds : BALANCE.terracotta.reviveSeconds);
    ev.push({ e: 'crumble', enemy: e.id, x: e.x, y: e.y, rise: false });
    return;
  }
  // the killer: the tier coins (+ 손견's bonus, hundredths) and, for a normal enemy, its part of the round's income.
  // The one boss of a boss round pays BOTH teams the round's share and the boss coins (the 손견 bonus goes to the
  // killer). Leaks: nothing.
  const tierCoins = e.coins ?? BALANCE.enemies.killCoins[e.tier];
  const share = e.share ?? 0;
  if (s.mr) mythKilled(s, e, ev);
  let side: { team: TeamId; coins: number } | undefined;
  let coins: number;
  if (e.tier === 'boss' && s.mode === 4) {
    // 4-player map: a zone's boss pays its zone's player (that round's share + the boss coins) whoever killed it; a
    // helper from the shared road gets the boss coins too
    const owner = e.side;
    if (team === owner) coins = addGold(s, team, tierCoins * 100 + bonus + share);
    else {
      coins = addGold(s, team, tierCoins * 100 + bonus);
      const got = addGold(s, owner, (e.coins ?? BALANCE.enemies.killCoins.boss) * 100 + share);
      if (got) side = { team: owner, coins: got };
    }
  } else if (e.tier === 'boss' && (s.mode === 'vs' || oneRoad(s.mode))) {
    coins = addGold(s, team, tierCoins * 100 + bonus + share); // 2인 경쟁 / 1인: your own boss, all of it yours
  } else if (e.tier === 'boss') {
    coins = addGold(s, team, tierCoins * 100 + bonus + share);
    const other = (1 - team) as TeamId;
    const got = addGold(s, other, (e.coins ?? BALANCE.enemies.killCoins.boss) * 100 + share);
    if (got) side = { team: other, coins: got };
  } else coins = addGold(s, team, tierCoins * 100 + bonus + share);
  s.kills[team]++;
  ev.push({ e: 'kill', x: e.x, y: e.y, coins, team, tier: e.tier, ...(side ? { side } : {}), ...(by ? { by } : {}) });
  if (e.kind !== 'imp' && tierCoins + share > 0 && !s.ag) awakenRolls(s, team, e, by, ev); // (split children, 0-gold enemies: no roll)
  // 징기스칸 killed: 몽고 격퇴 (the game goes on into the 병마용 rounds)
  if (e.tier === 'boss' && s.round === BALANCE.terracotta.from - 1 && !s.mongolBeaten) {
    s.mongolBeaten = true;
    ev.push({ e: 'mongolBeaten' });
  }
  // 진시황 killed: 진시황 격파 (the game goes on into the 제천대성 rounds)
  if (e.tier === 'boss' && s.round === BALANCE.wukong.from - 1 && !s.qinBeaten) {
    s.qinBeaten = true;
    ev.push({ e: 'qinBeaten' });
  }
  // 손오공 killed: the game goes on into the 산해경 rounds
  if (e.tier === 'boss' && s.round === BALANCE.shanhai.from - 1 && !s.wukongBeaten) {
    s.wukongBeaten = true;
    ev.push({ e: 'wukongBeaten' });
  }
  // 치우천왕 killed: the game goes on into the 백귀야행 rounds
  if (e.tier === 'boss' && s.round === BALANCE.yokai.from - 1 && !s.chiyouBeaten) {
    s.chiyouBeaten = true;
    ev.push({ e: 'chiyouBeaten' });
  }
  if (e.kind === 'trick') split(s, e, ev);
  if (e.kind === 'bifang') split(s, e, ev, 'ember');
  if (s.ag && e.tier === 'boss') augKilledBoss(s); // 증강 개인: no reward; the next offer has a gold-or-better card
  // boss of a boss round: each team rolls one free unit (sim RNG: the same on every client)
  if (e.tier === 'boss' && !s.ag) {
    // 4-player map: the zone's player gets the reward of their zone's boss; a helper who killed it (on the shared
    // road) rolls one too
    for (const t of s.mode === 4 ? (team === e.side ? [e.side] : [e.side, team]) : s.mode === 'vs' ? [team] : teamIds(s)) {
      const rr = s.daily !== undefined ? keyed(s.daily, 'boss', s.round, t) : s;
      const r = bossReward(s, rr, s.round);
      if (!r) break;
      const { def, sejong } = r;
      const placed = giveUnit(s, t, def, s.daily !== undefined ? keyedId('b', s.round, t) : undefined);
      ev.push({ e: 'reward', team: t, def, round: s.round, waiting: !placed });
      if (sejong && placed) ev.push({ e: 'mythic', team: t, unit: s.units[s.units.length - 1].id, def, used: [] });
    }
  }
}

/**
 * A 둔갑 요괴 killed: imp.count 작은 요괴 where it fell (same road, area, speed; the round it came in), each imp.hpShare
 * of its max HP, no coins or round share, castle damage imp.leak. They are on s.enemies at once, so a wave is not
 * cleared (and 경쟁's race not won) until they are gone too.
 */
function split(s: SimState, e: Enemy, ev: SimEvent[], kind: 'imp' | 'ember' = 'imp') {
  const I = kind === 'ember' ? BALANCE.shanhai.ember : BALANCE.wukong.imp; // 필방: 불씨, the same way
  const hp = Math.max(1, Math.round(e.maxHp * I.hpShare));
  for (let k = 0; k < I.count; k++) {
    s.enemies.push({
      id: s.nextId++,
      side: e.side,
      tier: 'normal',
      category: e.category,
      faction: e.faction,
      ...(e.pace !== undefined ? { pace: e.pace } : {}),
      hp,
      maxHp: hp,
      dist: Math.max(0, e.dist - k * 0.15), // one at the spot, one a step behind
      x: e.x,
      y: e.y,
      area: e.area,
      ...(e.r !== undefined ? { r: e.r } : {}),
      kind,
      slowTicks: 0,
      slow: 0,
      coins: 0,
      leak: I.leak,
      share: 0,
    });
  }
  ev.push({ e: 'split', enemy: e.id, x: e.x, y: e.y });
}

/**
 * 손오공 (boss 90), every tick: 반도 복숭아 (the first time his HP is below peach.below: heal peach.heal of his max HP,
 * once) and 여의봉 (every staff.every s after he spawned: a warning on a circle over the generals (staffAim), staff.warn s
 * later the strike: every general on the field whose tile centre is inside cannot attack for staff.seal s; in 2인 경쟁
 * only his player's own generals).
 */
function wukongActs(s: SimState, ev: SimEvent[]) {
  const W = BALANCE.wukong;
  for (const e of s.enemies) {
    if (e.kind !== 'wukong' || e.hp <= 0) continue;
    if (!e.peached && e.hp < e.maxHp * W.peach.below) {
      e.peached = true;
      const amount = Math.round(e.maxHp * W.peach.heal);
      e.hp = Math.min(e.maxHp, e.hp + amount);
      ev.push({ e: 'peach', enemy: e.id, x: e.x, y: e.y, amount });
    }
    if (e.staffAt !== undefined && s.tick >= e.staffAt && !e.staff) {
      const at = staffAim(s, e);
      e.staff = { x: at.x, y: at.y, strike: s.tick + secs(W.staff.warn) };
      e.staffAt += secs(W.staff.every);
      ev.push({ e: 'staffWarn', enemy: e.id, x: at.x, y: at.y, r: W.staff.radius });
    }
    if (e.staff && s.tick >= e.staff.strike) {
      const { x, y } = e.staff;
      e.staff = undefined;
      const r2 = W.staff.radius * W.staff.radius;
      const inside: { u: Unit; d2: number }[] = [];
      for (const g of staffTargets(s, e)) {
        const d2 = (g.x - x) * (g.x - x) + (g.y - y) * (g.y - y);
        if (d2 <= r2) inside.push({ u: g.u, d2 });
      }
      // at most staff.max generals: the nearest to the centre (ties: the older unit)
      inside.sort((a, b) => a.d2 - b.d2 || a.u.id - b.u.id);
      const hit: number[] = [];
      for (const { u } of inside.slice(0, W.staff.max)) {
        u.sealTicks = Math.max(1, secs(W.staff.seal));
        hit.push(u.id);
      }
      ev.push({ e: 'staffStrike', enemy: e.id, x, y, r: W.staff.radius, units: hit });
    }
  }
}

/**
 * 백귀야행 (101-109), every tick: the mini-bosses' skills (BALANCE.yokai.skills), 손오공's way: a wind-up (`yokaiWarn`,
 * a circle over the generals for 갓파 / 기), `warn` s later the act (`yokaiSkill`). Timed ones first after `every` s,
 * then every `every` s; 장산범 / 슈텐도지 once, the first time their HP falls below `below`.
 */
function yokaiActs(s: SimState, ev: SimEvent[]) {
  if (s.round < BALANCE.yokai.from) return;
  const SKL = BALANCE.yokai.skills;
  for (const e of [...s.enemies]) {
    if (e.hp <= 0 || e.reviveTicks || !e.kind || !(e.kind in SKL)) continue;
    if (e.rush && s.tick >= e.rush.until) e.rush = undefined;
    const k = e.kind as keyof typeof SKL;
    const S = SKL[k] as { every?: number; warn: number; radius?: number; below?: number };
    if (!e.cast) {
      const due = S.below !== undefined ? !e.skillUsed && e.hp < e.maxHp * S.below : s.tick >= (e.skillAt ??= s.tick + secs(S.every!));
      if (!due) continue;
      if (S.below !== undefined) e.skillUsed = true;
      else e.skillAt! += secs(S.every!);
      const at = S.radius ? staffAim(s, e, S.radius) : { x: e.x, y: e.y };
      e.cast = { at: s.tick + secs(S.warn), x: at.x, y: at.y };
      ev.push({ e: 'yokaiWarn', enemy: e.id, kind: e.kind, x: at.x, y: at.y, r: S.radius ?? 0 });
      continue;
    }
    if (s.tick < e.cast.at) continue;
    const { x, y } = e.cast;
    e.cast = undefined;
    const units: number[] = [];
    // the generals in the circle, the nearest first (ties: the older unit)
    const inCircle = (r: number, max: number) =>
      staffTargets(s, e)
        .map((g) => ({ u: g.u, d2: (g.x - x) ** 2 + (g.y - y) ** 2 }))
        .filter((g) => g.d2 <= r * r)
        .sort((a, b) => a.d2 - b.d2 || a.u.id - b.u.id)
        .slice(0, max)
        .map((g) => g.u);
    if (k === 'kappa') for (const u of inCircle(SKL.kappa.radius, SKL.kappa.max)) ((u.soakTicks = secs(SKL.kappa.seconds)), units.push(u.id));
    else if (k === 'kui') for (const u of inCircle(SKL.kui.radius, SKL.kui.max)) ((u.sealTicks = Math.max(u.sealTicks ?? 0, secs(SKL.kui.seconds))), units.push(u.id));
    else if (k === 'baize') e.ward = s.tick + secs(SKL.baize.seconds);
    else if (k === 'nue') e.hidden = s.tick + secs(SKL.nue.seconds);
    else if (k === 'bulgasari') e.iron = s.tick + secs(SKL.bulgasari.seconds);
    else if (k === 'tengu' || k === 'imugi') e.rush = { k: SKL[k].speed, until: s.tick + secs(SKL[k].seconds) };
    else if (k === 'shuten') {
      e.hp = Math.min(e.maxHp, e.hp + Math.round(e.maxHp * SKL.shuten.heal));
      e.pace = (e.pace ?? 1) * SKL.shuten.speed;
    } else if (k === 'jangsan') {
      const J = SKL.jangsan;
      const hp = Math.max(1, Math.round(e.maxHp * J.hpShare));
      for (let c = 0; c < J.count; c++)
        s.enemies.push({
          id: s.nextId++,
          side: e.side,
          tier: 'elite',
          category: e.category,
          faction: e.faction,
          ...(e.pace !== undefined ? { pace: e.pace } : {}),
          hp,
          maxHp: hp,
          dist: Math.max(0, e.dist - (c + 1) * 0.3), // just behind it
          x: e.x,
          y: e.y,
          area: e.area,
          ...(e.hc !== undefined ? { hc: e.hc } : {}),
          ...(e.r !== undefined ? { r: e.r } : {}),
          kind: 'shade',
          slowTicks: 0,
          slow: 0,
          coins: 0,
          leak: J.leak,
          share: 0,
        });
    }
    ev.push({ e: 'yokaiSkill', enemy: e.id, kind: e.kind, x, y, r: S.radius ?? 0, units });
  }
}

/** 1인: a far-end twin's skill state as its 2-player self has it on arrival (yokaiClock, up to the tick before). */
function yokaiTwin(s: SimState, kind: EnemyKind, born: number): Partial<Enemy> {
  const S = BALANCE.yokai.skills[kind as keyof typeof BALANCE.yokai.skills] as { every?: number } | undefined;
  if (S?.every === undefined) return {};
  const c = yokaiClock(kind, born, s.tick - 1);
  const live = c.until !== undefined && c.until > s.tick - 1 ? c.until : undefined;
  const p = geoOf(s).paths[0].points[0];
  return {
    skillAt: c.skillAt,
    ...(c.cast !== undefined ? { cast: { at: c.cast, x: p.x, y: p.y } } : {}),
    ...(live === undefined ? {} : kind === 'tengu' || kind === 'imugi' ? { rush: { k: BALANCE.yokai.skills[kind].speed, until: live } } : kind === 'baize' ? { ward: live } : kind === 'nue' ? { hidden: live } : kind === 'bulgasari' ? { iron: live } : {}),
  };
}

/** The generals 손오공's 여의봉 may hit (on the board; in 2인 경쟁 his player's only), with their tile centres. */
function staffTargets(s: SimState, e: Enemy): { u: Unit; x: number; y: number }[] {
  const geo = geoOf(s);
  const out: { u: Unit; x: number; y: number }[] = [];
  for (const u of s.units) {
    if (u.cell < 0 || !u.def.startsWith('g:')) continue;
    if (s.mode === 'vs' && u.team !== e.side) continue;
    const p = cellPos(geo, u.team, u.cell);
    out.push({ u, x: p.x, y: p.y });
  }
  return out;
}

/**
 * Where 여의봉 comes down: over a general's head, the one whose circle catches the most generals (ties: the nearest
 * to him, then the older unit); no general on the field: where he stands.
 */
function staffAim(s: SimState, e: Enemy, radius: number = BALANCE.wukong.staff.radius): { x: number; y: number } {
  const gs = staffTargets(s, e);
  const r2 = radius ** 2;
  let best: { x: number; y: number; n: number; d: number; id: number } | null = null;
  for (const c of gs) {
    let n = 0;
    for (const o of gs) if ((o.x - c.x) ** 2 + (o.y - c.y) ** 2 <= r2) n++;
    const d = (c.x - e.x) ** 2 + (c.y - e.y) ** 2;
    if (!best || n > best.n || (n === best.n && (d < best.d || (d === best.d && c.u.id < best.id)))) best = { x: c.x, y: c.y, n, d, id: c.u.id };
  }
  return best ?? { x: e.x, y: e.y };
}

/**
 * 산해경 (91-100), every tick: 상류 regrows (regen of its max HP, once a second); 치우천왕 (boss 100): 병장기 안개
 * (every fog.every s after he spawned: a warning on a circle over the generals (staffAim), fog.warn s later the fog
 * lies there fog.seconds: no general whose tile centre is inside can attack, at most fog.max, the nearest to the
 * centre; 2인 경쟁: his player's own), 청동 형제 (the first time his HP falls below each brothers.at: brothers.count
 * 청동 형제 where he stands, each brothers.hpShare of his max HP, no coins), 격노 (below enrage.below, once: speed x
 * enrage.speed and the fog every enrage.fogEvery s).
 */
function shanhaiActs(s: SimState, ev: SimEvent[]) {
  const SH = BALANCE.shanhai;
  const YK = BALANCE.yokai;
  if (s.round < SH.from) return;
  const second = s.roundTick % TPS === 0;
  for (const e of [...s.enemies]) {
    if (e.hp <= 0 || e.reviveTicks) continue;
    if (e.kind === 'xiangliu' && second) e.hp = Math.min(e.maxHp, e.hp + Math.max(1, Math.round(e.maxHp * SH.regen)));
    if (second && traitOf(e) === 'regen') e.hp = Math.min(e.maxHp, e.hp + Math.max(1, Math.round(e.maxHp * YK.trait.regen))); // 갓파 / 이무기
    if (e.kind !== 'chiyou' && e.kind !== 'yeomra') continue;
    // 염라대왕 (110): 치우천왕's acts with his own numbers: 생사부 심판 (the fog), 옥졸 (the brothers, as oni), 업화 (격노)
    const yama = e.kind === 'yeomra';
    const H = yama ? { enrage: { ...YK.enrage, fogEvery: YK.enrage.judgeEvery }, brothers: YK.wardens, fog: YK.judge } : SH;
    if (!e.enraged && e.hp < e.maxHp * H.enrage.below) {
      e.enraged = true;
      e.pace = (e.pace ?? 1) * H.enrage.speed;
      if (e.fogAt !== undefined) e.fogAt = Math.min(e.fogAt, s.tick + secs(H.enrage.fogEvery));
      ev.push({ e: 'enrage', enemy: e.id, x: e.x, y: e.y });
    }
    const B = H.brothers;
    while ((e.bros ?? 0) < B.at.length && e.hp < e.maxHp * B.at[e.bros ?? 0]) {
      e.bros = (e.bros ?? 0) + 1;
      const hp = Math.max(1, Math.round(e.maxHp * B.hpShare));
      for (let k = 0; k < B.count; k++)
        s.enemies.push({
          id: s.nextId++,
          side: e.side,
          tier: 'elite',
          category: e.category,
          faction: e.faction,
          ...(e.pace !== undefined ? { pace: e.pace } : {}),
          hp,
          maxHp: hp,
          dist: Math.max(0, e.dist - (k + 1) * 0.2), // just behind him, in a file
          x: e.x,
          y: e.y,
          area: e.area,
          ...(e.r !== undefined ? { r: e.r } : {}),
          kind: yama ? 'oni' : 'brother',
          slowTicks: 0,
          slow: 0,
          coins: 0,
          leak: B.leak,
          share: 0,
        });
      ev.push({ e: 'brothers', enemy: e.id, x: e.x, y: e.y, n: B.count });
    }
    const F = H.fog;
    if (e.fogAt !== undefined && s.tick >= e.fogAt && !e.fog) {
      const at = staffAim(s, e, F.radius);
      const on = s.tick + secs(F.warn);
      e.fog = { x: at.x, y: at.y, on, off: on + secs(F.seconds) };
      e.fogAt += secs(e.enraged ? H.enrage.fogEvery : F.every);
      ev.push({ e: 'fogWarn', enemy: e.id, x: at.x, y: at.y, r: F.radius });
    }
    if (e.fog && s.tick >= e.fog.off) e.fog = undefined;
    else if (e.fog && s.tick >= e.fog.on) {
      const { x, y } = e.fog;
      const inside: { u: Unit; d2: number }[] = [];
      for (const g of staffTargets(s, e)) {
        const d2 = (g.x - x) * (g.x - x) + (g.y - y) * (g.y - y);
        if (d2 <= F.radius * F.radius) inside.push({ u: g.u, d2 });
      }
      inside.sort((a, b) => a.d2 - b.d2 || a.u.id - b.u.id);
      const hit = inside.slice(0, F.max).map(({ u }) => u);
      for (const u of hit) u.sealTicks = Math.max(u.sealTicks ?? 0, 2); // blind while it lies there
      if (s.tick === e.fog.on) ev.push({ e: 'fog', enemy: e.id, units: hit.map((u) => u.id) });
    }
  }
}

/**
 * 받는 피해 증가 from one source (a general's def key; 책략병 all one): that source keeps only its strongest (the same
 * size: the longer time).
 */
export function addAmp(e: Enemy, src: string, v: number, ticks: number) {
  if (!(v > 0) || ticks <= 0) return;
  const a = (e.amp ??= {});
  const o = a[src];
  if (!o || v > o[0] || (v === o[0] && ticks > o[1])) a[src] = [v, ticks];
}

/** The 받는 피해 증가 on an enemy: its sources strongest first, x1, x0.5, x0.25, ... (BALANCE.amp.falloff), added. */
const AMP_VS: number[] = []; // (ampOf's scratch list: no new arrays per hit)
export function ampOf(e: Enemy): number {
  const a = e.amp;
  if (!a) return 0;
  // one or two sources (the usual case): the same sum without a list (0 + strongest x1 + the other x falloff)
  let n = 0;
  let v0 = 0;
  let v1 = 0;
  for (const k in a) {
    if (n === 0) v0 = a[k][0];
    else if (n === 1) v1 = a[k][0];
    n++;
  }
  if (n === 0) return 0;
  if (n === 1) return 0 + v0;
  if (n === 2) return v0 >= v1 ? 0 + v0 + v1 * BALANCE.amp.falloff : 0 + v1 + v0 * BALANCE.amp.falloff;
  const vs = AMP_VS;
  vs.length = 0;
  for (const k in a) vs.push(a[k][0]);
  vs.sort((x, y) => y - x);
  let total = 0;
  let w = 1;
  for (const v of vs) {
    total += v * w;
    w *= BALANCE.amp.falloff;
  }
  return total;
}

/** One tick of every 받는 피해 증가 on an enemy (gone when its time is up). */
function ampTick(e: Enemy) {
  const a = e.amp!;
  for (const k of Object.keys(a)) if (--a[k][1] <= 0) delete a[k];
  if (!Object.keys(a).length) delete e.amp;
}

/** One hit: counters, 받는 피해 증가 (ampOf), category side effects. */
// ---------------------------------------------------------------- 무기 각성 (config/weapons.ts, BALANCE.awaken)

const AWK = new Map<string, Awaken>(AWAKEN.map((a) => [a.id, a]));

/** This player's general (by name) is awakened. */
export function awakenedOn(s: SimState, team: TeamId, def: UnitDef): boolean {
  return def.tier >= FIRST_GENERAL_TIER && !!s.teams[team]?.awakened?.includes(def.name);
}

/** This unit is awakened: its name's awakening, or a mythic's own (the 4 merged; 관우's gates). */
export function awakeOn(s: SimState, u: Unit, def: UnitDef = unitDef(u)): boolean {
  return !!u.mAwk || !!u.mLvl || awakenedOn(s, u.team, def);
}

/** A support general's hit leaves its mark: an enemy dying while it lasts gives that general a roll too. */
function markSupport(s: SimState, u: Unit, def: UnitDef, e: Enemy) {
  const A = BALANCE.awaken;
  const sec = def.category === 'strategist' ? A.supportStrategist : (A.support as Record<string, number>)[def.skill ?? ''];
  if (!sec || e.hp <= 0) return;
  (e.supBy ??= {})[`${u.team}:${def.name}`] = s.tick + secs(sec);
}

/**
 * A kill: the killer (a rare / legend / ancient general) and every support general whose mark is on the enemy roll
 * once each for their awakening (BALANCE.awaken.chance, per general; their own RNG stream); once per game per name
 * per player.
 */
function awakenRolls(s: SimState, team: TeamId, e: Enemy, by: string | undefined, ev: SimEvent[]) {
  const who: string[] = [];
  const d = by?.startsWith('g:') ? getDef(by) : undefined;
  if (d && d.tier >= FIRST_GENERAL_TIER) who.push(`${team}:${d.name}`);
  if (e.supBy) for (const [k, until] of Object.entries(e.supBy)) if (until >= s.tick && !who.includes(k)) who.push(k);
  for (const k of who) {
    const t = Number(k.slice(0, k.indexOf(':'))) as TeamId;
    const name = k.slice(k.indexOf(':') + 1);
    const T = s.teams[t];
    if (!T || T.awakened?.includes(name)) continue;
    const p = (BALANCE.awaken.chance as Record<string, number>)[name] ?? 0;
    if (!p) continue;
    let roll: number;
    if (s.daily !== undefined) {
      const n = (s.dailyAw ??= {});
      roll = rand(keyed(s.daily, 'awaken', k, (n[k] = (n[k] ?? 0) + 1)));
    } else {
      const r = { rng: s.awRng ?? (s.awRng = (s.rng ^ 0x7f4a7c15) >>> 0) };
      roll = rand(r);
      s.awRng = r.rng;
    }
    if (roll >= p) continue;
    (T.awakened ??= []).push(name);
    ev.push({ e: 'awaken', team: t, name });
  }
}

/** A timed awakened skill: when ready, on the densest group in his range (it waits while nothing is in range). */
function awakenTimer(s: SimState, u: Unit, def: UnitDef, aw: Awaken, ev: SimEvent[]) {
  if (u.awkAt === undefined) u.awkAt = s.tick + secs(aw.trig.t!);
  if (s.tick < u.awkAt) return;
  const pos = unitPos(s, u);
  const area = unitArea(u);
  const t = densest(s, area, enemiesNear(s, area, pos.x, pos.y, unitRangeOf(s, u, def)), 1.2);
  if (!t) return;
  u.awkAt = s.tick + secs(aw.trig.t!);
  awakenFire(s, u, def, aw, t, ev);
}

/** An awakened skill on target t: 받는 피해 증가 (brk) and slow first, then the damage, burning, the execute, the knockback. */
function awakenFire(s: SimState, u: Unit, def: UnitDef, aw: Pick<Awaken, 'id' | 'fx'>, t: Enemy, ev: SimEvent[], asSkill = false) {
  const fx = aw.fx;
  const pos = unitPos(s, u);
  const area = unitArea(u);
  const base = hitBase(s, u, def);
  const hitSet: Enemy[] = [];
  const dmg: [Enemy, number][] = [];
  const add = (e: Enemy, m: number) => {
    if (!hitSet.includes(e)) hitSet.push(e);
    dmg.push([e, m]);
  };
  if (fx.area) for (const e of enemiesNear(s, area, t.x, t.y, fx.area.r)) add(e, fx.area.mult);
  if (fx.line) {
    const d = Math.sqrt(d2(t, pos.x, pos.y));
    for (const e of lineHits(s, area, pos.x, pos.y, t, d + fx.line.len, fx.line.w)) add(e, fx.line.mult);
  }
  if (fx.chain) {
    let at = t;
    const got: Enemy[] = [t];
    add(t, fx.chain.mult);
    for (let i = 1; i <= fx.chain.n; i++) {
      const next = byDistance(enemiesNear(s, area, at.x, at.y, fx.chain.jump), at.x, at.y).find((e) => !got.includes(e));
      if (!next) break;
      got.push(next);
      add(next, fx.chain.mult * fx.chain.decay ** i);
      at = next;
    }
  }
  if (fx.multi) for (let i = 0; i < fx.multi.hits; i++) add(t, fx.multi.mult);
  if (!hitSet.length && t.hp > 0) hitSet.push(t);
  const zone = (r?: number) => (r ? enemiesNear(s, area, t.x, t.y, r) : hitSet);
  if (fx.brk)
    for (const e of zone(fx.brk.r)) if (e.hp > 0) addAmp(e, u.def, fx.brk.pct, secs(fx.brk.sec));
  if (fx.slow) for (const e of zone(fx.slow.r)) if (e.hp > 0) applyControl(e, fx.slow.pct, secs(fx.slow.sec), ev);
  for (const [e, m] of dmg) hit(s, u, def, base, e, m, false, ev);
  if (fx.burn)
    for (const e of hitSet) {
      if (e.hp <= 0 || ((e.burnTicks ?? 0) > 0 && (e.burnDps ?? 0) > base * fx.burn.dps)) continue;
      e.burnTicks = secs(fx.burn.sec);
      e.burnDps = base * fx.burn.dps;
      e.burnTeam = u.team;
      e.burnDef = u.def;
    }
  if (fx.exec)
    for (const e of hitSet) {
      if (e.hp <= 0 || !canExecute(e) || e.hp >= e.maxHp * fx.exec.below) continue;
      ev.push({ e: 'dmg', enemy: e.id, x: e.x, y: e.y, amount: e.hp, dealt: e.hp, counter: 0, crit: true, category: def.category, team: u.team, by: u.def });
      credit(s, u.team, u.def, e.hp);
      e.hp = 0;
      killed(s, u.team, e, 0, ev, u.def);
    }
  if (fx.knock) for (const e of hitSet) if (e.hp > 0) knockback(s, e, fx.knock.tiles, ev);
  if (fx.aura) {
    const center = isCenterCell(u.cell);
    for (const o of s.units)
      if (o !== u && o.team === u.team && o.cell >= 0 && isCenterCell(o.cell) === center && unitDef(o).tier >= FIRST_GENERAL_TIER)
        o.awkBuff = { atk: fx.aura.atk ?? 0, haste: fx.aura.haste ?? 0, ticks: secs(fx.aura.sec), ...(ASSIST.on ? { by: u.def } : {}) }; // (by: the analysis' 기여 only)
  }
  if (asSkill) ev.push({ e: 'skill', unit: u.id, id: aw.id, x: t.x, y: t.y, pts: hitSet.flatMap((e) => [e.x, e.y]), r: fx.line?.len ?? fx.area?.r ?? fx.slow?.r ?? fx.brk?.r ?? 1 });
  else ev.push({ e: 'awkSkill', unit: u.id, id: aw.id, x0: pos.x, y0: pos.y, x: t.x, y: t.y, pts: hitSet.flatMap((e) => [e.x, e.y]) });
}

function hit(s: SimState, u: Unit, def: UnitDef, base: number, e: Enemy, scale: number, crit: boolean, ev: SimEvent[]) {
  if (e.hp <= 0 || shielded(s, e)) return;
  const ci = counterIndex(def.category, e.category);
  let cm = counterMultiplier(def.category, e.category, e.tier === 'boss');
  if (horseOn(u) && def.category !== 'cavalry') cm = Math.max(cm, 1 + (counterMultiplier('cavalry', e.category, e.tier === 'boss') - 1) * DUEL_ITEM.dualW); // 일기토 horse: the better
  if (def.skill === 'lingtong') cm = Math.max(1, cm); // 능통: never at a disadvantage
  if (s.duelCounter !== undefined) cm = 1 + (cm - 1) * s.duelCounter; // 일기토: this duel's counter strength
  let dmg = base * cm * scale;
  if (u.item) dmg *= itemHit(s, u, e); // 일기토 item
  if (u.myth && s.mr && s.mode !== 'duel') dmg *= mythHit(s, u, def, e, base * scale); // 신화 겐신 / 주유 / 육항
  const amp = ampOf(e);
  dmg *= 1 + amp; // 받는 피해 증가
  if (e.tier !== 'normal') dmg *= 1 + huntOf(s, u.team); // 일본
  dmg *= armorOf(e, s.tick); // 도올 / 불가사리 / 슈텐도지 / 오니: hard to hurt
  dmg = Math.max(1, Math.round(dmg));
  const dealt = Math.min(dmg, Math.max(0, e.hp));
  e.hp -= dmg;
  credit(s, u.team, u.def, dealt);
  if (ASSIST.on) assistHit(s, u, e, dealt, amp);
  if (s.combo?.zhongchen && comboOnUnit(s, u, 'zhongchen') && comboEffect('zhongchen.act')) e.loyal = true; // 강동의 충신
  ev.push({ e: 'dmg', enemy: e.id, x: e.x, y: e.y, amount: dmg, dealt, counter: ci, crit, category: def.category, team: u.team, by: u.def });
  const armor = def.category === 'strategist' ? BALANCE.units.armorDownByTier[def.tier] : 0;
  if (armor > 0) addAmp(e, def.tier < FIRST_GENERAL_TIER ? 's:strategist' : u.def, armor, BALANCE.units.armorDownTicks); // (every 책략병: one source)
  const slow = BALANCE.units.byCategory[def.category].slow ?? 0;
  if (slow > 0 && e.hp > 0) applyControl(e, slow, BALANCE.units.strategistSlowTicks, ev);
  const below = s.combo?.zongqin && comboOnUnit(s, u, 'zongqin') && comboEffect('zongqin.xiahoudun') ? CB.zongqin.xiahoudun.below : SK.xiahoudun.below; // 종친
  if (e.hp > 0 && def.skill === 'xiahoudun' && e.hp < e.maxHp * below && canExecute(e)) {
    ev.push({ e: 'dmg', enemy: e.id, x: e.x, y: e.y, amount: e.hp, dealt: e.hp, counter: ci, crit: true, category: def.category, team: u.team, by: u.def });
    ev.push({ e: 'skill', unit: u.id, id: 'xiahoudun', x: e.x, y: e.y });
    credit(s, u.team, u.def, e.hp);
    e.hp = 0;
  }
  if (def.tier >= FIRST_GENERAL_TIER) markSupport(s, u, def, e);
  if (u.item) {
    const amp = BASIC_HIT ? itemVal(u, 'amp') : 0;
    if (amp && e.hp > 0) addAmp(e, `item:${u.id}`, amp, secs(DUEL_ITEM.ampSec));
    if (e.hp <= 0 && itemVal(u, 'killHaste')) u.itemHaste = secs(ITEM_BY_ID[u.item]?.sec ?? 2);
    itemAfterHit(s, u, e, base * scale, ev);
  }
  if (e.hp <= 0) {
    KILLER = u;
    killed(s, u.team, e, def.skill === 'sunjian' ? sunjianBonus(s, u, e) : 0, ev, u.def);
    KILLER = undefined;
  }
}

/** The road distance (path `side`) of the spot nearest a unit's cell (cached per map, team, cell; -1: none). */
const ROAD_D = new Map<string, number>();
function roadDistOf(s: SimState, u: Unit, side: number): number {
  if (u.cell < 0) return -1;
  const geo = geoOf(s);
  const key = `${geo.cellCount}:${geo.width}:${u.team}:${u.cell}:${side}`;
  let d = ROAD_D.get(key);
  if (d === undefined) {
    const path = geo.paths[side];
    d = -1;
    if (path) {
      const p = cellPos(geo, u.team, u.cell);
      let bd = Infinity;
      for (let x = 0; x <= path.length; x += 0.25) {
        const q = pointAt(path, x);
        const dd = (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y);
        if (dd < bd) ((bd = dd), (d = x));
      }
    }
    ROAD_D.set(key, d);
  }
  return d;
}

/** After an item holder's hit: 용린 마갑's mark, 백설마's fire, 한혈마's kill count, 몽골말's burst. */
function itemAfterHit(s: SimState, u: Unit, e: Enemy, hitDmg: number, ev: SimEvent[]) {
  const o = itemOf(u)!;
  const v = o.it.v * o.k;
  switch (o.it.stat) {
    case 'leakGuard':
      e.ig = Math.max(e.ig ?? 0, Math.min(0.9, v));
      return;
    case 'burnHit':
      if (BASIC_HIT && e.hp > 0) {
        const dps = hitDmg * v;
        if (dps >= (e.burnDps ?? 0)) ((e.burnDps = dps), (e.burnDef = u.def), (e.burnTeam = u.team));
        e.burnTicks = Math.max(e.burnTicks ?? 0, secs(3));
      }
      return;
    case 'killStack':
      if (e.hp <= 0) {
        if (u.itemKR !== s.round) ((u.itemKR = s.round), (u.itemK = 0));
        u.itemK = (u.itemK ?? 0) + 1;
      }
      return;
    case 'killBurst':
      if (e.hp <= 0) for (const x of enemiesNear(s, e.area, e.x, e.y, 1).filter((x) => x !== e)) burn(s, x, hitDmg * v, u.team, u.def, ev);
      return;
  }
}

/** 일기토 item: its damage factor on this hit (skill / elite / far / near / first hit / slowed). */
function itemHit(s: SimState, u: Unit, e: Enemy): number {
  const o = itemOf(u);
  if (!o) return 1;
  const v = o.it.v * o.k;
  switch (o.it.stat) {
    case 'skillDmg':
      return BASIC_HIT ? 1 : 1 + v;
    case 'eliteDmg':
      return ELITE_UP.includes(e.tier) ? 1 + v : 1;
    case 'bossDmg':
      return e.tier === 'boss' ? 1 + v : 1;
    case 'slowDmg':
      return e.slowTicks > 0 ? 1 + v : 1;
    case 'firstHit': {
      const seen = (e.itemHit ??= []);
      if (seen.includes(u.id)) return 1;
      seen.push(u.id);
      return 1 + v;
    }
    case 'killStack':
      return u.itemKR === s.round ? 1 + v * Math.min(15, u.itemK ?? 0) : 1;
    case 'leader': {
      // the enemy furthest along of its road's (the one nearest the castle)
      const lead = s.enemies.reduce<Enemy | undefined>((a, o) => (o.hp > 0 && o.side === e.side && (!a || o.dist > a.dist) ? o : a), undefined);
      return lead === e ? 1 + v : 1;
    }
    case 'highHp':
      return e.hp > e.maxHp * 0.7 ? 1 + v : 1;
    case 'rearGuard': {
      // past him: further along its road than the road's spot nearest his cell
      const d = roadDistOf(s, u, e.side);
      return d >= 0 && e.dist > d ? 1 + v : 1;
    }
    case 'stack': {
      // the more times it has hit this enemy, the harder (at most 4 steps)
      const st = (e.stk ??= {});
      st[u.id] = Math.min(5, (st[u.id] ?? 0) + 1);
      return 1 + v * (st[u.id] - 1);
    }
    case 'vsCat':
      return e.category === o.it.cat ? 1 + v : 1;
    case 'crowd':
      return 1 + v * Math.min(5, enemiesNear(s, e.area, e.x, e.y, 1.5).length - 1);
    case 'alone':
      return enemiesNear(s, e.area, e.x, e.y, 1.5).length <= 1 ? 1 + v : 1;
    case 'burnDmg':
      return (e.burnTicks ?? 0) > 0 ? 1 + v : 1;
    case 'stunDmg':
      return (e.stunTicks ?? 0) > 0 ? 1 + v : 1;
    case 'ampDmg':
      return e.amp && Object.keys(e.amp).length ? 1 + v : 1;
    case 'veteran':
      return 1 + v * Math.floor(s.round / 10);
    case 'lonely':
    case 'neighbors':
    case 'kingdom': {
      if (u.cell < 0 || isCenterCell(u.cell)) return 1;
      const p = cellPos(geoOf(s), u.team, u.cell);
      if (o.it.stat === 'kingdom') {
        const f = unitDef(u).faction;
        return f ? 1 + v * Math.min(6, s.units.filter((x) => x !== u && x.team === u.team && x.cell >= 0 && unitDef(x).faction === f).length) : 1;
      }
      // the 8 cells around him: allies there (갈색 군마) or empty ones (오룡구)
      let allies = 0;
      for (const x of s.units) {
        if (x === u || x.team !== u.team || x.cell < 0 || isCenterCell(x.cell)) continue;
        const q = cellPos(geoOf(s), x.team, x.cell);
        if (Math.abs(q.x - p.x) <= 1.01 && Math.abs(q.y - p.y) <= 1.01) allies++;
      }
      return o.it.stat === 'neighbors' ? 1 + v * Math.min(4, allies) : 1 + v * Math.max(0, 8 - allies);
    }
    case 'farDmg':
    case 'nearDmg': {
      const p = cellPos(geoOf(s), u.team, u.cell);
      const d2 = (p.x - e.x) * (p.x - e.x) + (p.y - e.y) * (p.y - e.y);
      return o.it.stat === 'farDmg' ? (d2 > DUEL_ITEM.far * DUEL_ITEM.far ? 1 + v : 1) : d2 <= DUEL_ITEM.near * DUEL_ITEM.near ? 1 + v : 1;
    }
    default:
      return 1;
  }
}

/** 일기토 item 말방울: attack speed from allies' auras around this unit. */
function itemAura(s: SimState, u: Unit, stat: 'aura' | 'auraAtk' = 'aura'): number {
  let v = 0;
  let p: { x: number; y: number } | undefined;
  for (const o of s.units) {
    if (o === u || o.team !== u.team || o.cell < 0 || !o.item) continue;
    const a = itemVal(o, stat);
    if (!a) continue;
    p ??= cellPos(geoOf(s), u.team, u.cell);
    const q = cellPos(geoOf(s), o.team, o.cell);
    if ((p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y) <= DUEL_ITEM.auraR * DUEL_ITEM.auraR) v += a;
  }
  return v;
}

/** Damage over time (burning, burning ground): no counters, credited to the team (and `def` on the meter). */
function burn(s: SimState, e: Enemy, amount: number, team: TeamId, def: string, ev: SimEvent[]) {
  if (e.hp <= 0 || shielded(s, e)) return;
  const dmg = Math.max(1, Math.round(amount * armorOf(e, s.tick)));
  const dealt = Math.min(dmg, e.hp);
  e.hp -= dmg;
  credit(s, team, def, dealt);
  ev.push({ e: 'dmg', enemy: e.id, x: e.x, y: e.y, amount: dmg, dealt, counter: 0, crit: false, category: 'bow', team, by: def });
  if (e.hp <= 0) killed(s, team, e, 0, ev, def);
}

/**
 * Every control effect goes through here. Bosses take only BALANCE.boss.controlFactor:
 * slow = strength and duration, stun / freeze / stop = duration (still a full stop).
 */
export function applyControl(e: Enemy, strength: number, ticks: number, ev: SimEvent[], kind: 'slow' | 'stun' = 'slow') {
  if (e.tier === 'boss') {
    if (kind === 'slow') strength *= BALANCE.boss.controlFactor;
    ticks = Math.max(1, Math.round(ticks * BALANCE.boss.controlFactor));
    ev.push({ e: 'resist', enemy: e.id, x: e.x, y: e.y });
  }
  if (kind === 'stun') {
    e.stunTicks = Math.max(e.stunTicks ?? 0, ticks);
    return;
  }
  if (strength >= e.slow || e.slowTicks <= 0) {
    e.slow = strength;
    e.slowTicks = Math.max(e.slowTicks, ticks);
  }
}

/** Move an enemy back along its path (허저); a boss is pushed only controlFactor as far. */
function knockback(s: SimState, e: Enemy, tiles: number, ev: SimEvent[]) {
  if (unstoppable(e)) return; // 혼돈 / 백택 / 누에: nothing holds it
  if (e.tier === 'boss') {
    tiles *= BALANCE.boss.controlFactor;
    ev.push({ e: 'resist', enemy: e.id, x: e.x, y: e.y });
  }
  const back = Math.max(0, e.dist - tiles);
  const p = roadAt(s, e, back);
  if (p.area !== e.area) return; // never pushed out of the area it is fought in
  e.dist = back;
  e.x = p.x;
  e.y = p.y;
  if (s.mode === 'hex') {
    // 축성: it walks on from the hex it was pushed into
    const c = hexAt(GEOHEX.hex!, p.x, p.y);
    if (c >= 0 && !hexField(s, GEOHEX.hex!).blocked[c]) e.hc = c;
    delete e.atk;
  }
}

/** Active skills on cooldown (they wait at 0 until there is something to hit). */
function castActive(s: SimState, u: Unit, def: UnitDef, ev: SimEvent[]) {
  const id = def.skill!;
  const kit = KIT.get(id);
  if (kit?.trig.t) return kitTimer(s, u, def, kit, ev);
  const cfg = (SK as Record<string, { cooldown?: number }>)[id];
  if (!cfg?.cooldown) return;
  if ((u.skillCd ?? 0) > 0) {
    u.skillCd!--;
    return;
  }
  const pos = unitPos(s, u);
  const area = unitArea(u);
  const range = unitRangeOf(s, u, def); // (조선: longer)
  const near = (r: number) => enemiesNear(s, area, pos.x, pos.y, r);
  const base = () => hitBase(s, u, def);
  const flat = (list: Enemy[]) => list.flatMap((e) => [e.x, e.y]);
  let cast = false;
  switch (id) {
    case 'caocao': {
      if (!s.enemies.some((e) => e.hp > 0 && e.area === area)) break;
      const center = isCenterCell(u.cell);
      const allies = s.units.filter((o) => o.team === u.team && o.cell >= 0 && isCenterCell(o.cell) === center);
      for (const o of allies) o.hasteTicks = secs(SK.caocao.seconds);
      ev.push({ e: 'skill', unit: u.id, id, x: pos.x, y: pos.y, pts: allies.flatMap((o) => { const q = cellPos(geoOf(s), o.team, o.cell); return [q.x, q.y]; }) });
      cast = true;
      break;
    }
    case 'lubu': {
      const hits = near(SK.lubu.chargeRange).sort((a, b) => a.dist - b.dist || a.id - b.id);
      if (!hits.length) break;
      ev.push({ e: 'skill', unit: u.id, id: 'lubu_charge', x: pos.x, y: pos.y, pts: flat(hits) });
      const b = base();
      for (const e of hits) hit(s, u, def, b, e, SK.lubu.chargeMult * versus(u, def, e), false, ev);
      cast = true;
      break;
    }
    case 'zhouyu': {
      const list = near(range);
      if (!list.length) break;
      const t = list.reduce((a, e) => (e.dist > a.dist ? e : a)); // the one farthest along the road
      const b = base();
      const pts: number[] = [];
      const done = new Set<Enemy>();
      for (const k of [-1, 0, 1]) {
        const p = roadAt(s, t, Math.max(0, t.dist + k * SK.zhouyu.step));
        if (p.area !== area) continue;
        pts.push(p.x, p.y);
        for (const e of enemiesNear(s, area, p.x, p.y, SK.zhouyu.radius)) {
          if (done.has(e)) continue;
          done.add(e);
          hit(s, u, def, b, e, SK.zhouyu.mult, false, ev);
        }
        s.fires.push({ area, x: p.x, y: p.y, r: SK.zhouyu.radius, ticks: secs(SK.zhouyu.burnSeconds), dps: b * SK.zhouyu.burnDps, team: u.team });
      }
      ev.push({ e: 'skill', unit: u.id, id, x: pos.x, y: pos.y, pts, r: SK.zhouyu.radius });
      cast = true;
      break;
    }
    case 'yisunsin': {
      const list = near(range);
      if (!list.length) break;
      const K = SK.yisunsin;
      // 천자총통: the ball lands on the enemy with the most others within the blast (ties: farthest along the road)
      let c = list[0];
      let best = -1;
      for (const e of list) {
        const n = enemiesNear(s, area, e.x, e.y, K.cannonRadius).length;
        if (n > best || (n === best && e.dist > c.dist)) {
          best = n;
          c = e;
        }
      }
      const b = base();
      const blast = enemiesNear(s, area, c.x, c.y, K.cannonRadius);
      for (const e of blast) hit(s, u, def, b, e, K.cannonMult * versus(u, def, e), false, ev);
      ev.push({ e: 'skill', unit: u.id, id, x: c.x, y: c.y, r: K.cannonRadius, pts: flat(blast), target: c.id });
      // 거북선 돌격: every chargeEvery-th shot the ship also rams down the road, pushing the survivors back
      u.hits = (u.hits ?? 0) + 1;
      if (u.hits % K.chargeEvery === 0) {
        const run = near(K.chargeRange).sort((a, o) => a.dist - o.dist || a.id - o.id);
        for (const e of run) {
          hit(s, u, def, b, e, K.chargeMult * versus(u, def, e), false, ev);
          if (e.hp > 0) knockback(s, e, K.knockback, ev);
        }
        if (run.length) ev.push({ e: 'skill', unit: u.id, id: 'yisunsin_charge', x: pos.x, y: pos.y, pts: flat(run) });
      }
      cast = true;
      break;
    }
    case 'fazheng': {
      // 정군산 계책: a burst on the thickest spot near his target, 받는 피해 증가 there
      const list = byDistance(near(range), pos.x, pos.y);
      if (!list.length) break;
      const c = list[0];
      const K = SK.fazheng;
      const hits = enemiesNear(s, area, c.x, c.y, K.radius);
      const b = base();
      for (const e of hits) {
        hit(s, u, def, b, e, K.mult, false, ev);
        if (e.hp > 0) addAmp(e, u.def, K.armor, secs(K.seconds));
      }
      ev.push({ e: 'skill', unit: u.id, id, x: c.x, y: c.y, r: K.radius, pts: flat(hits) });
      cast = true;
      break;
    }
    case 'jiangwei': {
      // 일기당천: a spear thrust along a line through the nearest enemy, 받는 피해 증가 on them
      const list = byDistance(near(range), pos.x, pos.y);
      if (!list.length) break;
      const K = SK.jiangwei;
      const line = lineHits(s, area, pos.x, pos.y, list[0], K.len, K.width);
      const b = base();
      for (const e of line) {
        hit(s, u, def, b, e, K.mult * versus(u, def, e), false, ev);
        if (e.hp > 0) addAmp(e, u.def, SK.xuhuang.vuln, secs(K.breakSeconds));
      }
      ev.push({ e: 'skill', unit: u.id, id, x: pos.x, y: pos.y, pts: flat(line), r: K.len });
      cast = true;
      break;
    }
    case 'jiaxu': {
      // 독계: a poison cloud where the enemies are thickest: they take more damage and are poisoned
      const list = near(range);
      if (!list.length) break;
      const K = SK.jiaxu;
      let c = list[0];
      let best = -1;
      for (const e of list) {
        const n = enemiesNear(s, area, e.x, e.y, K.radius).length;
        if (n > best || (n === best && e.dist > c.dist)) {
          best = n;
          c = e;
        }
      }
      const hits = enemiesNear(s, area, c.x, c.y, K.radius);
      const b = base();
      for (const e of hits) {
        addAmp(e, u.def, SK.simayi.vuln, secs(K.seconds));
        e.burnTicks = secs(K.seconds);
        e.burnDps = b * K.burnDps;
        e.burnTeam = u.team;
        e.burnDef = u.def;
      }
      ev.push({ e: 'skill', unit: u.id, id, x: c.x, y: c.y, r: K.radius, pts: flat(hits) });
      cast = true;
      break;
    }
    case 'zhugeliang':
    case 'simayi': {
      const list = byDistance(near(range), pos.x, pos.y);
      if (!list.length) break;
      const c = list[0];
      const r = id === 'zhugeliang' ? SK.zhugeliang.radius : SK.simayi.radius;
      const hits = enemiesNear(s, area, c.x, c.y, r);
      for (const e of hits) {
        if (id === 'zhugeliang') applyControl(e, 1, secs(SK.zhugeliang.seconds), ev, 'stun');
        else addAmp(e, u.def, SK.simayi.vuln, secs(SK.simayi.seconds));
      }
      ev.push({ e: 'skill', unit: u.id, id, x: c.x, y: c.y, r, pts: flat(hits) });
      cast = true;
      break;
    }
    case 'zhangfei': {
      const hits = near(range);
      if (!hits.length) break;
      for (const e of hits) applyControl(e, 1, secs(SK.zhangfei.seconds), ev, 'stun');
      ev.push({ e: 'skill', unit: u.id, id, x: pos.x, y: pos.y, r: range, pts: flat(hits) });
      cast = true;
      break;
    }
    case 'gongsunzan': {
      const hits = near(SK.gongsunzan.range).sort((a, b) => a.dist - b.dist || a.id - b.id);
      if (!hits.length) break;
      ev.push({ e: 'skill', unit: u.id, id, x: pos.x, y: pos.y, pts: flat(hits) });
      const b = base();
      for (const e of hits) hit(s, u, def, b, e, SK.gongsunzan.mult, false, ev);
      cast = true;
      break;
    }
  }
  // (신화 제갈량: his freeze on MYTH.zhugeliang.freezeCd, the 4 copies' casts in one)
  const cd = u.myth && s.mr && id === 'zhugeliang' && unitDef(u).skill === 'zhugeliang' ? MYTH.zhugeliang.freezeCd : cfg.cooldown;
  if (cast) u.skillCd = Math.max(1, Math.round((secs(cd) * (1 - itemVal(u, 'skillCd'))) / (1 + synergy(s, u.team).skill))); // 오 (+ 일기토 item)
  if (cast) itemOnSkill(u, s, ev);
}

/** Enemies within `width` of the line from (x, y) through t, up to `len` tiles from (x, y). */
function lineHits(s: SimState, area: Area, x: number, y: number, t: Enemy, len: number, width: number): Enemy[] {
  const dx = t.x - x;
  const dy = t.y - y;
  const L2 = dx * dx + dy * dy;
  if (L2 <= 0) return [t];
  return s.enemies.filter((e) => {
    if (e.hp <= 0 || e.area !== area) return false;
    const ex = e.x - x;
    const ey = e.y - y;
    const along = ex * dx + ey * dy; // projection * |d|
    if (along < 0 || along * along > len * len * L2) return false;
    const cross = ex * dy - ey * dx; // distance * |d|
    return cross * cross <= width * width * L2;
  });
}

/** Enemies in the 90-degree cone from (x, y) toward t, within r (no trigonometry: dot / length test). */
function coneHits(s: SimState, area: Area, x: number, y: number, t: Enemy, r: number): Enemy[] {
  const dx = t.x - x;
  const dy = t.y - y;
  const L2 = dx * dx + dy * dy;
  return s.enemies.filter((e) => {
    if (e.hp <= 0 || e.area !== area || !within(e, x, y, r)) return false;
    const ex = e.x - x;
    const ey = e.y - y;
    const dot = ex * dx + ey * dy;
    return e === t || (dot > 0 && 2 * dot * dot >= L2 * (ex * ex + ey * ey)); // cos >= cos 45
  });
}

function attack(s: SimState, u: Unit, def: UnitDef, ev: SimEvent[]) {
  const pos = unitPos(s, u);
  const range = unitRangeOf(s, u, def); // (오호대장군: 마초 longer)
  const area = unitArea(u); // zone units shoot only their own loop, center units only the corridor
  const inRange = enemiesNear(s, area, pos.x, pos.y, range);
  if (!inRange.length) return undefined;
  let target = byDistance(inRange, pos.x, pos.y)[0];
  if (def.skill === 'weiyan') target = inRange.reduce((a, e) => (e.hp > a.hp ? e : a));
  if (u.myth && def.skill === 'kenshin' && s.mode !== 'duel') target = inRange.reduce((a, e) => (e.maxHp > a.maxHp || (e.maxHp === a.maxHp && e.dist > a.dist) ? e : a)); // 신화 겐신 의: the strongest only
  u.cooldown = cooldownTicks(def, u);
  if (xunyuNear(s, u)) u.cooldown = Math.max(1, Math.round(u.cooldown / (1 + SK.xunyu.haste))); // 순욱
  if (u.awkBuff?.haste) u.cooldown = Math.max(1, Math.round(u.cooldown / (1 + u.awkBuff.haste))); // an awakened ally's aura
  const syn = synergy(s);
  if (syn.speed) u.cooldown = Math.max(1, Math.round(u.cooldown / (1 + syn.speed))); // 위
  // 악래와 호치 / 오호대장군 (조운, 황충): exactly x(1 + haste) attacks: the cooldown in whole ticks, the rounding made up
  // for in this hit's damage
  let rate = 1;
  const haste =
    (guardOn(s, u) ? BALANCE.guard.speed : 0) +
    fiveBuff(s, u, BALANCE.five.speed) +
    (realmOn(s, '위', u.team) ? BALANCE.realm.speed : 0) +
    (def.skill ? Math.max(...catsOf(u, def).map((c) => BALANCE.generalCategorySpeed[c] ?? 0)) : 0) + // (+ 천하통일의 패업; a horse: the better)
    itemVal(u, 'aspd') +
    (u.itemHaste ? itemVal(u, 'killHaste') + itemVal(u, 'skillHaste') : 0) +
    (s.roundTick < secs(12) ? itemVal(u, 'opening') : 0) + // 천리마
    (s.roundTick >= secs(20) ? itemVal(u, 'endurance') : 0) + // 조랑말
    itemAura(s, u, 'aura'); // 일기토 items
  if (haste) {
    const c0 = u.cooldown;
    u.cooldown = Math.max(1, Math.round(c0 / (1 + haste)));
    rate = ((1 + haste) * u.cooldown) / c0;
  }
  const base = hitBase(s, u, def) * rate * GALLOP;
  ev.push({ e: 'shot', unit: u.id, enemy: target.id, x0: pos.x, y0: pos.y, x1: target.x, y1: target.y, category: def.category });

  let victims: [Enemy, number][] = [[target, 1]];
  const add = (e: Enemy, k: number) => {
    if (!victims.some((v) => v[0] === e)) victims.push([e, k]);
  };
  const role = BALANCE.units.byCategory[def.category];
  // strategist splash (진궁: wider)
  if (role.splash) for (const e of enemiesNear(s, area, target.x, target.y, role.splash * (def.skill === 'chengong' ? SK.chengong.splash : 1))) add(e, 1);
  if (role.pierce && role.pierce > 1) {
    // spear: the hit goes through to the nearest enemies behind/around the target (고순: further)
    const pierce = role.pierce + (def.skill === 'gaoshun' ? SK.gaoshun.pierce : 0);
    const extra = byDistance(enemiesNear(s, area, target.x, target.y, BALANCE.units.pierceGap), target.x, target.y).filter((e) => e !== target);
    for (const e of extra.slice(0, pierce - 1)) add(e, 1);
  }
  let main = 1;
  let crit = false;
  switch (def.skill) {
    case 'lubu':
      for (const e of byDistance(inRange, pos.x, pos.y).slice(0, SK.lubu.targets)) add(e, 1);
      break;
    case 'zhaoyun': {
      const line = lineHits(s, area, pos.x, pos.y, target, range, SK.zhaoyun.width);
      for (const e of line) add(e, 1);
      ev.push({ e: 'skill', unit: u.id, id: 'zhaoyun', x: pos.x, y: pos.y, pts: [target.x, target.y], r: range });
      break;
    }
    case 'taishici':
      for (const e of byDistance(inRange, target.x, target.y).filter((e) => e !== target).slice(0, SK.taishici.extra)) add(e, SK.taishici.mult);
      break;
    case 'xiangyu':
      // 역발산기개세: every hit sweeps all enemies in his range in the cone toward the target
      victims = coneHits(s, area, pos.x, pos.y, target, range).map((e) => [e, 1] as [Enemy, number]);
      ev.push({ e: 'skill', unit: u.id, id: 'xiangyu', x: pos.x, y: pos.y, pts: [target.x, target.y], r: range });
      break;
    case 'guanyu':
      u.hits = ((u.hits ?? 0) + 1) % SK.guanyu.every;
      if (u.hits === 0) {
        victims = coneHits(s, area, pos.x, pos.y, target, range + SK.guanyu.reach).map((e) => [e, SK.guanyu.mult] as [Enemy, number]);
        ev.push({ e: 'skill', unit: u.id, id: 'guanyu', x: pos.x, y: pos.y, pts: [target.x, target.y], r: range + SK.guanyu.reach });
      }
      break;
    case 'zhanghe':
      if (u.stackTarget === target.id) u.stacks = Math.min(SK.zhanghe.maxStacks, (u.stacks ?? 0) + 1);
      else {
        u.stackTarget = target.id;
        u.stacks = 0;
      }
      main = 1 + SK.zhanghe.perStack * (u.stacks ?? 0);
      break;
    case 'sunce':
    case 'huangzhong': {
      const c = def.skill === 'sunce' ? SK.sunce : SK.huangzhong;
      if (unitRoll(s, u) < procCritChance(s, u)) {
        crit = true;
        main = c.mult;
        ev.push({ e: 'skill', unit: u.id, id: def.skill, x: target.x, y: target.y, pts: [pos.x, pos.y] });
      }
      break;
    }
    case 'xuchu':
      main = SK.xuchu.mult;
      break;
    case 'sunshangxiang':
      // every Nth shot: arrows into the nearest other enemies too
      u.hits = ((u.hits ?? 0) + 1) % SK.sunshangxiang.every;
      if (u.hits === 0) {
        const more = byDistance(inRange, target.x, target.y).filter((e) => e !== target).slice(0, SK.sunshangxiang.extra);
        for (const e of more) add(e, SK.sunshangxiang.mult);
        ev.push({ e: 'skill', unit: u.id, id: 'sunshangxiang', x: pos.x, y: pos.y, pts: [target, ...more].flatMap((e) => [e.x, e.y]) });
      }
      break;
  }
  if (u.myth && s.mr && s.mode !== 'duel') victims = mythVictims(s, def, area, pos, range, victims); // 신화 여포
  const alive = new Set(victims.filter(([e]) => e.hp > 0).map(([e]) => e));
  const firstHit = def.skill === 'madai' && !(target.hitBy ?? []).includes(u.id);
  // 군웅 synergy + 강동의 호랑이 + 오호대장군 (장비) + 군웅할거, added; no roll at 0 (games without any draw the same
  // random numbers); 손책 / 황충 rolled theirs once above (PROC_CRIT)
  const critChance = PROC_CRIT.includes(def.skill ?? '') ? 0 : critBonus(s, u);
  // 절영 / 말방울: every 4th attack a sure critical (절영's marks its target)
  const sure = u.item && (itemVal(u, 'markCrit') || itemVal(u, 'rhythm')) ? (u.itemN = (u.itemN ?? 0) + 1) % 4 === 0 : false;
  if (!crit && (sure || (critChance > 0 && unitRoll(s, u) < critChance))) {
    crit = true;
    main *= BALANCE.synergy.critMult * (1 + itemVal(u, 'critDmg'));
    if (sure && itemVal(u, 'markCrit')) addAmp(target, `item:${u.id}`, itemVal(u, 'markCrit'), secs(4));
  }
  // 일기토 items: 금안장 splashes around the target, 조황비전 jumps to the nearest other, 조야옥사자 goes through two behind
  const sp = itemVal(u, 'splash');
  if (sp) for (const e of enemiesNear(s, area, target.x, target.y, DUEL_ITEM.splashR)) add(e, sp);
  const ch = itemVal(u, 'chain');
  if (ch) for (const e of byDistance(enemiesNear(s, area, target.x, target.y, 1.5), target.x, target.y).filter((x) => !victims.some((v) => v[0] === x)).slice(0, 1)) add(e, ch);
  const sw = itemVal(u, 'sweep');
  if (sw && (u.itemC = (u.itemC ?? 0) + 1) % 3 === 0) for (const e of inRange) add(e, sw);
  const pi = itemVal(u, 'pierce');
  if (pi) for (const e of byDistance(enemiesNear(s, area, target.x, target.y, 2).filter((x) => x.dist < target.dist), target.x, target.y).slice(0, 2)) add(e, pi);
  const times = def.skill === 'dianwei' ? SK.dianwei.hits : 1;
  BASIC_HIT = true;
  for (const [e, k] of victims) {
    for (let i = 0; i < times; i++) hit(s, u, def, base, e, k * versus(u, def, e) * (e === target ? main : 1) * (i > 0 ? SK.dianwei.second : 1), crit && e === target, ev);
    if (def.skill === 'zhangliao' && s.roundTick < secs(SK.zhangliao.seconds) && e.hp > 0) {
      applyControl(e, SK.zhangliao.slow, secs(SK.zhangliao.slowSeconds), ev);
    }
  }
  BASIC_HIT = false;
  // effects on everything this attack hit
  for (const [e] of victims) {
    if (def.skill === 'caoren' && e.hp > 0) applyControl(e, SK.caoren.slow, secs(SK.caoren.seconds), ev);
    if (def.skill === 'gaoshun' && e.hp > 0) addAmp(e, u.def, SK.xuhuang.vuln, secs(SK.gaoshun.breakSeconds));
    if (def.skill === 'zhoutai') e.guarded = true;
  }
  if (def.skill === 'huaxiong') {
    // 화웅: kills of this round make him stronger (stacks reset when a new round starts)
    const kills = victims.filter(([e]) => alive.has(e) && e.hp <= 0).length;
    if (u.stackTarget !== -s.round) {
      u.stackTarget = -s.round;
      u.stacks = 0;
    }
    u.stacks = (u.stacks ?? 0) + kills;
  }
  // on-hit procs of the main target (fixed order: one roll per attack)
  switch (def.skill) {
    case 'madai':
      if (firstHit) {
        (target.hitBy ??= []).push(u.id);
        if (target.hp > 0) {
          applyControl(target, 1, secs(SK.madai.seconds), ev, 'stun');
          ev.push({ e: 'skill', unit: u.id, id: 'madai', x: target.x, y: target.y });
        }
      }
      break;
    case 'huanggai':
      if (target.hp > 0) {
        target.burnTicks = secs(SK.huanggai.burnSeconds);
        target.burnDps = base * SK.huanggai.burnDps;
        target.burnTeam = u.team;
        target.burnDef = u.def;
      }
      break;
    case 'pangtong': {
      // 연환계: the hit runs along the chain to the nearest linked enemies
      const links = byDistance(enemiesNear(s, area, target.x, target.y, SK.pangtong.jump), target.x, target.y)
        .filter((e) => !victims.some((v) => v[0] === e))
        .slice(0, SK.pangtong.link);
      for (const e of links) hit(s, u, def, base, e, SK.pangtong.share, false, ev);
      if (links.length) ev.push({ e: 'skill', unit: u.id, id: 'pangtong', x: target.x, y: target.y, pts: [target.x, target.y, ...links.flatMap((e) => [e.x, e.y])] });
      break;
    }
    case 'wenchou':
      if (alive.has(target) && target.hp <= 0) {
        const near = enemiesNear(s, area, target.x, target.y, SK.wenchou.radius);
        for (const e of near) hit(s, u, def, base, e, SK.wenchou.mult, false, ev);
        ev.push({ e: 'skill', unit: u.id, id: 'wenchou', x: target.x, y: target.y, r: SK.wenchou.radius, pts: near.flatMap((e) => [e.x, e.y]) });
      }
      break;
    case 'mateng':
      if (unitRoll(s, u) < procChance(s, SK.mateng.chance, u.team) && target.hp > 0) {
        hit(s, u, def, base, target, versus(u, def, target), false, ev);
        ev.push({ e: 'skill', unit: u.id, id: 'mateng', x: target.x, y: target.y });
      }
      break;
    case 'ganning':
      if (unitRoll(s, u) < procChance(s, SK.ganning.chance, u.team) && target.hp > 0) {
        applyControl(target, 1, secs(SK.ganning.seconds), ev, 'stun');
        ev.push({ e: 'skill', unit: u.id, id: 'ganning', x: target.x, y: target.y });
      }
      break;
    case 'xuhuang':
      if (unitRoll(s, u) < procChance(s, SK.xuhuang.chance, u.team) && target.hp > 0) {
        addAmp(target, u.def, SK.xuhuang.vuln, secs(SK.xuhuang.seconds));
        ev.push({ e: 'skill', unit: u.id, id: 'xuhuang', x: target.x, y: target.y });
      }
      break;
    case 'luxun':
      if (unitRoll(s, u) < procChance(s, SK.luxun.chance, u.team)) {
        const chain: Enemy[] = [];
        let at: Enemy = target;
        if (target.hp > 0) chain.push(target);
        while (chain.length < SK.luxun.chain + 1) {
          const next = byDistance(enemiesNear(s, area, at.x, at.y, SK.luxun.jump), at.x, at.y).find((e) => !chain.includes(e) && e !== target);
          if (!next) break;
          chain.push(next);
          at = next;
        }
        for (const e of chain) {
          e.burnTicks = secs(SK.luxun.burnSeconds);
          e.burnDps = base * SK.luxun.burnDps;
          e.burnTeam = u.team;
        }
        if (chain.length) ev.push({ e: 'skill', unit: u.id, id: 'luxun', x: target.x, y: target.y, pts: chain.flatMap((e) => [e.x, e.y]) });
      } else if (s.combo?.dudu && comboOnUnit(s, u, 'dudu') && comboEffect('dudu.luxun')) {
        // 동오 4대 도독: his other hits set the target burning too, the fire jumping to up to 3 more (not refreshed)
        const K = CB.dudu.luxun;
        const chain: Enemy[] = target.hp > 0 ? [target] : [];
        let at: Enemy = target;
        while (chain.length < K.chain + 1) {
          const next = byDistance(enemiesNear(s, area, at.x, at.y, K.jump), at.x, at.y).find((e) => !chain.includes(e) && e !== target);
          if (!next) break;
          chain.push(next);
          at = next;
        }
        for (const e of chain) {
          if ((e.burnTicks ?? 0) > 0) continue; // already burning: no refresh
          e.burnTicks = secs(K.burnSeconds);
          e.burnDps = base * K.burnDps;
          e.burnTeam = u.team;
          e.burnDef = u.def;
        }
        if (chain.length) ev.push({ e: 'comboFx', id: 'dudu', kind: 'luxun', team: u.team, x0: target.x, y0: target.y, pts: chain.flatMap((e) => [e.x, e.y]) });
      }
      break;
    case 'xuchu':
      if (target.hp > 0) knockback(s, target, SK.xuchu.knockback, ev);
      break;
  }
  return target;
}


// ---------------------------------------------------------------- 조선 / 일본 skills (config/kits.ts)

/** A timed kit skill: when ready and something is in range, on the densest group (a mine: ahead of the front enemy). */
function kitTimer(s: SimState, u: Unit, def: UnitDef, k: Kit, ev: SimEvent[]) {
  if ((u.skillCd ?? 0) > 0) {
    u.skillCd!--;
    return;
  }
  const pos = unitPos(s, u);
  const area = unitArea(u);
  const list = enemiesNear(s, area, pos.x, pos.y, unitRangeOf(s, u, def));
  if (!list.length) return;
  const t = densest(s, area, list, 1.2) ?? list[0];
  if (!kitFire(s, u, def, k, t, ev)) return;
  u.skillCd = Math.max(1, Math.round((secs(k.trig.t!) * (1 - itemVal(u, 'skillCd'))) / (1 + synFor(s, u.team).skill))); // 오 (+ 일기토 item)
  itemOnSkill(u, s, ev);
}

/** One kit skill on target t; false when it could not go off (a mine: his limit is out). */
function kitFire(s: SimState, u: Unit, def: UnitDef, k: Kit, t: Enemy, ev: SimEvent[]): boolean {
  const pos = unitPos(s, u);
  const area = unitArea(u);
  const inRange = () => enemiesNear(s, area, pos.x, pos.y, unitRangeOf(s, u, def));
  const strongest = (n: number) => inRange().sort((a, b) => b.hp - a.hp || a.id - b.id).slice(0, n);
  switch (k.kind) {
    case 'fx':
      awakenFire(s, u, def, { id: k.id, fx: k.fx! }, t, ev, true);
      return true;
    case 'cycle': {
      // 풍림화산: the next of the four each time
      const i = (u.stacks ?? 0) % k.cycle!.length;
      u.stacks = i + 1;
      awakenFire(s, u, def, { id: `${k.id}_${i}`, fx: k.cycle![i] }, t, ev, true);
      return true;
    }
    case 'volley':
    case 'bolts': {
      const list = strongest(k.n ?? 3);
      for (const e of list) awakenFire(s, u, def, { id: k.id, fx: k.fx! }, e, ev, true);
      return list.length > 0;
    }
    case 'cloud': {
      const C = k.cloud!;
      (s.zones ??= []).push({ k: 'cloud', id: k.id, area, x: t.x, y: t.y, r: C.r, team: u.team, uid: u.id, by: u.def, ticks: secs(C.sec), dps: hitBase(s, u, def) * C.dps, slow: C.slow });
      ev.push({ e: 'skill', unit: u.id, id: k.id, x: t.x, y: t.y, r: C.r });
      return true;
    }
    case 'rain': {
      const R = k.rain!;
      (s.zones ??= []).push({ k: 'rain', id: k.id, area, x: t.x, y: t.y, r: R.r, team: u.team, uid: u.id, by: u.def, ticks: 0, at: s.tick + secs(R.warn), left: R.pulses, gap: secs(R.gap), mult: R.mult });
      ev.push({ e: 'skill', unit: u.id, id: k.id, x: t.x, y: t.y, r: R.r });
      return true;
    }
    case 'mine': {
      // 비격진천뢰: planted on the road just ahead of the front enemy; one more cannot be planted past his limit
      const M = k.mine!;
      if ((s.zones ?? []).filter((z) => z.k === 'mine' && z.uid === u.id).length >= M.max) return false;
      const list = inRange();
      if (!list.length) return false;
      const front = list.reduce((a, e) => (e.dist > a.dist ? e : a));
      const p = roadAt(s, front, front.dist + 1);
      const at = p.area === area ? p : front;
      (s.zones ??= []).push({ k: 'mine', id: k.id, area, x: at.x, y: at.y, r: M.r, team: u.team, uid: u.id, by: u.def, ticks: secs(M.fuse), mult: M.mult, trig: M.trigger });
      ev.push({ e: 'skill', unit: u.id, id: k.id, x: at.x, y: at.y, r: M.r });
      return true;
    }
    case 'smoke':
    case 'decoy': {
      const C = k.kind === 'smoke' ? k.smoke! : k.decoy!;
      const hits = enemiesNear(s, area, t.x, t.y, C.r);
      for (const e of hits) {
        applyControl(e, 1, secs(C.sec), ev, 'stun');
        addAmp(e, u.def, C.vuln, secs(C.vsec));
      }
      ev.push({ e: 'skill', unit: u.id, id: k.id, x: t.x, y: t.y, r: C.r, pts: hits.flatMap((e) => [e.x, e.y]) });
      return true;
    }
  }
}

/** The clouds, the marked rains and the mines on the road, every tick. */
function zoneTick(s: SimState, ev: SimEvent[]) {
  if (!s.zones?.length) return;
  const pulse = s.tick % BURN_EVERY === 0;
  const k = BURN_EVERY / TPS;
  for (const z of s.zones) {
    const u = s.units.find((o) => o.id === z.uid);
    if (!u || u.cell < 0) {
      z.done = true; // his unit was sold or sent back: the skill is gone
      continue;
    }
    const def = unitDef(u);
    if (z.k === 'cloud') {
      z.ticks--;
      if (pulse)
        for (const e of enemiesNear(s, z.area, z.x, z.y, z.r)) {
          burn(s, e, z.dps! * k, z.team, z.by, ev);
          if (e.hp > 0) applyControl(e, z.slow!, BURN_EVERY * 2, ev);
        }
      if (z.ticks <= 0) z.done = true;
    } else if (z.k === 'rain') {
      if (s.tick < z.at!) continue;
      const base = hitBase(s, u, def);
      const hits = enemiesNear(s, z.area, z.x, z.y, z.r);
      for (const e of hits) hit(s, u, def, base, e, z.mult! * versus(u, def, e), false, ev);
      ev.push({ e: 'skill', unit: u.id, id: `${z.id}_hit`, x: z.x, y: z.y, r: z.r, pts: hits.flatMap((e) => [e.x, e.y]) });
      z.at = s.tick + z.gap!;
      if (--z.left! <= 0) z.done = true;
    } else {
      z.ticks--;
      if (z.ticks > 0 && !enemiesNear(s, z.area, z.x, z.y, z.trig!).length) continue;
      const base = hitBase(s, u, def);
      const hits = enemiesNear(s, z.area, z.x, z.y, z.r);
      for (const e of hits) hit(s, u, def, base, e, z.mult! * versus(u, def, e), false, ev);
      ev.push({ e: 'skill', unit: u.id, id: `${z.id}_boom`, x: z.x, y: z.y, r: z.r, pts: hits.flatMap((e) => [e.x, e.y]) });
      z.done = true;
    }
  }
  s.zones = s.zones.filter((z) => !z.done);
}

/** Burning enemies (육손) and burning ground (주유) deal damage every BURN_EVERY ticks. */
function burnTick(s: SimState, ev: SimEvent[]) {
  const pulse = s.tick % BURN_EVERY === 0;
  const k = BURN_EVERY / TPS;
  for (const e of s.enemies) {
    if (!e.burnTicks) continue;
    e.burnTicks--;
    if (pulse && e.hp > 0) burn(s, e, (e.burnDps ?? 0) * k, e.burnTeam ?? 0, e.burnDef ?? 'g:육손', ev);
    if (!e.burnTicks) {
      delete e.burnDps;
      delete e.burnDef;
    }
  }
  for (const f of s.fires) {
    f.ticks--;
    if (!pulse) continue;
    for (const e of enemiesNear(s, f.area, f.x, f.y, f.r)) burn(s, e, f.dps * k, f.team, 'g:주유', ev); // only 주유 leaves burning ground
  }
  s.fires = s.fires.filter((f) => f.ticks > 0);
}

function unitsAct(s: SimState, ev: SimEvent[]) {
  ACTING = s;
  SYN = [];
  try {
    unitsActInner(s, ev);
  } finally {
    ACTING = null;
  }
}

function unitsActInner(s: SimState, ev: SimEvent[]) {
  for (const u of s.units) {
    if (u.cell < 0) continue;
    if (u.hasteTicks) u.hasteTicks--;
    if (u.itemHaste) u.itemHaste--;
    if (u.soakTicks) u.soakTicks--;
    if (u.awkBuff && --u.awkBuff.ticks <= 0) delete u.awkBuff;
    if (u.sealTicks) {
      u.sealTicks--;
      if (u.cooldown > 0) u.cooldown--;
      continue;
    }
    const def = unitDef(u);
    if (def.skill) castActive(s, u, def, ev);
    if (u.myth && s.mr && s.mode !== 'duel') mythAct(s, u, def, ev);
    const aw = awakeOn(s, u, def) ? AWK.get(def.skill!) : undefined;
    if (aw?.trig.t) awakenTimer(s, u, def, aw, ev);
    if (u.cooldown > 0) u.cooldown--;
    if (u.cooldown > 0) continue;
    const target = attack(s, u, def, ev);
    // 적토마: every 3rd attack strikes again at once (its own cooldown kept)
    if (target && u.item && itemVal(u, 'gallop') && (u.itemC = (u.itemC ?? 0) + 1) % 3 === 0) {
      const cd = u.cooldown;
      const g = itemVal(u, 'gallop');
      GALLOP = g;
      attack(s, u, def, ev);
      GALLOP = 1;
      u.cooldown = cd;
    }
    // every N-th attack: the awakened skill on the attack's target
    if (target && aw?.trig.n && (u.awk = (u.awk ?? 0) + 1) % aw.trig.n === 0) awakenFire(s, u, def, aw, target, ev);
    // 조선 / 일본: every N-th attack
    const kit = def.skill ? KIT.get(def.skill) : undefined;
    if (target && kit?.trig.n && (u.hits = (u.hits ?? 0) + 1) % kit.trig.n === 0 && kitFire(s, u, def, kit, target, ev)) itemOnSkill(u, s, ev);
  }
  if (s.mr && s.mode !== 'duel') mythCannons(s, ev); // 신화 이순신
  zoneTick(s, ev);
  burnTick(s, ev);
  s.enemies = s.enemies.filter((e) => e.hp > 0 || (e.reviveTicks ?? 0) > 0); // (a crumbled 병마용 stays)
}

/** 곽가's aura: enemies in his range (his area) move slower; a boss feels only controlFactor of it. */
function auraSlow(s: SimState, e: Enemy, auras: { area: Area; x: number; y: number; r: number }[], ev: SimEvent[]): number {
  if (!auras.some((a) => a.area === e.area && within(e, a.x, a.y, a.r))) return 1;
  if (e.tier !== 'boss') return 1 - SK.guojia.slow;
  if (s.tick % TPS === 0) ev.push({ e: 'resist', enemy: e.id, x: e.x, y: e.y });
  return 1 - SK.guojia.slow * BALANCE.boss.controlFactor;
}

function moveEnemies(s: SimState, ev: SimEvent[]) {
  const auras = s.units
    .filter((u) => u.cell >= 0 && unitDef(u).skill === 'guojia')
    .map((u) => ({ area: unitArea(u), ...cellPos(geoOf(s), u.team, u.cell), r: unitRange(unitDef(u)) }));
  const keep: Enemy[] = [];
  const hex = s.mode === 'hex' ? hexField(s, GEOHEX.hex!) : null;
  for (const e of s.enemies) {
    if (e.reviveTicks) {
      // 병마용: crumbled on the road, rising again with a share of its HP
      if (--e.reviveTicks === 0) {
        e.hp = Math.max(1, Math.round(e.maxHp * (e.kind === 'jiangshi' ? BALANCE.yokai.jiangshi.revive : BALANCE.terracotta.revive)));
        ev.push({ e: 'crumble', enemy: e.id, x: e.x, y: e.y, rise: true });
      }
      keep.push(e);
      continue;
    }
    if (e.amp) ampTick(e);
    if (unstoppable(e) || s.rush) ((e.stunTicks = 0), (e.slowTicks = 0), (e.backTicks = 0), (e.mazeTicks = 0)); // 혼돈 / 백택 / 누에: nothing holds it
    if (e.stunTicks) {
      e.stunTicks--; // stunned / frozen: does not move
      keep.push(e);
      continue;
    }
    let speed = enemySpeed(e) * (s.rush ? AUG.rushSpeed : 1);
    if (e.slowTicks > 0) {
      speed *= 1 - e.slow;
      e.slowTicks--;
    }
    if (auras.length) speed *= auraSlow(s, e, auras, ev);
    if (e.mazeTicks) {
      e.mazeTicks--;
      speed *= 1 - CB.zhinang.slow; // 팔진도
    }
    if (e.backTicks) {
      e.backTicks--; // 위의 모사: back along the road (not past its start)
      speed = -Math.min(speed, e.dist);
    }
    let through: boolean;
    if (hex) through = hexMove(s, e, speed, ev);
    else {
      const from = e.dist;
      e.dist += speed;
      if (speed > 0 && s.my?.stele?.length) steleHold(s, e, from); // (광개토대왕릉비: held behind the stele)
      const p = pointAt(geoOf(s).paths[e.side], e.dist);
      e.x = p.x;
      e.area = p.area;
      e.y = p.y;
      through = e.dist >= geoOf(s).paths[e.side].length;
    }
    if (through) {
      const full = e.leak ?? BALANCE.castle.damageByEnemyTier[e.tier];
      let damage = e.guarded && e.tier !== 'boss' ? Math.ceil(full * (1 - SK.zhoutai.guard)) : full; // 주태
      if (e.loyal) damage = Math.ceil(damage * (1 - CB.zhongchen.leak)); // 강동의 충신
      if (e.ig) damage = Math.ceil(damage * (1 - e.ig)); // 용린 마갑
      if (s.ag) damage = Math.ceil(damage * augLeak(s, e, ev)); // 증강 개인: curses, 역린
      if (s.castles) s.castles[e.side] = Math.max(0, s.castles[e.side] - damage); // 2인 경쟁: that player's castle
      else s.castleHp = Math.max(0, s.castleHp - damage);
      s.leaks++;
      ev.push({ e: 'leak', damage, side: e.side, tier: e.tier });
    } else keep.push(e);
  }
  s.enemies = keep;
  if (s.castles) {
    // 2인 경쟁: every castle that reached 0 this tick falls together (both at once = 무승부)
    for (const t of teamIds(s)) if (s.castles[t] <= 0 && !hasFallen(s, t)) fall(s, t);
  } else if (s.castleHp <= 0) s.phase = 'lost';
}

/**
 * 축성: one tick of an enemy's walk on the hex field (speed < 0: back the way it came). Hex centre to hex centre along
 * the castle field; cut off from the castle it walks to the nearest blocker and strikes it once a second (its castle
 * damage x BALANCE.hex.atkMult) until that wall falls / unit dies or a way opens. True when it reached the castle.
 */
function hexMove(s: SimState, e: Enemy, speed: number, ev: SimEvent[]): boolean {
  const h = GEOHEX.hex!;
  const f = hexField(s, h);
  if (e.hc === undefined) {
    const c = hexAt(h, e.x, e.y); // (split children, 청동 형제: from where they appear)
    e.hc = c >= 0 && !f.blocked[c] ? c : h.spawnCell;
  }
  if (speed < 0) {
    const p = hexAlong(s, h, GEOHEX.castle, e, speed);
    e.x = p.x;
    e.y = p.y;
    e.dist += speed;
    const c = hexAt(h, p.x, p.y);
    if (c >= 0 && !f.blocked[c]) e.hc = c;
    delete e.atk;
    return false;
  }
  if (e.atk !== undefined) {
    const at = e.pc ?? e.hc;
    if (at >= 0 && f.castle[at] < 0 && f.target[at] === e.atk) {
      if (s.tick >= (e.atkAt ?? 0)) blow(s, e, e.atk, ev);
      return false;
    }
    delete e.atk; // a way opened, or its target is gone: walk on
  }
  let left = speed;
  for (let guard = 0; guard < 4; guard++) {
    const p = e.hc === -2 ? GEOHEX.castle : h.cells[e.hc];
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > left) {
      e.x += (dx / d) * left;
      e.y += (dy / d) * left;
      e.dist += left;
      return false;
    }
    e.x = p.x;
    e.y = p.y;
    e.dist += d;
    left -= d;
    if (e.hc === -2) return true;
    // on a hex centre: the next step
    e.pc = e.hc;
    if (f.castle[e.hc] === 0) {
      e.hc = -2;
      continue;
    }
    const nx = nextHex(h, f, e.hc);
    if (nx >= 0) {
      e.hc = nx;
      continue;
    }
    if (f.block[e.hc] === 0) {
      // cut off, next to a blocker: strike it (the first blow at once)
      e.atk = f.target[e.hc];
      e.atkAt = s.tick;
    }
    return false;
  }
  return false;
}

/** 축성: an enemy strikes the wall / unit on `cell`; a wall at 0 falls, a unit at 0 dies (it is gone). */
function blow(s: SimState, e: Enemy, cell: number, ev: SimEvent[]) {
  e.atkAt = s.tick + TPS;
  const dmg = (e.leak ?? BALANCE.castle.damageByEnemyTier[e.tier]) * BALANCE.hex.atkMult;
  const w = s.walls?.find((x) => x.cell === cell);
  if (w) {
    w.hp = Math.max(0, w.hp - dmg);
    ev.push({ e: 'blow', enemy: e.id, cell, dmg, hp: w.hp });
    if (w.hp <= 0) {
      s.walls = s.walls!.filter((x) => x !== w);
      ev.push({ e: 'wallDown', cell });
    }
    return;
  }
  const u = s.units.find((x) => x.cell === cell);
  if (!u) return;
  u.hp = Math.max(0, (u.hp ?? unitMaxHp(u)) - dmg);
  ev.push({ e: 'blow', enemy: e.id, cell, unit: u.id, dmg, hp: u.hp });
  if (u.hp <= 0) {
    s.units = s.units.filter((x) => x !== u);
    ev.push({ e: 'unitDown', unit: u.id, def: u.def, cell, team: u.team });
  }
}

/**
 * 2인 경쟁: a player's castle fell (or they surrendered / left): they play no more, their road empties. The first fall
 * decides the game - the other player wins; both on the same tick = 무승부 (-1). The game ends when nobody stands.
 */
function fall(s: SimState, team: TeamId) {
  if (!s.fellAt || hasFallen(s, team)) return;
  s.fellAt[team] = s.tick;
  s.enemies = s.enemies.filter((e) => e.side !== team);
  const standing = teamIds(s).filter((t) => !hasFallen(s, t));
  if (s.vsWinner === undefined) s.vsWinner = standing.length === 1 ? standing[0] : -1;
  else if (s.vsWinner !== -1 && s.fellAt.every((t) => t === s.tick)) s.vsWinner = -1; // both this same tick
  if (!standing.length) s.phase = 'lost';
}

// ---------------------------------------------------------------- step

/**
 * Advance one tick. Commands are applied first, in the given order
 * (a lockstep layer must deliver them in the same order on every peer).
 */
export function step(s: SimState, commands: readonly Command[] = []): SimEvent[] {
  const ev: SimEvent[] = [];
  if (s.phase === 'lost' || s.phase === 'won') return ev;
  if (s.duel) return stepDuel(s, commands, ev); // 일기토: the world stands still (s.tick too)
  if (s.tick === 0 && s.phase === 'prep' && !s.ag) giveStartGold(s, 1, ev); // round 1's start gold: as the game starts, for the prep
  for (const c of commands) applyCommand(s, c, ev);
  if (ASSIST.on && s.phase === 'running') for (const u of s.units) if (u.cell >= 0) assistAdd(ASSIST.field, u.def, 1); // (기여 analysis: field time)
  if (!s.ag) {
    enterRewards(s);
    updateTrios(s, ev); // the field changes by commands (and sandbox edits): check every tick
    updateCombos(s, ev);
    if (s.mr) mythTick(s, ev); // 신화: windows, 제갈량's draws, 조조's 위
    updateRealms(s, ev);
  }

  if (s.phase === 'prep') {
    // 증강 개인: round 1 waits for the general's pick (a room's clock does not pause for the pick screen), at most
    // AUG.genSeconds past the prep - then 황충 (augRound)
    const picking = s.ag !== undefined && !s.ag.gen && s.tick < prepTicks(s) + secs(AUG.genSeconds);
    if (s.tick >= prepTicks(s) && !s.prepHold && !picking) {
      s.phase = 'running';
      startRound(s, ev);
    }
  } else if (
    s.round < lastRound(s) &&
    ((s.roundTick >= roundSeconds(s) * TPS && s.round !== BALANCE.rounds.clearRound) ||
      (s.advanceAt >= 0 && s.tick >= s.advanceAt && (s.mode !== 'vs' || s.roundTick >= Math.round(BALANCE.rounds.vsMinSeconds * TPS)))) &&
    !vsPaused(s)
  ) {
    // the round's time is up, or its wave was cleared a moment ago (auto-advance); round 60 (추악) has no time
    // limit: it ends when its wave is gone (the CLEAR), then the 몽고군 come
    startRound(s, ev);
  }

  if (s.phase === 'running') {
    spawn(s);
    moveEnemies(s, ev);
    if (s.phase === 'running') wukongActs(s, ev);
    if (s.phase === 'running') shanhaiActs(s, ev);
    if (s.phase === 'running') yokaiActs(s, ev);
    if (s.phase === 'running') {
      if (s.ag) {
        augTick(s, ev); // 증강 개인: the general's volleys, its augments
        s.enemies = s.enemies.filter((e) => e.hp > 0 || (e.reviveTicks ?? 0) > 0); // (the dead go, as after unitsAct)
      }
      else unitsAct(s, ev);
    }
    if (s.phase === 'running' && !s.ag) comboActs(s, ev); // 조합 timers
    // 적벽대화: the fire wave on its clock
    if (s.phase === 'running' && (s.chibiAt ?? -1) >= 0 && s.tick >= s.chibiAt!) {
      s.chibiAt = s.chibiAt! + secs(BALANCE.realm.fire.every);
      chibiWave(s, ev);
    }
    // 2인 경쟁: each player's own 적벽대화 on their own road
    if (s.phase === 'running' && s.chibiVs)
      for (const t of teamIds(s))
        if (s.chibiVs[t] >= 0 && s.tick >= s.chibiVs[t]) {
          s.chibiVs[t] += secs(BALANCE.realm.fire.every);
          chibiWave(s, ev, t);
        }
    s.roundTick++;
    fieldTime(s);
    if (s.ag && !s.rush && !s.cleared && s.round === BALANCE.rounds.clearRound && s.roundTick >= AUG.rushRounds * roundSeconds(s) * TPS) s.rush = true; // 증강 개인: the safety net
    if (s.phase === 'running' && s.round === BALANCE.rounds.total && waveGone(s) && s.ir && s.conq === undefined) {
      s.conq = clockOf(s); // 무한도전: 완전 정복 (the records), the endless rounds come next
      ev.push({ e: 'conquer' });
    }
    if (s.phase === 'running' && s.round === lastRound(s) && waveGone(s)) {
      s.phase = 'won'; // round 110 (old rules) / the last endless round: the end of the game
    }
    // round 60 survived (추악's wave gone, castle standing): a CLEAR; the game goes on
    if (s.phase === 'running' && !s.cleared && s.round === BALANCE.rounds.clearRound && waveGone(s)) {
      s.cleared = true;
      ev.push({ e: 'cleared', round: s.round });
    }
    // auto-advance: every enemy of the round spawned and gone -> the next round after a short pause
    if (s.phase === 'running' && s.round < lastRound(s) && s.advanceAt < 0 && waveGone(s))
      s.advanceAt = s.tick + Math.round(BALANCE.rounds.advanceSeconds * TPS);
    // 2인 경쟁: the race: as soon as EITHER player still standing has cleared this round's wave, the next round comes
    // for both (round 60 keeps its rule: it ends when everything is gone)
    if (s.phase === 'running' && s.mode === 'vs' && s.round < lastRound(s) && s.round !== BALANCE.rounds.clearRound && s.advanceAt < 0 && s.waveSpawned >= s.wave.length) {
      const first = teamIds(s).filter((t) => !hasFallen(s, t) && vsWaveLeft(s, t) === 0);
      if (first.length) {
        s.advanceAt = s.tick + Math.round(BALANCE.rounds.advanceSeconds * TPS);
        ev.push({ e: 'raceClear', team: first.length > 1 ? -1 : first[0], round: s.round });
      }
    }
  }
  if (s.ag) augFlush(s, ev); // (증강 개인: secondary hits queued outside the general's tick - commands, rounds, leaks)
  s.tick++;
  // 일기토: it opens after this world tick (the next steps are the duel's)
  if (s.duelAt !== undefined && s.tick >= s.duelAt) {
    delete s.duelAt;
    if (s.phase === 'running') openDuel(s, ev);
  }
  return ev;
}

/** 일기토: the units' turn in a duel's own sim (src/sim/duel.ts). */
export const duelUnitsAct = (d: SimState, ev: SimEvent[]) => unitsAct(d, ev);

// ---------------------------------------------------------------- 2인 경쟁: the round race

/** Enemies of the current round still to deal with on a player's road (spawned and not yet killed or leaked, plus
 *  the ones still to come). A fallen player: 0. */
export function vsWaveLeft(s: SimState, team: TeamId): number {
  if (hasFallen(s, team) || s.round < 1) return 0;
  let n = s.wave.length - s.waveSpawned;
  for (const e of s.enemies) if (e.side === team && e.r === s.round) n++;
  return n;
}

/** Unfinished waves on a player's road: the rounds its enemies came in (the current one while it still spawns). */
export function vsBacklog(s: SimState, team: TeamId): number {
  if (hasFallen(s, team)) return 0;
  const rounds = new Set<number>();
  if (s.round >= 1 && s.waveSpawned < s.wave.length) rounds.add(s.round);
  for (const e of s.enemies) if (e.side === team && e.r !== undefined) rounds.add(e.r);
  return rounds.size;
}

/** No round may start: a player still on the road has too many unfinished waves (상대 정리 대기). */
export const vsPaused = (s: SimState): boolean => s.mode === 'vs' && teamIds(s).some((t) => vsBacklog(s, t) >= BALANCE.rounds.vsMaxBacklog);

/** Ticks of prep before round 1 (축성: hex.prepExtra seconds more, to lay the first walls). */
export const prepTicks = (s: { mode?: SimMode }): number => (BALANCE.rounds.prepSeconds + (s.mode === 'hex' ? BALANCE.hex.prepExtra : 0)) * TPS;

/** Ticks left in the current round (or prep). */
export function ticksLeft(s: SimState): number {
  if (s.phase === 'prep') return Math.max(0, prepTicks(s) - s.tick);
  if (s.advanceAt >= 0) {
    const left = Math.max(0, s.advanceAt - s.tick); // 다음 웨이브 countdown
    return s.mode === 'vs' ? Math.max(left, Math.round(BALANCE.rounds.vsMinSeconds * TPS) - s.roundTick) : left;
  }
  return Math.max(0, roundSeconds(s) * TPS - s.roundTick);
}

/** FNV-1a hash of the full state, for determinism checks / desync detection. */
// ---------------------------------------------------------------- 신화 (config/mythic.ts)

/** The unit whose hit is killing an enemy now (killed() asks: 관우's gates). */
let KILLER: Unit | undefined;
const MY = MYTH;
const ancient = (u: Unit) => unitDef(u).tier === MAX_TIER;

function mythState(s: SimState): MythState {
  const n = () => s.teams.map(() => 0);
  return (s.my ??= { made: n(), ids: s.teams.map(() => []), wei: s.teams.map(() => -1), draft: s.teams.map(() => null), charges: n(), chargeR: n() });
}

/** A mythic of that general on the team's field (제갈량: anywhere, the barracks too). */
export function mythOf(s: SimState, team: TeamId, id: string): Unit | undefined {
  return s.units.find((u) => u.team === team && u.myth && unitDef(u).skill === id && (u.cell >= 0 || id === 'zhugeliang'));
}

/** 조조's 천하통일 on for this player now. */
export const weiForced = (s: SimState, team: TeamId): boolean => (s.my?.wei[team] ?? -1) > s.tick;

/** The ancients a merge can use (not mythic yet). */
export const mythCands = (s: SimState, team: TeamId): Unit[] => s.units.filter((u) => u.team === team && !u.myth && ancient(u));

const mythRank = (u: Unit) => {
  const i = (MY.rank as readonly string[]).indexOf(unitDef(u).skill ?? '');
  return i < 0 ? 99 : i;
};

/** The 3 copies of the same general a merge keeping `keep` uses up (the barracks first, then the older; padlocked /
 *  center-locked ones never), or undefined when there are not 3. */
export function mythUsed(s: SimState, team: TeamId, keep: Unit): Unit[] | undefined {
  const pool = mythCands(s, team)
    .filter((o) => o !== keep && o.def === keep.def && !o.keep && !isLocked(s, o))
    .sort((a, b) => (a.slot >= 0 ? 0 : 1) - (b.slot >= 0 ? 0 : 1) || a.id - b.id);
  return pool.length >= MY.need - 1 ? pool.slice(0, MY.need - 1) : undefined;
}

/** The copy that stays (4 copies of one ancient): an awakened one first, then one on the field, then MYTH.rank. */
export function mythDefault(s: SimState, team: TeamId): Unit | undefined {
  return mythCands(s, team)
    .filter((u) => mythUsed(s, team, u))
    .sort((a, b) => Number(awakeOn(s, b)) - Number(awakeOn(s, a)) || (a.cell >= 0 ? 0 : 1) - (b.cell >= 0 ? 0 : 1) || mythRank(a) - mythRank(b) || a.id - b.id)[0];
}

/** Merge: `keep` becomes mythic, the 3 others are used up. */
function doMyth(s: SimState, team: TeamId, keep: Unit, ev: SimEvent[]): boolean {
  const used = mythUsed(s, team, keep);
  if (!used) return false;
  const all = [keep, ...used];
  if (all.some((o) => awakeOn(s, o))) keep.mAwk = 1; // the highest awakening of the 4
  const best = all.filter((o) => o.item && ITEM_BY_ID[o.item]).sort((a, b) => ITEM_BY_ID[b.item!].grade - ITEM_BY_ID[a.item!].grade || (a === keep ? -1 : b === keep ? 1 : 0))[0];
  if (best) keep.item = best.item;
  s.units = s.units.filter((x) => !used.includes(x));
  keep.myth = 1;
  keep.cooldown = 0;
  const m = mythState(s);
  m.made[team]++;
  const id = unitDef(keep).skill ?? '';
  if (!m.ids[team].includes(id)) m.ids[team].push(id);
  if (id === 'zhugeliang') ((m.charges[team] = MY.zhugeliang.charges), (m.chargeR[team] = s.round));
  ev.push({ e: 'mythic', team, unit: keep.id, def: keep.def, used: used.map((o) => o.def) });
  return true;
}

/** The bots' 신화 play: 제갈량's 3, the first (the highest tier). (The merge itself is automatic.) */
export function mythBotCommand(s: SimState, team: TeamId, seat: Seat): Command | undefined {
  return s.mr && s.my?.draft[team] ? { t: 'mythPick', seat, i: 0 } : undefined;
}

/** Every tick: 4 copies of one ancient merge at once (the default copy stays), 제갈량's draw waiting too long. */
function mythTick(s: SimState, ev: SimEvent[]) {
  if (s.my?.stele?.length) steleTick(s, ev);
  for (const team of teamIds(s)) {
    if (!s.teams[team]) continue;
    if (mythCands(s, team).length >= MY.need) {
      let d: Unit | undefined;
      while ((d = mythDefault(s, team))) doMyth(s, team, d, ev); // (8 copies: two mythics)
    }
    const dr = s.my?.draft[team];
    if (dr && s.tick >= dr.until) draftPick(s, team, 0, ev);
  }
}

function mythCommand(s: SimState, c: Extract<Command, { t: 'mythPick' }>, team: TeamId, ev: SimEvent[]) {
  if (!s.mr) return reject(ev, c.seat, '신화가 없는 게임이에요');
  const m = mythState(s);
  switch (c.t) {
    case 'mythPick':
      if (!m.draft[team]) return;
      return draftPick(s, team, c.i | 0, ev);
  }
}

/** 제갈량's 천기누설: a draw rolls 3 (the highest tier first: the default) and waits for the pick. */
function draftDraw(s: SimState, team: TeamId, ev: SimEvent[]) {
  const m = mythState(s);
  s.teams[team].coins -= BALANCE.draw.cost;
  const opts: string[] = [];
  for (let i = 0; i < MY.zhugeliang.options; i++) {
    if (s.daily !== undefined) opts.push(rollDrawDef(keyed(s.daily, 'draft', team, (s.dailyN ??= s.teams.map(() => 0))[team], i)));
    else opts.push(drawFor(s, team));
  }
  if (s.dailyN) s.dailyN[team]++;
  opts.sort((a, b) => getDef(b).tier - getDef(a).tier);
  m.charges[team]--;
  m.draft[team] = { opts, until: s.tick + secs(MY.pickSeconds) };
  s.stats.draws[team]++;
  ev.push({ e: 'mythDraft', team, opts });
}

function draftPick(s: SimState, team: TeamId, i: number, ev: SimEvent[]) {
  const m = mythState(s);
  const dr = m.draft[team];
  if (!dr) return;
  const def = dr.opts[Math.max(0, Math.min(dr.opts.length - 1, i))];
  m.draft[team] = null;
  giveUnit(s, team, def);
  ev.push({ e: 'draw', team, def });
}

/** 여포's 적토마 질주: one of his attacks hits every enemy in his range of where he rides. */
function mythVictims(s: SimState, def: UnitDef, area: Area, pos: { x: number; y: number }, range: number, victims: [Enemy, number][]): [Enemy, number][] {
  if (def.skill !== 'lubu') return victims;
  const out = [...victims];
  for (const e of enemiesNear(s, area, pos.x, pos.y, range)) if (!out.some((v) => v[0] === e)) out.push([e, 1]);
  return out;
}

/** Per tick, before its attack: the timed mythic skills (조조, 노부나가, 광개토대왕's charge). */
function mythAct(s: SimState, u: Unit, def: UnitDef, ev: SimEvent[]) {
  const id = def.skill;
  if (id === 'lubu' && s.m2) {
    lubuRide(s, u);
    return;
  }
  if (id === 'caocao') {
    u.mAt ??= s.tick + secs(3);
    if (s.tick >= u.mAt && s.enemies.some((e) => e.hp > 0)) {
      mythState(s).wei[u.team] = s.tick + secs(MY.caocao.sec);
      u.mAt = s.tick + secs(MY.caocao.every);
      const p = cellPos(geoOf(s), u.team, u.cell);
      ev.push({ e: 'mythSkill', unit: u.id, id, x: p.x, y: p.y, r: MY.caocao.sec });
    }
  } else if (id === 'nobunaga') {
    u.mAt ??= s.tick + secs(5);
    const p = cellPos(geoOf(s), u.team, u.cell);
    if (s.tick >= u.mAt && enemiesNear(s, unitArea(u), p.x, p.y, unitRangeOf(s, u, def)).length) {
      u.mOn = s.tick + secs(MY.nobunaga.sec);
      u.mAt = s.tick + secs(MY.nobunaga.every);
      ev.push({ e: 'mythSkill', unit: u.id, id, x: p.x, y: p.y, r: MY.nobunaga.sec });
    }
    if ((u.mOn ?? 0) > s.tick && s.tick % MY.nobunaga.gap === 0) {
      const r2 = MY.nobunaga.r * MY.nobunaga.r;
      const trio = [u, ...s.units
        .filter((o) => o !== u && o.team === u.team && o.cell >= 0 && unitDef(o).skill && !o.sealTicks)
        .map((o) => ({ o, q: cellPos(geoOf(s), o.team, o.cell) }))
        .map(({ o, q }) => ({ o, d: (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y) }))
        .filter((x) => x.d <= r2)
        .sort((a, b) => a.d - b.d || a.o.id - b.o.id)
        .slice(0, 2)
        .map((x) => x.o)];
      const shooter = trio[(s.tick / MY.nobunaga.gap) % trio.length];
      attack(s, shooter, unitDef(shooter), ev);
    }
  } else if (id === 'xiangyu') {
    // 역발산: the strongest enemy in range hurled back up the road; the landing hurts what is there (a boss: a heavy blow)
    u.mAt ??= s.tick + secs(3);
    if (s.tick < u.mAt) return;
    const p = cellPos(geoOf(s), u.team, u.cell);
    const near = enemiesNear(s, unitArea(u), p.x, p.y, unitRangeOf(s, u, def));
    if (!near.length) return;
    u.mAt = s.tick + secs(MY.xiangyu.every);
    const base = hitBase(s, u, def) * MY.xiangyu.mult;
    const boss = near.find((e) => e.tier === 'boss' || unstoppable(e));
    if (boss) {
      ev.push({ e: 'mythSkill', unit: u.id, id, x: boss.x, y: boss.y, r: 0 });
      hit(s, u, def, base, boss, MY.xiangyu.bossMult / MY.xiangyu.mult, false, ev);
      return;
    }
    const t = near.reduce((a, e) => (e.maxHp > a.maxHp || (e.maxHp === a.maxHp && e.dist > a.dist) ? e : a));
    const x0 = t.x, y0 = t.y;
    knockback(s, t, MY.xiangyu.throw, ev);
    const landed = enemiesNear(s, t.area, t.x, t.y, MY.xiangyu.r);
    ev.push({ e: 'mythSkill', unit: u.id, id, x: t.x, y: t.y, r: MY.xiangyu.r, pts: [x0, y0, ...landed.flatMap((e) => [e.x, e.y])] });
    for (const e of landed) hit(s, u, def, base, e, 1, false, ev);
  } else if (id === 'sejong') {
    // 훈민정음: every `every` s a volley of hangul letters on his zone's road, one every `gap` ticks, in turn
    const SJ = MY.sejong;
    u.mAt ??= s.tick + secs(4);
    if (s.tick >= u.mAt && u.cell >= 0 && steleRoad(s, u).length) {
      u.mOn = s.tick + SJ.letters * SJ.gap;
      u.mAt = s.tick + secs(SJ.every);
      const p = cellPos(geoOf(s), u.team, u.cell);
      ev.push({ e: 'mythSkill', unit: u.id, id, x: p.x, y: p.y, n: -1 });
    }
    const left = (u.mOn ?? 0) - s.tick;
    if (left > 0 && left % SJ.gap === 0) {
      const road = steleRoad(s, u).sort((a, b) => a.id - b.id);
      if (road.length) {
        const k = SJ.letters - left / SJ.gap;
        const e = road[(k * 7) % road.length];
        hit(s, u, def, hitBase(s, u, def), e, SJ.mult, false, ev);
        addAmp(e, 'myth:sejong', SJ.amp, secs(SJ.ampSec));
        ev.push({ e: 'mythSkill', unit: u.id, id, x: e.x, y: e.y, n: k });
      }
    }
  } else if (id === 'gwanggaeto' && s.m2) {
    steleAct(s, u, ev);
  } else if (id === 'gwanggaeto' && s.tick % 10 === 0) {
    // 영토 확장 (rule < v5): enemies on his land (his road around the spot nearest him) slowed and hurt more by everyone
    const land = gwLand(s, u);
    if (!land) return;
    for (const e of s.enemies) {
      if (e.hp <= 0 || e.area !== land.area || e.side !== land.side || e.dist < land.from || e.dist > land.to) continue;
      applyControl(e, MY.gwanggaeto.slow, 12, ev);
      addAmp(e, 'myth:gwanggaeto', MY.gwanggaeto.amp * (e.tier === 'boss' ? 0.5 : 1), 12);
    }
    if (s.tick % 60 === 0) {
      const p = cellPos(geoOf(s), u.team, u.cell);
      ev.push({ e: 'mythSkill', unit: u.id, id, x: p.x, y: p.y, n: land.to - land.from });
    }
  }
}

const ST = MY.stele;
/** Held back / stunned by a stele: not bosses, legends or the unstoppable (they take the impact in full). */
const steleBig = (e: Enemy) => e.tier === 'boss' || e.tier === 'legend' || unstoppable(e);
/** The enemies on 광개토대왕's road in his zone (his side, his area). */
const steleRoad = (s: SimState, u: Unit) => {
  const side = sideOf(s, u), area = unitArea(u);
  return s.enemies.filter((e) => e.hp > 0 && !e.reviveTicks && e.area === area && (s.mode === 'hex' || e.side === side));
};

/** 광개토대왕릉비, per tick for each mythic 광개토대왕 on the field: the gauge (time) and, full, the call. */
function steleAct(s: SimState, u: Unit, ev: SimEvent[]) {
  if (u.cell < 0 || isCenterCell(u.cell)) return;
  const road = steleRoad(s, u);
  if (!road.length) return;
  u.mG = Math.min(ST.need, (u.mG ?? 0) + ST.perSec / TPS);
  if (u.mG < ST.need || s.tick - (u.mF ?? -1e9) < secs(ST.minGap) || s.my?.stele?.some((t) => t.unit === u.id)) return;
  // the aim: the enemy with the most others (an elite / boss counts 3) within the impact radius
  const r2 = ST.r * ST.r;
  let best: Enemy | undefined;
  let bestScore = -1;
  for (const c of road) {
    let sc = 0;
    for (const o of road) {
      const dx = o.x - c.x, dy = o.y - c.y;
      if (dx * dx + dy * dy <= r2) sc += ELITE_UP.includes(o.tier) ? 3 : 1;
    }
    if (sc > bestScore || (sc === bestScore && c.id < best!.id)) ((best = c), (bestScore = sc));
  }
  const c = best!;
  const warn = secs(ST.warn);
  let dist = -1, x = c.x, y = c.y;
  if (s.mode !== 'hex') {
    // where it will be when the stele lands (its walk over the warning), on its own road
    const path = geoOf(s).paths[c.side];
    dist = Math.min(path.length - 0.5, c.dist + enemySpeed(c) * warn * (c.slowTicks > 0 ? 1 - c.slow : 1));
    const q = pointAt(path, dist);
    ((x = q.x), (y = q.y));
  }
  u.mG = 0;
  u.mF = s.tick;
  const t: Stele = { team: u.team, unit: u.id, side: s.mode === 'hex' ? 0 : c.side, area: unitArea(u), dist, x, y, at: s.tick, land: s.tick + warn, until: s.tick + warn + secs(ST.block) };
  (mythState(s).stele ??= []).push(t);
  ev.push({ e: 'mythSkill', unit: u.id, id: 'gwanggaeto', x, y, r: ST.r, n: 1 });
}

/** A kill in a mythic 광개토대왕's zone fills his gauge. */
function steleKill(s: SimState, e: Enemy) {
  for (const u of s.units) {
    if (!u.myth || u.cell < 0 || unitArea(u) !== e.area || unitDef(u).skill !== 'gwanggaeto') continue;
    if (s.mode !== 'hex' && e.side !== sideOf(s, u)) continue;
    u.mG = Math.min(ST.need, (u.mG ?? 0) + (e.tier === 'boss' ? ST.perBoss : ELITE_UP.includes(e.tier) ? ST.perElite : ST.perKill));
  }
}

/** The steles: the landing (impact, knock-up), the standing (the roadblock: moveEnemies), the crumbling. */
function steleTick(s: SimState, ev: SimEvent[]) {
  const list = s.my!.stele!;
  for (const t of [...list]) {
    const u = s.units.find((x) => x.id === t.unit);
    const def = u ? unitDef(u) : undefined;
    if (!t.landed && s.tick >= t.land) {
      t.landed = 1;
      ev.push({ e: 'mythSkill', unit: t.unit, id: 'gwanggaeto', x: t.x, y: t.y, r: ST.r, n: 2 });
      if (u && def) {
        const base = hitBase(s, u, def);
        for (const e of enemiesNear(s, t.area, t.x, t.y, ST.r)) {
          const big = steleBig(e);
          const d = Math.sqrt((e.x - t.x) * (e.x - t.x) + (e.y - t.y) * (e.y - t.y));
          hit(s, u, def, base, e, big ? ST.impact * ST.bossMult : ST.impact * (1 - (1 - ST.fall) * Math.min(1, d / ST.r)), false, ev);
          if (!big && e.hp > 0) applyControl(e, 1, secs(ST.stun), ev, 'stun');
        }
      }
    }
    if (s.tick >= t.until) {
      list.splice(list.indexOf(t), 1);
      ev.push({ e: 'mythSkill', unit: t.unit, id: 'gwanggaeto', x: t.x, y: t.y, r: ST.crumbleR, n: 3 });
      if (u && def) {
        const base = hitBase(s, u, def);
        for (const e of enemiesNear(s, t.area, t.x, t.y, ST.crumbleR)) hit(s, u, def, base, e, ST.crumble, false, ev);
      }
    }
  }
}

/** The roadblock: a landed stele on this enemy's path holds a normal enemy that would walk past it (it piles up just
 *  behind, taking + blockAmp); only its walk after spawning is held, never its spawn. */
function steleHold(s: SimState, e: Enemy, from: number) {
  if (steleBig(e)) return;
  for (const t of s.my!.stele!) {
    if (!t.landed || t.dist < 0 || t.side !== e.side || from >= t.dist) continue;
    const stop = Math.max(from, t.dist - 0.35);
    if (e.dist > stop) e.dist = stop;
    if (t.dist - e.dist < 0.9) addAmp(e, 'myth:stele', ST.blockAmp, 10);
  }
}

/** 관우's gates, 광개토대왕's land, 제갈량's charges: as a round ends. */
function mythRoundEnd(s: SimState, ev: SimEvent[]) {
  const m = s.my!;
  for (const u of s.units) {
    if (!u.myth) continue;
    const id = unitDef(u).skill;
    if (id === 'guanyu' && s.round >= 1) {
      if (u.mGateR === s.round && u.cell >= 0) {
        u.mGate = (u.mGate ?? 0) + 1;
        if (u.mGate >= MY.guanyu.gates) {
          u.mGate = 0;
          u.mLvl = Math.min(MY.guanyu.levels, (u.mLvl ?? 0) + 1);
        }
        const p = cellPos(geoOf(s), u.team, u.cell);
        ev.push({ e: 'mythSkill', unit: u.id, id, x: p.x, y: p.y, n: u.mGate || MY.guanyu.gates });
      } else u.mGate = 0;
    } else if (id === 'gwanggaeto' && !s.m2 && s.round >= 1 && u.cell >= 0) u.mL = (u.mL ?? 0) + 1; // (영토 확장: a tile more)
  }
  for (const team of teamIds(s)) {
    if (mythOf(s, team, 'zhugeliang') && s.round + 1 - m.chargeR[team] >= MY.zhugeliang.every) {
      m.charges[team] = MY.zhugeliang.charges;
      m.chargeR[team] = s.round + 1;
    }
  }
}

/** 관우's 오관참육장 / 육항's burst / 주유's spreading fire, as an enemy dies. */
function mythKilled(s: SimState, e: Enemy, ev: SimEvent[]) {
  if (s.m2) steleKill(s, e);
  const ks = KILLER?.myth ? unitDef(KILLER).skill : undefined;
  if (ks === 'guanyu' && ELITE_UP.includes(e.tier)) KILLER!.mGateR = s.round;
  if (e.lk !== undefined) {
    // 육항's 양육지교: its own max HP turned on the enemies around it (a marked one among them bursts in turn)
    const lk = mythOf(s, e.lk, 'lukang');
    const near = lk ? enemiesNear(s, e.area, e.x, e.y, MY.lukang.r).filter((o) => o !== e) : [];
    if (lk && near.length) {
      const dmg = Math.min(e.maxHp * (s.m2 ? MY.lukang5 : MY.lukang.pct), hitBase(s, lk, unitDef(lk)) * MY.lukang.cap); // (at most his own hit)
      ev.push({ e: 'mythSkill', unit: lk.id, id: 'lukang', x: e.x, y: e.y, r: MY.lukang.r, pts: near.flatMap((o) => [o.x, o.y]) });
      delete e.lk;
      for (const o of near) burn(s, o, dmg * (o.tier === 'boss' ? MY.lukang.boss : 1), lk.team, lk.def, ev);
    }
  }
  if (e.zy !== undefined && (e.burnTicks ?? 0) > 0 && e.burnDps) {
    const z = mythOf(s, e.zy, 'zhouyu');
    if (!z) return;
    const near = enemiesNear(s, e.area, e.x, e.y, MY.zhouyu.r).filter((o) => o !== e);
    if (!near.length) return;
    const cap = hitBase(s, z, unitDef(z)) * MY.zhouyu.dps * MY.zhouyu.cap;
    const k = MY.zhouyu.spread * (1 + Math.min(MY.zhouyu.nearMax, MY.zhouyu.perNear * near.length));
    for (const o of near) {
      const dps = Math.min(cap, e.burnDps * k) * (o.tier === 'boss' ? MY.zhouyu.boss : 1);
      if (dps > (o.burnDps ?? 0)) ((o.burnDps = dps), (o.burnDef = z.def), (o.burnTeam = e.zy));
      o.burnTicks = Math.max(o.burnTicks ?? 0, secs(MY.zhouyu.sec));
      o.zy = e.zy;
    }
    ev.push({ e: 'mythSkill', unit: z.id, id: 'zhouyu', x: e.x, y: e.y, pts: near.flatMap((o) => [o.x, o.y]), r: MY.zhouyu.r });
  }
}

/** A mythic's own factor on one hit: 겐신's 의 (the target's HP); 주유 sets it burning, 육항 marks it. */
function mythHit(s: SimState, u: Unit, def: UnitDef, e: Enemy, base: number): number {
  switch (def.skill) {
    case 'kenshin': {
      // its HP against the enemies around (the median max HP of his area's: a normal enemy of the wave ~1)
      const hp = s.enemies.filter((o) => o.hp > 0 && o.area === e.area).map((o) => o.maxHp).sort((x, y) => x - y);
      const k = MY.kenshin.perHp * (e.maxHp / Math.max(1, hp[hp.length >> 1] ?? e.maxHp) - 1);
      return 1 + Math.min(e.tier === 'boss' ? MY.kenshin.bossCap : MY.kenshin.cap, k);
    }
    case 'zhouyu': {
      const dps = base * MY.zhouyu.dps * (e.tier === 'boss' ? MY.zhouyu.boss : 1);
      if (dps >= (e.burnDps ?? 0)) ((e.burnDps = dps), (e.burnDef = u.def), (e.burnTeam = u.team));
      e.burnTicks = Math.max(e.burnTicks ?? 0, secs(MY.zhouyu.sec));
      e.zy = u.team;
      return 1;
    }
    case 'lukang':
      e.lk = u.team; // 양육지교: it bursts when it dies
      return 1;
    default:
      return 1;
  }
}

/** The mythic damage factors on everything he deals: 관우's levels. */
function mythMult(u: Unit, def: UnitDef): number {
  switch (def.skill) {
    case 'guanyu':
      return 1 + MY.guanyu.atk * (u.mLvl ?? 0);
    default:
      return 1;
  }
}

/** A road (path `side`)'s stretch in `area`: the first and last distance on it there (cached per map). */
const SPANS = new Map<string, { from: number; to: number } | null>();
function roadSpan(geo: MapGeo, side: number, area: Area): { from: number; to: number } | null {
  const key = `${geo.cellCount}:${geo.width}:${side}:${area}`;
  if (!SPANS.has(key)) {
    const path = geo.paths[side];
    let from = -1, to = -1;
    if (path) {
      const len = path.cum[path.cum.length - 1];
      for (let d = 0; d <= len; d += 0.25) if (pointAt(path, d).area === area) ((from = from < 0 ? d : from), (to = d));
    }
    SPANS.set(key, from < 0 ? null : { from, to });
  }
  return SPANS.get(key)!;
}
/** The side of the road a zone unit fights on. */
const sideOf = (s: SimState, u: Unit) => (oneRoad(s.mode) ? 0 : u.team);

/** 광개토대왕's land: his road's stretch around the spot nearest him, MYTH.gwanggaeto.start + mL tiles each way. */
export function gwLand(s: SimState, u: Unit): { side: number; area: Area; from: number; to: number } | undefined {
  if (u.cell < 0 || isCenterCell(u.cell)) return undefined;
  const geo = geoOf(s);
  const side = sideOf(s, u);
  const area = unitArea(u);
  const span = roadSpan(geo, side, area);
  if (!span) return undefined;
  const p = cellPos(geo, u.team, u.cell);
  let best = span.from, bd = Infinity;
  for (let d = span.from; d <= span.to; d += 0.25) {
    const q = pointAt(geo.paths[side], d);
    const dd = (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y);
    if (dd < bd) ((bd = dd), (best = d));
  }
  const w = Math.min(MY.gwanggaeto.max, MY.gwanggaeto.start + (u.mL ?? 0));
  return { side, area, from: Math.max(span.from, best - w), to: Math.min(span.to, best + w) };
}

/** 신화 여포 (v2), per tick: up and down his stretch of the road, or - `follow` or fewer enemies on it - after the strongest
 *  of them (max HP), faster; his place is kept on the unit (rD), so he never jumps. */
function lubuRide(s: SimState, u: Unit) {
  if (u.cell < 0 || isCenterCell(u.cell)) return;
  const geo = geoOf(s);
  const side = sideOf(s, u);
  const area = unitArea(u);
  const span = roadSpan(geo, side, area);
  if (!span) return;
  const v = (span.to - span.from) / secs(MY.lubu.lap);
  const r = { d: u.rD ?? span.from, dir: u.rDir };
  const on = s.enemies.filter((e) => e.hp > 0 && !e.reviveTicks && e.side === side && e.area === area && e.dist >= span.from && e.dist <= span.to);
  rideStep(r, span.from, span.to, v, on, MY.lubu.follow, MY.lubu.chase);
  u.rD = r.d;
  u.rDir = r.dir;
}

/** One tick of 적토마 질주 (신화 여포; 증강 개인's 인중여포 rides the same way): up and down [from, to] at v a tick, or -
 *  with 1..follow enemies on it - after the strongest of them (max HP) at chase x v. `r`: the rider (road distance d,
 *  direction dir), changed in place. */
export function rideStep(r: { d: number; dir?: number }, from: number, to: number, v: number, on: readonly { dist: number; maxHp: number; id: number }[], follow: number, chase: number) {
  if (on.length && on.length <= follow) {
    const t = on.reduce((a, e) => (e.maxHp > a.maxHp || (e.maxHp === a.maxHp && e.id < a.id) ? e : a));
    const d = t.dist - r.d;
    const step = v * chase;
    r.d += Math.abs(d) <= step ? d : Math.sign(d) * step;
    r.dir = d >= 0 ? 1 : -1;
    return;
  }
  r.dir ??= 1;
  r.d += r.dir * v;
  if (r.d >= to) ((r.d = to), (r.dir = -1));
  else if (r.d <= from) ((r.d = from), (r.dir = 1));
}

/** Where a unit fights from: its cell; 신화 등애 from the enemies' entrance of his road; 신화 여포 where he rides. */
export function unitPos(s: SimState, u: Unit): { x: number; y: number } {
  if (u.myth && s.mr && s.mode !== 'duel' && u.cell >= 0 && !isCenterCell(u.cell) && unitDef(u).skill === 'lubu') {
    const geo = geoOf(s);
    const side = sideOf(s, u);
    const span = roadSpan(geo, side, unitArea(u));
    if (span && s.m2 && u.rD !== undefined) {
      const q = pointAt(geo.paths[side], Math.max(span.from, Math.min(span.to, u.rD)));
      return { x: q.x, y: q.y };
    }
    if (span) {
      const lap = secs(MY.lubu.lap);
      const k = s.tick % (2 * lap);
      const f = k < lap ? k / lap : 2 - k / lap; // there and back
      const q = pointAt(geo.paths[side], span.from + (span.to - span.from) * f);
      return { x: q.x, y: q.y };
    }
  }
  if (u.myth && s.mr && s.mode !== 'duel' && u.cell >= 0 && !isCenterCell(u.cell) && unitDef(u).skill === 'dengai') {
    const path = geoOf(s).paths[oneRoad(s.mode) ? 0 : u.team];
    if (path && path.areas[0] === unitArea(u)) {
      const p = pointAt(path, 0.6);
      return { x: p.x, y: p.y };
    }
  }
  return cellPos(geoOf(s), u.team, u.cell);
}

/** 등애's 적진 잠입: an enemy just appeared at his road's entrance: struck at once. */
function dengaiAmbush(s: SimState, e: Enemy) {
  for (const u of s.units) {
    if (!u.myth || u.cell < 0 || u.sealTicks || unitDef(u).skill !== 'dengai' || unitArea(u) !== e.area) continue;
    if (!oneRoad(s.mode) && e.side !== u.team) continue;
    const def = unitDef(u);
    const ev: SimEvent[] = AMBUSH_EV;
    hit(s, u, def, hitBase(s, u, def) * MY.dengai.mult * (e.tier === 'boss' ? MY.dengai.boss : 1), e, 1, false, ev);
    ev.push({ e: 'mythSkill', unit: u.id, id: 'dengai', x: e.x, y: e.y });
  }
}
// (spawnOne has no event list: 등애's ambush events wait here for the tick's list)
const AMBUSH_EV: SimEvent[] = [];

/** 이순신's 판옥선 포대: every empty cell of his zone fires on its own clock. */
function mythCannons(s: SimState, ev: SimEvent[]) {
  if (AMBUSH_EV.length) ev.push(...AMBUSH_EV.splice(0));
  for (const u of s.units) {
    if (!u.myth || u.cell < 0 || u.sealTicks || unitDef(u).skill !== 'yisunsin') continue;
    const geo = geoOf(s);
    const every = secs(MY.yisunsin.every);
    const area = areaOfZone(u.team);
    const def = unitDef(u);
    let base = -1;
    for (let c = 0; c < geo.cellCount; c++) {
      if ((s.tick + c * 3) % every !== 0 || !isValidCell(geo, c)) continue;
      if (s.units.some((o) => o.team === u.team && o.cell === c) || s.walls?.some((w) => w.cell === c)) continue;
      const p = cellPos(geo, u.team, c);
      const t = byDistance(enemiesNear(s, area, p.x, p.y, MY.yisunsin.range), p.x, p.y)[0];
      if (!t) continue;
      if (base < 0) base = hitBase(s, u, def) * MY.yisunsin.mult;
      ev.push({ e: 'mythSkill', unit: u.id, id: 'yisunsin', x: p.x, y: p.y, pts: [t.x, t.y] });
      hit(s, u, def, base, t, 1, false, ev);
    }
  }
}

export function hashState(s: SimState): string {
  const str = JSON.stringify(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Tests only: the reward path of a kill by `team` (tier coins, round share, boss share to its side's team). */
export function killEnemyForTest(s: SimState, team: TeamId, e: Enemy): SimEvent[] {
  const ev: SimEvent[] = [];
  killed(s, team, e, 0, ev);
  return ev;
}

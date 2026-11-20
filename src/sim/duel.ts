// 일기토 (config/duel.ts; 1인, and from 2026-11-20 2인 / 4인 협동): the world stands still (s.tick too: every timer, spawn
// and round clock waits), the players send field generals to the arena (1인: the left half of the empty right-hand
// board; 2인 / 4인: an arena of the same size laid over the middle of the map, each player 1-2 generals), they walk
// there, fight the enemy side in an auto-battle and walk back. Everything here is the sim: seeded, + - * / and sqrt only, positions on a 1/1024-tile grid.
//
// The fight runs in a sim of its own (mode 'duel', kept in s.duel.sub): the generals there are copies of the field
// units (the originals stay on their cells, so their 조합 / 진영 통일 / 시너지 still count) standing on cells
// DUEL_BASE + i at duelPos[i], the enemies are ordinary enemies of the arena area. The units' own turn (every attack,
// skill, kit and awakened skill) runs there unchanged; its kills, gold, damage meter and rolls stay in that sim. The
// movement, the targeting and the enemies' side are this file's.
import { BALANCE, type Category, type EnemyTier } from '../../config/balance';
import { CHAMPIONS, championsOf, DUEL, duelBracket, type Champion, type ChampSkill, type DuelKind } from '../../config/duel';
import { DUEL_ITEM, ITEM_BY_ID, itemsOfGrade } from '../../config/items';
import { MYTH } from '../../config/mythic';
import { counterMultiplier } from './defs';
import { AREA_DUEL, DUEL_BASE, buildMap, buildMap4Geo, buildMapVs, cellPos, makePath, type MapGeo, type Pt } from './map';
import { MAP4 } from '../map4/geo4';
import { keyed, pickWeighted, rand } from './rng';
import { duelUnitsAct, geoOf, synergy, unitDef, type Command, type Enemy, type SimEvent, type SimState, type Unit } from './sim';

export interface DuelFighter {
  u: number; // the field unit's id (the duel sim's copy has the same id)
  def: string;
  x: number;
  y: number;
  hx: number; // home: its field cell
  hy: number;
  px: number; // its duel cell
  py: number;
  hp: number;
  max: number;
  tgt: number; // enemy id (-1: none)
  rt: number; // frames until it may pick a target again
  front?: 1; // stood in the front column (enemies see it closer: DUEL.taunt)
  ko?: 1;
}

export interface DuelFoe {
  id: number; // the enemy's id in the duel sim
  champ?: 1;
  cid?: string; // a champion's config/duel.ts id (its skill, art, name)
  dps: number; // basic damage per second
  cd: number; // frames to its next basic hit
  tgt: number; // fighter index (-1: none)
  rt: number;
  // a champion's skill: frames to the next wind-up, the stage (0 idle, 1 wind-up, 2 recover) and its frames left, the aim
  next?: number;
  st?: 0 | 1 | 2;
  stT?: number;
  ax?: number;
  ay?: number;
  ax1?: number;
  ay1?: number;
  hit?: number; // the skill's damage per general
}

export interface Duel {
  r: number; // the round it came in
  n: number; // generals each side (the player's)
  kind: DuelKind;
  cat: Category; // the enemy side's category (counters)
  theme: number; // BALANCE.factions index
  champ?: string; // config/duel.ts CHAMPIONS id (the lead one)
  champs?: string[]; // every champion of this duel: one per general (N; a mix: behind its guards)
  item: string; // the prize (config/items.ts), rolled as it opens and shown (2인 / 4인: team 0's)
  items?: string[]; // 2인 / 4인: each player's own prize (by team)
  a?: ArenaKey; // the arena (absent: 1인's)
  q?: number[]; // 2인 / 4인: generals each player sends (by team; 0: none on the field)
  ready?: number[]; // ...who pressed 시작 (1: ready)
  no?: number[]; // ...who said 거절 (all of them: no duel)
  phase: 'place' | 'enter' | 'fight' | 'exit';
  t: number; // frames in this phase
  place: number[]; // per duel cell (cells()), the field unit placed there (-1: none)
  side: DuelFighter[];
  foes: DuelFoe[];
  sub: SimState; // the fight's own sim (enemies from the start: they are shown before the picks)
  won?: boolean;
  declined?: boolean;
}

const TPS = BALANCE.ticksPerSecond;
const q = (v: number) => Math.round(v * 1024) / 1024;
const frames = (sec: number) => Math.max(1, Math.round(sec * TPS));

// ---------------------------------------------------------------- the arena (GEOVS zone 1: the right-hand board + ring)

const G = buildMapVs(); // (the same as sim.ts GEOVS; built here: sim.ts imports this file)

/** An arena: its box (tiles), the players' duel cells (its left half: index = row * cols + col; col cols - 1 = the
 *  front) and the duel sim's map (one straight road through it, right to left: an enemy's `dist` grows toward the
 *  players' side, so "the front enemy" is the one nearest the generals). */
export type ArenaKey = 'solo' | 'co2' | 'co4';
export interface Arena { key: ArenaKey; x0: number; x1: number; y0: number; y1: number; cols: number; rows: number; cells: Pt[]; geo: MapGeo }
function makeArena(key: ArenaKey, base: MapGeo, x0: number, y0: number): Arena {
  const w = base.gridW + 2;
  const h = base.gridH + 2;
  const cols = Math.floor(base.gridW / 2);
  const rows = base.gridH;
  const cells = Array.from({ length: cols * rows }, (_, i) => ({ x: x0 + (i % cols) + 1.5, y: y0 + Math.floor(i / cols) + 1.5 }));
  const geo: MapGeo = { ...base, paths: [makePath({ x: x0 + w, y: y0 + h / 2 }, [[{ x: x0, y: y0 + h / 2 }, AREA_DUEL]])], duelPos: [] };
  return { key, x0, x1: x0 + w, y0, y1: y0 + h, cols, rows, cells, geo };
}
// 1인: GEOVS zone 1 (the right-hand board and its ring); 2인: over the bridge between the two loops; 4인: the map's middle
const ARENAS: Record<ArenaKey, Arena> = {
  solo: makeArena('solo', G, G.zoneOffsetX[1], 0),
  co2: makeArena('co2', buildMap(), 6, 1.5),
  co4: makeArena('co4', buildMap4Geo(MAP4), 10, 8),
};
export const arenaFor = (key: ArenaKey | undefined): Arena => ARENAS[key ?? 'solo'];
/** The arena of this game's mode (1인 / 2인 / 4인 협동; none: no duels there). */
export const arenaKeyOf = (s: Pick<SimState, 'mode'>): ArenaKey | undefined => (s.mode === 'solo' ? 'solo' : s.mode === undefined ? 'co2' : s.mode === 4 ? 'co4' : undefined);

// the arena of the duel being worked on (set at each entry: setupDuel / duelCommand / stepDuel), its numbers
let AR = ARENAS.solo;
let OX = AR.x0;
let COLS = AR.cols;
let ROWS = AR.rows;
let MID_Y = (AR.y0 + AR.y1) / 2;
let CELLS = AR.cells;
let GEO_DUEL = AR.geo;
function use(key: ArenaKey | undefined) {
  AR = arenaFor(key);
  ((OX = AR.x0), (COLS = AR.cols), (ROWS = AR.rows), (MID_Y = (AR.y0 + AR.y1) / 2), (CELLS = AR.cells), (GEO_DUEL = AR.geo));
}

/** 1인's arena (the old names: the balance scripts and tests). */
export const ARENA = { x0: ARENAS.solo.x0, x1: ARENAS.solo.x1, y0: ARENAS.solo.y0, y1: ARENAS.solo.y1 };
export const DUEL_CELLS: Pt[] = ARENAS.solo.cells;
export const isFrontCell = (i: number, a: Arena = ARENAS.solo) => i % a.cols === a.cols - 1;
export const duelGeo = (key?: ArenaKey): MapGeo => arenaFor(key).geo;

// ---------------------------------------------------------------- opening


/** Does a duel come in this round (DUEL.from on, never a boss round or the last)? Its own keyed roll per round. */
export function duelComesAt(seed: number, round: number): boolean {
  return round >= DUEL.from && round < BALANCE.rounds.total && round % BALANCE.rounds.bossEvery !== 0 && rand(keyed(seed, 'duel', round)) < DUEL.chance;
}

/** The duel of this round, if one opens now (generals on the field). 2인 / 4인: each player 1 or 2 (the same for all;
 *  fewer when they have fewer on the field). */
export function openDuel(s: SimState, ev: SimEvent[]): boolean {
  const key = arenaKeyOf(s);
  if (!key) return false;
  use(key);
  const R = keyed(s.duelSeed ?? 0, 'duel', s.round, 'setup');
  let n: number;
  let q: number[] | undefined;
  if (key === 'solo') {
    const gens = fieldGenerals(s);
    if (!gens.length) return false;
    n = Math.min(gens.length, 1 + pickWeighted(R, DUEL.sizeW));
  } else {
    const k = 1 + (rand(R) < 0.5 ? 1 : 0);
    q = s.teams.map((_, t) => Math.min(k, fieldGenerals(s, t).length));
    n = q.reduce((a, b) => a + b, 0);
    if (!n) return false;
  }
  const kinds = Object.keys(DUEL.kindW) as DuelKind[];
  const kind = kinds[pickWeighted(R, kinds.map((k) => DUEL.kindW[k]))];
  const pool = championsOf(s.faction);
  const champ = kind === 'swarm' ? undefined : pool[Math.floor(rand(R) * pool.length)];
  setupDuel(s, n, kind, champ, R, ev, key, q);
  return true;
}

/** Tests / balance scripts: a duel of this size and kind now (champion: by id, else the faction's first). 2인 / 4인:
 *  `n` generals from each player. */
export function forceDuel(s: SimState, n: number, kind: DuelKind, champId?: string, seed = 1, ev: SimEvent[] = []): Duel {
  const champ = kind === 'swarm' ? undefined : (CHAMPIONS.find((c) => c.id === champId) ?? championsOf(s.faction)[0]);
  const key = arenaKeyOf(s) ?? 'solo';
  use(key);
  if (key === 'solo') setupDuel(s, Math.min(n, fieldGenerals(s).length), kind, champ, keyed(seed, 'force'), ev);
  else {
    const q = s.teams.map((_, t) => Math.min(n, fieldGenerals(s, t).length));
    setupDuel(s, q.reduce((x, y) => x + y, 0), kind, champ, keyed(seed, 'force'), ev, key, q);
  }
  return s.duel!;
}

function setupDuel(s: SimState, n: number, kind: DuelKind, champ: Champion | undefined, R: { rng: number }, ev: SimEvent[], key: ArenaKey = 'solo', q?: number[]) {
  const cat: Category = champ ? champ.category : s.waveCategory;
  const pool = championsOf(s.faction);
  const lead = champ ? Math.max(0, pool.indexOf(champ)) : 0;
  const champs = !champ ? [] : Array.from({ length: Math.min(n, pool.length) }, (_, i) => pool[(lead + i) % pool.length].id);
  const sub = duelSim(s, R);
  if (key !== 'solo') sub.duelA = key;
  const item = rollItem(s, kind === 'mix' ? 1 : 0);
  const items = q ? q.map((_, t) => (t === 0 ? item : rollItem(s, kind === 'mix' ? 1 : 0, t))) : undefined;
  const d: Duel = { r: s.round, n, kind, cat, theme: s.faction, ...(champ ? { champ: champ.id, champs } : {}), item, ...(items ? { items } : {}), ...(key !== 'solo' ? { a: key } : {}), ...(q ? { q, ready: q.map(() => 0), no: q.map(() => 0) } : {}), phase: 'place', t: 0, place: CELLS.map(() => -1), side: [], foes: [], sub };
  spawnFoes(s, d, R);
  sub.duelCounter = DUEL.counterK[kind][Math.min(n, 5) - 1];
  s.duel = d;
  s.duelT ??= 0;
  s.duels ??= { n: 0, w: 0, d: 0 };
  for (const id of champs) if (!(s.duels.m ??= []).includes(id)) s.duels.m.push(id); // (도감: met)
  const seen = (s.items ??= { seen: [], got: [] }).seen;
  for (const it of items ?? [item]) if (!seen.includes(it)) seen.push(it);
  ev.push({ e: 'duelOpen', n, kind, ...(champ ? { champ: champ.id, champs } : {}), cat });
}

/** The prize: a grade by DUEL_ITEM.odds (the same for every size), an item of it (its own keyed rolls). */
function rollItem(s: SimState, minGrade = 0, team = 0): string {
  const R = team ? keyed(s.duelSeed ?? 0, 'duel', s.round, 'item', team) : keyed(s.duelSeed ?? 0, 'duel', s.round, 'item');
  const list = itemsOfGrade(pickWeighted(R, DUEL_ITEM.odds.map((w, g) => (g < minGrade ? 0 : w))));
  return list[Math.floor(rand(R) * list.length)].id;
}

/** A won duel's prize to one general of the winning side: one without an item first (a keyed pick); else the one
 *  with the lowest grade, replaced when the prize is not lower; else nobody (the 도감 still counts it). */
function award(s: SimState, d: Duel, ev: SimEvent[]) {
  if (d.q) for (let t = 0; t < d.q.length; t++) if (d.q[t]) awardTeam(s, d, ev, t);
  if (!d.q) awardTeam(s, d, ev, 0);
}
function awardTeam(s: SimState, d: Duel, ev: SimEvent[], team: number) {
  const prize = d.items?.[team] ?? d.item;
  const it = ITEM_BY_ID[prize];
  const side = d.side.map((f) => s.units.find((u) => u.id === f.u)).filter((u): u is Unit => !!u && u.team === team);
  const got = (s.items ??= { seen: [], got: [] }).got;
  if (!got.includes(prize)) got.push(prize);
  if (!it || !side.length) return;
  const R = team ? keyed(s.duelSeed ?? 0, 'duel', s.round, 'who', team) : keyed(s.duelSeed ?? 0, 'duel', s.round, 'who');
  const free = side.filter((u) => !u.item);
  let to: Unit | undefined;
  if (free.length) to = free[Math.floor(rand(R) * free.length)];
  else {
    const low = [...side].sort((a, b) => ITEM_BY_ID[a.item!].grade - ITEM_BY_ID[b.item!].grade || a.id - b.id)[0];
    if (ITEM_BY_ID[low.item!].grade <= it.grade) to = low;
  }
  if (!to) return void ev.push({ e: 'duelItem', item: prize, team });
  const replaced = to.item;
  to.item = prize;
  delete to.itemHaste;
  ev.push({ e: 'duelItem', item: prize, unit: to.id, team, ...(replaced ? { replaced } : {}) });
}

/** The field generals a duel can take (that player's, rare and up). */
export const fieldGenerals = (s: SimState, team = 0): Unit[] => s.units.filter((u) => u.team === team && u.cell >= 0 && u.cell < DUEL_BASE && unitDef(u).tier >= 3);

/** The fight's own sim: the team's upgrades, awakenings and set bonuses as they are, the field's synergy. */
function duelSim(s: SimState, R: { rng: number }): SimState {
  const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));
  return {
    ...(s.easy ? { easy: true as const } : {}),
    ...(s.daily !== undefined ? { daily: s.daily } : {}),
    mode: 'duel',
    tick: 0,
    rng: (R.rng ^ 0x5bd1e995) >>> 0,
    phase: 'running',
    round: s.round,
    roundTick: s.roundTick,
    castleHp: s.castleHp,
    teams: clone(s.teams),
    units: [],
    enemies: [],
    nextId: 1_000_000, // (the view keys enemies by id: never one of the field's)
    wave: [],
    nextWave: [],
    fires: [],
    waveSpawned: 0,
    advanceAt: -1,
    waveCategory: s.waveCategory,
    nextCategory: s.nextCategory,
    bossCategory: {},
    faction: s.faction,
    // (per team: 2인 / 4인's duels have every player's generals)
    kills: s.teams.map(() => 0),
    awRng: s.awRng,
    leaks: 0,
    dmg: { total: s.teams.map(() => 0), round: s.teams.map(() => 0), byDef: s.teams.map(() => ({})), field: s.teams.map(() => ({})) },
    stats: { draws: s.teams.map(() => 0), firstAncient: s.teams.map(() => 0), killsAt: s.teams.map(() => [0]), drawsAt: s.teams.map(() => [0]) },
    ...(s.oath ? { oath: clone(s.oath) } : {}),
    ...(s.guard ? { guard: clone(s.guard) } : {}),
    ...(s.tiger ? { tiger: clone(s.tiger) } : {}),
    ...(s.five ? { five: clone(s.five) } : {}),
    ...(s.combo ? { combo: clone(s.combo) } : {}),
    ...(s.realm ? { realm: clone(s.realm) } : {}),
    ...(s.dailyAw ? { dailyAw: clone(s.dailyAw) } : {}),
    duelSyn: { ...synergy(s, 0) },
  };
}

/** The enemy side: N average generals' worth of HP and damage (config DUEL), placed on the arena's right half. */
function spawnFoes(s: SimState, d: Duel, R: { rng: number }) {
  const sub = d.sub;
  const b = duelBracket(s.round);
  const ni = Math.min(d.n, 5) - 1; // (2인 / 4인: up to 8 generals; the tuned sizes stop at 5)
  const hpAll = d.n * DUEL.avgDps[b] * DUEL.hpSec * DUEL.k.hp[d.kind] * DUEL.hpN[d.kind][ni] * DUEL.bK[b];
  const dpsAll = (d.n * DUEL.avgHp * DUEL.k.atk[d.kind] * DUEL.atkN[d.kind][ni] * DUEL.bK[b]) / DUEL.atkSec;
  const add = (tier: EnemyTier, category: Category, hp: number, x: number, y: number, dps: number, champ?: Champion) => {
    const e: Enemy = { id: sub.nextId++, side: 0, tier, category, faction: s.faction, hp: Math.max(1, Math.round(hp)), maxHp: Math.max(1, Math.round(hp)), dist: q(AR.x1 - x), x: q(x), y: q(y), area: AREA_DUEL, slowTicks: 0, slow: 0, coins: 0, leak: 0, share: 0 };
    sub.enemies.push(e);
    const f: DuelFoe = { id: e.id, dps, cd: frames(0.5 + rand(R) * 0.5), tgt: -1, rt: 0 };
    const nc = d.champs?.length || 1;
    if (champ) Object.assign(f, { champ: 1 as const, cid: champ.id, next: frames(DUEL.champ.every * (0.6 + 0.15 * d.foes.filter((o) => o.champ).length)), st: 0 as const, stT: 0, hit: (dpsAll * DUEL.champ.every * 0.4) / Math.max(1, Math.min(d.n, 2)) / nc });
    d.foes.push(f);
  };
  const cx = AR.x1 - 1.6;
  if (d.kind === 'champ') {
    // one champion per general: they share the side's HP and damage, standing in a column
    const list = (d.champs ?? [d.champ!]).map((id) => CHAMPIONS.find((c) => c.id === id)!);
    list.forEach((c, i) => add('legend', c.category, hpAll / list.length, cx - (i % 2) * 0.7, MID_Y + (i - (list.length - 1) / 2) * 1.05, (dpsAll * 0.6) / list.length, c));
  }
  else {
    const n = d.n * (d.kind === 'swarm' ? DUEL.swarm : DUEL.guards);
    const share = d.kind === 'swarm' ? 1 : 1 - DUEL.mixChampShare;
    const rows = Math.min(n, ROWS);
    const cols = Math.ceil(n / rows);
    for (let i = 0; i < n; i++) {
      const col = Math.floor(i / rows);
      const row = i % rows;
      const x = (d.kind === 'swarm' ? AR.x1 - 1.2 : OX + COLS + 2.2) - col * 0.8 + (cols > 3 ? 0 : 0);
      const y = AR.y0 + 1.5 + ((row + 0.5) * ROWS) / rows - 0.5;
      add(i % 4 === 3 ? 'elite' : 'normal', s.waveCategory, (hpAll * share) / n, x, y, (dpsAll * (d.kind === 'swarm' ? 1 : 0.5)) / n);
    }
    if (d.kind === 'mix') {
      const list = (d.champs ?? [d.champ!]).map((id) => CHAMPIONS.find((c) => c.id === id)!);
      list.forEach((c, i) => add('legend', c.category, (hpAll * DUEL.mixChampShare) / list.length, cx - (i % 2) * 0.7, MID_Y + (i - (list.length - 1) / 2) * 1.05, (dpsAll * 0.3) / list.length, c));
    }
  }
}

// ---------------------------------------------------------------- commands

/** The generals a player has placed (2인 / 4인: theirs; 1인: all). */
const placedBy = (s: SimState, d: Duel, team: number) => d.place.filter((id) => id >= 0 && (!d.q || s.units.find((u) => u.id === id)?.team === team)).length;
/** How many a player sends (1인: all of them). */
const quota = (d: Duel, team: number) => (d.q ? (d.q[team] ?? 0) : d.n);

export function duelCommand(s: SimState, c: Extract<Command, { t: 'duelPlace' | 'duelStart' | 'duelDecline' }>, ev: SimEvent[]) {
  const d = s.duel;
  const no = (reason: string) => ev.push({ e: 'reject', seat: c.seat, reason });
  if (!d || d.phase !== 'place') return no('일기토 없음');
  use(d.a);
  const team = c.seat - 1;
  if (c.t === 'duelDecline') {
    // 2인 / 4인: everyone who sends a general must say no
    if (!d.q) return endDuel(s, d, ev, false, true);
    if (!quota(d, team)) return;
    d.no![team] = 1;
    if (d.q.every((n, t) => !n || d.no![t])) endDuel(s, d, ev, false, true);
    return;
  }
  if (c.t === 'duelStart') {
    if (placedBy(s, d, team) !== quota(d, team)) return no('장수를 모두 배치하세요');
    if (!d.q) return startEnter(s, d);
    d.ready![team] = 1;
    if (d.q.every((n, t) => !n || d.ready![t])) startEnter(s, d);
    return;
  }
  const u = s.units.find((o) => o.id === c.unit && o.team === team && o.cell >= 0 && o.cell < DUEL_BASE);
  if (!u || unitDef(u).tier < 3) return no('필드의 장수만');
  const from = d.place.indexOf(u.id);
  if (d.ready) d.ready[team] = 0; // (a change: not ready any more)
  if (c.cell === -1) {
    if (from >= 0) d.place[from] = -1;
    return;
  }
  if (!Number.isInteger(c.cell) || c.cell < 0 || c.cell >= CELLS.length) return no('잘못된 칸');
  const there = d.place[c.cell];
  const theirs = there >= 0 && s.units.find((o) => o.id === there)?.team !== team;
  if (theirs) return no('다른 사람의 칸이에요');
  if (from < 0 && there < 0 && placedBy(s, d, team) >= quota(d, team)) return no('인원이 다 찼어요');
  if (from >= 0) d.place[from] = there; // a swap (or the old cell left empty)
  d.place[c.cell] = u.id;
}

/** The placement time is up: the missing generals by a fixed rule (strongest first, melee to the front), then go. */
function autoFill(s: SimState, d: Duel) {
  for (let t = 0; t < (d.q?.length ?? 1); t++) autoFillTeam(s, d, t);
}
function autoFillTeam(s: SimState, d: Duel, team: number) {
  const taken = new Set(d.place.filter((u) => u >= 0));
  let mine = placedBy(s, d, team);
  const rest = fieldGenerals(s, team)
    .filter((u) => !taken.has(u.id))
    .sort((a, b) => unitDef(b).tier - unitDef(a).tier || a.id - b.id);
  for (const u of rest) {
    if (mine >= quota(d, team)) break;
    const melee = DUEL.melee[unitDef(u).category];
    const order = CELLS.map((_, i) => i).sort((a, b) => (melee ? (b % COLS) - (a % COLS) : (a % COLS) - (b % COLS)) || Math.abs(Math.floor(a / COLS) - 2) - Math.abs(Math.floor(b / COLS) - 2) || a - b);
    const cell = order.find((i) => d.place[i] < 0);
    if (cell === undefined) break;
    d.place[cell] = u.id;
    taken.add(u.id);
    mine++;
  }
}

function startEnter(s: SimState, d: Duel) {
  d.side = [];
  d.place.forEach((uid, i) => {
    if (uid < 0) return;
    const u = s.units.find((o) => o.id === uid)!;
    const def = unitDef(u);
    const home = cellPos(geoOf(s), u.team, u.cell);
    const max = u.myth ? MYTH.duelHp : DUEL.hp[def.tier];
    // (it stands on its duel cell already: placed there by a drag)
    d.side.push({ u: uid, def: u.def, x: CELLS[i].x, y: CELLS[i].y, hx: home.x, hy: home.y, px: CELLS[i].x, py: CELLS[i].y, hp: max, max, tgt: -1, rt: 0, ...(isFrontCell(i, AR) ? { front: 1 as const } : {}) });
  });
  d.phase = 'enter';
  d.t = 0;
}

// ---------------------------------------------------------------- the step

/** One 일기토 frame (the world does not step): the commands (only the duel's), then the phase. */
export function stepDuel(s: SimState, commands: readonly Command[], ev: SimEvent[]): SimEvent[] {
  const d = s.duel!;
  use(d.a);
  for (const c of commands) {
    if (c.t === 'duelPlace' || c.t === 'duelStart' || c.t === 'duelDecline') duelCommand(s, c, ev);
    else ev.push({ e: 'reject', seat: c.seat, reason: '일기토 중' });
    if (s.duel !== d) break;
  }
  s.duelT = (s.duelT ?? 0) + 1;
  if (s.duel !== d) return ev; // declined
  d.t++;
  if (d.phase === 'place') {
    if (d.t >= frames(DUEL.placeSeconds)) {
      autoFill(s, d);
      startEnter(s, d);
    }
  } else if (d.phase === 'enter') {
    if (walk(d, true)) {
      d.phase = 'fight';
      d.t = 0;
      beginFight(s, d);
      ev.push({ e: 'duelFight' });
    }
  } else if (d.phase === 'fight') fight(s, d, ev);
  else if (walk(d, false)) endDuel(s, d, ev, !!d.won, false);
  return ev;
}

/** The walk to the duel cells (in) or home (out); true when everyone is there. */
function walk(d: Duel, into: boolean): boolean {
  let done = true;
  for (const f of d.side) {
    const tx = into ? f.px : f.hx;
    const ty = into ? f.py : f.hy;
    const dx = tx - f.x;
    const dy = ty - f.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1e-6) continue;
    const far = Math.sqrt((f.hx - f.px) * (f.hx - f.px) + (f.hy - f.py) * (f.hy - f.py));
    const step = Math.max(DUEL.walk, far / DUEL.walkMax) / TPS;
    if (dist <= step) ((f.x = tx), (f.y = ty));
    else {
      f.x = q(f.x + (dx / dist) * step);
      f.y = q(f.y + (dy / dist) * step);
      done = false;
    }
  }
  return done;
}

function beginFight(s: SimState, d: Duel) {
  const champs = (d.champs ?? []).map((id) => CHAMPIONS.find((c) => c.id === id));
  d.sub.units = d.side.map((f, i) => {
    const u = s.units.find((o) => o.id === f.u)!;
    const name = unitDef(u).name;
    const pair = champs.some((c) => c?.pair?.includes(name)) ? DUEL.pairBonus : 0;
    return { ...JSON.parse(JSON.stringify(u)), cell: DUEL_BASE + i, slot: -1, cooldown: 0, ...(pair ? { duelAtk: pair } : {}) } as Unit;
  });
}

/** A counter multiplier at this duel's strength (DUEL.counterK). */
const cmK = (d: Duel, m: number) => 1 + (m - 1) * (d.sub.duelCounter ?? 1);

/** The duel sim's events the view shows (the field's own effects). */
const DUEL_FX = new Set<SimEvent['e']>(['shot', 'dmg', 'skill', 'awkSkill', 'resist']);

const d2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

function fight(s: SimState, d: Duel, ev: SimEvent[]) {
  const sub = d.sub;
  const alive = d.side.filter((f) => !f.ko);
  // 1 the generals move: melee up to their target, ranged keep their range (and step back from a close enemy)
  for (const f of alive) {
    const unit = sub.units.find((u) => u.id === f.u);
    if (!unit) continue;
    const cat = unitDef(unit).category;
    const foes = sub.enemies.filter((e) => e.hp > 0);
    if (!foes.length) break;
    if (f.rt > 0) f.rt--;
    let t = foes.find((e) => e.id === f.tgt);
    if (!t || f.rt <= 0) {
      t = nearest(foes, f.x, f.y);
      f.tgt = t.id;
      f.rt = frames(DUEL.retarget);
    }
    const speed = ((cat === 'cavalry' ? DUEL.speed.cavalry : DUEL.speed.general)) / TPS;
    const range = DUEL.range[cat];
    const dist = Math.sqrt(d2(f.x, f.y, t.x, t.y));
    if (!DUEL.melee[cat]) {
      const close = nearest(foes, f.x, f.y);
      const cd = Math.sqrt(d2(f.x, f.y, close.x, close.y));
      if (cd < DUEL.kite) {
        moveBy(f, f.x - close.x, f.y - close.y, cd, speed);
        continue;
      }
    }
    if (dist > range * 0.9) moveBy(f, t.x - f.x, t.y - f.y, dist, Math.min(speed, dist - range * 0.85));
  }
  // 2 their attacks and skills: the units' own turn in the duel sim (an enemy's `dist` = how far it came)
  const geo = GEO_DUEL;
  geo.duelPos = d.side.map((f) => ({ x: f.x, y: f.y }));
  const before = new Map(sub.enemies.map((e) => [e.id, { hp: e.hp, y: e.y, dist: (e.dist = q(AR.x1 - e.x)) }]));
  sub.tick = d.t;
  const subEv: SimEvent[] = [];
  duelUnitsAct(sub, subEv);
  for (const e of sub.enemies) {
    const b = before.get(e.id);
    if (!b) continue;
    if (e.dist !== b.dist) e.x = clampX(AR.x1 - e.dist); // pushed along the road (knockback, ...): along x only
    e.y = b.y;
    // a hit pushes it back a little (from the nearest general)
    if (e.hp < b.hp && e.hp > 0) {
      const f = nearestF(alive, e.x, e.y);
      if (f) {
        const dd = Math.sqrt(d2(e.x, e.y, f.x, f.y));
        const k = (d.foes.find((o) => o.id === e.id)?.champ ? 0.3 : 1) * DUEL.knock;
        if (dd > 1e-6) ((e.x = e.x + ((e.x - f.x) / dd) * k), (e.y = e.y + ((e.y - f.y) / dd) * k));
      }
    }
  }
  // the generals' own effects out to the view, as on the field: attacks, skills, awakened skills, hits, kills (no gold);
  // nothing that changes the game (an awakening rolled in here, ...) gets out
  for (const x of subEv)
    if (x.e === 'kill') ev.push({ e: 'kill', x: x.x, y: x.y, coins: 0, team: x.team, tier: x.tier, ...(x.by ? { by: x.by } : {}) });
    else if (DUEL_FX.has(x.e)) ev.push(x);
  d.foes = d.foes.filter((f) => sub.enemies.some((e) => e.id === f.id));
  // 3 the enemy side: target (front row looks closer), walk up, hit; a champion's wind-up / cast / recover
  for (const f of d.foes) {
    const e = sub.enemies.find((o) => o.id === f.id)!;
    if (e.stunTicks) {
      e.stunTicks--;
      continue;
    }
    const live = d.side.filter((o) => !o.ko);
    if (!live.length) break;
    if (f.rt > 0) f.rt--;
    let ti = f.tgt;
    if (ti < 0 || d.side[ti].ko || f.rt <= 0) {
      ti = foeTarget(d, e);
      f.tgt = ti;
      f.rt = frames(DUEL.retarget);
    }
    const g = d.side[ti];
    let speed = (f.champ ? DUEL.speed.champ : DUEL.speed.soldier) / TPS;
    if (e.slowTicks > 0) ((speed *= 1 - e.slow), e.slowTicks--);
    if (f.champ && f.st) {
      // a wind-up stands still, then the skill goes off; the recover stands still too
      if (--f.stT! > 0) continue;
      if (f.st === 1) {
        champCast(d, e, f, ev);
        f.st = 2;
        f.stT = frames(DUEL.champ.recover);
      } else ((f.st = 0), (f.next = frames(DUEL.champ.every)));
      continue;
    }
    const reach = DUEL.melee[e.category] ? 0.9 : 2.5;
    const dist = Math.sqrt(d2(e.x, e.y, g.x, g.y));
    if (f.champ && f.next! > 0) f.next!--;
    if (f.champ && f.next! <= 0 && dist < 3.5) {
      champAim(d, e, f, g);
      f.st = 1;
      f.stT = frames(DUEL.champ.windup);
      ev.push({ e: 'duelWarn', enemy: e.id, shape: champSkill(f), x: f.ax!, y: f.ay!, r: champR(f), ...(f.ax1 !== undefined ? { x1: f.ax1, y1: f.ay1! } : {}) });
      continue;
    }
    if (dist > reach) {
      const k = Math.min(speed, dist - reach * 0.9);
      e.x = e.x + ((g.x - e.x) / dist) * k;
      e.y = e.y + ((g.y - e.y) / dist) * k;
    }
    if (f.cd > 0) f.cd--;
    if (f.cd <= 0 && dist <= reach + 0.05) {
      f.cd = frames(1);
      hurt(d, ti, f.dps * cmK(d, counterMultiplier(e.category, unitDef(sub.units.find((u) => u.id === g.u) ?? ({ def: g.def } as Unit)).category)), ev);
    }
  }
  // 4 nobody overlaps; everyone stays in the arena, on the 1/1024 grid
  separate(d);
  // 5 the end: every enemy down (won), every general down or the time up (lost)
  const foesLeft = sub.enemies.some((e) => e.hp > 0);
  const sideLeft = d.side.some((f) => !f.ko);
  if (!foesLeft || !sideLeft || d.t >= frames(DUEL.fightSeconds)) {
    d.won = !foesLeft && sideLeft;
    d.phase = 'exit';
    d.t = 0;
    s.duels ??= { n: 0, w: 0, d: 0 };
    s.duels.n++;
    if (d.won) s.duels.w++;
    if (d.won) for (const id of d.champs ?? []) if (!(s.duels.b ??= []).includes(id)) s.duels.b.push(id); // (도감: beaten)
    if (d.won && d.n === 1) s.duels.o = (s.duels.o ?? 0) + 1;
    if (d.won) award(s, d, ev);
  }
}

function champSkill(f: DuelFoe): ChampSkill {
  return CHAMPIONS.find((c) => c.id === f.cid)?.skill ?? 'slam';
}
function champR(f: DuelFoe): number {
  const k = champSkill(f);
  return k === 'charge' ? 0.6 : k === 'volley' ? 0.7 : k === 'cleave' ? 1.7 : DUEL.champ.r;
}

/** Where the skill will land (fixed at the wind-up: a general can walk out of it). */
function champAim(d: Duel, e: Enemy, f: DuelFoe, g: DuelFighter) {
  delete f.ax1;
  delete f.ay1;
  const k = champSkill(f);
  if (k === 'charge') {
    const dist = Math.sqrt(d2(e.x, e.y, g.x, g.y)) || 1;
    f.ax = e.x;
    f.ay = e.y;
    f.ax1 = clampX(e.x + ((g.x - e.x) / dist) * DUEL.champ.len);
    f.ay1 = clampY(e.y + ((g.y - e.y) / dist) * DUEL.champ.len);
  } else if (k === 'cleave') {
    f.ax = e.x;
    f.ay = e.y;
    f.ax1 = g.x;
    f.ay1 = g.y;
  } else if (k === 'volley') {
    // the back row: the generals farthest from it (up to n), one circle each (the first one's centre as the aim)
    f.ax = g.x;
    f.ay = g.y;
  } else {
    // slam / hex: on the densest general
    const live = d.side.filter((o) => !o.ko);
    let best = g;
    let bn = -1;
    for (const o of live) {
      const n = live.filter((p) => d2(p.x, p.y, o.x, o.y) <= DUEL.champ.r * DUEL.champ.r).length;
      if (n > bn) ((bn = n), (best = o));
    }
    f.ax = best.x;
    f.ay = best.y;
  }
}

function champCast(d: Duel, e: Enemy, f: DuelFoe, ev: SimEvent[]) {
  const k = champSkill(f);
  const hitIdx: number[] = [];
  const live = d.side.map((o, i) => [o, i] as const).filter(([o]) => !o.ko);
  if (k === 'charge') {
    // along the line from where it stood to its end (width 2 x r); it ends up there
    const x0 = f.ax!;
    const y0 = f.ay!;
    const dx = f.ax1! - x0;
    const dy = f.ay1! - y0;
    const L2 = dx * dx + dy * dy || 1;
    for (const [o, i] of live) {
      const t = Math.max(0, Math.min(1, ((o.x - x0) * dx + (o.y - y0) * dy) / L2));
      if (d2(o.x, o.y, x0 + dx * t, y0 + dy * t) <= 0.6 * 0.6) hitIdx.push(i);
    }
    e.x = f.ax1!;
    e.y = f.ay1!;
  } else if (k === 'cleave') {
    // a cone toward the aim: within r, at most 60 degrees off (cos >= 0.5)
    const dx = f.ax1! - f.ax!;
    const dy = f.ay1! - f.ay!;
    const L = Math.sqrt(dx * dx + dy * dy) || 1;
    for (const [o, i] of live) {
      const ox = o.x - e.x;
      const oy = o.y - e.y;
      const od = Math.sqrt(ox * ox + oy * oy);
      if (od <= 1.7 && (od < 0.3 || (ox * dx + oy * dy) / (od * L) >= 0.5)) hitIdx.push(i);
    }
  } else if (k === 'volley') {
    const far = [...live].sort(([a], [b]) => d2(b.x, b.y, e.x, e.y) - d2(a.x, a.y, e.x, e.y) || a.u - b.u).slice(0, DUEL.champ.n);
    for (const [, i] of far) hitIdx.push(i);
  } else {
    for (const [o, i] of live) if (d2(o.x, o.y, f.ax!, f.ay!) <= DUEL.champ.r * DUEL.champ.r) hitIdx.push(i);
  }
  for (const i of hitIdx) {
    const o = d.side[i];
    const unit = d.sub.units.find((u) => u.id === o.u);
    const dmg = f.hit! * cmK(d, counterMultiplier(e.category, unitDef(unit ?? ({ def: o.def } as Unit)).category));
    hurt(d, i, dmg, ev);
    if (!o.ko) {
      const dd = Math.sqrt(d2(o.x, o.y, e.x, e.y));
      if (dd > 1e-6) ((o.x = o.x + ((o.x - e.x) / dd) * DUEL.champKnock), (o.y = o.y + ((o.y - e.y) / dd) * DUEL.champKnock));
      if (k === 'hex' && unit) unit.sealTicks = Math.max(unit.sealTicks ?? 0, frames(1)); // 요술: a moment it cannot act
    }
  }
  ev.push({ e: 'duelCast', enemy: e.id, shape: k, x: f.ax!, y: f.ay!, r: champR(f), ...(f.ax1 !== undefined ? { x1: f.ax1, y1: f.ay1! } : {}), units: hitIdx.map((i) => d.side[i].u) });
}

function hurt(d: Duel, i: number, dmg: number, ev: SimEvent[]) {
  const o = d.side[i];
  if (o.ko) return;
  const v = Math.max(1, Math.round(dmg));
  o.hp = Math.max(0, o.hp - v);
  if (o.hp <= 0) {
    o.ko = 1;
    d.sub.units = d.sub.units.filter((u) => u.id !== o.u); // down: out of the fight
  }
  ev.push({ e: 'duelHit', unit: o.u, dmg: v, x: o.x, y: o.y, ko: !!o.ko });
}

/** An enemy's target: the nearest general, a front-row one counted DUEL.taunt closer. */
function foeTarget(d: Duel, e: Enemy): number {
  let best = -1;
  let bv = Infinity;
  d.side.forEach((o, i) => {
    if (o.ko) return;
    const v = Math.sqrt(d2(o.x, o.y, e.x, e.y)) - (o.front ? DUEL.taunt : 0);
    if (v < bv) ((bv = v), (best = i));
  });
  return best;
}

function nearest(list: Enemy[], x: number, y: number): Enemy {
  let best = list[0];
  let bv = Infinity;
  for (const e of list) {
    const v = d2(e.x, e.y, x, y);
    if (v < bv || (v === bv && e.id < best.id)) ((bv = v), (best = e));
  }
  return best;
}

function nearestF(list: DuelFighter[], x: number, y: number): DuelFighter | undefined {
  let best: DuelFighter | undefined;
  let bv = Infinity;
  for (const o of list) {
    if (o.ko) continue;
    const v = d2(o.x, o.y, x, y);
    if (v < bv) ((bv = v), (best = o));
  }
  return best;
}

function moveBy(f: { x: number; y: number }, dx: number, dy: number, len: number, step: number) {
  if (len < 1e-6 || step <= 0) return;
  f.x = f.x + (dx / len) * step;
  f.y = f.y + (dy / len) * step;
}

const clampX = (x: number) => Math.max(AR.x0 + 0.3, Math.min(AR.x1 - 0.3, x));
const clampY = (y: number) => Math.max(AR.y0 + 0.3, Math.min(AR.y1 - 0.3, y));

/** Units closer than DUEL.sep push apart (half each; a champion barely moves), then the arena's box and the grid. */
function separate(d: Duel) {
  type A = { x: number; y: number; w: number };
  const list: A[] = [];
  for (const f of d.side) if (!f.ko) list.push(f as unknown as A & DuelFighter);
  const champIds = new Set(d.foes.filter((f) => f.champ).map((f) => f.id));
  const foes = d.sub.enemies.filter((e) => e.hp > 0);
  const wOf = new Map<object, number>();
  for (const o of list) wOf.set(o, 1);
  for (const e of foes) {
    list.push(e as unknown as A);
    wOf.set(e, champIds.has(e.id) ? 0.15 : 1);
  }
  const S = DUEL.sep;
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dd = dx * dx + dy * dy;
      if (dd >= S * S) continue;
      if (dd < 1e-9) ((dx = 0), (dy = 1), (dd = 1)); // on the same spot: apart vertically (list order)
      const dist = Math.sqrt(dd);
      const push = S - (dist < 1e-6 ? 0 : dist);
      const wa = wOf.get(a)!;
      const wb = wOf.get(b)!;
      const tot = wa + wb || 1;
      const ux = dx / (dist || 1);
      const uy = dy / (dist || 1);
      a.x -= ux * push * (wa / tot);
      a.y -= uy * push * (wa / tot);
      b.x += ux * push * (wb / tot);
      b.y += uy * push * (wb / tot);
    }
  for (const o of list) {
    o.x = q(clampX(o.x));
    o.y = q(clampY(o.y));
  }
}

/** Over (won / lost / declined): the generals home (lost: stunned DUEL.stunSeconds), the duel gone. */
function endDuel(s: SimState, d: Duel, ev: SimEvent[], won: boolean, declined: boolean) {
  if (declined) {
    s.duels ??= { n: 0, w: 0, d: 0 };
    s.duels.d++;
  } else if (!won) for (const f of d.side) {
    const u = s.units.find((o) => o.id === f.u);
    if (u) u.sealTicks = Math.max(u.sealTicks ?? 0, frames(DUEL.stunSeconds));
  }
  delete s.duel;
  ev.push({ e: 'duelEnd', won, declined, ...(d.champ ? { champ: d.champ, champs: d.champs ?? [d.champ] } : {}) });
}

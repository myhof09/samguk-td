// 증강 개인 (augment solo, 2026-12-06): the engine. A 개인 (solo) game with SimState.ag set: one archer general (황충's
// attack stats and range for all, a spot near the castle - the player can move it) that grows only through augments; every
// other system (gold, 뽑기, 합성, 강화, skills, 일기토, 신화, 조합, 시너지, boss rewards) is off (sim.ts checks s.ag).
//
// Offers: at the start and after every 10th round (AUG.offerEvery) 3 cards (pick 1; the waves keep coming; after AUG.pickSeconds a random one is taken), a
// free reroll every AUG.rerollEvery rounds (carried over), no card twice in a game, at most one prism per offer, the
// next offer after a boss kill has a gold-or-better card. Every roll: the general's own RNG (ag.rng) or keyed by the
// seed (offers): the same game replays to the same state, and the waves never move with the picks.
//
// The blocks' meanings live in src/sim/aug/*.ts (hooks: src/sim/aug/registry.ts); this file is the frame: volleys,
// shots in flight, the damage pipeline, zones, offers, commands.

import { AUG, AUG_GENERALS, type AugCard, type AugRarity, type AugTag } from '../../config/augment';
import cardsJson from '../data/augments.json';
import { keyed } from './rng';
import { AUG_API, AUG_GRID, HOOKS, nv, sv } from './aug/registry';
import type { AugHit, AugShot, AugState, AugZone } from './aug/types';
import { getDef } from './defs';
import { addAmp, ampOf, applyControl, armorOf, cooldownTicks, credit, enemyPos, geoOf, killed, secs, shielded, TPS, unitAttack, type Command, type Enemy, type SimEvent, type SimState, type Unit } from './sim';
import { cellPos, pointAt } from './map';
import './aug/basic';
import './aug/shapes';
import './aug/onhit';
import './aug/big';
import './aug/quest';
import './aug/odd';
import './aug/gimmick';
import { offerWeight, synApply, tagCounts } from './aug/synergy';

/** Balance scripts only: damage by source (not game state). */
export const AUG_DEBUG = { on: false, by: {} as Record<string, number> };
export const AUG_CARDS = cardsJson as AugCard[];
export const AUG_CARD = Object.fromEntries(AUG_CARDS.map((c) => [c.id, c])) as Record<string, AugCard>;
const BY_RARITY: Record<AugRarity, AugCard[]> = { silver: [], gold: [], prism: [] };
for (const c of AUG_CARDS) BY_RARITY[c.r].push(c);

// ---------------------------------------------------------------- state

/** A new augment game's state (createSim(..., { aug: true })). */
export function newAug(seed: number): AugState {
  api();
  return {
    gen: '',
    tgt: 0,
    cards: [],
    owed: 0,
    offers: 0,
    rr: AUG.rerolls, // (5 a game, all told)
    rrN: 0,
    st: {},
    sn: {},
    q: {},
    cd: 0,
    af: 0,
    shotN: 0,
    sh: [],
    zn: [],
    rng: Math.imul((seed ^ 0x51ed27a3) >>> 0, 0x9e3779b1) >>> 0,
    rd: { leaked: 0, first: 0, dice: 1, focus: -1, focusN: 0 },
    unit: -1,
    gold: 0,
    up: [0, 0, 0, 0],
    buyC: [0, 0, 0],
    buyQ: [],
    buyN: 0,
  };
}

function rnd(ag: AugState): number {
  let t = (ag.rng = (ag.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Add a block's numbers to the state (a card's or the trait's). */
function addBlock(ag: AugState, b: { id: string; v: number; n?: number }) {
  ag.st[b.id] = (ag.st[b.id] ?? 0) + b.v;
  if (b.n !== undefined) ag.sn[b.id] = ag.sn[b.id] === undefined ? b.n : Math.min(ag.sn[b.id], b.n);
}

// ---------------------------------------------------------------- the general

const GEN_NAMES = AUG_GENERALS.map((g) => g.name);

/** The field cell nearest the castle (the general's fixed spot). */
function homeCell(s: SimState): number {
  const geo = geoOf(s);
  const c = geo.castle;
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < geo.cellCount; i++) {
    const p = cellPos(geo, 0, i);
    const d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2;
    if (d < bd) ((bd = d), (best = i));
  }
  return best;
}

function setGeneral(s: SimState, name: string, ev: SimEvent[], rand = false) {
  const ag = s.ag!;
  if (ag.gen) return;
  // 랜덤으로 시작 (2026-12-09, the user): any of the generals, drawn by the sim's own RNG (the sent name is ignored: no
  // picking one and still taking the gold), and a gold head start
  if (rand) ((name = GEN_NAMES[Math.floor(rnd(ag) * GEN_NAMES.length)]), (ag.gold = (ag.gold ?? 0) + AUG.randomGold));
  if (!GEN_NAMES.includes(name)) return;
  ag.gen = name;
  for (const b of AUG_GENERALS.find((g) => g.name === name)!.trait) addBlock(ag, b);
  const u: Unit = { id: s.nextId++, team: 0, def: `g:${name}`, cell: homeCell(s), slot: -1, cooldown: 0, born: 0 };
  s.units.push(u);
  ag.unit = u.id;
  ev.push({ e: 'augGen', gen: name });
}

const HIT_DEF = () => getDef(AUG.generalDef);
let HIT_UNIT: Unit | null = null;
/** The general's hit before multipliers: 황충's attack (no upgrades) x (1 + attack bonuses). */
function baseHit(s: SimState): number {
  HIT_UNIT ??= { id: -1, team: 0, def: AUG.generalDef, cell: -1, slot: -1, cooldown: 0, born: 0 };
  const t = s.teams[0];
  const up = t.upgrades;
  t.upgrades = [0, 0, 0];
  const base = unitAttack(s, HIT_UNIT, HIT_DEF());
  t.upgrades = up;
  const ag = s.ag!;
  return base * AUG.baseMult * Math.max(0.1, 1 + sv(ag, 'atk') + (ag.q.atkBonus ?? 0)) * (1 + (ag.up?.[0] ?? 0) * AUG.up[0].v);
}

function genPos(s: SimState): { x: number; y: number } {
  const u = s.units.find((x) => x.id === s.ag!.unit);
  return u && u.cell >= 0 ? cellPos(geoOf(s), 0, u.cell) : geoOf(s).castle;
}

// ---------------------------------------------------------------- targets

const isAlive = (s: SimState, e: Enemy) => e.hp > 0 && !e.reviveTicks && !shielded(s, e) && e.dist >= 0;

function alive(s: SimState): Enemy[] {
  const out: Enemy[] = [];
  for (const e of s.enemies) if (isAlive(s, e)) out.push(e);
  return out;
}

// A bucket grid of the enemies on their roads (dist >= 0; the rest is checked at each query, as alive() does), built
// lazily once per tick (again when an enemy joins; a block that moves one tells it: AUG_GRID.moved). near() / nearest()
// read only the cells within reach instead of the whole wave. Not game state (nothing in s changes).
const CELL = 1;
const G = { mono: true, s: null as SimState | null, tick: -1, arr: null as Enemy[] | null, len: -1, x0: 0, y0: 0, w: 0, h: 0, cells: [] as number[][] };
const IDX = new Map<Enemy, number>(); // (an enemy in the grid -> its index in s.enemies)
const CELL_OF: number[] = []; // (by index: its cell)
function grid(s: SimState) {
  if (G.s === s && G.tick === s.tick && G.arr === s.enemies && G.len === s.enemies.length) return G;
  G.s = s;
  G.tick = s.tick;
  G.arr = s.enemies;
  G.len = s.enemies.length;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of s.enemies) {
    if (!(e.dist >= 0)) continue;
    if (e.x < x0) x0 = e.x;
    if (e.y < y0) y0 = e.y;
    if (e.x > x1) x1 = e.x;
    if (e.y > y1) y1 = e.y;
  }
  if (x0 === Infinity) ((x0 = y0 = 0), (x1 = y1 = 0));
  // (a margin of a few cells: an enemy knocked back a little stays inside)
  x0 -= 4 * CELL;
  y0 -= 4 * CELL;
  G.x0 = x0;
  G.y0 = y0;
  G.w = Math.floor((x1 - x0) / CELL) + 5;
  G.h = Math.floor((y1 - y0) / CELL) + 5;
  const n = G.w * G.h;
  for (let i = 0; i < n; i++) (G.cells[i] ??= []).length = 0;
  IDX.clear();
  G.mono = true; // (ids rise in wave order: the first of a cell at a distance is the lowest id there)
  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    if (i > 0 && s.enemies[i - 1].id >= e.id) G.mono = false;
    if (!(e.dist >= 0)) continue;
    const c = Math.floor((e.y - y0) / CELL) * G.w + Math.floor((e.x - x0) / CELL);
    G.cells[c].push(i); // (indices: in wave order)
    CELL_OF[i] = c;
    IDX.set(e, i);
  }
  return G;
}
/** An enemy's x / y changed during the tick (knock back, pulls): it moves to its new cell (or the grid is rebuilt). */
function gridMove(e: Enemy) {
  if (G.tick < 0) return;
  const i = IDX.get(e);
  const cx = Math.floor((e.x - G.x0) / CELL);
  const cy = Math.floor((e.y - G.y0) / CELL);
  if (i === undefined || G.arr![i] !== e || cx < 0 || cy < 0 || cx >= G.w || cy >= G.h) return void (G.tick = -1); // (rebuilt at its next use)
  const c = cy * G.w + cx;
  const o = CELL_OF[i];
  if (c === o) return;
  const from = G.cells[o];
  from.splice(from.indexOf(i), 1);
  const to = G.cells[c];
  let k = to.length;
  while (k > 0 && to[k - 1] > i) k--;
  to.splice(k, 0, i); // (kept in wave order)
  CELL_OF[i] = c;
}
AUG_GRID.moved = gridMove;
const NEAR: number[] = [];
/** Alive enemies within r of (x, y), in wave order (s.enemies' order: the same list as filtering alive()). */
function near(s: SimState, x: number, y: number, r: number): Enemy[] {
  const g = grid(s);
  const cx0 = Math.max(0, Math.floor((x - r - g.x0) / CELL));
  const cx1 = Math.min(g.w - 1, Math.floor((x + r - g.x0) / CELL));
  const cy0 = Math.max(0, Math.floor((y - r - g.y0) / CELL));
  const cy1 = Math.min(g.h - 1, Math.floor((y + r - g.y0) / CELL));
  NEAR.length = 0;
  const r2 = r * r * 1.000001 + 1e-12;
  let cells = 0;
  for (let cy = cy0; cy <= cy1; cy++)
    for (let cx = cx0; cx <= cx1; cx++) {
      const c = g.cells[cy * g.w + cx];
      if (!c.length) continue;
      cells++;
      for (const i of c) {
        const e = s.enemies[i];
        const dx = e.x - x;
        const dy = e.y - y;
        if (dx * dx + dy * dy <= r2 && isAlive(s, e) && Math.hypot(dx, dy) <= r) NEAR.push(i); // (the cheap square test first, the exact hypot only for the few near the edge or inside)
      }
    }
  if (cells > 1 && NEAR.length > 1) NEAR.sort((a, b) => a - b);
  const out: Enemy[] = new Array(NEAR.length);
  for (let k = 0; k < NEAR.length; k++) out[k] = s.enemies[NEAR[k]];
  return out;
}
/** The nearest alive enemy closer than r to (x, y), not in skip (ties: the lower id). Rings of cells outward from the
 *  point's cell; it stops once a ring cannot hold anything as close as the best so far (the same pick as a full scan:
 *  the least (distance, id)). */
function nearest(s: SimState, x: number, y: number, r: number, skip?: Set<number>): Enemy | undefined {
  const g = grid(s);
  const px = Math.floor((x - g.x0) / CELL);
  const py = Math.floor((y - g.y0) / CELL);
  // (the farthest ring that still touches the grid)
  const far = Math.max(px, g.w - 1 - px, py, g.h - 1 - py);
  let best: Enemy | undefined;
  let bd = r;
  const cell = (cx: number, cy: number) => {
    if (cx < 0 || cy < 0 || cx >= g.w || cy >= g.h) return;
    for (const i of g.cells[cy * g.w + cx]) {
      const e = s.enemies[i];
      if (skip?.has(e.id) || !isAlive(s, e)) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd || (d === bd && best && e.id < best.id)) ((bd = d), (best = e));
      if (bd === 0 && G.mono) return; // (a pile on one spot: nothing is nearer, the rest of the cell has higher ids)
    }
  };
  for (let k = 0; k <= far; k++) {
    if ((k - 1) * CELL > bd) break; // (every cell of ring k is at least (k - 1) cells away)
    if (k === 0) {
      cell(px, py);
      if (bd === 0 && G.mono) break; // (distance 0: only in the point's own cell)
      continue;
    }
    for (let cx = px - k; cx <= px + k; cx++) (cell(cx, py - k), cell(cx, py + k));
    for (let cy = py - k + 1; cy <= py + k - 1; cy++) (cell(px - k, cy), cell(px + k, cy));
  }
  return best;
}

/** Damage already flying at each enemy (the arrows in the air): a volley does not waste arrows on one already done. */
function incoming(s: SimState): Map<number, number> {
  const m = new Map<number, number>();
  const b = baseHit(s);
  for (const sh of s.ag!.sh) m.set(sh.t, (m.get(sh.t) ?? 0) + b * sh.m);
  return m;
}

/** The general's reach in tiles (the user, 2026-12-07): from its home cell the whole road is in reach (the farthest road
 *  point + a little); moved elsewhere, part of the road can fall out of it. Worked out once per map. */
const REACH = new Map<object, number>();
export const augRange = (s: SimState): number => {
  const geo = geoOf(s);
  let r = REACH.get(geo);
  if (r === undefined) {
    const h = cellPos(geo, 0, homeCell(s));
    const path = geo.paths[0];
    r = 0;
    for (let d = 0; d <= path.length; d += 0.25) {
      const p = pointAt(path, Math.min(d, path.length));
      r = Math.max(r, Math.hypot(p.x - h.x, p.y - h.y));
    }
    REACH.set(geo, (r = r + 0.5));
  }
  return r;
};

/** Alive enemies within the general's reach (its own volleys and the toggle's targets; other blocks keep the map). */
function inReach(s: SimState): Enemy[] {
  const p = genPos(s);
  const r2 = augRange(s) ** 2;
  const out: Enemy[] = [];
  for (const e of s.enemies) if (isAlive(s, e) && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= r2) out.push(e);
  return out;
}

function pickTarget(s: SimState, skip?: Set<number>, flying?: Map<number, number>): Enemy | undefined {
  const list = flying ? inReach(s).filter((e) => (flying.get(e.id) ?? 0) < e.hp) : inReach(s);
  if (!list.length) return undefined;
  const ag = s.ag!;
  const score = (e: Enemy) => (ag.tgt === 1 ? e.hp : ag.tgt === 2 ? (e.tier === 'boss' ? 1e18 : e.tier === 'legend' ? 1e15 : e.tier === 'elite' ? 1e12 : 0) + e.dist : e.dist);
  let best: Enemy | undefined;
  let bs = -Infinity;
  for (const e of list) {
    if (skip?.has(e.id)) continue;
    const v = score(e);
    if (v > bs || (v === bs && best && e.id < best.id)) ((bs = v), (best = e));
  }
  if (!best && (skip || flying)) return pickTarget(s);
  return best;
}

// ---------------------------------------------------------------- damage

/** The general's unit key ("g:황충"): one string kept (a new one per hit costs a hash at every credit lookup). */
const BY = { gen: '-', by: '' };
const byOf = (ag: AugState) => (BY.gen === ag.gen ? BY.by : ((BY.gen = ag.gen), (BY.by = `g:${ag.gen || '황충'}`)));

type HitOpts = { src: string; elem?: AugHit['elem']; nf?: boolean; crit?: boolean };

// Same-tick secondary hits merge (2026-12-07, approved): every secondary hit (nf: a proc of a proc - shatter, steam,
// burn, poison, bolts, corpse, beams, ...) on one enemy from one source (same element, same forced crit) in one tick is
// ONE hit, its damage the sum (late games dealt 25k hits a tick, 85 % of them repeats). They wait in MERGE and land at
// the end of the general's tick (augFlush; again until none are left: their kills may start more). No on-hit procs
// (nf); one crit roll for the merged hit (the same average); hit / crit counts add n. Primary hits land one by one
// (they almost never repeat in a tick: 957 -> 956 at round 80).
type Merged = { e: Enemy; base: number; n: number; src: string; elem?: AugHit['elem']; crit?: boolean };
let MERGE = new Map<Enemy, Merged[]>();
let MERGE_N = 0;
let MERGE_S: SimState | null = null; // (the sim the queue belongs to)
let IN_TICK = false; // (inside augTick: secondary hits wait for its end)
let DEPTH = 0; // (inside a hit: its procs' secondary hits wait for the end of the chain)
let FLUSHING = false;
function queueHit(s: SimState, e: Enemy, base: number, o: HitOpts) {
  if (MERGE_S !== s) ((MERGE = new Map()), (MERGE_N = 0), (MERGE_S = s));
  let l = MERGE.get(e);
  if (!l) MERGE.set(e, (l = []));
  for (const m of l)
    if (m.src === o.src && m.elem === o.elem && m.crit === o.crit) {
      m.base += base;
      m.n++;
      return;
    }
  l.push({ e, base, n: 1, src: o.src, elem: o.elem, crit: o.crit });
  MERGE_N++;
}
/** The merged secondary hits land (in the order they were first queued: deterministic). */
export function augFlush(s: SimState, ev: SimEvent[]) {
  if (!MERGE_N || FLUSHING) return;
  if (MERGE_S !== s) return void ((MERGE = new Map()), (MERGE_N = 0)); // (another sim's leftovers: never this game's)
  FLUSHING = true;
  for (let pass = 0; MERGE_N > 0 && pass < 50; pass++) {
    const list = MERGE;
    MERGE = new Map();
    MERGE_N = 0;
    for (const l of list.values()) for (const m of l) augHitEnemy(s, m.e, m.base, { src: m.src, elem: m.elem, nf: true, crit: m.crit }, ev, m.n);
  }
  if (MERGE_N > 0) ((MERGE = new Map()), (MERGE_N = 0)); // (a chain past 50 rounds of kills: the rest is dropped)
  FLUSHING = false;
}

/** The damage pipeline of every hit the general deals (n: secondary hits merged into this one, augFlush). */
function augHitEnemy(s: SimState, e: Enemy, base: number, o: HitOpts, ev: SimEvent[], n = 0): AugHit | null {
  const ag = s.ag!;
  if (e.hp <= 0 || shielded(s, e)) return null;
  if (o.nf && !n && (IN_TICK || DEPTH > 0)) return void queueHit(s, e, base, o), null;
  n ||= 1;
  DEPTH++;
  const h = hitNow(s, ag, e, base, o, ev, n);
  // (a hit from outside the general's tick - a command, a round start, a test: its chain's merged hits land now)
  if (--DEPTH === 0 && !IN_TICK) augFlush(s, ev);
  return h;
}

function hitNow(s: SimState, ag: AugState, e: Enemy, base: number, o: HitOpts, ev: SimEvent[], n: number): AugHit {
  const curseCrit = sv(ag, 'cursecrit') > 0;
  const cc = curseCrit ? 0 : 0.05 + sv(ag, 'crit') + (ag.up?.[2] ?? 0) * AUG.up[2].v;
  const crit = o.crit ?? (cc > 0 && rnd(ag) < cc);
  const h: AugHit = { e, base, mult: 1, crit, src: o.src, elem: o.elem || undefined, nf: o.nf ? true : undefined, dealt: 0, killed: false };
  if (crit) h.mult *= 2 + sv(ag, 'critdmg') + (ag.up?.[3] ?? 0) * AUG.up[3].v;
  h.mult *= 1 + sv(ag, 'final');
  for (const f of HOOKS.mult) h.mult *= f(s, ag, h);
  let dmg = base * h.mult * (1 + ampOf(e)) * armorOf(e, s.tick);
  dmg = Math.max(1, Math.round(dmg));
  const dealt = Math.min(dmg, e.hp);
  e.hp -= dmg;
  h.dealt = dealt;
  if (AUG_DEBUG.on) AUG_DEBUG.by[o.src] = (AUG_DEBUG.by[o.src] ?? 0) + dealt; // (balance scripts: damage by source)
  credit(s, 0, byOf(ag), dealt);
  ag.q.hits = (ag.q.hits ?? 0) + n;
  if (!h.ex && dmg / n > (ag.q.maxHit ?? 0)) ag.q.maxHit = Math.round(dmg / n); // (업적 일격필살: the biggest single hit; a merged one: its average)
  if (crit) ag.q.crits = (ag.q.crits ?? 0) + n;
  // (an execution, x1e9: the number shown is what it took - the enemy's last HP -, not 2333333억)
  ev.push({ e: 'dmg', enemy: e.id, x: e.x, y: e.y, amount: h.ex ? dealt : dmg, dealt, counter: 0, crit, category: 'bow', team: 0, by: byOf(ag) });
  if (!h.nf) for (const f of HOOKS.hit) f(s, ag, h, ev);
  if (e.hp <= 0) {
    h.killed = true;
    ag.q.kills = (ag.q.kills ?? 0) + 1;
    ag.gold = (ag.gold ?? 0) + (AUG.gold[e.tier] ?? 1); // (a number added: no allocation per kill; an older saved state has no gold yet)
    killed(s, 0, e, 0, ev, byOf(ag));
    for (const f of HOOKS.kill) f(s, ag, e, h, ev);
  }
  return h;
}

// ---------------------------------------------------------------- shots

function shoot(s: SimState, from: { x: number; y: number }, target: Enemy, shot: Partial<AugShot> & { m: number; k: AugShot['k'] }, ev: SimEvent[]) {
  const ag = s.ag!;
  const p = enemyPos(target);
  const d = Math.hypot(p.x - from.x, p.y - from.y);
  const sh: AugShot = { x: from.x, y: from.y, t: target.id, tx: p.x, ty: p.y, at: s.tick + Math.max(1, Math.round((d / AUG.arrowSpeed) * TPS)), ...shot };
  for (const f of HOOKS.shot) f(s, ag, sh);
  ev.push({ e: 'shot', unit: ag.unit, enemy: target.id, x0: from.x, y0: from.y, x1: p.x, y1: p.y, category: 'bow' });
  // crowded: no new object and no chain of children - its damage (with its pierce / bounce / split share folded in as
  // a factor) joins this tick's merged hit on its target (flushOverflow: one hit per enemy per tick)
  if (ag.sh.length >= AUG.caps.shots) {
    const fold = 1 + (sh.pr ?? 0) * 0.8 + (sh.bo ?? 0) * 0.7 + (sh.sp ?? 0) * 0.5 * (1 + sv(ag, 'fan')) + (sh.bm ?? 0);
    OVERFLOW.set(sh.t, (OVERFLOW.get(sh.t) ?? 0) + sh.m * fold);
  }
  else ag.sh.push(sh);
}

function land(s: SimState, sh: AugShot, ev: SimEvent[]) {
  const ag = s.ag!;
  let e = s.enemies.find((x) => x.id === sh.t && x.hp > 0);
  if (!e && sh.hm) e = pickTarget(s, new Set(sh.hit ?? []));
  if (!e) {
    // the target is gone: anything right where it was takes it
    const near = alive(s).filter((x) => Math.hypot(x.x - sh.tx, x.y - sh.ty) < 0.6);
    e = near[0];
  }
  if (e && !(sh.hit ?? []).includes(e.id)) {
    augHitEnemy(s, e, baseHit(s) * sh.m * (sh.hm ? 1 + sv(ag, 'homing') : 1), { src: sh.k, nf: !!sh.nf }, ev);
    (sh.hit ??= []).push(e.id);
  }
  for (const f of HOOKS.land) f(s, ag, sh, e, ev);
}

function shotsTick(s: SimState, ev: SimEvent[]) {
  const ag = s.ag!;
  if (!ag.sh.length) return;
  const due = ag.sh.filter((x) => x.at <= s.tick);
  if (!due.length) return;
  ag.sh = ag.sh.filter((x) => x.at > s.tick);
  for (const sh of due) land(s, sh, ev);
}

// ---------------------------------------------------------------- zones

function zone(s: SimState, z: AugZone, ev: SimEvent[]) {
  const ag = s.ag!;
  if (ag.zn.length >= AUG.caps.zones) {
    for (const f of HOOKS.zone) f(s, ag, z, ev); // (crowded: it acts once now)
    return;
  }
  ag.zn.push(z);
  ev.push({ e: 'augZone', k: z.k, x: z.x, y: z.y, r: z.r, end: z.end });
}

function zonesTick(s: SimState, ev: SimEvent[]) {
  const ag = s.ag!;
  if (!ag.zn.length) return;
  for (const z of ag.zn)
    if (z.next <= s.tick) {
      z.next = s.tick + Math.max(1, z.every);
      for (const f of HOOKS.zone) f(s, ag, z, ev);
    }
  ag.zn = ag.zn.filter((z) => z.end > s.tick);
}

// ---------------------------------------------------------------- volleys

function attackTicks(s: SimState): number {
  const ag = s.ag!;
  let speed = AUG.baseSpeed * Math.max(0.2, 1 + sv(ag, 'aspd') - sv(ag, 'cursespeed')) * (1 + (ag.up?.[1] ?? 0) * AUG.up[1].v);
  for (const f of HOOKS.speed) speed *= f(s, ag);
  return Math.max(1, Math.round(cooldownTicks(HIT_DEF()) / speed));
}

/** The general's numbers now (the tooltip): what one arrow hits for, volleys a second, arrows a volley, crit chance and damage, reach.
 *  Read only - nothing in the state changes. */
export function augStats(s: SimState) {
  api();
  const ag = s.ag!;
  return {
    hit: baseHit(s),
    volleys: TPS / attackTicks(s),
    arrows: 1 + sv(ag, 'arrows') + (ag.q.extraArrows ?? 0),
    crit: sv(ag, 'cursecrit') > 0 ? 0 : Math.min(1, 0.05 + sv(ag, 'crit') + (ag.up?.[2] ?? 0) * AUG.up[2].v),
    critMult: 2 + sv(ag, 'critdmg') + (ag.up?.[3] ?? 0) * AUG.up[3].v,
    reach: augRange(s),
  };
}

function volley(s: SimState, ev: SimEvent[]) {
  const ag = s.ag!;
  const flying = ag.sh.length ? incoming(s) : undefined;
  const first = pickTarget(s, undefined, flying);
  if (!first) return;
  ag.af += sv(ag, 'arrows') + (ag.q.extraArrows ?? 0);
  const extra = Math.floor(ag.af);
  ag.af -= extra;
  const targets: Enemy[] = [first];
  const used = new Set([first.id]);
  for (let i = 0; i < extra; i++) {
    const t = pickTarget(s, used, flying) ?? first;
    used.add(t.id);
    targets.push(t);
  }
  const from = genPos(s);
  for (const t of targets) {
    ag.shotN++;
    ag.rd.first++;
    shoot(s, from, t, { m: 1, k: 'arrow' }, ev);
  }
  for (const f of HOOKS.volley) f(s, ag, targets, ev);
}

// ---------------------------------------------------------------- offers

/** A roll from a keyed state (offers and rerolls: from the seed, the offer's number and the reroll count). */
function keyRoll(R: { rng: number }): number {
  let t = (R.rng = (R.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * The rarity of an offer (all its cards share it, like the Arena): by the round, from the seed. A prism offer about every
 * 4-5 rounds (AUG.offer.prism), never two in a row, the first one by round 10 and three by round 20 at the latest (the
 * schedule pulls one in when behind), gold about one offer in three; after a boss kill gold or prism.
 */
function offerRarity(s: SimState, R: { rng: number }): AugRarity {
  const ag = s.ag!;
  const O = AUG.offer;
  const r = s.round - 1; // (the round just finished)
  const lastPrism = (ag.q.lastPrismOffer ?? -9) === ag.offers - 1;
  const had = ag.q.prismOffers ?? 0;
  const due = O.due.filter(([by]) => r >= by - 1).reduce((m, [, n]) => Math.max(m, n), 0); // (behind the schedule: now)
  const x = keyRoll(R);
  if (ag.offers === 0) return x < O.gold ? 'gold' : 'silver'; // (the first offer: no prism)
  if (!lastPrism && had < due) return 'prism';
  if (!lastPrism && x < O.prism) return 'prism';
  if (ag.bossGold) return 'gold';
  return x < O.prism + O.gold ? 'gold' : 'silver';
}

/** n different cards of one rarity, none picked or in `skip`; from the keyed roll. A card sharing a tag the player
 *  holds (`held`: picked cards per tag) weighs x AUG_SYN_WEIGHT (src/sim/aug/synergy.ts). */
/** An element amp (독 / 불 / 냉기 / 번개 피해 +%) does nothing without a source of that element: such a card is offered only
 *  once the player has one (a picked card or a synergy block; the user, 2026-12-07). */
const AMP_SRC: Record<string, string[]> = { poisonup: ['poison'], fireup: ['burn', 'phoenix'], frostup: ['frost'], boltup: ['chain', 'critbolt', 'pillar', 'skystrike', 'storm'] };
const usable = (ag: AugState | undefined, c: AugCard): boolean =>
  !ag || c.b.every((b) => !AMP_SRC[b.id] || AMP_SRC[b.id].some((x) => (ag.st[x] ?? 0) > 0) || c.b.some((o) => AMP_SRC[b.id].includes(o.id)));

function drawOf(R: { rng: number }, r: AugRarity, n: number, skip: Set<string>, held: Partial<Record<AugTag, number>> = {}, ag?: AugState): string[] {
  const out: string[] = [];
  // (one card per make-up: never two of the same blocks and rarity - the same ability under another name - in an offer,
  // nor one the player already holds or was shown in this offer; the user, 2026-12-07)
  const used = new Set<string>();
  for (const id of skip) if (AUG_CARD[id]) used.add(makeUp(AUG_CARD[id]));
  for (let i = 0; i < n; i++) {
    const pool = BY_RARITY[r].filter((c) => !skip.has(c.id) && !used.has(makeUp(c)) && usable(ag, c));
    if (!pool.length) break;
    const w = pool.map((c) => offerWeight(c, held));
    let x = keyRoll(R) * w.reduce((p, v) => p + v, 0);
    let k = 0;
    while (k < pool.length - 1 && (x -= w[k]) >= 0) k++;
    out.push(pool[k].id);
    used.add(makeUp(pool[k]));
  }
  return out;
}

/** A card's make-up: its rarity and blocks (ids in order) - cards alike but for their numbers share it. */
const MAKEUP = new Map<AugCard, string>();
const makeUp = (c: AugCard): string => MAKEUP.get(c) ?? (MAKEUP.set(c, `${c.r}|${c.b.map((b) => b.id).join('+')}`), MAKEUP.get(c)!);

/** An offer's cards: one rarity for all of them (삼고초려: 3 prisms), never a picked card. */
function drawOffer(s: SimState, three: boolean): { c: string[]; r: AugRarity } {
  const ag = s.ag!;
  const R = keyed(s.daily ?? s.augSeed ?? 0, 'augoffer', ag.offers);
  const r: AugRarity = three ? 'prism' : offerRarity(s, R);
  const n = three ? 3 : sv(ag, 'cursefewer') > 0 ? 2 : AUG.offerCards;
  const held = tagCounts(ag.cards);
  let c = drawOf(R, r, n, new Set(ag.cards), held, ag);
  if (c.length < n) c = [...c, ...drawOf(R, r === 'prism' ? 'gold' : 'silver', n - c.length, new Set([...ag.cards, ...c]), held, ag)]; // (a rarity run dry)
  return { c, r };
}

/** A bought offer (증강 구매): the normal 3 cards of the rarity paid for (the same make-up / element rules), from its own keyed roll; it never
 *  counts as a free offer (offers, the prism schedule, skips) and has no pick clock. */
function openBought(s: SimState, ev: SimEvent[]) {
  const ag = s.ag!;
  const r = ag.buyQ.shift() as AugRarity;
  const R = keyed(s.daily ?? s.augSeed ?? 0, 'augbuy', ag.buyN);
  ag.buyN++;
  const n = sv(ag, 'cursefewer') > 0 ? 2 : AUG.offerCards;
  const held = tagCounts(ag.cards);
  let c = drawOf(R, r, n, new Set(ag.cards), held, ag);
  if (c.length < n) c = [...c, ...drawOf(R, r === 'prism' ? 'gold' : 'silver', n - c.length, new Set([...ag.cards, ...c]), held, ag)];
  ag.off = { c, at: s.tick, n: 1000 + ag.buyN, r, seen: [...c], b: 1 };
  ev.push({ e: 'augOffer', cards: c });
}

function openOffer(s: SimState, ev: SimEvent[]) {
  const ag = s.ag!;
  if (ag.off) return;
  if (ag.buyQ?.length) return openBought(s, ev);
  if (ag.owed <= 0) return;
  const three = (ag.q.samgoReady ?? 0) > 0;
  const d = drawOffer(s, three);
  ag.off = { c: d.c, at: s.tick, n: ag.offers, r: d.r, seen: [...d.c], ...(three ? { three: 1 as const } : {}) };
  if (d.r === 'prism') ((ag.q.prismOffers = (ag.q.prismOffers ?? 0) + 1), (ag.q.lastPrismOffer = ag.offers));
  if (three) ag.q.samgoReady = 0;
  delete ag.bossGold;
  ag.owed--;
  ev.push({ e: 'augOffer', cards: ag.off.c });
  // 도박사: the next offers are skipped at once (not counted as the player's skips); after the last one, 2 prisms
  if ((ag.q.gamble ?? 0) > 0 && !three) {
    ag.q.gamble--;
    if (ag.q.gamble <= 0) ag.q.gambleWin = (ag.q.gambleWin ?? 0) + 1;
    pickCard(s, -1, ev, true);
  }
}

/** A card added outside an offer (원하는 카드, 도박사; balance scripts: augGrant): its blocks, the synergies, the pick
 *  hooks, a pick event. */
function grantCard(s: SimState, id: string, ev: SimEvent[]) {
  const ag = s.ag!;
  const c = AUG_CARD[id];
  if (!c || ag.cards.includes(id)) return;
  ag.cards.push(id);
  for (const b of c.b) addBlock(ag, b);
  synApply(s, ev);
  ev.push({ e: 'augPick', card: id });
  for (const f of HOOKS.pick) f(s, ag, id, ev);
}

/** Balance scripts / tests: give a card as if picked (its blocks, synergies, combos, pick hooks). */
export function augGrant(s: SimState, id: string, ev: SimEvent[] = []) {
  api();
  grantCard(s, id, ev);
}

/** Cards a gimmick may hand out (not picked yet; never another wish / gambler: no loops). */
export const augGrantable = (ag: AugState, c: AugCard) => !ag.cards.includes(c.id) && !c.b.some((b) => b.id === 'wish' || b.id === 'gambler');

/** 도박사 paid out: 2 prism cards from the seed (keyed like the offers). */
function gamblePay(s: SimState, ev: SimEvent[]) {
  const ag = s.ag!;
  while ((ag.q.gambleWin ?? 0) > 0) {
    ag.q.gambleWin--;
    const R = keyed(s.daily ?? s.augSeed ?? 0, 'auggamble', ag.offers, ag.cards.length);
    for (let k = 0; k < 2; k++) {
      const pool = BY_RARITY.prism.filter((c) => augGrantable(ag, c));
      if (!pool.length) break;
      R.rng = (Math.imul(R.rng ^ (R.rng >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0;
      grantCard(s, pool[R.rng % pool.length].id, ev);
    }
  }
}

function pickCard(s: SimState, i: number, ev: SimEvent[], auto = false) {
  const ag = s.ag!;
  const off = ag.off;
  if (!off) return;
  const id = i >= 0 ? off.c[i] : undefined;
  const bought = !!off.b;
  delete ag.off;
  if (!bought) ag.offers++; // (a bought offer is not one of the free ones)
  ag.rrN = 0;
  if (!id) {
    if (!auto && !bought) ag.q.skips = (ag.q.skips ?? 0) + 1; // (도박사's own skips do not count for 삼고초려)
    ev.push({ e: 'augPick', card: '' });
    if (!bought) for (const f of HOOKS.pick) f(s, ag, '', ev); // (a skip: 삼고초려 counts it before the next offer opens)
  } else {
    const c = AUG_CARD[id];
    ag.cards.push(id);
    for (const b of c.b) addBlock(ag, b);
    synApply(s, ev);
    ev.push({ e: 'augPick', card: id });
    for (const f of HOOKS.pick) f(s, ag, id, ev);
  }
  gamblePay(s, ev);
  openOffer(s, ev);
}

// ---------------------------------------------------------------- hooks from sim.ts

/** The gold a 강화 track's next level costs (null: at its last level). */
export const augUpCost = (level: number, k: number): number | null => {
  const u = AUG.up[k];
  return !u || level >= u.max ? null : Math.round(u.cost0 * u.grow ** level);
};

/** The gold an offer of a rarity costs now (it rises with each purchase of that rarity). */
export const augBuyCost = (bought: number, r: AugRarity): number => Math.round(AUG.buy[r].cost0 * AUG.buy[r].grow ** bought);
const RARITIES: AugRarity[] = ['silver', 'gold', 'prism'];

/** A command of this mode (augGen / augPick / augReroll / augTarget / augWish / augUp / augBuy). */
export function augCommand(s: SimState, c: Command, ev: SimEvent[]) {
  api();
  const ag = s.ag!;
  if (c.t === 'augGen') return setGeneral(s, c.gen, ev, !!c.rand);
  if (c.t === 'augTarget') return void (ag.tgt = c.mode === 1 || c.mode === 2 ? c.mode : 0);
  if (c.t === 'augUp') {
    // 강화: gold for a level of attack / speed / crit
    ag.up ??= [0, 0, 0, 0];
    const cost = Number.isInteger(c.k) ? augUpCost(ag.up[c.k] ?? 0, c.k) : null;
    if (cost === null || (ag.gold ?? 0) < cost) return;
    ag.gold -= cost;
    ag.up[c.k]++;
    return;
  }
  if (c.t === 'augBuy') {
    // 증강 구매: gold for an offer of the rarity chosen (it opens at once, or after the one on screen / the ones already queued)
    const k = RARITIES.indexOf(c.r);
    if (k < 0) return;
    ag.buyC ??= [0, 0, 0];
    ag.buyQ ??= [];
    const cost = augBuyCost(ag.buyC[k], c.r);
    if ((ag.gold ?? 0) < cost || !ag.gen) return;
    ag.gold -= cost;
    ag.buyC[k]++;
    ag.buyQ.push(c.r);
    return openOffer(s, ev);
  }
  if (c.t === 'augPick') {
    if (!ag.off || !Number.isInteger(c.i) || c.i < -1 || c.i >= ag.off.c.length) return;
    return pickCard(s, c.i, ev);
  }
  if (c.t === 'augWish') {
    // 원하는 카드: any card not picked yet, once per wish card taken
    const w = AUG_CARD[c.card];
    if ((ag.q.wish ?? 0) <= 0 || typeof c.card !== 'string' || !w || !augGrantable(ag, w)) return;
    ag.q.wish--;
    ag.q.wished = (ag.q.wished ?? 0) + 1;
    grantCard(s, c.card, ev);
    return gamblePay(s, ev);
  }
  if (c.t === 'augReroll') {
    // one card of the offer flips to another of the same rarity (not shown in this offer, not picked); the pick clock
    // stops for the flip (AUG.flipTicks)
    const off = ag.off;
    if (!off || ag.rr <= 0 || !Number.isInteger(c.i) || c.i < 0 || c.i >= off.c.length) return;
    const R = keyed(s.daily ?? s.augSeed ?? 0, 'augrr', ag.offers, ag.rrN);
    const r = off.r ?? AUG_CARD[off.c[c.i]].r;
    const next = drawOf(R, r, 1, new Set([...ag.cards, ...(off.seen ?? off.c), ...off.c]), tagCounts(ag.cards), ag)[0];
    if (!next) return;
    ag.rr--;
    ag.rrN++;
    off.c[c.i] = next;
    (off.seen ??= []).push(next);
    off.at += AUG.flipTicks;
    ev.push({ e: 'augOffer', cards: off.c });
  }
}

/** A round starts: the offer for the round just finished, the free reroll, the round's own state. */
export function augRound(s: SimState, ev: SimEvent[]) {
  api();
  const ag = s.ag!;
  if (!ag.gen) setGeneral(s, '황충', ev); // (no pick before round 1: 황충)
  const lastLeaked = ag.rd.leaked;
  ag.rd = { leaked: 0, first: 0, dice: 1, focus: -1, focusN: 0 };
  ag.q.lastClean = s.round > 1 && !lastLeaked ? 1 : 0;
  if ((s.round - 1) % AUG.offerEvery === 0) {
    // (offers: at the start and after every 10th round)
    ag.owed++;
    openOffer(s, ev);
    if (ag.off && s.round === 1) ag.off.at = s.tick;
  }
  for (const f of HOOKS.round) f(s, ag, ev);
}

/** Every running tick: the offer's clock, shots, zones, the volley. */
export function augTick(s: SimState, ev: SimEvent[]) {
  api();
  IN_TICK = true;
  augTickBody(s, ev);
  IN_TICK = false;
  augFlush(s, ev);
}

function augTickBody(s: SimState, ev: SimEvent[]) {
  const ag = s.ag!;
  if (ag.off && !ag.off.b && s.tick - ag.off.at >= AUG.pickSeconds * TPS) {
    const R = keyed(s.daily ?? s.augSeed ?? 0, 'augauto', ag.offers);
    pickCard(s, Math.floor((R.rng / 4294967296) * ag.off.c.length) % Math.max(1, ag.off.c.length), ev);
  }
  shotsTick(s, ev);
  zonesTick(s, ev);
  for (const f of HOOKS.tick) f(s, ag, ev);
  if (ag.cd > 0) ag.cd--;
  if (ag.cd <= 0 && ag.gen) {
    volley(s, ev);
    ag.cd = attackTicks(s);
  }
  flushOverflow(s, ev);
}

/** The arrows that found the shot cap full this tick, as one hit per target (in the order they came: deterministic). */
const OVERFLOW = new Map<number, number>();
function flushOverflow(s: SimState, ev: SimEvent[]) {
  if (!OVERFLOW.size) return;
  const list = [...OVERFLOW];
  OVERFLOW.clear();
  const b = baseHit(s);
  for (const [id, m] of list) {
    const e = s.enemies.find((x) => x.id === id && x.hp > 0) ?? pickTarget(s);
    if (e) augHitEnemy(s, e, b * m, { src: 'arrow' }, ev);
  }
}

/** The mode's enemy HP factor at a round: AUG.hp.mult x AUG.hp.growth^(round - 1) (one archer, cards that multiply:
 *  an extra compounding curve makes every build fall behind at some round instead of running away). */
export const augHp = (round: number): number =>
  AUG.hp.mult * AUG.hp.growth ** Math.max(0, Math.min(round, AUG.hp.flatFrom) - 1) * AUG.hp.late ** Math.max(0, Math.min(round, AUG.hp.late2From) - AUG.hp.flatFrom) * AUG.hp.late2 ** Math.max(0, round - AUG.hp.late2From); // (after flatFrom: the gentler late curve; after late2From: its own rate)

/** Crowd-control strength of one more use on `e` (AUG.cc): x step^n for its n-th use in the window (1, 0.5, 0.25 ...), never
 *  below `floor` (a boss: bossFloor), and none at all after `max` (a boss: bossMax) uses until the window is over (a floor
 *  alone is not enough: a fast source keeps a stun refreshed for ever). Two numbers on the enemy, nothing allocated. */
export function ccFactor(s: SimState, e: Enemy): number {
  const C = AUG.cc;
  if (!(e.ccEnd! > s.tick)) {
    e.ccN = 0;
    e.ccEnd = s.tick + secs(C.window);
  }
  const n = e.ccN!;
  if (n < 16) e.ccN = n + 1;
  const boss = e.tier === 'boss';
  return n >= (boss ? C.bossMax : C.max) ? 0 : Math.max(boss ? C.bossFloor : C.floor, C.step ** n);
}

/** A boss died (the next offer: gold or better). */
export function augKilledBoss(s: SimState) {
  const ag = s.ag!;
  ag.bossGold = 1;
  ag.q.bossKills = (ag.q.bossKills ?? 0) + 1;
}

/** An enemy got through: the factor on its castle damage (curses), the counter hooks. */
export function augLeak(s: SimState, e: Enemy, ev: SimEvent[]): number {
  const ag = s.ag!;
  ag.rd.leaked++;
  ag.q.hurtR ??= s.round; // (업적 철벽 궁수: the round the castle first lost HP)
  let k = 1 + sv(ag, 'cursecastle');
  for (const f of HOOKS.leak) k *= f(s, ag, e, ev);
  return k;
}

// the helpers the block modules use (set at the first game: sim.ts imports this file, so its exports are not ready at
// this module's load)
let apiReady = false;
function api() {
  if (apiReady) return;
  apiReady = true;
  Object.assign(AUG_API, {
    hit: augHitEnemy,
    shoot,
    zone,
    baseHit,
    enemies: alive,
    near,
    nearest,
    target: pickTarget,
    rand: (s: SimState) => rnd(s.ag!),
    pos: genPos,
    castle: (s: SimState) => geoOf(s).castle,
    secs,
    cc: ccFactor,
    stun: (s: SimState, e: Enemy, ticks: number) => {
      const f = ccFactor(s, e);
      if (f > 0) e.stunTicks = Math.max(e.stunTicks ?? 0, Math.max(1, Math.round(ticks * f)));
    },
    slow: (e: Enemy, strength: number, ticks: number, ev: SimEvent[], kind?: 'slow' | 'stun') => applyControl(e, strength, ticks, ev, kind),
    amp: addAmp,
    push: (e: Enemy, tiles: number, s?: SimState) => {
      if (s?.rush) return; // (the safety net: nothing pushes the charging rest back)
      if (s) tiles *= ccFactor(s, e);
      if (tiles <= 0) return;
      e.dist = Math.max(0, e.dist - tiles);
      if (s) {
        const p = pointAt(geoOf(s).paths[e.side], e.dist);
        e.x = p.x;
        e.y = p.y;
        e.area = p.area;
        gridMove(e);
      }
    },
  });
}

export { nv, sv };
/** (tests: the offers' card draw) */
export { drawOf as augDrawOf };

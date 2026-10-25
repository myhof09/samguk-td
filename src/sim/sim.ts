// Pure, deterministic game simulation. No Phaser, no DOM, no Date/Math.random.
// Only + - * / sqrt floor round are used on numbers so results are bit-identical
// across JS engines (needed for lockstep co-op later).

import { BALANCE, CATEGORIES, FIRST_GENERAL_TIER, TIERS, type Category, type EnemyTier } from '../../config/balance';
import { counterIndex, GENERALS_BY_TIER, getDef, soldierKey, type UnitDef } from './defs';
import { AREA_CORRIDOR, buildMap, cellNextToRoad, cellPos, isCenterCell, isValidCell, pointAt, type Area, type MapGeo } from './map';
import { pickWeighted, rand, randInt } from './rng';

export const TPS = BALANCE.ticksPerSecond;
const MAX_TIER = TIERS.length - 1;

export type TeamId = 0 | 1; // 0 = team A (seats 1,2), 1 = team B (seats 3,4)
export type Seat = 1 | 2 | 3 | 4;
export const seatTeam = (seat: Seat): TeamId => (seat <= 2 ? 0 : 1);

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
}

export interface Enemy {
  id: number;
  side: 0 | 1; // spawn end, also the path index
  tier: EnemyTier;
  category: Category;
  faction: number;
  hp: number;
  maxHp: number;
  dist: number;
  x: number; // cached path position (tiles), updated when the enemy moves
  y: number;
  area: Area; // loop A / loop B / bridge / corridor (units only shoot their own area)
  slowTicks: number;
  slow: number;
  armorDown?: number; // extra damage taken (strategist), while armorDownTicks > 0
  armorDownTicks?: number;
}

export interface Team {
  coins: number;
  upgrades: [number, number, number];
  autoMerge: boolean;
}

export interface Spawn {
  tier: EnemyTier;
  category: Category;
}

export interface SimState {
  tick: number;
  rng: number;
  phase: Phase;
  round: number; // 0 during prep
  roundTick: number;
  castleHp: number;
  teams: [Team, Team];
  units: Unit[];
  enemies: Enemy[];
  nextId: number;
  wave: Spawn[]; // current wave composition (spawned identically at both ends)
  waveSpawned: number;
  waveCategory: Category;
  nextCategory: Category;
  faction: number;
  kills: [number, number];
  leaks: number;
}

export type Command =
  | { t: 'draw'; seat: Seat }
  | { t: 'place'; seat: Seat; unit: number; cell: number }
  | { t: 'store'; seat: Seat; unit: number }
  | { t: 'merge'; seat: Seat; unit: number; with?: number[] } // with: the 2 partners (else chosen by the sim)
  | { t: 'keep'; seat: Seat; unit: number; on: boolean }
  | { t: 'sell'; seat: Seat; unit: number }
  | { t: 'upgrade'; seat: Seat; group: number }
  | { t: 'autoMerge'; seat: Seat; on: boolean };

export type SimEvent =
  | { e: 'shot'; unit: number; enemy: number; x0: number; y0: number; x1: number; y1: number; category: Category }
  | { e: 'dmg'; x: number; y: number; amount: number; dealt: number; counter: number; crit: boolean; category: Category }
  | { e: 'kill'; x: number; y: number; coins: number; team: TeamId }
  | { e: 'leak'; damage: number }
  | { e: 'resist'; enemy: number; x: number; y: number } // a boss shrugged off part of a control effect
  | { e: 'merge'; team: TeamId; from: string; to: string }
  | { e: 'draw'; team: TeamId; def: string }
  | { e: 'reject'; seat: Seat; reason: string }
  | { e: 'round'; round: number };

export const GEO: MapGeo = buildMap();

// ---------------------------------------------------------------- setup

export function createSim(seed: number): SimState {
  const s: SimState = {
    tick: 0,
    rng: seed >>> 0,
    phase: 'prep',
    round: 0,
    roundTick: 0,
    castleHp: BALANCE.castle.hp,
    teams: [newTeam(), newTeam()],
    units: [],
    enemies: [],
    nextId: 1,
    wave: [],
    waveSpawned: 0,
    waveCategory: 'sword',
    nextCategory: 'sword',
    faction: 0,
    kills: [0, 0],
    leaks: 0,
  };
  s.nextCategory = CATEGORIES[randInt(s, CATEGORIES.length)];
  return s;
}

function newTeam(): Team {
  return { coins: BALANCE.team.startCoins, upgrades: [0, 0, 0], autoMerge: false };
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

export function canStandOn(def: UnitDef, cell: number): boolean {
  return !BALANCE.units.byCategory[def.category].melee || cellNextToRoad(GEO, cell);
}

export function upgradeCost(s: SimState, team: TeamId, group: number): number {
  const lvl = s.teams[team].upgrades[group];
  return BALANCE.upgrades.baseCost[group] + BALANCE.upgrades.costPerLevel[group] * lvl;
}

export function unitRange(def: UnitDef): number {
  return BALANCE.units.byCategory[def.category].range + (def.trait?.kind === 'range' ? def.trait.value : 0);
}

export function unitAttack(s: SimState, u: Unit, def = unitDef(u)): number {
  const group = BALANCE.upgrades.groupOfTier[def.tier];
  const upg = 1 + BALANCE.upgrades.atkPerLevel[group] * s.teams[u.team].upgrades[group];
  const trait = def.trait?.kind === 'atk' ? 1 + def.trait.value : 1;
  const c = BALANCE.units.byCategory[def.category];
  // damage per hit: tier DPS * role ratio * seconds per hit * tuned category multiplier
  const perHit = BALANCE.units.attackByTier[def.tier] * c.dpsRatio * c.cooldown * BALANCE.units.categoryMult[def.category];
  return perHit * upg * trait;
}

export function cooldownTicks(def: UnitDef): number {
  const speed = def.trait?.kind === 'speed' ? 1 + def.trait.value : 1;
  return Math.max(1, Math.round((BALANCE.units.byCategory[def.category].cooldown * TPS) / speed));
}

export function enemyPos(e: Enemy) {
  return { x: e.x, y: e.y };
}

/** Enemy area a placed unit can shoot: its own loop, or the corridor for center units. */
export function unitArea(u: Unit): Area {
  return isCenterCell(u.cell) ? AREA_CORRIDOR : u.team;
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
 * Units of the same team that can merge with u (u included): soldiers of the same category
 * (any soldier tier), or generals of the same tier.
 */
export function mergeCandidates(s: SimState, u: Unit): Unit[] {
  if (!canMerge(s, u)) return [];
  const d = unitDef(u);
  const general = d.tier >= FIRST_GENERAL_TIER;
  return s.units.filter((o) => {
    if (o.team !== u.team || !canMerge(s, o)) return false;
    const od = unitDef(o);
    return general ? od.tier === d.tier : od.tier < FIRST_GENERAL_TIER && od.category === d.category;
  });
}

/** Lossless partners: same soldier type / same general tier (what auto-merge and the hint use). */
export function mergeTwins(s: SimState, u: Unit): Unit[] {
  const d = unitDef(u);
  return mergeCandidates(s, u).filter((o) => unitDef(o).tier === d.tier && (d.tier >= FIRST_GENERAL_TIER || o.def === u.def));
}

/** The 2 partners the sim picks for u: closest tier first (same tier = no loss), then lowest id. */
export function mergePartners(s: SimState, u: Unit): Unit[] {
  const t = unitDef(u).tier;
  return mergeCandidates(s, u)
    .filter((o) => o !== u)
    .sort((a, b) => Math.abs(unitDef(a).tier - t) - Math.abs(unitDef(b).tier - t) || unitDef(a).tier - unitDef(b).tier || a.id - b.id)
    .slice(0, BALANCE.merge.count - 1);
}

/** Execute effects (future skills) must check this: bosses are immune. */
export function canExecute(e: Enemy): boolean {
  return !(e.tier === 'boss' && BALANCE.boss.executeImmune);
}

export function enemyMaxHp(round: number, tier: EnemyTier): number {
  const r = round - 1;
  const b = BALANCE.enemies;
  return Math.round(b.baseHp * (1 + b.hpLinear * r + b.hpQuad * r * r) * b.tierHp[tier] * b.hpMult);
}

export function roundAllowance(round: number): number {
  return BALANCE.rounds.allowanceBase + BALANCE.rounds.allowancePerRound * (round - 1);
}

export const isBossRound = (round: number) => round % BALANCE.rounds.bossEvery === 0;

// ---------------------------------------------------------------- random rolls (exported for tests)

export function rollDrawDef(s: SimState): string {
  const tier = pickWeighted(s, BALANCE.draw.tierWeights);
  if (tier < FIRST_GENERAL_TIER) return soldierKey(CATEGORIES[randInt(s, CATEGORIES.length)], tier);
  const pool = GENERALS_BY_TIER[tier];
  return pool[randInt(s, pool.length)].key;
}

export function rollMergeDef(s: SimState, from: UnitDef): string {
  const gain = pickWeighted(s, BALANCE.merge.tierGainWeights);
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
  const T = s.teams[team];
  switch (c.t) {
    case 'draw': {
      if (T.coins < BALANCE.draw.cost) return reject(ev, c.seat, '코인 부족');
      const slot = freeSlot(s, team);
      if (slot < 0) return reject(ev, c.seat, '병영이 가득 참');
      T.coins -= BALANCE.draw.cost;
      const def = rollDrawDef(s);
      s.units.push({ id: s.nextId++, team, def, cell: -1, slot, cooldown: 0 });
      ev.push({ e: 'draw', team, def });
      return;
    }
    case 'place': {
      const u = ownUnit(s, c.seat, c.unit);
      if (!u) return reject(ev, c.seat, '유닛 없음');
      if (!isValidCell(GEO, c.cell)) return reject(ev, c.seat, '잘못된 칸');
      if (u.cell === c.cell) return;
      if (!canStandOn(unitDef(u), c.cell)) return reject(ev, c.seat, '근접 병종은 길 옆에만');
      const toCenter = isCenterCell(c.cell);
      const fromCenter = isCenterCell(u.cell);
      if (fromCenter && !toCenter && isLocked(s, u)) return reject(ev, c.seat, '중앙 배치 대기 중');
      const other = unitAtCell(s, team, c.cell);
      if (other && other.team !== team) return reject(ev, c.seat, '다른 팀 자리');
      if (other) {
        if (u.cell >= 0 && !canStandOn(unitDef(other), u.cell)) return reject(ev, c.seat, '맞교환 불가 (근접)');
        if (toCenter && !fromCenter && isLocked(s, other)) return reject(ev, c.seat, '중앙 배치 대기 중');
      } else if (toCenter && !fromCenter && centerCount(s, team) >= BALANCE.center.maxUnitsPerTeam) {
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
      if (!u || u.slot >= 0) return;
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
      if (!doMerge(s, u, ev, partners)) return reject(ev, c.seat, `같은 병종 병사 또는 같은 등급 무장 ${BALANCE.merge.count}명 필요`);
      return;
    }
    case 'keep': {
      const u = ownUnit(s, c.seat, c.unit);
      if (!u) return;
      u.keep = !!c.on;
      return;
    }
    case 'autoMerge': {
      T.autoMerge = !!c.on;
      return;
    }
    case 'sell': {
      const u = ownUnit(s, c.seat, c.unit);
      if (!u) return reject(ev, c.seat, '유닛 없음');
      if (isLocked(s, u)) return reject(ev, c.seat, '중앙 배치 대기 중');
      T.coins += BALANCE.units.sellRefundByTier[unitDef(u).tier];
      s.units = s.units.filter((x) => x !== u);
      return;
    }
    case 'upgrade': {
      const g = c.group;
      if (g !== 0 && g !== 1 && g !== 2) return;
      if (T.upgrades[g] >= BALANCE.upgrades.maxLevel) return reject(ev, c.seat, '최대 레벨');
      const cost = upgradeCost(s, team, g);
      if (T.coins < cost) return reject(ev, c.seat, '코인 부족');
      T.coins -= cost;
      T.upgrades[g]++;
      return;
    }
  }
}

/**
 * Merge u with 2 partners (given, or chosen by mergePartners). The tier roll starts from the
 * LOWEST tier among the 3. Soldiers keep their category (a general of that category past
 * elite, if one exists at that tier); generals become a random general of the rolled tier,
 * preferring the category that appears most among the 3. Returns false when not enough.
 */
export function doMerge(s: SimState, u: Unit, ev: SimEvent[], partners?: Unit[]): boolean {
  const team = u.team;
  if (!canMerge(s, u)) return false;
  const others = partners ?? mergePartners(s, u);
  if (others.length < BALANCE.merge.count - 1) return false;
  const fromDef = unitDef(u);
  const group = [u, ...others].map(unitDef);
  const minTier = Math.min(...group.map((d) => d.tier));
  let category = fromDef.category;
  if (fromDef.tier >= FIRST_GENERAL_TIER) {
    let best = 0;
    for (const c of CATEGORIES) {
      const n = group.filter((d) => d.category === c).length;
      if (n > best || (n === best && c === fromDef.category)) {
        best = n;
        category = c;
      }
    }
  }
  const newDef = rollMergeDef(s, { ...fromDef, tier: minTier, category });
  const freed = others.map((o) => ({ cell: o.cell, slot: o.slot }));
  s.units = s.units.filter((x) => !others.includes(x));
  u.def = newDef;
  u.cooldown = 0;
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
  return true;
}

/** Same category AND same tier triples only (no loss), lowest tier first, ancients excluded. */
export function autoMergeGroup(s: SimState, team: TeamId): Unit[] | undefined {
  let best: Unit[] | undefined;
  let bestTier = 99;
  for (const u of s.units) {
    if (u.team !== team || !canMerge(s, u)) continue;
    const d = unitDef(u);
    if (d.tier >= MAX_TIER || d.tier >= bestTier) continue;
    const same = mergeTwins(s, u).filter((o) => o !== u && unitDef(o).category === d.category);
    if (same.length >= BALANCE.merge.count - 1) {
      best = [u, ...same.slice(0, BALANCE.merge.count - 1)];
      bestTier = d.tier;
    }
  }
  return best;
}

/** Teams with auto-merge on merge one triple per check. */
function autoMerge(s: SimState, ev: SimEvent[]) {
  if (s.tick % BALANCE.merge.autoEveryTicks !== 0) return;
  for (const team of [0, 1] as const) {
    if (!s.teams[team].autoMerge) continue;
    const g = autoMergeGroup(s, team);
    if (g) doMerge(s, g[0], ev, g.slice(1));
  }
}

// ---------------------------------------------------------------- rounds & spawning

function startRound(s: SimState, ev: SimEvent[]) {
  s.round++;
  s.roundTick = 0;
  s.waveCategory = s.nextCategory;
  s.nextCategory = CATEGORIES[randInt(s, CATEGORIES.length)];
  s.faction = (s.round - 1) % BALANCE.factions.length;
  for (const T of s.teams) T.coins += roundAllowance(s.round);
  s.wave = buildWave(s, s.round, s.waveCategory);
  s.waveSpawned = 0;
  ev.push({ e: 'round', round: s.round });
}

function buildWave(s: SimState, round: number, main: Category): Spawn[] {
  if (isBossRound(round)) return [{ tier: 'boss', category: main }];
  const R = BALANCE.rounds;
  const n = R.enemiesBase + Math.floor(R.enemiesPerRound * (round - 1));
  const wave: Spawn[] = [];
  for (let i = 0; i < n; i++) {
    const category = rand(s) < R.mainCategoryShare ? main : CATEGORIES[randInt(s, CATEGORIES.length)];
    let tier: EnemyTier = 'normal';
    const r = rand(s);
    let acc = 0;
    for (const t of ['legend', 'elite', 'rare'] as const) {
      const c = R.tierChance[t];
      if (round < c.fromRound) continue;
      acc += c.base + c.perRound * (round - c.fromRound);
      if (r < acc) {
        tier = t;
        break;
      }
    }
    wave.push({ tier, category });
  }
  return wave;
}

function spawn(s: SimState) {
  const interval = Math.round(BALANCE.rounds.spawnIntervalSeconds * TPS);
  if (s.waveSpawned >= s.wave.length || s.roundTick % interval !== 0) return;
  const w = s.wave[s.waveSpawned++];
  for (const side of [0, 1] as const) {
    const hp = enemyMaxHp(s.round, w.tier);
    const start = GEO.paths[side].points[0];
    s.enemies.push({
      id: s.nextId++,
      side,
      tier: w.tier,
      category: w.category,
      faction: s.faction,
      hp,
      maxHp: hp,
      dist: 0,
      x: start.x,
      y: start.y,
      area: GEO.paths[side].areas[0],
      slowTicks: 0,
      slow: 0,
    });
  }
}

// ---------------------------------------------------------------- combat

function auraBonus(s: SimState, u: Unit): number {
  const p = cellPos(GEO, u.team, u.cell);
  let best = 0;
  for (const o of s.units) {
    if (o === u || o.team !== u.team || o.cell < 0) continue;
    const t = unitDef(o).trait;
    if (t?.kind !== 'aura') continue;
    const q = cellPos(GEO, o.team, o.cell);
    if (Math.abs(q.x - p.x) <= 1 && Math.abs(q.y - p.y) <= 1) best = Math.max(best, t.value);
  }
  return best;
}

function hit(s: SimState, def: UnitDef, base: number, e: Enemy, scale: number, ev: SimEvent[]) {
  const ci = counterIndex(def.category, e.category);
  let crit = false;
  let dmg = base * BALANCE.counter[ci] * scale;
  if ((e.armorDownTicks ?? 0) > 0) dmg *= 1 + (e.armorDown ?? 0);
  if (def.trait?.kind === 'crit' && rand(s) < def.trait.value) {
    crit = true;
    dmg *= BALANCE.units.critMult;
  }
  dmg = Math.max(1, Math.round(dmg));
  const dealt = Math.min(dmg, Math.max(0, e.hp));
  e.hp -= dmg;
  const p = enemyPos(e);
  ev.push({ e: 'dmg', x: p.x, y: p.y, amount: dmg, dealt, counter: ci, crit, category: def.category });
  const armor = def.category === 'strategist' ? BALANCE.units.armorDownByTier[def.tier] : 0;
  if (armor > 0 && armor >= (e.armorDown ?? 0)) {
    e.armorDown = armor;
    e.armorDownTicks = BALANCE.units.armorDownTicks;
  }
  const slow = BALANCE.units.byCategory[def.category].slow ?? 0;
  const traitSlow = def.trait?.kind === 'slow' ? def.trait.value : 0;
  if (slow > 0 || traitSlow > 0) {
    const amount = Math.max(slow, traitSlow);
    const ticks = traitSlow > 0 ? BALANCE.units.traitSlowTicks : BALANCE.units.strategistSlowTicks;
    applyControl(e, amount, ticks, ev);
  }
}

/**
 * Every control effect (slow now; stop / freeze / stun later) goes through here:
 * bosses take only BALANCE.boss.controlFactor of both strength and duration.
 */
export function applyControl(e: Enemy, strength: number, ticks: number, ev: SimEvent[]) {
  if (e.tier === 'boss') {
    strength *= BALANCE.boss.controlFactor;
    ticks = Math.max(1, Math.round(ticks * BALANCE.boss.controlFactor));
    ev.push({ e: 'resist', enemy: e.id, x: e.x, y: e.y });
  }
  if (strength >= e.slow || e.slowTicks <= 0) {
    e.slow = strength;
    e.slowTicks = Math.max(e.slowTicks, ticks);
  }
}

function within(e: Enemy, x: number, y: number, r: number): boolean {
  const p = enemyPos(e);
  const dx = p.x - x;
  const dy = p.y - y;
  return dx * dx + dy * dy <= r * r;
}

function unitsAct(s: SimState, ev: SimEvent[]) {
  for (const u of s.units) {
    if (u.cell < 0) continue;
    if (u.cooldown > 0) u.cooldown--;
    if (u.cooldown > 0) continue;
    const def = unitDef(u);
    const pos = cellPos(GEO, u.team, u.cell);
    const range = unitRange(def);
    // zone units shoot only their own loop, center units only the corridor
    const area = unitArea(u);
    let target: Enemy | undefined;
    let bestD = Infinity;
    for (const e of s.enemies) {
      if (e.hp <= 0 || e.area !== area) continue;
      const p = enemyPos(e);
      const dx = p.x - pos.x;
      const dy = p.y - pos.y;
      const d = dx * dx + dy * dy;
      if (d <= range * range && d < bestD) {
        bestD = d;
        target = e;
      }
    }
    if (!target) continue;
    u.cooldown = cooldownTicks(def);
    const base = unitAttack(s, u, def) * (1 + auraBonus(s, u));
    const tp = enemyPos(target);
    ev.push({ e: 'shot', unit: u.id, enemy: target.id, x0: pos.x, y0: pos.y, x1: tp.x, y1: tp.y, category: def.category });
    const victims: [Enemy, number][] = [[target, 1]];
    const role = BALANCE.units.byCategory[def.category];
    if (role.splash) {
      // strategist: everything around the target
      for (const e of s.enemies) {
        if (e !== target && e.hp > 0 && e.area === area && within(e, tp.x, tp.y, role.splash)) victims.push([e, 1]);
      }
    }
    if (role.pierce && role.pierce > 1) {
      // spear: the hit goes through to the nearest enemies behind/around the target
      const extra = s.enemies
        .filter((e) => e !== target && e.hp > 0 && e.area === area && within(e, tp.x, tp.y, BALANCE.units.pierceGap))
        .sort((a, b) => {
          const da = (a.x - tp.x) * (a.x - tp.x) + (a.y - tp.y) * (a.y - tp.y);
          const db = (b.x - tp.x) * (b.x - tp.x) + (b.y - tp.y) * (b.y - tp.y);
          return da - db || a.id - b.id;
        })
        .slice(0, role.pierce - 1);
      for (const e of extra) victims.push([e, 1]);
    }
    if (def.trait?.kind === 'splash') {
      const r = def.trait.value;
      for (const e of s.enemies) {
        if (e.hp > 0 && e.area === area && !victims.some((v) => v[0] === e) && within(e, tp.x, tp.y, r)) {
          victims.push([e, BALANCE.units.traitSplashDamage]);
        }
      }
    }
    for (const [e, scale] of victims) {
      hit(s, def, base, e, scale, ev);
      if (e.hp <= 0) {
        const coins = BALANCE.enemies.killCoins[e.tier] + (def.trait?.kind === 'gold' ? def.trait.value : 0);
        s.teams[u.team].coins += coins;
        s.kills[u.team]++;
        const p = enemyPos(e);
        ev.push({ e: 'kill', x: p.x, y: p.y, coins, team: u.team });
      }
    }
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);
}

function moveEnemies(s: SimState, ev: SimEvent[]) {
  const keep: Enemy[] = [];
  for (const e of s.enemies) {
    let speed = BALANCE.enemies.speed[e.tier] / TPS;
    if (e.slowTicks > 0) {
      speed *= 1 - e.slow;
      e.slowTicks--;
    }
    if (e.armorDownTicks && e.armorDownTicks > 0 && --e.armorDownTicks === 0) e.armorDown = 0;
    e.dist += speed;
    const p = pointAt(GEO.paths[e.side], e.dist);
    e.x = p.x;
    e.area = p.area;
    e.y = p.y;
    if (e.dist >= GEO.paths[e.side].length) {
      const damage = BALANCE.castle.damageByEnemyTier[e.tier];
      s.castleHp = Math.max(0, s.castleHp - damage);
      s.leaks++;
      ev.push({ e: 'leak', damage });
    } else keep.push(e);
  }
  s.enemies = keep;
  if (s.castleHp <= 0) s.phase = 'lost';
}

// ---------------------------------------------------------------- step

/**
 * Advance one tick. Commands are applied first, in the given order
 * (a lockstep layer must deliver them in the same order on every peer).
 */
export function step(s: SimState, commands: readonly Command[] = []): SimEvent[] {
  const ev: SimEvent[] = [];
  if (s.phase === 'lost' || s.phase === 'won') return ev;
  for (const c of commands) applyCommand(s, c, ev);
  autoMerge(s, ev);

  if (s.phase === 'prep') {
    if (s.tick >= BALANCE.rounds.prepSeconds * TPS) {
      s.phase = 'running';
      startRound(s, ev);
    }
  } else if (s.roundTick >= BALANCE.rounds.seconds * TPS && s.round < BALANCE.rounds.total) {
    startRound(s, ev);
  }

  if (s.phase === 'running') {
    spawn(s);
    moveEnemies(s, ev);
    if (s.phase === 'running') unitsAct(s, ev);
    s.roundTick++;
    if (
      s.phase === 'running' &&
      s.round === BALANCE.rounds.total &&
      s.waveSpawned >= s.wave.length &&
      s.enemies.length === 0
    ) {
      s.phase = 'won';
    }
  }
  s.tick++;
  return ev;
}

/** Ticks left in the current round (or prep). */
export function ticksLeft(s: SimState): number {
  if (s.phase === 'prep') return BALANCE.rounds.prepSeconds * TPS - s.tick;
  return Math.max(0, BALANCE.rounds.seconds * TPS - s.roundTick);
}

/** FNV-1a hash of the full state, for determinism checks / desync detection. */
export function hashState(s: SimState): string {
  const str = JSON.stringify(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

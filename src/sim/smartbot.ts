// Smart deterministic auto-player (balance pass): plays one seat like a decent human. Compared with the greedy
// bot (bot.ts, kept as the "naive" reference) it
// - merges through the 합성 panel (mergeTier), lowest tier first, but keeps a few soldiers of the category that
//   counters the coming wave;
// - places by matchup against the NEXT wave (counter multiplier x unit power), melee on road-side cells, ranged
//   inside, and swaps a weak field unit out when a clearly better one waits in the barracks;
// - keeps the 3 center cells filled with strong ranged units once the zone is built;
// - spends: draws while the barracks has room, buys the upgrade of the group that carries most field power when
//   draws are not useful, sells barracks clutter that can never form a set.
// One command per call; call it every few ticks for each seat (two seats share a team's coins and units).

import { BALANCE, type Category } from '../../config/balance';
import { counterMultiplier } from './defs';
import { cellNextToRoad, cellPos, CENTER_BASE, isCenterCell, pointAt } from './map';
import {
  barracksOf,
  canStandOn,
  centerCount,
  GEO,
  bossAhead,
  isLocked,
  mergeSets,
  roundAllowance,
  unitAtCell,
  unitDef,
  unitRange,
  upgradeCost,
  upgradeValue,
  fieldPowerByGroup,
  DRAW_VALUE,
  type Command,
  type Seat,
  type SimState,
  type TeamId,
  type Unit,
} from './sim';

/** Habits of the smart bot (the balance harness may change them for A/B runs). */
export const SMART = {
  builtField: 4, // zone units before the bot weighs upgrades against draws
  saveRounds: 2, // saves for a worthwhile upgrade when it is this many rounds of allowance away
  upgradeOver: 1.0, // buys a level when it adds this many times a draw's attack per coin
  refundFromRound: 40,
  holdMerges: 1, // 1: merge soldiers only when space is short
  mergeWhenFreeCells: 2, // "short": this many free zone cells or fewer // refunds idle upgrade lines (no units of that group on the field) from this round
  // 1: from the round before a boss until it is dead, place, swap and reposition by the boss counters;
  // 2: the same moves but blind to the boss's category (balance check); 0: no preparation
  bossPrep: 1,
  swapRatio: 1.5, // a barracks unit replaces a field unit when it is this many times stronger
  bossSwapRatio: 1.15, // ... while preparing for a boss
};

/** What the bot plays against: the boss while one is coming or alive, else the next wave's category. */
function opponent(s: SimState): { cat: Category; boss: boolean } {
  const b = bossAhead(s);
  return b ? { cat: b.category, boss: true } : { cat: s.nextCategory, boss: false };
}

/** Road length (tiles, own zone's part of the path) a unit with `range` covers from a zone cell. Cached. */
const coverCache = new Map<string, number>();
function coverage(team: TeamId, cell: number, range: number): number {
  const key = `${team}:${cell}:${range}`;
  let v = coverCache.get(key);
  if (v === undefined) {
    const path = GEO.paths[team];
    const c = cellPos(GEO, team, cell);
    v = 0;
    for (let d = 0; d < path.length; d += 0.25) {
      const p = pointAt(path, d);
      if (p.area === team && Math.hypot(p.x - c.x, p.y - c.y) <= range) v += 0.25;
    }
    coverCache.set(key, v);
  }
  return v;
}

/**
 * Expected power of a merge result over its 3 inputs for a tier (tier-gain odds of BALANCE.merge, capped at
 * ancient; base attack x the team's upgrade bonus of the result's group).
 */
export function mergeValue(s: SimState, team: TeamId, tier: number): number {
  const U = BALANCE.upgrades;
  const power = (t: number) => BALANCE.units.attackByTier[t] * (1 + U.atkPerLevel[U.groupOfTier[t]] * s.teams[team].upgrades[U.groupOfTier[t]]);
  const w = BALANCE.merge.tierGainWeights;
  const total = w.reduce((a, b) => a + b, 0);
  let exp = 0;
  w.forEach((p, g) => (exp += (p / total) * power(Math.min(BALANCE.units.attackByTier.length - 1, tier + g))));
  return exp / (BALANCE.merge.count * power(tier));
}

/** Power of a unit against the coming wave: tier attack x role x tuned category x counter vs the next category. */
export function unitPower(s: SimState, u: Unit): number {
  const d = unitDef(u);
  const c = BALANCE.units.byCategory[d.category];
  const o = opponent(s);
  // without (counter-aware) boss preparation the bot ignores the boss's category (counter 1)
  const counter = o.boss && SMART.bossPrep !== 1 ? 1 : counterMultiplier(d.category, o.cat, o.boss);
  // area roles hit several enemies of the dense waves
  const area = c.splash ? 1.6 : c.pierce ? 1.3 : 1;
  return BALANCE.units.attackByTier[d.tier] * c.dpsRatio * BALANCE.units.categoryMult[d.category] * counter * area;
}

/** `only`: balance tests — keep a single category, sell everything else. */
export function smartBotCommand(s: SimState, team: TeamId, seat: Seat, only?: Category): Command | undefined {
  if (s.phase === 'lost' || s.phase === 'won') return;
  const T = s.teams[team];
  const mine = s.units.filter((u) => u.team === team);
  // mono-category play (balance checks): only `only` goes on the field (off-category field units are sold);
  // other draws wait in the barracks as merge material and are sold first when it is full
  const offField = only ? mine.find((u) => u.cell >= 0 && unitDef(u).category !== only && !isLocked(s, u)) : undefined;
  if (offField) return { t: 'sell', seat, unit: offField.id };
  const tierOf = (u: Unit) => unitDef(u).tier;
  const bar = barracksOf(s, team).filter((u): u is Unit => u !== undefined);
  const field = mine.filter((u) => u.cell >= 0 && !isCenterCell(u.cell));

  // 1. merge every tier whose expected result beats its 3 inputs (base power x upgrades; generals keep skills)
  const sets = mergeSets(s, team);
  const mergeable = [...sets.keys()].filter((t) => mergeValue(s, team, t) > 1);
  if (mergeable.length) return { t: 'mergeTier', seat, tier: Math.min(...mergeable) };

  // 2. place the best barracks unit (power vs the next wave); free cell, else swap out a clearly weaker one
  const ratio = SMART.bossPrep && opponent(s).boss ? SMART.bossSwapRatio : SMART.swapRatio;
  const byPower = [...bar].filter((u) => !only || unitDef(u).category === only).sort((a, b) => unitPower(s, b) - unitPower(s, a) || a.id - b.id);
  for (const u of byPower) {
    const def = unitDef(u);
    const melee = BALANCE.units.byCategory[def.category].melee;
    // the free cell covering the most road at this unit's range; ranged units leave road-side cells to melee
    // when an inner cell covers as much
    let best = -1;
    let bestV = -1;
    const range = unitRange(def);
    for (let c = 0; c < GEO.cellCount; c++) {
      if (unitAtCell(s, team, c) || !canStandOn(def, c)) continue;
      const v = coverage(team, c, range) + (!melee && !cellNextToRoad(GEO, c) ? 0.5 : 0);
      if (v > bestV) {
        best = c;
        bestV = v;
      }
    }
    if (best >= 0) return { t: 'place', seat, unit: u.id, cell: best };
    const p = unitPower(s, u);
    let weakest: Unit | undefined;
    for (const f of field) {
      if (isLocked(s, f) || !canStandOn(def, f.cell)) continue;
      if (unitPower(s, f) * ratio >= p) continue; // only clear upgrades (swaps cost tempo)
      if (!weakest || unitPower(s, f) < unitPower(s, weakest)) weakest = f;
    }
    if (weakest) return { t: 'place', seat, unit: u.id, cell: weakest.cell };
  }

  // 2b. boss coming: move the units that counter it to the cells that see the most road (swap two field units
  //     when the stronger one stands on the cell with less coverage)
  if (SMART.bossPrep && opponent(s).boss) {
    let bestGain = 0;
    let move: Command | undefined;
    for (const a of field) {
      if (isLocked(s, a)) continue;
      const pa = unitPower(s, a);
      const ra = unitRange(unitDef(a));
      for (const b of field) {
        if (b === a || isLocked(s, b) || !canStandOn(unitDef(a), b.cell) || !canStandOn(unitDef(b), a.cell)) continue;
        const pb = unitPower(s, b);
        const rb = unitRange(unitDef(b));
        const now = pa * coverage(team, a.cell, ra) + pb * coverage(team, b.cell, rb);
        const swapped = pa * coverage(team, b.cell, ra) + pb * coverage(team, a.cell, rb);
        const gain = swapped - now;
        if (gain > bestGain && gain > 0.1 * now) {
          bestGain = gain;
          move = { t: 'place', seat, unit: a.id, cell: b.cell };
        }
      }
    }
    if (move) return move;
  }

  // 3. center cells: the strongest ranged field units, once the zone has a few
  if (field.length >= 10 && centerCount(s, team) < BALANCE.center.maxUnitsPerTeam) {
    const half = GEO.centerCells.length / 2;
    const order: number[] = [];
    for (const col of team === 0 ? [0, 1] : [1, 0]) for (let r = half - 1; r >= 0; r--) order.push(CENTER_BASE + col * half + r);
    const free = order.find((c) => !unitAtCell(s, team, c)) ?? -1;
    const best = field
      .filter((u) => !BALANCE.units.byCategory[unitDef(u).category].melee && tierOf(u) >= 2)
      .sort((a, b) => tierOf(b) - tierOf(a) || unitPower(s, b) - unitPower(s, a) || a.id - b.id)[0];
    if (free >= 0 && best) return { t: 'place', seat, unit: best.id, cell: free };
  }

  // 4. spend: build the zone first (draws), then split between upgrades of the group that carries most field
  //    power and more draws (the barracks keeps feeding merges)
  const freeSlots = BALANCE.team.barracksSlots - bar.length;
  const built = field.length >= SMART.builtField;
  if (T.coins >= BALANCE.draw.cost && freeSlots > 2 && !built) return { t: 'draw', seat };
  // boss coming: draws (looking for counters) before upgrades
  if (SMART.bossPrep && opponent(s).boss && T.coins >= BALANCE.draw.cost && freeSlots > 0) return { t: 'draw', seat };
  // upgrades by value: the level that adds the most attack per coin, when it beats a draw (DRAW_VALUE)
  const groups = fieldPowerByGroup(s, team);
  const best = [0, 1, 2].sort((a, b) => upgradeValue(s, team, b) - upgradeValue(s, team, a) || a - b)[0];
  if (built && upgradeValue(s, team, best) >= SMART.upgradeOver * DRAW_VALUE) {
    const cost = upgradeCost(s, team, best);
    if (T.coins >= cost) return { t: 'upgrade', seat, group: best };
    // within a couple of rounds of allowance: save up for it (no draw); else keep drawing
    if (cost - T.coins <= SMART.saveRounds * roundAllowance(s.round)) return;
  }

  // 5b. late game: refund a line whose units are gone from the field (its levels help nobody) to afford draws
  if (s.round >= SMART.refundFromRound && T.coins < BALANCE.draw.cost && freeSlots > 0) {
    const idle = [2, 1, 0].find((g) => T.upgrades[g] > 0 && groups[g] === 0);
    if (idle !== undefined) return { t: 'refund', seat, group: idle };
  }

  // 6. draw into the last slots (the zone is full: new units only feed merges / swaps)
  if (T.coins >= BALANCE.draw.cost && freeSlots > 0) return { t: 'draw', seat };

  // 7. barracks full: sell the weakest unit that has no partner of its kind
  if (freeSlots === 0) {
    const kind = (u: Unit) => `t${tierOf(u)}`; // any 3 of a tier merge: a unit is "lone" when its tier has no 2 partners
    const counts = new Map<string, number>();
    for (const u of mine) if (!isLocked(s, u)) counts.set(kind(u), (counts.get(kind(u)) ?? 0) + 1);
    // generals are kept (they always become merge material of a higher tier); only soldiers are sold
    const offCat = only ? bar.filter((u) => unitDef(u).category !== only).sort((a, b) => tierOf(a) - tierOf(b) || a.id - b.id)[0] : undefined;
    if (offCat) return { t: 'sell', seat, unit: offCat.id };
    const soldiers = bar.filter((u) => tierOf(u) < 3);
    const lone = soldiers.filter((u) => (counts.get(kind(u)) ?? 0) < 2).sort((a, b) => unitPower(s, a) - unitPower(s, b) || a.id - b.id)[0];
    const sell = lone ?? [...soldiers].sort((a, b) => unitPower(s, a) - unitPower(s, b) || a.id - b.id)[0];
    if (sell) return { t: 'sell', seat, unit: sell.id };
  }
  return;
}

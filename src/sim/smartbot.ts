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
import { counterIndex } from './defs';
import { cellNextToRoad, CENTER_BASE, isCenterCell } from './map';
import {
  barracksOf,
  canStandOn,
  centerCount,
  GEO,
  isLocked,
  mergeSets,
  roundAllowance,
  unitAtCell,
  unitDef,
  upgradeCost,
  type Command,
  type Seat,
  type SimState,
  type TeamId,
  type Unit,
} from './sim';

/** Habits of the smart bot (the balance harness may change them for A/B runs). */
export const SMART = {
  builtField: 8, // zone units before the bot starts buying upgrades
  saveRounds: 4, // saves for the main upgrade when it is this many rounds of allowance away
  refundFromRound: 40, // refunds idle upgrade lines (no units of that group on the field) from this round
};

/** Power of a unit against the coming wave: tier attack x role x tuned category x counter vs the next category. */
export function unitPower(s: SimState, u: Unit): number {
  const d = unitDef(u);
  const c = BALANCE.units.byCategory[d.category];
  const counter = BALANCE.counter[counterIndex(d.category, s.nextCategory)];
  // area roles hit several enemies of the dense waves
  const area = c.splash ? 1.6 : c.pierce ? 1.3 : 1;
  return BALANCE.units.attackByTier[d.tier] * c.dpsRatio * BALANCE.units.categoryMult[d.category] * counter * area;
}

/** `only`: balance tests — keep a single category, sell everything else. */
export function smartBotCommand(s: SimState, team: TeamId, seat: Seat, only?: Category): Command | undefined {
  if (s.phase === 'lost' || s.phase === 'won') return;
  const T = s.teams[team];
  const mine = s.units.filter((u) => u.team === team);
  if (only) {
    const off = mine.find((u) => unitDef(u).category !== only && !isLocked(s, u));
    if (off) return { t: 'sell', seat, unit: off.id };
  }
  const tierOf = (u: Unit) => unitDef(u).tier;
  const bar = barracksOf(s, team).filter((u): u is Unit => u !== undefined);
  const field = mine.filter((u) => u.cell >= 0 && !isCenterCell(u.cell));

  // 1. merge: every set of the lowest tier that has any
  const sets = mergeSets(s, team);
  if (sets.size) return { t: 'mergeTier', seat, tier: Math.min(...sets.keys()) };

  // 2. place the best barracks unit (power vs the next wave); free cell, else swap out a clearly weaker one
  const byPower = [...bar].sort((a, b) => unitPower(s, b) - unitPower(s, a) || a.id - b.id);
  for (const u of byPower) {
    const def = unitDef(u);
    const melee = BALANCE.units.byCategory[def.category].melee;
    let best = -1;
    for (let c = 0; c < GEO.cellCount; c++) {
      if (unitAtCell(s, team, c) || !canStandOn(def, c)) continue;
      const road = cellNextToRoad(GEO, c);
      // ranged units prefer inner cells (road-side ones are for melee)
      if (best < 0 || (!melee && !road && cellNextToRoad(GEO, best))) best = c;
    }
    if (best >= 0) return { t: 'place', seat, unit: u.id, cell: best };
    const p = unitPower(s, u);
    let weakest: Unit | undefined;
    for (const f of field) {
      if (isLocked(s, f) || !canStandOn(def, f.cell)) continue;
      if (unitPower(s, f) * 1.5 >= p) continue; // only clear upgrades (swaps cost tempo)
      if (!weakest || unitPower(s, f) < unitPower(s, weakest)) weakest = f;
    }
    if (weakest) return { t: 'place', seat, unit: u.id, cell: weakest.cell };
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
  const groups = [0, 0, 0];
  for (const u of mine) if (u.cell >= 0) groups[BALANCE.upgrades.groupOfTier[tierOf(u)]] += BALANCE.units.attackByTier[tierOf(u)];
  const order = [0, 1, 2].sort((a, b) => groups[b] - groups[a]);
  for (const g of order) {
    if (groups[g] <= 0 || T.upgrades[g] >= BALANCE.upgrades.maxLevel) continue;
    const cost = upgradeCost(s, team, g);
    if (T.coins >= cost) return { t: 'upgrade', seat, group: g };
    // within a few rounds of allowance: save up for it; else keep drawing
    if (built && cost - T.coins <= SMART.saveRounds * roundAllowance(s.round)) return;
    break;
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
    const kind = (u: Unit) => (tierOf(u) >= 3 ? `g${tierOf(u)}` : u.def);
    const counts = new Map<string, number>();
    for (const u of mine) if (!isLocked(s, u)) counts.set(kind(u), (counts.get(kind(u)) ?? 0) + 1);
    // generals are kept (they merge with any general of their tier later); only soldiers are sold
    const soldiers = bar.filter((u) => tierOf(u) < 3);
    const lone = soldiers.filter((u) => (counts.get(kind(u)) ?? 0) < 2).sort((a, b) => unitPower(s, a) - unitPower(s, b) || a.id - b.id)[0];
    const sell = lone ?? [...soldiers].sort((a, b) => unitPower(s, a) - unitPower(s, b) || a.id - b.id)[0];
    if (sell) return { t: 'sell', seat, unit: sell.id };
  }
  return;
}

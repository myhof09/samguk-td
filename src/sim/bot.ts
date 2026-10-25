// Greedy deterministic auto-player: used by the headless simulator, tests and the "봇" toggle.
// Returns at most one command per call; call it every few ticks.

import { BALANCE, type Category } from '../../config/balance';
import { cellNextToRoad, CENTER_BASE, isCenterCell } from './map';
import {
  barracksOf,
  canStandOn,
  centerCount,
  GEO,
  isLocked,
  mergeCandidates,
  unitAtCell,
  unitDef,
  upgradeCost,
  type Command,
  type Seat,
  type SimState,
  type TeamId,
  type Unit,
} from './sim';

const MAX_TIER = 5;

/** `only`: balance tests — the bot keeps a single category and sells everything else. */
export function botCommand(s: SimState, team: TeamId, seat: Seat = team === 0 ? 1 : 3, only?: Category): Command | undefined {
  if (s.phase === 'lost' || s.phase === 'won') return;
  const T = s.teams[team];
  const mine = s.units.filter((u) => u.team === team);
  const tierOf = (u: Unit) => unitDef(u).tier;

  if (only) {
    const off = mine.find((u) => unitDef(u).category !== only && !isLocked(s, u));
    if (off) return { t: 'sell', seat, unit: off.id };
  }

  // 1. merge (lowest tier first, never ancients, never locked center units)
  let merge: Unit | undefined;
  for (const u of mine) {
    if (tierOf(u) >= MAX_TIER || isLocked(s, u) || (merge && tierOf(merge) <= tierOf(u))) continue;
    if (mergeCandidates(s, u).length >= BALANCE.merge.count) merge = u;
  }
  if (merge) return { t: 'merge', seat, unit: merge.id };

  // 2. place barracks units in the zone; melee next to the road, ranged prefer inner cells
  const bar = barracksOf(s, team).filter((u): u is Unit => u !== undefined);
  const field = mine.filter((u) => u.cell >= 0 && !isCenterCell(u.cell));
  for (const u of [...bar].sort((a, b) => tierOf(b) - tierOf(a) || a.id - b.id)) {
    const def = unitDef(u);
    const melee = BALANCE.units.byCategory[def.category].melee;
    let best = -1;
    for (let c = 0; c < GEO.cellCount; c++) {
      if (unitAtCell(s, team, c) || !canStandOn(def, c)) continue;
      if (best < 0 || (!melee && !cellNextToRoad(GEO, c) && cellNextToRoad(GEO, best))) best = c;
    }
    if (best >= 0) return { t: 'place', seat, unit: u.id, cell: best };
    // zone full: swap out the weakest zone unit this one can replace
    let weakest: Unit | undefined;
    for (const f of field) {
      if (tierOf(f) >= def.tier || !canStandOn(def, f.cell)) continue;
      if (!weakest || tierOf(f) < tierOf(weakest)) weakest = f;
    }
    if (weakest) return { t: 'place', seat, unit: u.id, cell: weakest.cell };
  }

  // 3. center line: once the zone has enough units, send the strongest zone units to the corridor
  if (field.length >= BALANCE.bot.centerFromFieldUnits && centerCount(s, team) < BALANCE.center.maxUnitsPerTeam) {
    // own column first (A left, B right), bottom (closest to the castle) up
    const half = GEO.centerCells.length / 2;
    const order: number[] = [];
    for (const col of team === 0 ? [0, 1] : [1, 0]) for (let r = half - 1; r >= 0; r--) order.push(CENTER_BASE + col * half + r);
    const free = order.find((c) => !unitAtCell(s, team, c)) ?? -1;
    const best = [...field].sort((a, b) => tierOf(b) - tierOf(a) || a.id - b.id)[0];
    if (free >= 0 && best) return { t: 'place', seat, unit: best.id, cell: free };
  }

  // 4. upgrade once the zone is mostly built
  const groups = [0, 0, 0];
  for (const u of mine) if (u.cell >= 0) groups[BALANCE.upgrades.groupOfTier[tierOf(u)]] += BALANCE.units.attackByTier[tierOf(u)];
  const g = groups.indexOf(Math.max(...groups));
  if (
    field.length >= BALANCE.bot.upgradeFromFieldUnits &&
    T.upgrades[g] < BALANCE.upgrades.maxLevel &&
    T.coins >= upgradeCost(s, team, g)
  ) {
    return { t: 'upgrade', seat, group: g };
  }

  // 5. draw
  const freeSlot = bar.length < BALANCE.team.barracksSlots;
  if (T.coins >= BALANCE.draw.cost && freeSlot) return { t: 'draw', seat };

  // 6. barracks full and nothing placeable: sell the weakest unit with the fewest copies
  if (!freeSlot) {
    let sell: Unit | undefined;
    let key = Infinity;
    for (const u of bar) {
      const k = tierOf(u) * 10 + mergeCandidates(s, u).length;
      if (k < key) {
        key = k;
        sell = u;
      }
    }
    if (sell) return { t: 'sell', seat, unit: sell.id };
  }
  return;
}

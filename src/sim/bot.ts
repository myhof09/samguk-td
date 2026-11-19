// Greedy deterministic auto-player: used by the headless simulator, tests and the "봇" toggle.
// Returns at most one command per call; call it every few ticks.

import { BALANCE, type Category } from '../../config/balance';
import { cellNextToRoad, CENTER_BASE, isCenterCell } from './map';
import {
  mergeSets,
  barracksOf,
  canStandOn,
  centerCount,
  geoOf,
  isLocked,
  mergeCandidates,
  unitAtCell,
  unitDef,
  upgradeCost,
  fieldPowerByGroup,
  type Command,
  type Seat,
  type SimState,
  type TeamId,
  type Unit,
  mythBotCommand,
} from './sim';

/** `only`: balance tests — the bot keeps a single category and sells everything else. */
/** Shared cells a bot tries, its own first: 2-player map its column (A left, B right) bottom up; 4-player map the
 *  shared cells nearest its zone's exit first. */
export function sharedOrder(s: SimState, team: TeamId): number[] {
  const geo = geoOf(s);
  if (s.mode === 4) {
    const exit = geo.paths[team].points[geo.paths[team].points.length - 3];
    return geo.centerCells
      .map((c, i) => ({ i, d: Math.abs(c.x - exit.x) + Math.abs(c.y - exit.y) }))
      .sort((a, b) => a.d - b.d || a.i - b.i)
      .map((x) => CENTER_BASE + x.i);
  }
  const half = geo.centerCells.length / 2;
  const order: number[] = [];
  for (const col of team === 0 ? [0, 1] : [1, 0]) for (let r = half - 1; r >= 0; r--) order.push(CENTER_BASE + col * half + r);
  return order;
}

export function botCommand(s: SimState, team: TeamId, seat: Seat = team + 1, only?: Category): Command | undefined {
  if (s.phase === 'lost' || s.phase === 'won') return;
  const myth = mythBotCommand(s, team, seat); // 신화: merge, 나중에, 제갈량's pick
  if (myth) return myth;
  const T = s.teams[team];
  const mine = s.units.filter((u) => u.team === team);
  const tierOf = (u: Unit) => unitDef(u).tier;

  if (only) {
    const off = mine.find((u) => unitDef(u).category !== only && !isLocked(s, u));
    if (off) return { t: 'sell', seat, unit: off.id };
  }

  // 1. 합성 row of the lowest tier that has sets (never ancients)
  const tiers = [...mergeSets(s, team).keys()];
  if (tiers.length) return { t: 'mergeTier', seat, tier: Math.min(...tiers) };

  // 2. place barracks units in the zone; melee next to the road, ranged prefer inner cells
  const bar = barracksOf(s, team).filter((u): u is Unit => u !== undefined);
  const field = mine.filter((u) => u.cell >= 0 && !isCenterCell(u.cell));
  for (const u of [...bar].sort((a, b) => tierOf(b) - tierOf(a) || a.id - b.id)) {
    const def = unitDef(u);
    const melee = BALANCE.units.byCategory[def.category].melee;
    let best = -1;
    const geo = geoOf(s);
    for (let c = 0; c < geo.cellCount; c++) {
      if (unitAtCell(s, team, c) || !canStandOn(def, c, geo)) continue;
      if (best < 0 || (!melee && !cellNextToRoad(geo, c) && cellNextToRoad(geo, best))) best = c;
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
    const free = sharedOrder(s, team).find((c) => !unitAtCell(s, team, c)) ?? -1;
    const best = [...field].sort((a, b) => tierOf(b) - tierOf(a) || a.id - b.id)[0];
    if (free >= 0 && best) return { t: 'place', seat, unit: best.id, cell: free };
  }

  // 4. upgrade the group with most field attack once it carries enough (greedy: no saving, no value check)
  const groups = fieldPowerByGroup(s, team);
  const g = groups.indexOf(Math.max(...groups));
  if (groups[g] >= BALANCE.bot.upgradeMinPower && T.upgrades[g] < BALANCE.upgrades.maxLevel && T.coins >= upgradeCost(s, team, g)) {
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

// Simple deterministic auto-player, used by tests/balance runs and the "auto" toggle.
// Returns at most one command per call; call it every few ticks.

import { BALANCE } from '../../config/balance';
import { getDef } from './defs';
import { cellNextToRoad } from './map';
import {
  barracksOf,
  canStandOn,
  GEO,
  mergeCandidates,
  unitAtCell,
  unitDef,
  upgradeCost,
  type Command,
  type Seat,
  type SimState,
  type TeamId,
} from './sim';

export function botCommand(s: SimState, team: TeamId, seat: Seat = team === 0 ? 1 : 3): Command | undefined {
  if (s.phase === 'lost' || s.phase === 'won') return;
  const T = s.teams[team];
  const mine = s.units.filter((u) => u.team === team);

  // 1. merge whenever possible (lowest tier first)
  const mergeable = mine
    .filter((u) => mergeCandidates(s, u).length >= BALANCE.merge.count && unitDef(u).tier < 5)
    .sort((a, b) => unitDef(a).tier - unitDef(b).tier || a.id - b.id);
  if (mergeable.length) return { t: 'merge', seat, unit: mergeable[0].id };

  // 2. place barracks units on the field
  const bar = barracksOf(s, team).filter((u) => u !== undefined);
  for (const u of bar) {
    const def = unitDef(u);
    let best = -1;
    for (let c = 0; c < GEO.cellCount; c++) {
      if (unitAtCell(s, team, c) || !canStandOn(def, c)) continue;
      // ranged units prefer inner cells to leave road-side cells to melee
      if (best < 0 || (!BALANCE.units.byCategory[def.category].melee && !cellNextToRoad(GEO, c) && cellNextToRoad(GEO, best))) best = c;
    }
    if (best >= 0) return { t: 'place', seat, unit: u.id, cell: best };
  }

  // 3. upgrade the group we have most attack in, when rich
  const groups = [0, 0, 0];
  for (const u of mine) groups[BALANCE.upgrades.groupOfTier[unitDef(u).tier]] += BALANCE.units.attackByTier[unitDef(u).tier];
  const g = groups.indexOf(Math.max(...groups));
  if (groups[g] > 0 && T.coins >= upgradeCost(s, team, g) + BALANCE.draw.cost * 2) return { t: 'upgrade', seat, group: g };

  // 4. draw
  const free = bar.length < BALANCE.team.barracksSlots;
  if (T.coins >= BALANCE.draw.cost && free) return { t: 'draw', seat };

  // 5. barracks full and nothing placeable: sell the weakest barracks unit
  if (!free) {
    const weakest = [...bar].sort((a, b) => getDef(a.def).tier - getDef(b.def).tier || a.id - b.id)[0];
    if (weakest) return { t: 'sell', seat, unit: weakest.id };
  }
  return;
}

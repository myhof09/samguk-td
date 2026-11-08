// 축성 auto-player (balance runs, performance checks): the smart bot's draws, merges, placing, upgrades and sells,
// limited to a plan: full rows of blockers with one gap at alternating ends (a snake), so the enemies' way winds past
// every unit. Free walls go into the plan first, units fill the rest; later walls when the gold is there. `seal`: the
// last row has no gap (a full block: the enemies must break through; the walls' balance check).

import { PLACE, smartBotCommand } from './smartbot';
import { GEOHEX, hexBusy, unitAtCell, wallCost, type Command, type Seat, type SimState, type TeamId } from './sim';

export const HEXBOT = { rows: [2, 4, 6, 8], seal: false, reserve: 25, buyWalls: true, perRound: 2 };

/** The planned blocker hexes, in the order they are filled (top row first; each row from its far end to the gap). */
export function hexPlan(): number[] {
  const h = GEOHEX.hex!;
  const out: number[] = [];
  HEXBOT.rows.forEach((row, k) => {
    const cells = h.cells.map((_, c) => c).filter((c) => h.rc[c][1] === row);
    const last = k === HEXBOT.rows.length - 1;
    const gapRight = k % 2 === 0;
    const keep = HEXBOT.seal && last ? cells : gapRight ? cells.slice(0, -1) : cells.slice(1);
    out.push(...(gapRight ? keep : [...keep].reverse()));
  });
  return out;
}

const PLAN = new Set<number>();

export function hexBotCommand(s: SimState, team: TeamId, seat: Seat): Command | undefined {
  if (s.phase === 'lost' || s.phase === 'won') return;
  const plan = hexPlan();
  if (PLAN.size !== plan.length) (PLAN.clear(), plan.forEach((c) => PLAN.add(c)));
  const empty = (c: number) => !unitAtCell(s, team, c) && !s.walls?.some((w) => w.cell === c);
  const free = (c: number) => empty(c) && !hexBusy(s, c); // (an enemy on it: later)
  // holes first: the free hexes of the rows that are most closed already (a row with one hole left is a real wall)
  const rowOf = (c: number) => GEOHEX.hex!.rc[c][1];
  const left = new Map<number, number>();
  for (const c of plan) if (empty(c)) left.set(rowOf(c), (left.get(rowOf(c)) ?? 0) + 1);
  const open = plan.filter(free).sort((a, b) => left.get(rowOf(a))! - left.get(rowOf(b))! || plan.indexOf(a) - plan.indexOf(b));
  const cost = wallCost(s);
  const waiting = s.units.some((u) => u.team === team && u.cell < 0);
  // walls: the free ones at once, then up to perRound more a round
  const quota = (s.wallsBuilt ?? 0) < 10 + HEXBOT.perRound * s.round;
  if (open.length && (cost === 0 || (quota && s.teams[team].coins >= cost))) return { t: 'wall', seat, cell: open[0] };
  // the plan is full and a unit waits in the barracks: a wall makes room (walls cost nothing to pull down)
  const wall = [...plan].reverse().find((c) => s.walls?.some((w) => w.cell === c));
  if (!plan.some(empty) && waiting && wall !== undefined) return { t: 'unwall', seat, cell: wall };
  PLACE.cellOk = (_, c) => PLAN.has(c) && free(c);
  let c: Command | undefined;
  try {
    c = smartBotCommand(s, team, seat);
  } finally {
    PLACE.cellOk = undefined;
  }
  // nothing else to do: more walls into the plan while the gold lasts
  if (!c && open.length && HEXBOT.buyWalls && s.teams[team].coins >= cost + HEXBOT.reserve) return { t: 'wall', seat, cell: open[0] };
  return c;
}

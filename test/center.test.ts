import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import {
  AREA_A,
  AREA_B,
  AREA_BRIDGE,
  AREA_CORRIDOR,
  CENTER_BASE,
  centerCellAt,
  createSim,
  GEO,
  pointAt,
  soldierKey,
  step,
  TPS,
  type Enemy,
  type Unit,
  type SimState,
} from '../src/sim';

function areaRuns(side: 0 | 1): number[] {
  const runs: number[] = [];
  for (const a of GEO.paths[side].areas) if (runs[runs.length - 1] !== a) runs.push(a);
  return runs;
}

describe('map: loops, bridge, center corridor', () => {
  it('A end: lap of A, bridge, lap of B, then the corridor down to the castle', () => {
    expect(areaRuns(0)).toEqual([AREA_A, AREA_BRIDGE, AREA_B, AREA_BRIDGE, AREA_CORRIDOR]);
    expect(areaRuns(1)).toEqual([AREA_B, AREA_BRIDGE, AREA_A, AREA_BRIDGE, AREA_CORRIDOR]);
  });

  it('each lap is a full loop (both end where the lap started) and both paths have equal length', () => {
    for (const side of [0, 1] as const) {
      const { points, areas } = GEO.paths[side];
      for (const area of [AREA_A, AREA_B]) {
        let len = 0;
        areas.forEach((a, i) => {
          if (a === area) len += Math.abs(points[i + 1].x - points[i].x) + Math.abs(points[i + 1].y - points[i].y);
        });
        expect(len).toBeGreaterThanOrEqual(2 * (GEO.gridW + 1 + GEO.gridH + 1)); // at least one full perimeter
      }
    }
    expect(GEO.paths[0].length).toBe(GEO.paths[1].length);
  });

  it('the corridor runs vertically down the middle and ends at the castle at the bottom', () => {
    for (const side of [0, 1] as const) {
      const path = GEO.paths[side];
      const last = path.points[path.points.length - 1];
      expect(last).toEqual(GEO.castle);
      const end = pointAt(path, path.length - 0.01);
      expect(end.area).toBe(AREA_CORRIDOR);
      expect(end.x).toBe(GEO.corridorX + 0.5);
    }
    expect(GEO.castle.y).toBeGreaterThan(GEO.gridH + 2); // below the loops
  });

  it('center cells line both sides of the corridor and are never on the path', () => {
    for (const c of GEO.centerCells) expect(Math.abs(c.x - (GEO.corridorX + 0.5))).toBe(1);
    for (const path of GEO.paths) {
      for (let d = 0; d <= path.length; d += 0.1) {
        const p = pointAt(path, d);
        expect(centerCellAt(GEO, p.x, p.y)).toBe(-1);
      }
    }
  });
});

function withUnit(s: SimState, team: 0 | 1, cell: number, def = soldierKey('bow', 0)) {
  const u: Unit = { id: s.nextId++, team, def, cell, slot: -1, cooldown: 0 };
  s.units.push(u);
  return u;
}

describe('center line rules', () => {
  it('max 3 units per team in the center, cells shared by both teams', () => {
    const s = createSim(1);
    const zone = [0, 1, 2, 3].map((c) => withUnit(s, 0, c));
    for (let i = 0; i < 3; i++) step(s, [{ t: 'place', seat: 1, unit: zone[i].id, cell: CENTER_BASE + i }]);
    const ev = step(s, [{ t: 'place', seat: 2, unit: zone[3].id, cell: CENTER_BASE + 3 }]);
    expect(ev.some((e) => e.e === 'reject')).toBe(true);
    expect(s.units.filter((u) => u.cell >= CENTER_BASE).length).toBe(BALANCE.center.maxUnitsPerTeam);
    // team B can use the remaining cells, but not a cell team A holds
    const b = withUnit(s, 1, 0);
    expect(step(s, [{ t: 'place', seat: 3, unit: b.id, cell: CENTER_BASE }]).some((e) => e.e === 'reject')).toBe(true);
    step(s, [{ t: 'place', seat: 3, unit: b.id, cell: CENTER_BASE + 5 }]);
    expect(b.cell).toBe(CENTER_BASE + 5);
  });

  it('a unit moved to the center is locked for 60 s: no move back, merge or sell', () => {
    const s = createSim(2);
    const u = withUnit(s, 0, 0);
    withUnit(s, 0, 1);
    withUnit(s, 0, 2);
    step(s, [{ t: 'place', seat: 1, unit: u.id, cell: CENTER_BASE }]);
    for (const cmd of [
      { t: 'place', seat: 1, unit: u.id, cell: 10 },
      { t: 'store', seat: 1, unit: u.id },
      { t: 'merge', seat: 1, unit: u.id },
      { t: 'sell', seat: 1, unit: u.id },
    ] as const) {
      expect(step(s, [cmd]).some((e) => e.e === 'reject')).toBe(true);
    }
    expect(s.units.length).toBe(3);
    expect(u.cell).toBe(CENTER_BASE);
    // merging the other two with it as an ingredient is not possible either
    expect(step(s, [{ t: 'merge', seat: 1, unit: s.units[1].id }]).some((e) => e.e === 'reject')).toBe(true);
    while (s.tick < (u.lockUntil ?? 0)) step(s);
    expect(BALANCE.center.lockSeconds * TPS).toBe(1200);
    step(s, [{ t: 'place', seat: 1, unit: u.id, cell: 10 }]);
    expect(u.cell).toBe(10);
  });

  it('zone units shoot only their loop, center units only the corridor', () => {
    const s = createSim(3);
    s.phase = 'running';
    s.round = 1;
    // long-range units on both sides; each enemy is within range of both
    const zoneUnit = withUnit(s, 0, 6, 'g:사마의'); // ancient bow, long range
    const centerUnit = withUnit(s, 0, CENTER_BASE + 3, 'g:사마의');
    const mk = (dist: number): Enemy => {
      const p = pointAt(GEO.paths[0], dist);
      return { id: 9000 + Math.round(dist), side: 0, tier: 'normal', category: 'sword', faction: 0, hp: 1e9, maxHp: 1e9, dist, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 };
    };
    const path = GEO.paths[0];
    const corridorEnemy = mk(path.length - 8); // top of the corridor, within the zone unit's range
    expect(corridorEnemy.area).toBe(AREA_CORRIDOR);
    s.enemies = [corridorEnemy];
    let shots = step(s).filter((e) => e.e === 'shot');
    expect(shots.map((e) => (e as { unit: number }).unit)).toEqual([centerUnit.id]);
    // an enemy on loop A near the center: only the zone unit may shoot it
    const loopEnemy = mk(28 + 11 - 0.5); // just before the bridge, top-right of loop A
    expect(loopEnemy.area).toBe(AREA_A);
    s.enemies = [loopEnemy];
    zoneUnit.cooldown = 0;
    centerUnit.cooldown = 0;
    shots = step(s).filter((e) => e.e === 'shot');
    expect(shots.map((e) => (e as { unit: number }).unit)).toEqual([zoneUnit.id]);
  });
});

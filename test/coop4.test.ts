// The 4-player co-op map in the sim: 4 teams, 4 zones (1.5 laps, then the shared road), each zone the full 2-player
// per-side wave, a boss per zone at half the 2P boss HP, shared cells open to every player; the 2-player game untouched.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { areaOfZone, AREA_SHARED4, CENTER_BASE, cellPos, createSim, GEO, GEO4, geoOf, hashState, smartBotCommand, step, type Command, type SimState } from '../src/sim';

function advanceTo(s: SimState, round: number) {
  s.phase = 'running';
  s.round = round - 2;
  for (let k = 0; k < 2; k++) {
    s.enemies = [];
    s.advanceAt = s.tick;
    step(s);
  }
}

function botGame4(seed: number, maxTicks: number): SimState {
  const s = createSim(seed, 4);
  for (let t = 0; t < maxTicks && s.phase !== 'lost' && s.phase !== 'won'; t++) {
    const cmds: Command[] = [];
    if (t % 5 === 0)
      for (let team = 0; team < 4; team++) {
        const c = smartBotCommand(s, team, team + 1);
        if (c) cmds.push(c);
      }
    step(s, cmds);
  }
  return s;
}

describe('4-player co-op map (sim)', () => {
  it('createSim(seed, 4): four teams, the 4-player map; the 2-player state has no mode field', () => {
    const s = createSim(1, 4);
    expect(s.teams.length).toBe(4);
    expect(s.kills).toEqual([0, 0, 0, 0]);
    expect(geoOf(s)).toBe(GEO4);
    expect(GEO4.paths.length).toBe(4);
    const two = createSim(1);
    expect('mode' in two).toBe(false);
    expect(geoOf(two)).toBe(GEO);
  });

  it('each zone path: 1.5 laps in its own area, then the shared road to the castle', () => {
    for (let z = 0; z < 4; z++) {
      const p = GEO4.paths[z];
      const inZone = p.areas.reduce((a, area, i) => a + (area === areaOfZone(z) ? p.cum[i + 1] - p.cum[i] : 0), 0);
      expect(inZone).toBeCloseTo(2.5 + 42, 9); // the lane from the map edge + 1.5 laps of 28
      expect(p.areas[p.areas.length - 1]).toBe(AREA_SHARED4);
      expect(p.points[p.points.length - 1]).toEqual(GEO4.castle);
    }
  });

  it('a round: every zone gets the full 2-player per-side wave; a boss round one boss per zone at half the 2P boss HP', () => {
    const two = createSim(5);
    const four = createSim(5, 4);
    advanceTo(two, 12);
    advanceTo(four, 12);
    const R = BALANCE.rounds;
    const n2 = R.enemiesBase + Math.floor(R.enemiesPerRound * 11);
    const per = (s: SimState) => s.wave.length;
    expect(per(four)).toBe(per(two));
    expect(n2).toBeGreaterThan(0);
    const b = createSim(6, 4);
    advanceTo(b, 10);
    for (let i = 0; i < 40; i++) step(b);
    const bosses = b.enemies.filter((e) => e.tier === 'boss');
    expect(bosses.map((e) => e.side).sort()).toEqual([0, 1, 2, 3]);
    const two10 = createSim(6);
    advanceTo(two10, 10);
    for (let i = 0; i < 40; i++) step(two10);
    const boss2 = two10.enemies.find((e) => e.tier === 'boss')!;
    for (const x of bosses) expect(x.maxHp).toBe(boss2.maxHp / 2);
  });

  it('shared cells: any player may build there, first come first served, no per-player cap', () => {
    const s = createSim(7, 4);
    s.phase = 'running';
    for (let team = 0; team < 4; team++)
      for (let k = 0; k < 5; k++) s.units.push({ id: s.nextId++, team, def: 's:bow:0', cell: -1, slot: k, cooldown: 0, born: 0 });
    const mine = s.units.filter((u) => u.team === 2);
    for (let k = 0; k < 5; k++) step(s, [{ t: 'place', seat: 3, unit: mine[k].id, cell: CENTER_BASE + k }]);
    expect(mine.every((u, k) => u.cell === CENTER_BASE + k)).toBe(true); // 5 > the 2-player cap of 3
    const other = s.units.find((u) => u.team === 0)!;
    const ev = step(s, [{ t: 'place', seat: 1, unit: other.id, cell: CENTER_BASE }]);
    expect(ev.some((e) => e.e === 'reject')).toBe(true);
    // zone cells of team 3 sit on board 4
    expect(cellPos(GEO4, 3, 0)).toEqual({ x: GEO4.zoneOffsetX[3] + 1.5, y: (GEO4.zoneOffsetY?.[3] ?? 0) + 1.5 });
  });

  it('4 bots play deterministically (same seed, same hash), every zone fights', () => {
    const a = botGame4(11, 20 * 60 * 9);
    const b = botGame4(11, 20 * 60 * 9);
    expect(hashState(a)).toBe(hashState(b));
    expect(a.round).toBeGreaterThanOrEqual(5);
    expect(a.kills.every((k) => k > 0)).toBe(true);
  });
});

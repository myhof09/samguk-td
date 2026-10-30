// The 4-player co-op map in the sim: 4 teams, 4 zones (1.5 laps, then the shared road), each zone the full 2-player
// per-side wave, a boss per zone at half the 2P boss HP, shared cells open to every player; the 2-player game untouched.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { MAP4 } from '../src/map4/geo4';
import { areaOfZone, AREA_SHARED4, CENTER_BASE, cellPos, createSim, enemyMaxHp, gamePace, GEO, GEO4, geoOf, hashState, pointAt, smartBotCommand, step, storageTakeable, type Command, type SimState } from '../src/sim';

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
  it('route (2026-10-28 layout): corner zones 1.5 laps -> joined road -> central loop -> left exit -> castle', () => {
    const lp = MAP4.loop;
    for (const [i, z] of MAP4.zones.entries()) {
      expect(z.inZone).toBe(1.5 * z.loopLen); // 1.5 laps of the own zone loop
      // central loop: 3/4 of a lap from the entrance (top / bottom middle) to the left exit, the right side first
      expect(z.center).toBe(0.75 * lp.lap);
      const first = z.path[z.path.indexOf(z.path.find((q) => q.x === lp.x1 + 0.5)!)];
      expect(first.y).toBe(z.top ? lp.y0 + 0.5 : lp.y1 + 0.5); // the right corner on the entrance's side
      const exitLoop = z.path[z.path.length - 2];
      expect([exitLoop.x, exitLoop.y]).toEqual([lp.x0 + 0.5, (lp.y0 + lp.y1 + 1) / 2]); // left side's middle
      expect(z.path[z.path.length - 1]).toEqual(MAP4.castle);
      expect(MAP4.castle.x).toBeLessThan(lp.x0); // the castle: left of the loop, between zone 1 and zone 3
      expect(MAP4.castle.y).toBeGreaterThan(MAP4.zones[0].oy + MAP4.ringH);
      expect(MAP4.castle.y).toBeLessThan(MAP4.zones[2].oy);
      // areas: the zone's own loop up to its exit, then shared
      const p = GEO4.paths[i];
      const zoneLen = z.approach + z.inZone;
      expect(pointAt(p, zoneLen - 0.1).area).toBe(areaOfZone(i));
      expect(pointAt(p, zoneLen + 0.1).area).toBe(AREA_SHARED4);
      expect(pointAt(p, p.length - 0.1).area).toBe(AREA_SHARED4);
      expect(p.length).toBe(z.total);
    }
    // shared cells: the whole inside of the loop, nothing on a zone board or ring
    for (let y = lp.y0 + 1; y < lp.y1; y++) for (let x = lp.x0 + 1; x < lp.x1; x++) expect(MAP4.sharedCells.some((c) => c.x === x + 0.5 && c.y === y + 0.5)).toBe(true);
    for (const c of MAP4.sharedCells) for (const z of MAP4.zones) expect(c.x > z.ox && c.x < z.ox + MAP4.ringW && c.y > z.oy && c.y < z.oy + MAP4.ringH).toBe(false);
  });

  it('4-player bosses: HP x coop4.bossHpMult, speed x coop4.bossSpeedMult (one per zone); 2-player bosses unchanged', () => {
    const bossesAt = (mode: 2 | 4, round: number) => {
      const s = createSim(11, mode === 4 ? 4 : undefined);
      advanceTo(s, round);
      for (let i = 0; i < 40; i++) step(s);
      return s.enemies.filter((e) => e.tier === 'boss');
    };
    for (const r of [10, 30]) {
      const four = bossesAt(4, r);
      expect(four.length).toBe(4);
      for (const e of four) {
        expect(e.maxHp).toBe(Math.round(Math.round(enemyMaxHp(r, 'boss') * BALANCE.coop4.hpMult) * BALANCE.coop4.bossHpMult));
        expect(e.pace ?? 1).toBeCloseTo(gamePace({ mode: 4 }, r) * BALANCE.coop4.bossSpeedMult, 9);
      }
      const two = bossesAt(2, r);
      expect(two.length).toBe(1);
      expect(two[0].maxHp).toBe(enemyMaxHp(r, 'boss') * 2);
      expect(two[0].pace ?? 1).toBeCloseTo(gamePace({}, r), 9);
    }
  });

  it('a round lasts coop4.roundSeconds (33 s) on the 4-player map, rounds.seconds (40 s) on the 2-player one', () => {
    for (const [mode, secs] of [[4, BALANCE.coop4.roundSeconds], [2, BALANCE.rounds.seconds]] as const) {
      const s = createSim(3, mode === 4 ? 4 : undefined);
      while (s.round < 2) step(s);
      const t0 = s.tick;
      while (s.round < 3) {
        step(s);
        s.castleHp = BALANCE.castle.hp;
      }
      // ends at the round's time (or earlier when the wave is cleared: not here, nobody fights)
      expect((s.tick - t0) / BALANCE.ticksPerSecond).toBeCloseTo(secs, 0);
    }
    expect(BALANCE.coop4.roundSeconds).toBe(33);
  });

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

  it('a round: every zone gets the full 2-player per-side wave; a boss round one boss per zone at half the 2P boss HP x coop4.hpMult x bossHpMult', () => {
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
    for (const x of bosses) expect(x.maxHp).toBe(Math.round(Math.round((boss2.maxHp / 2) * BALANCE.coop4.hpMult) * BALANCE.coop4.bossHpMult));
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
  }, 15_000); // (two 9-minute 4-player games: slow when the whole suite runs in parallel)

  it('공동 창고: anyone deposits; only the others take it, at most 10 a round each; every move logged', () => {
    const s = createSim(9, 4);
    s.phase = 'running';
    s.round = 12;
    for (const t of s.teams) t.coins = 50;
    const rej = (ev: ReturnType<typeof step>) => ev.some((e) => e.e === 'reject');
    step(s, [{ t: 'deposit', seat: 1, amount: 20 }]); // 홍군 puts 20
    expect(s.teams[0].coins).toBe(30);
    expect(storageTakeable(s, 0)).toBe(0); // never my own gold
    expect(rej(step(s, [{ t: 'withdraw', seat: 1, amount: 1 }]))).toBe(true);
    expect(storageTakeable(s, 1)).toBe(10); // the others: up to 10 this round
    step(s, [{ t: 'withdraw', seat: 2, amount: 6 }]);
    expect(s.teams[1].coins).toBe(56);
    expect(rej(step(s, [{ t: 'withdraw', seat: 2, amount: 5 }]))).toBe(true); // 6 + 5 > 10
    step(s, [{ t: 'withdraw', seat: 2, amount: 4 }]);
    expect(storageTakeable(s, 1)).toBe(0);
    s.round = 13; // a new round: the limit starts over
    expect(storageTakeable(s, 1)).toBe(10);
    step(s, [{ t: 'deposit', seat: 2, amount: 5 }]); // 청군 puts 5: 홍군 may take it
    expect(storageTakeable(s, 0)).toBe(5);
    expect(s.storage!.held).toEqual([10, 5, 0, 0]);
    expect(s.storage!.log).toEqual([
      { r: 12, t: 0, n: 20 },
      { r: 12, t: 1, n: -6 },
      { r: 12, t: 1, n: -4 },
      { r: 13, t: 1, n: 5 },
    ]);
    expect(s.storage!.put).toEqual([20, 5, 0, 0]);
    expect(s.storage!.took).toEqual([0, 10, 0, 0]);
    expect(rej(step(s, [{ t: 'deposit', seat: 3, amount: 999 }]))).toBe(true); // not more than I have
    const two = createSim(9);
    expect(rej(step(two, [{ t: 'deposit', seat: 1, amount: 1 }]))).toBe(true); // 4-player map only
    expect('storage' in two).toBe(false);
  });
  it("a zone's boss: its player gets a reward unit; a helper who kills it on the shared road rolls one too", async () => {
    const { killEnemyForTest } = await import('../src/sim/sim');
    const boss = (s: SimState, side: number) => ({ id: s.nextId++, side, tier: 'boss' as const, category: 'sword' as const, faction: 0, hp: 1, maxHp: 1, dist: 0, x: 0, y: 0, area: 'A' as never, slowTicks: 0, slow: 0, coins: BALANCE.enemies.killCoins.boss, share: 0 }) as never;
    const s = createSim(3, 4);
    s.round = 10;
    const helped = killEnemyForTest(s, 0, boss(s, 2)).filter((e) => e.e === 'reward').map((e) => e.e === 'reward' && e.team);
    expect(helped).toEqual([2, 0]);
    const own = killEnemyForTest(s, 2, boss(s, 2)).filter((e) => e.e === 'reward').map((e) => e.e === 'reward' && e.team);
    expect(own).toEqual([2]);
  });
});

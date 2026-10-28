import { describe, expect, it } from 'vitest';
import { BALANCE, CATEGORIES } from '../config/balance';
import {
  botCommand,
  canStandOn,
  cellAt,
  cellNextToRoad,
  counterMultiplier,
  createSim,
  GEO,
  getDef,
  hashState,
  pointAt,
  rollDrawDef,
  mergeGainWeights,
  mergeOdds,
  rollMergeDef,
  soldierKey,
  step,
  TPS,
  type Command,
  type SimState,
} from '../src/sim';

function runBots(seed: number, ticks: number): SimState {
  const s = createSim(seed);
  for (let i = 0; i < ticks; i++) {
    const cmds: Command[] = [];
    if (i % 5 === 0) {
      for (const team of [0, 1] as const) {
        const c = botCommand(s, team);
        if (c) cmds.push(c);
      }
    }
    step(s, cmds);
  }
  return s;
}

describe('determinism', () => {
  it('same seed + same commands => identical state', () => {
    const ticks = TPS * 60 * 4; // 4 minutes, ~6 rounds
    const a = runBots(1234, ticks);
    const b = runBots(1234, ticks);
    expect(hashState(a)).toBe(hashState(b));
    expect(a.round).toBeGreaterThanOrEqual(5);
    expect(a.units.length).toBeGreaterThan(0);
  });

  it('different seed => different state', () => {
    expect(hashState(runBots(1, 2000))).not.toBe(hashState(runBots(2, 2000)));
  });

  it('state survives a JSON round trip (serializable, replayable)', () => {
    const a = runBots(77, 1500);
    const b: SimState = JSON.parse(JSON.stringify(a));
    for (let i = 0; i < 500; i++) {
      step(a);
      step(b);
    }
    expect(hashState(a)).toBe(hashState(b));
  });
});

describe('draw odds', () => {
  it('matches configured tier weights', () => {
    const s = createSim(42);
    const n = 200_000;
    const counts = [0, 0, 0, 0, 0, 0];
    const cats: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const d = getDef(rollDrawDef(s));
      counts[d.tier]++;
      if (d.tier === 0) cats[d.category] = (cats[d.category] ?? 0) + 1;
    }
    BALANCE.draw.tierWeights.forEach((w, t) => {
      const p = counts[t] / n;
      const exp = w / 100;
      expect(Math.abs(p - exp)).toBeLessThan(Math.max(0.003, exp * 0.1));
    });
    for (const c of CATEGORIES) expect(cats[c] / counts[0]).toBeCloseTo(0.2, 1);
  });
});

describe('merge odds', () => {
  it('tier gain by the materials tier (일반 0/90/9/1, 숙련 10/80/9/1, 정예+ 20/70/9/1) and keeps category', () => {
    const s = createSim(7);
    const n = 100_000;
    for (const tier of [0, 1, 2]) {
      const gains = [0, 0, 0, 0];
      const from = getDef(soldierKey('spear', tier));
      for (let i = 0; i < n; i++) {
        const d = getDef(rollMergeDef(s, from));
        gains[d.tier - from.tier]++;
        expect(d.category).toBe('spear'); // every spear tier has a spear general
      }
      mergeGainWeights(tier).forEach((w, g) => {
        expect(Math.abs(gains[g] / n - w / 100)).toBeLessThan(Math.max(0.003, (w / 100) * 0.1));
      });
    }
  });

  it('result tier odds per material tier (capped at 고대)', () => {
    const pc = (t: number) => mergeOdds(t).map((p) => Math.round(p * 100));
    expect(pc(0)).toEqual([0, 90, 9, 1, 0, 0]);
    expect(pc(1)).toEqual([0, 0, 90, 9, 1, 0]);
    expect(pc(2)).toEqual([0, 0, 0, 90, 9, 1]);
    expect(pc(3)).toEqual([0, 0, 0, 0, 90, 10]);
    expect(pc(4)).toEqual([0, 0, 0, 0, 0, 100]); // never the same tier again
  });

  it('caps at ancient', () => {
    const s = createSim(9);
    const from = getDef('g:유비'); // legend
    for (let i = 0; i < 1000; i++) expect(getDef(rollMergeDef(s, from)).tier).toBeLessThanOrEqual(5);
  });

  it('merging 3 identical units in the sim consumes them', () => {
    const s = createSim(3);
    for (let i = 0; i < 3; i++) s.units.push({ id: s.nextId++, team: 0, def: soldierKey('bow', 0), cell: -1, slot: i, cooldown: 0 });
    step(s, [{ t: 'merge', seat: 1, unit: 1 }]);
    expect(s.units.length).toBe(1);
    expect(getDef(s.units[0].def).category).toBe('bow');
    // team B cannot touch team A units
    s.units.push({ id: s.nextId++, team: 0, def: 'g:관우', cell: -1, slot: 1, cooldown: 0 });
    const ev = step(s, [{ t: 'sell', seat: 2, unit: s.units[1].id }]);
    expect(s.units.length).toBe(2);
    expect(ev.some((e) => e.e === 'reject')).toBe(true);
  });
});

describe('counter multipliers', () => {
  it('follows the sword > spear > cavalry > bow > strategist > sword cycle', () => {
    expect(counterMultiplier('sword', 'spear')).toBe(1.6);
    expect(counterMultiplier('sword', 'cavalry')).toBe(1.25);
    expect(counterMultiplier('sword', 'sword')).toBe(1.0);
    expect(counterMultiplier('sword', 'bow')).toBe(0.8);
    expect(counterMultiplier('sword', 'strategist')).toBe(0.6);
    expect(counterMultiplier('strategist', 'sword')).toBe(1.6);
    expect(counterMultiplier('bow', 'strategist')).toBe(1.6);
    expect(counterMultiplier('spear', 'sword')).toBe(0.6);
  });

  it('is twice as strong against a boss, never below the floor', () => {
    expect(counterMultiplier('sword', 'spear', true)).toBeCloseTo(2.2);
    expect(counterMultiplier('sword', 'cavalry', true)).toBeCloseTo(1.5);
    expect(counterMultiplier('sword', 'sword', true)).toBe(1);
    expect(counterMultiplier('sword', 'bow', true)).toBeCloseTo(0.6);
    expect(counterMultiplier('sword', 'strategist', true)).toBeCloseTo(0.2);
    expect(counterMultiplier('sword', 'strategist', true)).toBeGreaterThanOrEqual(BALANCE.boss.counterFloor);
  });
});

describe('figure-8 path', () => {
  const zoneOf = (x: number) => (x < GEO.zoneOffsetX[1] - 0.5 ? 0 : 1);

  function visits(side: 0 | 1) {
    const path = GEO.paths[side];
    const seq: number[] = [];
    // corner visits per zone, in order
    for (let d = 0; d <= path.length; d += 0.25) {
      const p = pointAt(path, d);
      const z = zoneOf(p.x);
      if (seq[seq.length - 1] !== z) seq.push(z);
    }
    return { path, seq };
  }

  it('A end: zone A, then zone B, then castle; B end mirrors', () => {
    const a = visits(0);
    const b = visits(1);
    expect(a.seq.slice(0, 2)).toEqual([0, 1]);
    expect(b.seq.slice(0, 2)).toEqual([1, 0]);
    expect(a.path.length).toBe(b.path.length);
    expect(a.path.points[a.path.points.length - 1]).toEqual(GEO.castle);
    expect(b.path.points[b.path.points.length - 1]).toEqual(GEO.castle);
  });

  it('each zone loop is walked completely (all 4 corners) by both paths', () => {
    for (const side of [0, 1] as const) {
      const pts = GEO.paths[side].points;
      for (const zone of [0, 1]) {
        const ox = GEO.zoneOffsetX[zone];
        const corners = [
          [ox + 0.5, 0.5],
          [ox + GEO.gridW + 1.5, 0.5],
          [ox + GEO.gridW + 1.5, GEO.gridH + 1.5],
          [ox + 0.5, GEO.gridH + 1.5],
        ];
        for (const [x, y] of corners) expect(pts.some((p) => p.x === x && p.y === y)).toBe(true);
      }
    }
  });

  it('path stays on road tiles (never on a placement cell)', () => {
    for (const path of GEO.paths) {
      for (let d = 0; d <= path.length; d += 0.1) {
        const p = pointAt(path, d);
        expect(cellAt(GEO, 0, p.x, p.y)).toBe(-1);
        expect(cellAt(GEO, 1, p.x, p.y)).toBe(-1);
      }
    }
  });

  it('melee only next to the road', () => {
    expect(GEO.cellCount).toBe(35);
    const center = cellAt(GEO, 0, 4.5, 3.5);
    expect(cellNextToRoad(GEO, center)).toBe(false);
    expect(canStandOn(getDef(soldierKey('sword', 0)), center)).toBe(false);
    expect(canStandOn(getDef(soldierKey('bow', 0)), center)).toBe(true);
    expect(canStandOn(getDef(soldierKey('spear', 0)), 0)).toBe(true);
  });
});

describe('castle damage', () => {
  it('leaking enemies cost HP by tier and HP 0 ends the game', () => {
    const s = createSim(5);
    const dmg = BALANCE.castle.damageByEnemyTier;
    let id = 1000;
    const mk = (tier: 'normal' | 'rare' | 'elite' | 'legend' | 'boss') => ({
      id: id++, side: 0 as const, tier, category: 'sword' as const, faction: 0,
      hp: 1, maxHp: 1, dist: GEO.paths[0].length - 0.001, x: 0, y: 0, area: 3 as const, slowTicks: 0, slow: 0,
    });
    s.phase = 'running';
    s.round = 1;
    s.enemies.push(mk('normal'), mk('rare'), mk('elite'), mk('legend'), mk('boss'));
    step(s);
    expect(s.castleHp).toBe(100 - (dmg.normal + dmg.rare + dmg.elite + dmg.legend + dmg.boss));
    expect(s.phase).toBe('running');
    for (let i = 0; i < Math.ceil(s.castleHp / dmg.boss); i++) s.enemies.push(mk('boss'));
    step(s);
    expect(s.castleHp).toBe(0);
    expect(s.phase).toBe('lost');
  });

  it('unattended enemies walk the full figure-8 and reach the castle', () => {
    const s = createSim(11);
    const pathTicks = Math.ceil((GEO.paths[0].length / BALANCE.enemies.speed.normal) * TPS);
    for (let i = 0; i < BALANCE.rounds.prepSeconds * TPS + pathTicks + 5; i++) step(s);
    expect(s.leaks).toBeGreaterThanOrEqual(2); // first enemy from each end
    expect(s.castleHp).toBeLessThan(100);
  });
});

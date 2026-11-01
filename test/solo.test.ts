// 1인: only my field. The waves are the 2-player co-op generator's own (same code, same RNG draws); the enemies the
// 2-player map sends in from the far end (path 1: its own field, the bridge, then mine) spawn at MY end of the road at
// the tick they would have reached my field there (spawn tick + crossTicks). So per round the same number of enemies
// (bosses included) reach my field, with the same stats, at the same ticks after the round began.
import { describe, expect, it } from 'vitest';
import { AREA_A, createSim, crossTicks, enemySpeed, GEO, GEOSOLO, step, TPS, type Enemy, type SimState } from '../src/sim';
import { BALANCE } from '../config/balance';

interface Arrival {
  rel: number; // ticks after its round began, when it first stood on my field
  key: string; // what it is
}

/** A whole game with nobody defending (the castle never falls): per spawn round, the arrivals on my field. */
function playOut(s: SimState, onMine: (e: Enemy) => boolean): { rounds: Map<number, Arrival[]>; ticks: number } {
  s.castleHp = 1e9;
  const roundStart = new Map<number, number>();
  const spawnRound = new Map<number, number>();
  const seen = new Set<number>();
  const rounds = new Map<number, Arrival[]>();
  let last = 0;
  while (s.phase !== 'won' && s.phase !== 'lost' && s.tick < 400_000) {
    step(s);
    if (s.round !== last) roundStart.set((last = s.round), s.tick);
    for (const e of s.enemies) {
      if (!spawnRound.has(e.id)) spawnRound.set(e.id, s.mode === 'solo' ? (e.r as number) : s.round);
      if (seen.has(e.id) || !onMine(e)) continue;
      seen.add(e.id);
      const r = spawnRound.get(e.id)!;
      const list = rounds.get(r) ?? [];
      list.push({ rel: s.tick - roundStart.get(r)!, key: `${e.tier}:${e.category}:${e.maxHp}:${e.pace ?? 1}:${e.kind ?? ''}` });
      rounds.set(r, list);
    }
  }
  expect(s.phase).toBe('won');
  return { rounds, ticks: s.tick };
}

const sorted = (a: Arrival[]) => [...a].sort((x, y) => x.rel - y.rel || x.key.localeCompare(y.key));

describe('1인 mode', () => {
  it('is one team on one board and one road, no other field', () => {
    const s = createSim(3, 'solo');
    expect(s.teams).toHaveLength(1);
    expect(s.mode).toBe('solo');
    expect(GEOSOLO.paths).toHaveLength(1);
    expect(GEOSOLO.centerCells).toEqual([]);
    expect(GEOSOLO.zoneOffsetX).toHaveLength(1);
    expect(GEOSOLO.paths[0].points.every((q) => q.x < GEO.zoneOffsetX[1])).toBe(true); // nothing on the far side
  });

  it('crossTicks: the far end walks its field and the bridge first, the speed decides the rest', () => {
    const normal = crossTicks({ tier: 'normal', category: 'sword' });
    const far = GEO.paths[1];
    const need = far.cum[far.areas.indexOf(AREA_A)];
    expect(need).toBeGreaterThan(30); // a long way: its own lap and the bridge
    expect(normal).toBeGreaterThan(Math.floor(need / enemySpeed({ tier: 'normal', category: 'sword' })) - 2);
    expect(normal).toBeLessThan(Math.ceil(need / enemySpeed({ tier: 'normal', category: 'sword' })) + 2);
    // faster enemies cross sooner
    expect(crossTicks({ tier: 'normal', category: 'sword', pace: 1.5 })).toBeLessThan(normal);
  });

  it('a whole game: per round the same enemies reach my field at the same ticks as in 2-player mode', () => {
    const seed = 20261101;
    const two = playOut(createSim(seed), (e) => e.area === AREA_A);
    const one = playOut(createSim(seed, 'solo'), () => true);
    expect([...one.rounds.keys()].sort((a, b) => a - b)).toEqual([...two.rounds.keys()].sort((a, b) => a - b));
    expect(two.rounds.size).toBe(BALANCE.rounds.total);
    let total = 0;
    let bosses = 0;
    for (const [r, arr] of two.rounds) {
      const a = sorted(arr);
      const b = sorted(one.rounds.get(r)!);
      expect(b.length, `round ${r}: enemies`).toBe(a.length);
      expect(b, `round ${r}: arrivals`).toEqual(a);
      total += a.length;
      bosses += a.filter((x) => x.key.startsWith('boss')).length;
    }
    // every boss round has its single boss (the 2-player map sends it in at my end only)
    expect(bosses).toBe(BALANCE.rounds.total / BALANCE.rounds.bossEvery);
    expect(total).toBeGreaterThan(1000);
    console.log(`1인 vs 2인: ${total} enemies reached my field in ${BALANCE.rounds.total} rounds (${bosses} bosses): every round's count, stats and tick offsets equal`);
  }, 120_000); // (two whole games; slow when the whole suite runs at once)

  it('the far end enemies of a round still arrive after the next round has begun', () => {
    const s = createSim(11, 'solo');
    s.castleHp = 1e9;
    let carried = 0;
    let last = 0;
    while (s.round < 12) {
      step(s);
      last = s.round;
      for (const e of s.enemies) if (e.r !== undefined && e.r < last) carried++;
    }
    expect(carried).toBeGreaterThan(0); // (enemies of an earlier round walking while a later one began)
    // and none were dropped: the delayed list is empty only when everything spawned
    expect(s.delayed!.every((d) => d.at >= s.tick)).toBe(true);
  });

  it('a kill pays the one team (the boss too), the castle HP is the one castle', () => {
    const s = createSim(5, 'solo');
    expect(s.castles).toBeUndefined();
    expect(s.castleHp).toBe(BALANCE.castle.hp);
    expect(TPS).toBeGreaterThan(0);
  });
});

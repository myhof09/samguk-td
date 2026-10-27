// Dense waves: more, smaller enemies in clumps; each wave's total HP, kill coins and leak damage unchanged.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, duoHpMult, enemyMaxHp, isBossRound, splitInt, step, TPS, waveDensity, type SimState } from '../src/sim';

/** One step with the castle kept alive (no units in these tests). */
function live(s: SimState) {
  step(s);
  s.castleHp = BALANCE.castle.hp;
  if (s.phase === 'lost') s.phase = 'running';
}

/** The wave the sim built for its next round, and what the same base enemies would total undivided. */
function nextWave(round: number) {
  const s = createSim(77);
  // play prep + rounds until the wave for `round` is the prebuilt next wave
  while (s.round < round - 1 || s.phase === 'prep') live(s);
  return s.nextWave;
}

describe('dense waves', () => {
  it('density table: x1 for rounds 1-4, x3 at 5, x5 from 10 on', () => {
    expect([1, 2, 3, 4].map(waveDensity)).toEqual([1, 1, 1, 1]);
    expect(waveDensity(5)).toBe(3);
    expect(waveDensity(10)).toBe(5);
    expect(waveDensity(37)).toBe(5);
  });

  it('integer split keeps the total exactly', () => {
    for (const [total, n] of [[7, 3], [1, 5], [0, 4], [12345, 7]]) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += splitInt(total, n, i);
      expect(sum).toBe(total);
    }
  });

  for (const round of [3, 5, 8, 12, 25]) {
    it(`round ${round}: count x density, totals equal to the undivided base enemies`, () => {
      const wave = nextWave(round);
      const R = BALANCE.rounds;
      const n = R.enemiesBase + Math.floor(R.enemiesPerRound * (round - 1));
      expect(wave.length).toBe(Math.max(n, Math.round(n * waveDensity(round))));
      // group the wave back into its base enemies (one clump per spawn interval)
      const interval = Math.round(R.spawnIntervalSeconds * TPS);
      const clumps = new Map<number, typeof wave>();
      for (const w of wave) {
        const k = Math.floor(w.at / interval);
        clumps.set(k, [...(clumps.get(k) ?? []), w]);
      }
      expect(clumps.size).toBe(n);
      for (const c of clumps.values()) {
        const t = c[0].tier;
        expect(c.every((w) => w.tier === t && w.category === c[0].category)).toBe(true);
        expect(c.reduce((a, w) => a + w.hp, 0)).toBe(Math.round(enemyMaxHp(round, t) * duoHpMult(round))); // 2-player game
        expect(c.reduce((a, w) => a + w.coins, 0)).toBe(BALANCE.enemies.killCoins[t]);
        // castle damage is not split: every enemy of the clump deals its tier's full amount
        expect(c.every((w) => w.leak === BALANCE.castle.damageByEnemyTier[t])).toBe(true);
        expect(c.every((w) => Number.isInteger(w.hp) && Number.isInteger(w.coins) && Number.isInteger(w.leak))).toBe(true);
      }
    });
  }

  it('boss rounds: a single boss per zone, full HP', () => {
    const wave = nextWave(10);
    expect(isBossRound(10)).toBe(true);
    expect(wave.length).toBe(1);
    expect(wave[0].tier).toBe('boss');
    expect(wave[0].hp).toBe(enemyMaxHp(10, 'boss'));
  });

  it('clumps spawn tightly at both ends, same enemies on each side', () => {
    const s: SimState = createSim(5);
    while (s.round < 6) live(s);
    const before = s.enemies.length;
    for (let i = 0; i < 10; i++) live(s);
    const spawned = s.enemies.slice(before);
    expect(spawned.filter((e) => e.side === 0).length).toBe(spawned.filter((e) => e.side === 1).length);
    expect(spawned.length).toBeGreaterThan(2);
  });
});

describe('late enemy HP', () => {
  // the ramp from round 40 multiplies everything else (curve, 51+ x1.10, 55-60 factors); rounds 1-39 untouched
  const b = BALANCE.enemies as { hpRampStep: number };
  const without = (round: number, tier: 'normal' | 'boss') => {
    const step = b.hpRampStep;
    b.hpRampStep = 0;
    try {
      return enemyMaxHp(round, tier);
    } finally {
      b.hpRampStep = step;
    }
  };
  it('x(1 + 0.03 x (round - 39)) from round 40 (bosses too), nothing before', () => {
    for (const round of [1, 20, 39]) expect(enemyMaxHp(round, 'normal')).toBe(without(round, 'normal'));
    for (const [round, k] of [[40, 1.03], [41, 1.06], [42, 1.09], [50, 1.33], [55, 1.48], [60, 1.63]] as const) {
      for (const tier of ['normal', 'boss'] as const) expect(enemyMaxHp(round, tier) / without(round, tier)).toBeCloseTo(k, 4);
    }
  });
});

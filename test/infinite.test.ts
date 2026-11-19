// 무한도전 (config/infinite.ts, rule v4): round 110 cleared (완전 정복 at that clock) and the game goes on; past 110 every
// round plays as one of 1-110 (bosses too) at round 110's HP x1.1^(round - 110); an old log (no s.ir) ends at 110.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { INF } from '../config/infinite';
import { buildWave, createSim, enemyMaxHp, isBossRound, step, themeRound, type SimState } from '../src/sim';

/** Round 110 with its wave gone (the castle kept standing). */
function at110(s: SimState): SimState {
  s.phase = 'running';
  s.round = BALANCE.rounds.total;
  s.roundTick = 100;
  s.wave = [];
  s.waveSpawned = 0;
  s.enemies = [];
  s.nextWave = [];
  return s;
}

describe('무한도전', () => {
  it('round 110 cleared: 완전 정복 (conq) and the game goes on to 111', () => {
    const s = at110(createSim(5, 'solo'));
    const ev = step(s);
    expect(ev.some((e) => e.e === 'conquer')).toBe(true);
    expect(s.conq).toBeDefined();
    expect(s.phase).toBe('running');
    for (let i = 0; i < 200 && s.round === 110; i++) step(s);
    expect(s.round).toBe(111);
  });

  it('an old log (no s.ir) still ends at 110', () => {
    const s = createSim(5, 'solo');
    delete s.ir;
    at110(s);
    step(s);
    expect(s.phase).toBe('won');
    expect(s.conq).toBeUndefined();
  });

  it('past 110: any round 1-110 (bosses too) at 110 HP x1.1 per round', () => {
    const s = createSim(9, 'solo');
    const bases = new Set<number>();
    let boss = 0;
    for (let r = 111; r < 400; r++) {
      buildWave(s, r, 'sword');
      const b = themeRound(s, r);
      bases.add(b);
      if (isBossRound(r, s)) boss++;
      expect(b).toBeGreaterThanOrEqual(1);
      expect(b).toBeLessThanOrEqual(BALANCE.rounds.total);
    }
    expect(bases.size).toBeGreaterThan(80);
    expect(boss).toBeGreaterThan(10); // (about 1 in 10 is a boss round, anywhere)
    // the HP: round 110's x1.1 a round (a boss wave: one spawn, no rolls)
    s.infB![500] = 110;
    s.infB![501] = 110;
    s.infB![502] = 50;
    const b110 = buildWave(createSim(9, 'solo'), 110, 'sword')[0].hp;
    expect(buildWave(s, 500, 'sword')[0].hp / b110).toBeCloseTo(INF.hpStep ** 390, 6 - Math.round(Math.log10(INF.hpStep ** 390)));
    expect(buildWave(s, 501, 'sword')[0].hp / buildWave(s, 500, 'sword')[0].hp).toBeCloseTo(INF.hpStep, 6);
    expect(enemyMaxHp(50, 'boss')).toBeLessThan(enemyMaxHp(110, 'boss')); // (a round-50 boss past 110: lifted to 110's)
    expect(buildWave(s, 502, 'sword')[0].hp / buildWave(s, 500, 'sword')[0].hp).toBeGreaterThan(INF.hpStep ** 2 * 0.5);
  });
});

// 2-player games only: start gold 100, enemy HP x1.5 / x2 / x2.5 from rounds 21 / 41 / 61 (not bosses), enemy speed
// x1.1 from round 51 (bosses too). The 4-player map keeps 25 gold and the plain HP / speed.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { coop4HpStep, createSim, duoHpMult, enemyMaxHp, gamePace, geoOf, pointAt, roundPace, step, TPS, waveDensity, type SimState } from '../src/sim';

/** The wave the sim built for `round` (castle kept alive, no units). */
function nextWave(mode: 2 | 4, round: number) {
  const s = createSim(77, mode);
  while (s.round < round - 1 || s.phase === 'prep') {
    step(s);
    s.castleHp = BALANCE.castle.hp;
    if (s.phase === 'lost') s.phase = 'running';
  }
  return s.nextWave;
}

/** Each clump's (one base enemy's) total HP. */
function clumpHp(wave: SimState['nextWave']) {
  const interval = Math.round(BALANCE.rounds.spawnIntervalSeconds * TPS);
  const by = new Map<number, { tier: string; hp: number }>();
  for (const w of wave) {
    const k = Math.floor(w.at / interval);
    const c = by.get(k) ?? { tier: w.tier, hp: 0 };
    c.hp += w.hp;
    by.set(k, c);
  }
  return [...by.values()];
}

describe('2인용 rules', () => {
  it('start gold: 2-player (and 1인, 경쟁) 40 / 20 / 10 / 10 / 10 / 10 at rounds 1-6 (100 in all), each player; 4-player 25 at once', () => {
    expect(BALANCE.duo.startGold).toEqual([40, 20, 10, 10, 10, 10]);
    for (const mode of [2, 'solo', 'vs'] as const) {
      const s = createSim(1, mode);
      expect(s.teams.every((t) => t.coins === 0)).toBe(true);
      const ev = step(s); // the game starts (prep): round 1's part
      const k = (n: number) => (mode === 2 ? Math.round(n * BALANCE.coopStartMult) : n); // (2인 협동: x coopStartMult)
      expect(s.teams.every((t) => t.coins === k(40))).toBe(true);
      expect(ev.filter((e) => e.e === 'startGold').map((e) => (e as { team: number; coins: number }).coins)).toEqual(s.teams.map(() => k(40)));
      // rounds 2-6: their parts at their start; nothing after (round -> team 0's part)
      const got: Record<number, number> = {};
      s.phase = 'running';
      for (let i = 0; i < 20000 && s.round < 8; i++) {
        if (s.advanceAt < 0) s.advanceAt = s.tick;
        s.enemies = [];
        for (const e of step(s)) if (e.e === 'startGold' && e.team === 0) got[e.round] = (got[e.round] ?? 0) + e.coins;
      }
      expect(s.round).toBe(8);
      expect(got).toEqual({ 2: k(20), 3: k(10), 4: k(10), 5: k(10), 6: k(10) });
    }
    const four = createSim(1, 4);
    expect(four.teams.map((t) => t.coins)).toEqual([25, 25, 25, 25].map((n) => Math.round(n * BALANCE.coopStartMult))); // (4인 협동: x coopStartMult)
    expect(step(four).some((e) => e.e === 'startGold')).toBe(false);
  });

  it('HP steps: x1 to 20, x1.5 21-40, x2 41-60, x2.5 61+', () => {
    expect([1, 20, 21, 40, 41, 60, 61, 70].map(duoHpMult)).toEqual([1, 1, 1.5, 1.5, 2, 2, 2.5, 2.5]);
  });

  it('speed: 2-player x1.1 from 51 on top of the round pace; 4-player x coop4.speedMult every round', () => {
    const two = createSim(1);
    const four = createSim(1, 4);
    for (const r of [1, 40, 50, 51, 60, 61, 70]) {
      expect(gamePace(two, r)).toBeCloseTo(roundPace(r) * (r >= 51 ? BALANCE.duo.speedMult : 1), 9);
      expect(gamePace(four, r)).toBeCloseTo(roundPace(r) * BALANCE.coop4.speedMult, 9);
    }
  });

  it('round 22 wave: 2-player clumps x1.5 HP, 4-player x coop4.hpMult', () => {
    expect(waveDensity(22)).toBeGreaterThan(1);
    for (const [mode, k] of [[2, 1.5], [4, BALANCE.coop4.hpMult]] as const) {
      const clumps = clumpHp(nextWave(mode, 22));
      expect(clumps.length).toBeGreaterThan(0);
      for (const c of clumps) expect(c.hp).toBe(Math.round(enemyMaxHp(22, c.tier as 'normal') * k));
    }
  });

  it('round 30 boss: 2-player boss HP unchanged', () => {
    const w = nextWave(2, 30);
    expect(w.length).toBe(1);
    expect(w[0].hp).toBe(enemyMaxHp(30, 'boss'));
  });

  it('rounds 40-70, 2-player: every enemy x0.9 HP (soldiers, bosses, 몽고군); 39 and 4-player unchanged', () => {
    expect(BALANCE.duo.lateHpMult).toBe(0.9);
    expect(nextWave(2, 39).length).toBeGreaterThan(1);
    for (const c of clumpHp(nextWave(2, 39))) expect(c.hp).toBe(Math.round(enemyMaxHp(39, c.tier as 'normal') * 1.5));
    for (const r of [40, 50, 60, 70]) expect(nextWave(2, r)[0].hp).toBe(Math.round(enemyMaxHp(r, 'boss') * 0.9));
    for (const r of [41, 55, 65]) for (const c of clumpHp(nextWave(2, r))) expect(c.hp).toBe(Math.round(enemyMaxHp(r, c.tier as 'normal') * duoHpMult(r) * 0.9));
    for (const c of clumpHp(nextWave(4, 45))) expect(c.hp).toBe(Math.round(enemyMaxHp(45, c.tier as 'normal') * BALANCE.coop4.hpMult * coop4HpStep(45)));
  }, 60_000); // plays 8 games up to round 70

  it('4-player late HP: x1 to 39, x1.1 40-49, x1.2 50-70 (soldiers and bosses, on top of coop4.hpMult); 2-player unaffected', () => {
    expect([1, 39, 40, 49, 50, 59, 60, 61, 70].map(coop4HpStep)).toEqual([1, 1, 1.1, 1.1, 1.2, 1.2, 1.2, 1.2, 1.2]);
    for (const c of clumpHp(nextWave(4, 39))) expect(c.hp).toBe(Math.round(enemyMaxHp(39, c.tier as 'normal') * BALANCE.coop4.hpMult));
    for (const r of [40, 50, 60, 70]) {
      const w = nextWave(4, r);
      const boss = w.find((x) => x.tier === 'boss')!;
      expect(boss.hp).toBe(Math.round(enemyMaxHp(r, 'boss') * BALANCE.coop4.hpMult * (r < 50 ? 1.1 : 1.2)));
    }
    for (const r of [45, 55, 65]) for (const c of clumpHp(nextWave(4, r))) expect(c.hp).toBe(Math.round(enemyMaxHp(r, c.tier as 'normal') * BALANCE.coop4.hpMult * (r < 50 ? 1.1 : 1.2)));
  }, 60_000);
});

describe('boss at the castle', () => {
  it('a boss that gets through costs 60 castle HP, 2-player and 4-player alike', () => {
    for (const mode of [2, 4] as const) {
      const s = createSim(11, mode);
      s.phase = 'running';
      s.wave = [];
      s.nextWave = [];
      const path = geoOf(s).paths[0];
      const p = pointAt(path, path.length - 0.01);
      s.enemies.push({ id: s.nextId++, side: 0, tier: 'boss', category: 'sword', faction: 0, hp: 1e9, maxHp: 1e9, dist: path.length - 0.01, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
      step(s);
      expect(BALANCE.castle.damageByEnemyTier.boss).toBe(60);
      expect(s.castleHp).toBe(BALANCE.castle.hp - 60);
    }
  });
});

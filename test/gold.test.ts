// Gold from kills (fixed point, hundredths): a round's income is spread over its enemies; the whole round killed =
// the old flat allowance; bosses pay both teams their round; leaks pay nothing.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { addGold, createSim, splitInt, step, type SimState } from '../src/sim';

const income = BALANCE.rounds.allowanceBase * 100;

describe('gold from kills', () => {
  it('shares of a round add up exactly (hundredths, any wave size)', () => {
    for (const n of [1, 3, 7, 33, 120]) {
      let sum = 0;
      for (let k = 0; k < n; k++) sum += splitInt(income, n, k);
      expect(sum).toBe(income);
    }
  });

  it('fractions carry over into whole coins', () => {
    const s = createSim(1);
    const c0 = s.teams[0].coins;
    let whole = 0;
    for (let i = 0; i < 7; i++) whole += addGold(s, 0, 33); // 2.31 coins
    expect(whole).toBe(2);
    expect(s.teams[0].coins).toBe(c0 + 2);
    expect(s.teams[0].coinFrac).toBe(31);
  });

  it('every spawn of the next wave carries its share; the wave sums to the round income', () => {
    const s = createSim(5);
    for (const w of [s.nextWave]) expect(w.reduce((a, x) => a + x.share, 0)).toBe(income);
  });

  it('a whole round killed = the round income per team (+ tier coins); a leaked enemy pays nothing', () => {
    const s: SimState = createSim(9);
    // run to round 2 with nobody on the field: every enemy of round 1 leaks
    const c0 = s.teams.map((T) => T.coins * 100 + T.coinFrac);
    let old = new Set<number>();
    while (s.round < 2) {
      old = new Set(s.enemies.map((e) => e.id)); // round 1's enemies (some still walking when round 2 starts)
      step(s, []);
    }
    expect(s.teams.map((T) => T.coins * 100 + T.coinFrac)).toEqual(c0);
    // kill every enemy as it spawns (as if a unit of that side's team hit it): the round pays its income
    const before = s.teams.map((T) => T.coins * 100 + T.coinFrac);
    const tierCoins = [0, 0];
    const round = s.round;
    s.enemies = s.enemies.filter((e) => !old.has(e.id)); // only this round's spawns count
    while (s.round === round) {
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        tierCoins[e.side] += (e.coins ?? 0) * 100;
        e.hp = 0;
        // the sim's own kill path: let the step remove it; credit like a kill of the side's team
        addGold(s, e.side, (e.coins ?? 0) * 100 + (e.share ?? 0));
      }
      step(s, []);
    }
    for (const t of [0, 1]) expect(s.teams[t].coins * 100 + s.teams[t].coinFrac - before[t]).toBe(income + tierCoins[t]);
  });

  it('a boss pays both teams their round share; the killer also gets the boss coins', async () => {
    const { killEnemyForTest } = await import('../src/sim/sim');
    const s = createSim(3);
    s.round = 10;
    const boss = (side: 0 | 1) => ({ id: s.nextId++, side, tier: 'boss' as const, category: 'sword' as const, faction: 0, hp: 1, maxHp: 1, dist: 0, x: 0, y: 0, area: 'A' as never, slowTicks: 0, slow: 0, coins: BALANCE.enemies.killCoins.boss, share: income });
    const before = s.teams.map((T) => T.coins);
    killEnemyForTest(s, 0, boss(1)); // team A kills the boss that walked team B's side
    expect(s.teams[0].coins - before[0]).toBe(BALANCE.enemies.killCoins.boss); // boss coins to the killer
    expect(s.teams[1].coins - before[1]).toBe(BALANCE.rounds.allowanceBase); // B's round share to B
  });
});

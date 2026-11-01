// The 2-player upgrade mode, decided once at the start: two seated players -> shared lines at x sharedPriceMult (no
// upmode command, the default); one seated player -> 'upmode' at tick 0 -> individual lines at the base prices, and a
// player who joins mid-game starts at level 0 at the base prices. Refunds use what was paid.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, hashState, refundValue, sharedUpgrades, step, upgradeCost } from '../src/sim';

const U = BALANCE.upgrades;
const base = (g: number, lvl: number) => U.baseCost[g] + U.costPerLevel[g] * lvl;

describe('upgrade mode by the seats at the start', () => {
  it('two seated players (no upmode): shared lines at the higher price', () => {
    const s = createSim(5);
    expect(sharedUpgrades(s)).toBe(true);
    step(s); // (the game's first tick: round 1's start gold, BALANCE.duo.startGold)
    s.teams[0].coins = 1000;
    step(s, [{ t: 'upgrade', seat: 1, group: 0 }]);
    expect(s.teams.map((t) => t.upgrades[0])).toEqual([1, 1]);
    expect(1000 - s.teams[0].coins).toBe(Math.round(base(0, 0) * U.sharedPriceMult));
  });

  it('started alone: individual lines at the base prices; a mid-game joiner starts at 0, base prices', () => {
    const s = createSim(5);
    step(s, [{ t: 'upmode', seat: 1, solo: true }]); // tick 0 (the room / practice)
    expect(sharedUpgrades(s)).toBe(false);
    s.teams[0].coins = 1000;
    for (let i = 0; i < 3; i++) step(s, [{ t: 'upgrade', seat: 1, group: 0 }]);
    expect(s.teams[0].upgrades[0]).toBe(3);
    expect(s.teams[1].upgrades[0]).toBe(0); // nothing shared
    expect(1000 - s.teams[0].coins).toBe(base(0, 0) + base(0, 1) + base(0, 2));
    // the partner joins in round 5: their own lines, from 0, at the base prices
    for (let i = 0; i < 400; i++) step(s);
    expect(upgradeCost(s, 1, 0)).toBe(base(0, 0));
    s.teams[1].coins = 100;
    step(s, [{ t: 'upgrade', seat: 2, group: 0 }]);
    expect(s.teams[1].upgrades[0]).toBe(1);
    expect(s.teams[0].upgrades[0]).toBe(3);
    expect(100 - s.teams[1].coins).toBe(base(0, 0));
    // refunds: what that level cost (base price), own lines only
    expect(refundValue(s, 0, 0)).toBe(Math.floor(base(0, 2) * U.refundRate));
    const c0 = s.teams[0].coins;
    step(s, [{ t: 'refund', seat: 1, group: 0 }]);
    expect(s.teams[0].coins).toBe(c0 + Math.floor(base(0, 2) * U.refundRate));
    expect(s.teams[1].upgrades[0]).toBe(1);
    expect(s.upBuyers).toBeUndefined();
  });

  it('the mode cannot change mid-game, and 4-player ignores it', () => {
    const s = createSim(9);
    step(s);
    step(s, [{ t: 'upmode', seat: 1, solo: true }]); // too late: still shared
    expect(sharedUpgrades(s)).toBe(true);
    const f = createSim(9, 4);
    step(f, [{ t: 'upmode', seat: 1, solo: true }]);
    expect(f.upSolo).toBeUndefined();
  });

  it('deterministic, and a game without upmode hashes as before (no new state key)', () => {
    const run = (solo: boolean) => {
      const s = createSim(77);
      step(s, solo ? [{ t: 'upmode', seat: 1, solo: true }] : []);
      s.teams[0].coins = 300;
      for (let i = 0; i < 4; i++) step(s, [{ t: 'upgrade', seat: 1, group: i % 3 }]);
      return hashState(s);
    };
    expect(run(true)).toBe(run(true));
    expect(run(false)).not.toBe(run(true));
    const plain = createSim(3);
    step(plain);
    expect('upSolo' in plain).toBe(false);
  });
});

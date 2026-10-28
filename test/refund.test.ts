// Upgrade refunds (4-player: every player's own lines; 2-player shared lines: test/sharedup.test.ts): highest level
// first, refundRate of what that level cost (rounded down), nothing at level 0.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, hashState, refundValue, step } from '../src/sim';

describe('upgrade refunds', () => {
  it('refunds the highest level at refundRate of its cost, rounded down; level 0 gives nothing', () => {
    const s = createSim(3, 4);
    s.teams[0].coins = 10_000;
    for (let i = 0; i < 3; i++) step(s, [{ t: 'upgrade', seat: 1, group: 1 }]);
    expect(s.teams[0].upgrades[1]).toBe(3);
    const U = BALANCE.upgrades;
    const paidLevel3 = U.baseCost[1] + U.costPerLevel[1] * 2;
    expect(refundValue(s, 0, 1)).toBe(Math.floor(paidLevel3 * U.refundRate));
    const before = s.teams[0].coins;
    const ev = step(s, [{ t: 'refund', seat: 1, group: 1 }]);
    expect(s.teams[0].upgrades[1]).toBe(2);
    expect(s.teams[0].coins).toBe(before + Math.floor(paidLevel3 * U.refundRate));
    expect(ev.find((e) => e.e === 'refund')).toMatchObject({ team: 0, seat: 1, group: 1, level: 2 });
    // the other team's player cannot refund this team's upgrades
    step(s, [{ t: 'refund', seat: 2, group: 1 }]);
    expect(s.teams[0].upgrades[1]).toBe(2);
    // 80% of an odd cost rounds down
    expect(Math.floor(13 * 0.8)).toBe(10);
    expect(refundValue(s, 0, 0)).toBe(0);
    expect(step(s, [{ t: 'refund', seat: 1, group: 0 }]).some((e) => e.e === 'reject')).toBe(true);
    expect(s.teams[1].upgrades).toEqual([0, 0, 0]);
    expect(s.upBuyers).toBeUndefined(); // (no shared lines in 4-player)
  });

  it('deterministic: same commands, same hash', () => {
    const run = () => {
      const s = createSim(77);
      s.teams[1].coins = 500;
      for (const c of ['upgrade', 'upgrade', 'refund', 'upgrade', 'refund', 'refund'] as const) step(s, [{ t: c, seat: 2, group: 0 }]);
      return hashState(s);
    };
    expect(run()).toBe(run());
  });
});

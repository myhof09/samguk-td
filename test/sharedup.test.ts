// 2-player shared upgrades: either player buys the team's next level with their own gold (the solo price), both
// players' units get it, the buyer is remembered; only the top level's buyer refunds it (the coins back to them); one
// level per line per tick. 4-player: every player's own lines at the old prices.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, refundValue, step, unitAttack, upgradeBuyers, upgradeCost } from '../src/sim';

const U = BALANCE.upgrades;

describe('2-player shared upgrades', () => {
  it('prices = the solo price: 5/10/20 at level 0, then +2/+4/+8 a level; 4-player the same', () => {
    const s = createSim(1);
    expect([0, 1, 2].map((g) => upgradeCost(s, 0, g))).toEqual([5, 10, 20]);
    for (const [g, lvl, want] of [[0, 1, 7], [1, 1, 14], [2, 1, 28], [0, 3, 11], [2, 10, 100]] as const) {
      s.teams[0].upgrades[g] = lvl;
      expect(upgradeCost(s, 0, g)).toBe(U.baseCost[g] + U.costPerLevel[g] * lvl);
      expect(upgradeCost(s, 0, g)).toBe(want);
    }
    const four = createSim(1, 4);
    expect([0, 1, 2].map((g) => upgradeCost(four, 0, g))).toEqual(U.baseCost);
  });

  it('either player buys with their own gold; both players get the level; who bought what is kept', () => {
    const s = createSim(2);
    step(s); // (the game's first tick: round 1's start gold, BALANCE.duo.startGold)
    s.teams[0].coins = 500;
    s.teams[1].coins = 500;
    const unit = { id: s.nextId++, team: 1, def: 's:bow:0', cell: 0, slot: -1, cooldown: 0, born: 0 };
    s.units.push(unit);
    const atk0 = unitAttack(s, unit);
    const ev = step(s, [{ t: 'upgrade', seat: 1, group: 0 }]);
    expect(s.teams[0].coins).toBe(500 - 5);
    expect(s.teams[1].coins).toBe(500);
    expect(s.teams.map((t) => t.upgrades[0])).toEqual([1, 1]);
    expect(unitAttack(s, unit)).toBeCloseTo(atk0 * (1 + U.atkPerLevel[0]), 6); // 청군's unit got 홍군's level
    expect(ev.find((e) => e.e === 'upgraded')).toEqual({ e: 'upgraded', team: 0, group: 0, level: 1, shared: true });
    step(s, [{ t: 'upgrade', seat: 2, group: 0 }]);
    expect(s.teams[1].coins).toBe(500 - 7);
    step(s, [{ t: 'upgrade', seat: 1, group: 0 }]);
    expect(upgradeBuyers(s, 0)).toEqual([0, 1, 0]);
    expect(s.teams.map((t) => t.upgrades[0])).toEqual([3, 3]);
  });

  it('one level per line per tick: both press at once, one level (the second is refused, keeps its gold)', () => {
    const s = createSim(3);
    step(s); // (the game's first tick: round 1's start gold, BALANCE.duo.startGold)
    s.teams[0].coins = 100;
    s.teams[1].coins = 100;
    const ev = step(s, [{ t: 'upgrade', seat: 1, group: 1 }, { t: 'upgrade', seat: 2, group: 1 }]);
    expect(s.teams[0].upgrades[1]).toBe(1);
    expect(s.teams[1].coins).toBe(100);
    expect(ev.some((e) => e.e === 'reject' && e.seat === 2)).toBe(true);
    step(s, [{ t: 'upgrade', seat: 2, group: 1 }]); // the next tick: fine
    expect(s.teams[0].upgrades[1]).toBe(2);
  });

  it('refund: only the top level, only by its buyer, the coins (80% rounded down) back to them', () => {
    const s = createSim(4);
    s.teams[0].coins = 500;
    s.teams[1].coins = 500;
    step(s, [{ t: 'upgrade', seat: 1, group: 2 }]); // 홍군 Lv1 (33)
    step(s, [{ t: 'upgrade', seat: 2, group: 2 }]); // 청군 Lv2 (47)
    const ev = step(s, [{ t: 'refund', seat: 1, group: 2 }]); // 홍군 did not buy the top one
    expect(ev.some((e) => e.e === 'reject' && e.seat === 1)).toBe(true);
    expect(s.teams[0].upgrades[2]).toBe(2);
    const c1 = s.teams[1].coins;
    expect(refundValue(s, 1, 2)).toBe(Math.floor(28 * U.refundRate));
    step(s, [{ t: 'refund', seat: 2, group: 2 }]);
    expect(s.teams[1].coins).toBe(c1 + Math.floor(28 * U.refundRate));
    expect(s.teams.map((t) => t.upgrades[2])).toEqual([1, 1]);
    expect(upgradeBuyers(s, 2)).toEqual([0]);
    const c0 = s.teams[0].coins;
    step(s, [{ t: 'refund', seat: 1, group: 2 }]); // now 홍군's own level is the top one
    expect(s.teams[0].coins).toBe(c0 + Math.floor(20 * U.refundRate));
    expect(s.teams.map((t) => t.upgrades[2])).toEqual([0, 0]);
  });
});

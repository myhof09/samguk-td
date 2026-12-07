// 증강 개인 gold (2026-12-08): kills give gold, augUp spends it (a level raises the numbers it should), augBuy opens a bought offer of the
// rarity paid for without touching the free offers, and the same commands give the same state.
import { describe, expect, it } from 'vitest';
import { AUG } from '../config/augment';
import { AUG_CARD, augBuyCost, augStats, augUpCost } from '../src/sim/aug';
import { createSim, hashState, step, type Command, type SimState } from '../src/sim';

const game = (seed = 5): SimState => {
  const s = createSim(seed, 'solo', false, false, true);
  step(s, [{ t: 'augGen', seat: 1, gen: '황충' }]);
  return s;
};
const play = (s: SimState, ticks: number, cmds: (s: SimState) => Command[] = () => []) => {
  for (let i = 0; i < ticks; i++) {
    const ag = s.ag!;
    const c = cmds(s);
    if (ag.off && !ag.off.b && s.tick - ag.off.at === 20) c.push({ t: 'augPick', seat: 1, i: 0 });
    step(s, c);
    s.castleHp = 100; // (kept standing)
    if (s.phase === 'lost') s.phase = 'running';
  }
};

describe('증강 gold', () => {
  it('kills give gold by tier', () => {
    const s = game();
    play(s, 1500);
    expect(s.ag!.gold).toBeGreaterThan(0);
    expect(s.ag!.gold).toBeGreaterThanOrEqual(s.ag!.q.kills ?? 0); // (at least 1 a kill)
  });

  it('augUp spends the gold and a level raises hit, speed, crit chance and crit damage', () => {
    const s = game();
    const G = 100_000; // (enough for 8 levels of each track at any price)
    s.ag!.gold = G;
    const b = augStats(s);
    const want = [0, 1, 2, 3].map((k) => augUpCost(0, k)!);
    for (let k = 0; k < 4; k++) for (let n = 0; n < 8; n++) step(s, [{ t: 'augUp', seat: 1, k: k as 0 | 1 | 2 | 3 }]);
    const a = augStats(s);
    expect(s.ag!.up).toEqual([8, 8, 8, 8]);
    expect(s.ag!.gold).toBeLessThan(G - want.reduce((x, y) => x + y, 0));
    expect(a.hit).toBeCloseTo(b.hit * (1 + 8 * AUG.up[0].v), 5);
    expect(a.volleys).toBeGreaterThan(b.volleys);
    expect(a.crit).toBeCloseTo(b.crit + 8 * AUG.up[2].v, 5);
    expect(a.critMult).toBeCloseTo(b.critMult + 8 * AUG.up[3].v, 5);
  });

  it('augUp without the gold, or past the cap, does nothing', () => {
    const s = game();
    s.ag!.gold = augUpCost(0, 0)! - 1;
    step(s, [{ t: 'augUp', seat: 1, k: 0 }]);
    expect(s.ag!.up[0]).toBe(0);
    s.ag!.gold = 1e9;
    s.ag!.up[2] = AUG.up[2].max;
    step(s, [{ t: 'augUp', seat: 1, k: 2 }]);
    expect(s.ag!.up[2]).toBe(AUG.up[2].max);
  });

  it('augBuy opens a bought offer of that rarity, not a free one, and the price rises', () => {
    const s = game();
    const ag = s.ag!;
    // (the round-1 free offer first: wait for it and take it)
    for (let i = 0; i < 3000 && ag.offers < 1; i++) play(s, 1);
    expect(ag.offers).toBeGreaterThanOrEqual(1);
    expect(ag.off).toBeUndefined();
    const offers = ag.offers;
    ag.gold = 1e6;
    const p0 = augBuyCost(0, 'gold');
    step(s, [{ t: 'augBuy', seat: 1, r: 'gold' }]);
    expect(ag.gold).toBe(1e6 - p0);
    expect(ag.off?.b).toBe(1);
    expect(ag.off!.c.length).toBe(3);
    expect(ag.off!.c.every((id) => AUG_CARD[id].r === 'gold')).toBe(true);
    expect(augBuyCost(1, 'gold')).toBeGreaterThan(p0);
    // (no pick clock: it waits however long; picking it leaves the free-offer count alone)
    play(s, AUG.pickSeconds * 20 + 40);
    expect(ag.off?.b).toBe(1);
    step(s, [{ t: 'augPick', seat: 1, i: 0 }]);
    expect(ag.off?.b).toBeUndefined();
    expect(ag.offers).toBe(offers);
    expect(ag.cards.length).toBeGreaterThan(0);
  });

  it('the same commands give the same state', () => {
    const run = () => {
      const s = game(9);
      s.ag!.gold = 800;
      play(s, 400, (x) => (x.tick === 100 ? [{ t: 'augUp', seat: 1, k: 0 }, { t: 'augBuy', seat: 1, r: 'silver' }] : x.tick === 200 ? [{ t: 'augUp', seat: 1, k: 3 }] : []));
      return hashState(s);
    };
    expect(run()).toBe(run());
  });
});

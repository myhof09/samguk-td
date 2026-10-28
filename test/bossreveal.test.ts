// Boss categories are rolled at game start (part of the state), shown 3 rounds ahead, and used by the boss wave.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { bossAhead, createSim, step } from '../src/sim';

describe('boss reveal', () => {
  it('rolls every boss category at game start and uses it for the boss wave, counting down from 3 rounds', () => {
    const s = createSim(777);
    const rounds = Object.keys(s.bossCategory).map(Number);
    expect(rounds).toEqual([10, 20, 30, 40, 50, 60, 70, 80].filter((r) => r <= BALANCE.rounds.total));
    const seen: Record<number, number> = {};
    while (s.round < 11) {
      step(s);
      s.castleHp = BALANCE.castle.hp; // no defenders here: keep the game alive
      const b = bossAhead(s, 3);
      if (s.round >= 7 && s.round <= 9) {
        expect(b).toEqual({ round: 10, category: s.bossCategory[10], inRounds: 10 - s.round });
        seen[s.round] = 1;
      }
      if (s.round === 9) expect(s.nextCategory).toBe(s.bossCategory[10]);
      if (s.round === 10) {
        expect(s.waveCategory).toBe(s.bossCategory[10]);
        for (const e of s.enemies) if (e.tier === 'boss') expect(e.category).toBe(s.bossCategory[10]);
      }
      if (s.round <= 6 && s.round > 0) expect(b).toBeUndefined();
    }
    expect(Object.keys(seen)).toEqual(['7', '8', '9']);
  });

  it('the same seed rolls the same boss categories (late joiners replay from the seed)', () => {
    expect(createSim(4242).bossCategory).toEqual(createSim(4242).bossCategory);
  });

  it('the smart bot still prepares only from the round before (default window 1)', () => {
    const s = createSim(1);
    s.round = 8;
    expect(bossAhead(s)).toBeUndefined();
    s.round = 9;
    expect(bossAhead(s)?.inRounds).toBe(1);
  });
});

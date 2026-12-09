// 증강 개인 랜덤으로 시작 (2026-12-09): the sim draws the general (the sent name is ignored) and adds AUG.randomGold;
// same seed -> same general; a normal start gets no gold.
import { describe, expect, it } from 'vitest';
import { AUG, AUG_GENERALS } from '../config/augment';
import { createSim, step } from '../src/sim/sim';

const start = (seed: number, rand: boolean) => {
  const s = createSim(seed, 'solo', false, false, true);
  step(s, [{ t: 'augGen', seat: 1, gen: '황충', ...(rand ? { rand: true } : {}) } as never]);
  return s.ag!;
};

describe('증강 개인 random start', () => {
  it('draws a general with the sim RNG and gives the gold', () => {
    const ag = start(7, true);
    expect(AUG_GENERALS.map((g) => g.name)).toContain(ag.gen);
    expect(ag.gold).toBe(AUG.randomGold);
    expect(start(7, true).gen).toBe(ag.gen);
  });
  it('a normal start: the picked general, no gold', () => {
    const ag = start(7, false);
    expect(ag.gen).toBe('황충');
    expect(ag.gold ?? 0).toBe(0);
  });
  it('over many seeds every region comes up', () => {
    const gens = new Set(Array.from({ length: 300 }, (_, i) => start(i + 1, true).gen));
    expect(gens.size).toBeGreaterThan(20);
  });
});

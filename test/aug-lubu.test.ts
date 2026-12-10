// 증강 개인 인중여포 (p102, 2026-12-11): 여포 rides the road all game (신화 여포's rideStep) and strikes the enemies beside him.
import { expect, it } from 'vitest';
import { AUG_CARDS, augGrant } from '../src/sim/aug';
import { createSim, step } from '../src/sim/sim';

it('인중여포: one rider from the pick on, moving along the road and hitting', () => {
  const s = createSim(3, 'solo', false, false, true);
  step(s, [{ t: 'augGen', seat: 1, gen: '황충' } as never]);
  const card = AUG_CARDS.find((c) => c.b.some((b) => b.id === 'lubu'))!;
  expect(card.tags).toEqual(['summon']);
  augGrant(s, card.id);
  augGrant(s, card.id); // (once only)
  const z = s.ag!.zn.find((x) => x.k === 'lubu')!;
  expect(s.ag!.zn.filter((x) => x.k === 'lubu').length).toBe(1);
  const at = new Set<number>();
  let hits = 0;
  for (let i = 0; i < 20 * 90 && s.phase !== 'lost'; i++) {
    const ev = step(s, []);
    at.add(Math.round(z.a ?? 0));
    hits += ev.filter((e) => e.e === 'augFx' && e.k === 'lubuHit').length;
  }
  expect(s.ag!.zn.includes(z)).toBe(true); // (stays)
  expect(at.size).toBeGreaterThan(5); // (rides)
  expect(hits).toBeGreaterThan(5); // (strikes)
});

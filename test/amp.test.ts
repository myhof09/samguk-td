// 받는 피해 증가 stacking (2026-11-01): one general's own effects never stack (its strongest only); different
// generals' do: the strongest x1, the next x0.5, the next x0.25 (halving on), added; each runs out on its own.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { addAmp, ampOf, createSim, step, type Enemy } from '../src/sim';

const foe = (): Enemy => ({ id: 1, side: 0, tier: 'normal', category: 'sword', faction: 0, hp: 100, maxHp: 100, dist: 0, x: 0, y: 0, area: 0 as Enemy['area'], slowTicks: 0, slow: 0 });

describe('받는 피해 증가', () => {
  it('the same general: only its strongest (a weaker one does not stack, nor replace it)', () => {
    const e = foe();
    addAmp(e, 'g:서황', 0.2, 60);
    addAmp(e, 'g:서황', 0.1, 600);
    expect(ampOf(e)).toBeCloseTo(0.2, 9);
    addAmp(e, 'g:서황', 0.3, 30);
    expect(ampOf(e)).toBeCloseTo(0.3, 9);
    expect(Object.keys(e.amp!)).toEqual(['g:서황']);
  });

  it('different generals: strongest x1, next x0.5, next x0.25, then halving (in any order)', () => {
    expect(BALANCE.amp.falloff).toBe(0.5);
    const e = foe();
    addAmp(e, 'g:노숙', 0.15, 60);
    addAmp(e, 'g:사마의', 0.25, 60);
    expect(ampOf(e)).toBeCloseTo(0.25 + 0.15 * 0.5, 9);
    addAmp(e, 's:strategist', 0.2, 60);
    expect(ampOf(e)).toBeCloseTo(0.25 + 0.2 * 0.5 + 0.15 * 0.25, 9);
    addAmp(e, 'g:서황', 0.2, 60);
    expect(ampOf(e)).toBeCloseTo(0.25 + 0.2 * 0.5 + 0.2 * 0.25 + 0.15 * 0.125, 9);
  });

  it('each runs out on its own; the hits use it (one hit: x(1 + ampOf))', () => {
    const s = createSim(3);
    s.phase = 'running';
    s.round = 1;
    const e = { ...foe(), id: s.nextId++, dist: 0.5 };
    e.slowTicks = 1e6;
    e.slow = 1;
    s.enemies.push(e);
    addAmp(e, 'g:a', 0.3, 2);
    addAmp(e, 'g:b', 0.1, 5);
    step(s);
    step(s);
    expect(Object.keys(e.amp ?? {})).toEqual(['g:b']);
    expect(ampOf(e)).toBeCloseTo(0.1, 9);
    for (let i = 0; i < 3; i++) step(s);
    expect(e.amp).toBeUndefined();
    expect(ampOf(e)).toBe(0);
  });
});

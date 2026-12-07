import { describe, expect, it } from 'vitest';
import { createSim, step } from '../src/sim';

describe('증강 개인: the general moves', () => {
  it('a place command moves the general to another free cell; other units / bad cells are ignored', () => {
    const s = createSim(3, 'solo', false, false, true);
    step(s, [{ t: 'augGen', seat: 1, gen: '황충' }]);
    const u = s.units.find((x) => x.id === s.ag!.unit)!;
    const from = u.cell;
    const to = from === 0 ? 1 : 0;
    step(s, [{ t: 'place', seat: 1, unit: u.id, cell: to }]);
    expect(u.cell).toBe(to);
    step(s, [{ t: 'place', seat: 1, unit: u.id, cell: -5 }]);
    expect(u.cell).toBe(to);
    step(s, [{ t: 'place', seat: 1, unit: 999, cell: from }]);
    expect(u.cell).toBe(to);
  });
});

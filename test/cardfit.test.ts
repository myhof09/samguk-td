// The info card's fit (src/game/hudfit.ts cardFit): an opened unit card is never folded to an empty strip.
import { describe, expect, it } from 'vitest';
import { cardFit, UNIT_CARD_MIN } from '../src/game/hudfit';

describe('info card fit', () => {
  it('a unit card never folds and keeps a sane height, however little room there is', () => {
    for (const free of [-20, 0, 22, 39, 80, 155]) {
      const f = cardFit(true, free, 320);
      expect(f.fold).toBe(false);
      expect(f.maxHeight).toBeGreaterThanOrEqual(UNIT_CARD_MIN);
      expect(f.height).toBe(UNIT_CARD_MIN); // (its text scrolls inside)
      expect(f.short).toBe(true);
    }
  });
  it('a unit card with room shows whole', () => {
    const f = cardFit(true, 400, 300);
    expect(f).toEqual({ maxHeight: 400, height: null, short: false, fold: false });
  });
  it('the wave card still folds to its tab when there is no room', () => {
    expect(cardFit(false, 22, 120).fold).toBe(true);
    expect(cardFit(false, 120, 100).fold).toBe(false);
  });
});

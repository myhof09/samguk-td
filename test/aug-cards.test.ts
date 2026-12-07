// 증강 개인: the 550 cards are valid (blocks, limits, power per rarity, counts, no repeats, no gold / skill words).
import { describe, expect, it } from 'vitest';
import { validateCards } from '../scripts/aug-validate';

describe('증강 개인 cards', () => {
  it('all 550 pass the card check', () => {
    expect(validateCards()).toEqual([]);
  });
});

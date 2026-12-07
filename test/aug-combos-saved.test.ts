// 증강 개인: the found named combos are kept as a bitset in the achievement state (one write at a game's end), an old
// record's id list still counts.
import { describe, expect, it } from 'vitest';
import { AUG_COMBOS } from '../config/augment';
import { augCombosFound } from '../src/net/achieve';

describe('증강 개인 combos found', () => {
  it('bitset and old id list', () => {
    expect(augCombosFound(undefined)).toEqual([]);
    const [a, b] = AUG_COMBOS;
    expect(augCombosFound({ k: [a.id, 'nope'] })).toEqual([a.id]);
    const bytes = new Uint8Array(Math.ceil(AUG_COMBOS.length / 8));
    bytes[0] = 0b10; // (the second combo)
    expect(augCombosFound({ kb: btoa(String.fromCharCode(...bytes)), k: [a.id] }).sort()).toEqual([a.id, b.id].sort());
  });
});

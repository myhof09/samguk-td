// Music plan: blocks of 10 rounds, boss tracks on boss rounds, the next block right after a boss round.
import { describe, expect, it } from 'vitest';
import { createSim } from '../src/sim';
import { musicFor } from '../src/game/musicplan';

const at = (round: number, phase: 'prep' | 'running' | 'won' | 'lost' = 'running') => {
  const s = createSim(1);
  s.round = round;
  s.phase = phase;
  return musicFor(s, false);
};

describe('music plan', () => {
  it('lobby, blocks and bosses', () => {
    expect(musicFor(createSim(1), true)).toBe('lobby');
    expect(at(0, 'prep')).toBe('block1');
    expect(at(1)).toBe('block1');
    expect(at(9)).toBe('block1');
    expect(at(10)).toBe('boss');
    expect(at(11)).toBe('block2');
    expect(at(35)).toBe('block4');
    expect(at(50)).toBe('boss');
    expect(at(59)).toBe('block6');
    expect(at(60)).toBe('final');
  });
  it('after a boss round (prep before the next round): the next block', () => {
    expect(at(10, 'prep')).toBe('block2');
    expect(at(50, 'prep')).toBe('block6');
  });
  it('stingers', () => {
    expect(at(60, 'won')).toBe('victory');
    expect(at(23, 'lost')).toBe('defeat');
  });
});

// 증강 개인 SFX voice limiter (src/game/aug-voices.ts): a voice cap, a min gap, density, slots free again.
import { describe, expect, it } from 'vitest';
import { VoiceLimiter } from '../src/game/aug-voices';

const rules = { shot: { max: 2, gap: 0.05 } };
const mk = () => new VoiceLimiter(rules, { max: 1, gap: 0.2 });

describe('VoiceLimiter', () => {
  it('drops starts inside the gap and past the voice cap, frees voices when they end', () => {
    const l = mk();
    expect(l.take('shot', 0, 0.3)).toBe(0);
    expect(l.take('shot', 0.02, 0.3)).toBe(-1); // too close
    expect(l.take('shot', 0.06, 0.3)).toBe(1);
    expect(l.take('shot', 0.12, 0.3)).toBe(-1); // both voices busy
    expect(l.take('shot', 0.31, 0.3)).toBe(0); // the first ended
  });
  it('uses the fallback rule for unknown types, and density thins a type out', () => {
    const l = mk();
    expect(l.take('boom', 0, 1)).toBe(0);
    expect(l.take('boom', 0.5, 1)).toBe(-1); // max 1
    const d = mk();
    expect(d.take('shot', 0, 0.3, 0.5)).toBe(0);
    expect(d.take('shot', 0.06, 0.3, 0.5)).toBe(-1); // gap doubled, one voice
  });
});

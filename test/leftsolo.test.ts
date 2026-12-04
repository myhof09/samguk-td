// 1인 left mid-game (Room.endGame): the last summary keeps the CLEAR and, when the room saw round 111, the 완전 정복
// (before 2026-12-04 a 무한도전 game left after round 110 lost both and never reached the clear rankings).
import { describe, expect, it } from 'vitest';
import { leftSoloSummary, type GameSummary } from '../src/net/records';

const sum = (round: number, conquered?: boolean): GameSummary =>
  ({ round, won: true, ...(conquered ? { conquered: true, cq: 50_000 } : {}), kills: [1], dmg: { total: [1], byDef: [{}] }, stats: { draws: [1] } }) as unknown as GameSummary;

describe('1인 left mid-game', () => {
  it('past round 110 (the room saw 111): CLEAR and 완전 정복 stay', () => {
    const s = leftSoloSummary(sum(117, true), true);
    expect(s.won).toBe(true);
    expect(s.conquered).toBe(true);
    expect(s.cq).toBe(50_000);
  });
  it('the room never saw round 111: no conquest on the client word alone', () => {
    expect(leftSoloSummary(sum(117, true), false).conquered).toBeUndefined();
  });
  it('round 95: a CLEAR, no conquest; round 40: neither', () => {
    expect(leftSoloSummary(sum(95), true)).toMatchObject({ won: true });
    expect(leftSoloSummary(sum(95), true).conquered).toBeUndefined();
    expect(leftSoloSummary(sum(40), false).won).toBe(false);
  });
});

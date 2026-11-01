// Daily Durable Object duration budget (src/net/budget.ts): the key per UTC day, a game's estimate, room 2's guard.
import { describe, expect, it } from 'vitest';
import { BUDGET, budgetKey, gameGbs, secondRoomOpen } from '../src/net/budget';
import { NET } from '../src/net/protocol';
import { MAX_ROOMS } from '../src/net/rooms';

describe('daily budget guard', () => {
  it('keys by UTC day', () => {
    expect(budgetKey(Date.UTC(2026, 9, 27, 23, 59))).toBe('gbs:2026-10-27');
    expect(budgetKey(Date.UTC(2026, 9, 28, 0, 0))).toBe('gbs:2026-10-28');
  });

  it('estimates a game from messages and kept-awake time', () => {
    expect(gameGbs(0, 0)).toBe(0);
    expect(gameGbs(1000, 0)).toBeCloseTo(BUDGET.gbPerSecond * 1000 * BUDGET.secondsPerMessage);
    expect(gameGbs(0, 10_000)).toBeCloseTo(BUDGET.gbPerSecond * 10);
    // a 45-minute game with 2 players beating every 0.5 s stays far below the old always-awake cost (~350 GB-s)
    const msgs = 45 * 60 * 2 * (1000 / NET.heartbeatMs);
    expect(gameGbs(msgs, 0)).toBeLessThan(350);
  });

  it('the guard trips at ~80% of the free amount (over it: one room at a time, src/net/rooms.ts)', () => {
    expect(MAX_ROOMS).toBe(8); // (web: NET.webRooms)
    expect(secondRoomOpen(0)).toBe(true);
    const edge = BUDGET.freeGbs * BUDGET.guard - BUDGET.baseGbs;
    expect(secondRoomOpen(edge - 1)).toBe(true);
    expect(secondRoomOpen(edge)).toBe(false);
    expect(secondRoomOpen(BUDGET.freeGbs)).toBe(false);
  });
});

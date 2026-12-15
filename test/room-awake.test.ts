// A room's Durable Object leaves memory after ~10 s with no event (hibernatable sockets): a running game must get a
// message well inside that, or the room forgets it (2026-12-15: 1인 progress every 10 s ended games at the watchdog).
import { describe, expect, it } from 'vitest';
import { NET } from '../src/net/protocol';

describe('room stays awake during a game', () => {
  it('every periodic in-game message comes well inside the ~10 s eviction window', () => {
    for (const ms of [NET.leadProgMs, NET.leadProgPausedMs, NET.leadProgSpecMs, NET.heartbeatMs, NET.backupHeartbeatMs]) expect(ms).toBeLessThanOrEqual(5000);
  });
});

// 증강 개인: round 60 has no time limit; held enemies that never die must not stall the game (AUG.rushRounds safety net)
import { describe, expect, it } from 'vitest';
import { AUG } from '../config/augment';
import { BALANCE } from '../config/balance';
import { rig } from './aug-w1-util';

describe('round 60 safety net', () => {
  it('after rushRounds x a round, held enemies charge the castle and leak', () => {
    const r = rig();
    const s = r.s;
    s.round = BALANCE.rounds.clearRound;
    s.roundTick = 0;
    s.castleHp = 1e9;
    const e = r.add(0, 0, 1e30);
    e.stunTicks = 1e9; // held forever
    const limit = AUG.rushRounds * BALANCE.rounds.seconds * BALANCE.ticksPerSecond;
    r.run(limit - 10);
    expect(s.rush).toBeUndefined();
    expect(s.enemies.length).toBe(1);
    r.run(20);
    expect(s.rush).toBe(true);
    for (let i = 0; i < 2000 && !s.cleared; i++) r.run(1);
    expect(s.cleared).toBe(true); // it charged and leaked: the round is cleared, the game moves on
    expect(s.castleHp).toBeLessThan(1e9);
  });
});

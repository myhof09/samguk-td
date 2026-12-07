// 증강 개인: round 60 has no time limit; held enemies that never die must not stall the game (AUG.rushRounds safety net)
import { describe, expect, it } from 'vitest';
import { AUG } from '../config/augment';
import { BALANCE } from '../config/balance';
import { AUG_API as A } from '../src/sim/aug/registry';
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

describe('crowd control diminishing returns', () => {
  it('1, 0.5, 0.25 and then the floor until the window is over; bosses floor lower', () => {
    const r = rig();
    const e = r.add(0, 0);
    const f = () => A.cc(r.s, e);
    expect([f(), f(), f(), f(), f()]).toEqual([1, 0.5, 0.25, 0.25, 0.25]);
    for (let i = 5; i < AUG.cc.max; i++) f();
    expect(f()).toBe(0); // (past max uses: nothing)
    r.run(AUG.cc.window * BALANCE.ticksPerSecond + 1);
    expect(f()).toBe(1);
    const b = r.add(0, 0);
    b.tier = 'boss';
    expect([A.cc(r.s, b), A.cc(r.s, b), A.cc(r.s, b), A.cc(r.s, b)]).toEqual([1, 0.5, 0.25, AUG.cc.bossFloor]);
    expect(A.cc(r.s, b)).toBe(0);
  });
});

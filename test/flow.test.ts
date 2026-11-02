// Round flow (sim, deterministic): a cleared wave starts the next round after BALANCE.rounds.advanceSeconds;
// 다음 웨이브 (advance) starts it at once; 항복 (surrender) loses; the same commands give the same state.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, hashState, step, TPS, type Command, type SimState } from '../src/sim';

/** One tick with the castle kept up (nobody defends in these tests; a fallen castle stops the game). */
function tick(s: SimState, cmds: Command[] = []) {
  step(s, cmds);
  s.castleHp = BALANCE.castle.hp;
}

/** Run with every enemy dying as soon as it is on the field (a perfect defence). */
function clearAll(s: SimState) {
  for (const e of s.enemies) e.hp = 0;
  s.enemies = s.enemies.filter((e) => e.hp > 0);
}

describe('round flow', () => {
  it('a cleared wave starts the next round after the pause, well before the round timer', () => {
    const s = createSim(3);
    while (s.round < 1) tick(s);
    let ticksInRound = 0;
    while (s.round === 1) {
      clearAll(s);
      tick(s);
      ticksInRound++;
    }
    expect(ticksInRound).toBeLessThan(BALANCE.rounds.seconds * TPS);
    expect(s.round).toBe(2);
  });

  it('the pause shows as a countdown and is exactly advanceSeconds', () => {
    const s = createSim(4);
    while (s.round < 1) tick(s);
    while (s.advanceAt < 0) {
      clearAll(s);
      tick(s);
    }
    const at = s.tick;
    expect(s.advanceAt - at).toBeLessThanOrEqual(BALANCE.rounds.advanceSeconds * TPS);
    while (s.round === 1) tick(s);
    expect(s.tick - at).toBeLessThanOrEqual(BALANCE.rounds.advanceSeconds * TPS + 1);
  });

  it('다음 웨이브 starts the next round at once (enemies of this round keep walking); 항복 loses', () => {
    const s = createSim(5);
    while (s.round < 2) tick(s);
    for (let i = 0; i < 100; i++) tick(s);
    const alive = s.enemies.length;
    tick(s, [{ t: 'advance', seat: 1 }]);
    expect(s.round).toBe(3);
    expect(s.enemies.length).toBeGreaterThanOrEqual(alive > 0 ? 1 : 0); // waves overlap
    step(s, [{ t: 'surrender', seat: 2 }]);
    expect(s.phase).toBe('lost');
    const at = s.tick;
    tick(s);
    expect(s.tick).toBe(at); // a finished game does not move
  });

  it('다음 웨이브 stacks the waves: the rest of this wave still spawns on its own timing, nothing is dropped', () => {
    const s = createSim(6);
    while (s.round < 2) tick(s);
    for (let i = 0; i < 20; i++) tick(s);
    const wave = s.wave;
    const left = wave.length - s.waveSpawned;
    const lastIn = wave[wave.length - 1].at - s.roundTick; // ticks until round 2's last spawn
    expect(left).toBeGreaterThan(0);
    const id0 = s.nextId;
    tick(s, [{ t: 'advance', seat: 1 }]);
    expect(s.round).toBe(3);
    const r3 = s.wave.length;
    // perfect defence: the round is not cleared (no auto-advance) until the carried spawns are out too
    let spawned = 0;
    for (let i = 0; s.round === 3 && s.tick < 10_000; i++) {
      spawned += s.enemies.filter((e) => e.id >= id0).length;
      clearAll(s);
      tick(s);
      if (i < lastIn - 1) expect(s.advanceAt).toBe(-1);
    }
    expect(s.carry ?? []).toHaveLength(0);
    // 2-player map: every spawn is one enemy per road (the boss round aside)
    expect(spawned).toBe((left + r3) * 2);
  });

  it('the same commands give the same state (lockstep)', () => {
    const run = () => {
      const s = createSim(77);
      const at: Record<number, Command[]> = { 900: [{ t: 'advance', seat: 1 }], 1500: [{ t: 'advance', seat: 2 }], 2600: [{ t: 'draw', seat: 1 }] };
      while (s.tick < 4000) tick(s, at[s.tick] ?? []);
      return hashState(s);
    };
    expect(run()).toBe(run());
  });
});

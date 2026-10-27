// Late join from a snapshot (src/net/snapshot.ts): the joiner's state, after the commands that follow the snapshot,
// hashes the same as the players' state.
import { describe, expect, it } from 'vitest';
import { NET } from '../src/net/protocol';
import { packState, unpackState } from '../src/net/snapshot';
import { createSim, hashState, smartBotCommand, step, type Command, type SimState } from '../src/sim';

function play(s: SimState, log: Map<number, Command[]>, toRound: number, record: boolean) {
  while (s.round < toRound && s.phase !== 'lost' && s.phase !== 'won') {
    if (record && s.tick % 5 === 0) {
      for (const t of [0, 1] as const) {
        const c = smartBotCommand(s, t, t === 0 ? 1 : 2);
        if (c) log.set(s.tick, [...(log.get(s.tick) ?? []), c]);
      }
    }
    step(s, log.get(s.tick) ?? []);
  }
}

describe('late join from a snapshot', () => {
  it('a joiner from the snapshot reaches the same hash as the players', async () => {
    const log = new Map<number, Command[]>();
    const player = createSim(46);
    play(player, log, 12, true);
    // the host's snapshot at the next hash tick (what the client sends with its hash)
    while (player.tick % NET.hashEvery !== 0) step(player, log.get(player.tick) ?? []);
    const at = player.tick;
    const h = hashState(player);
    const data = await packState(JSON.stringify(player));
    expect(data.length).toBeLessThan(60_000); // a few KB, far under the room's message limit
    const joiner = JSON.parse(await unpackState(data)) as SimState;
    expect(joiner.tick).toBe(at);
    expect(hashState(joiner)).toBe(h);
    // both go on with the same (sealed) commands
    play(player, log, 22, true);
    while (joiner.tick < player.tick) step(joiner, log.get(joiner.tick) ?? []);
    expect(hashState(joiner)).toBe(hashState(player));
    // and a joiner replaying everything from the seed agrees too
    const full = createSim(46);
    while (full.tick < player.tick) step(full, log.get(full.tick) ?? []);
    expect(hashState(full)).toBe(hashState(player));
  });
});

// Single-room rules (pure seat logic) and spectator late join (seed + command log -> same hash).
import { describe, expect, it } from 'vitest';
import { Client } from '../src/game/client';
import { NET, type TurnCmd } from '../src/net/protocol';
import { answerOffer, freeSeats, hostOf, queueOf, refreshOffers, takeSeat, type Member } from '../src/net/seats';
import { botCommand, createSim, hashState, step, type Command } from '../src/sim';
import type { RoomLink } from '../src/net/link';

const m = (pid: string, o: Partial<Member> = {}): Member => ({ pid, nick: pid, seat: 0, joined: 0, queuedAt: 0, offerUntil: 0, ...o });

describe('single room: seats, queue, offers', () => {
  it('4 seats; a fifth person cannot sit; host = first seated by join time', () => {
    const ms = [m('a', { joined: 3 }), m('b', { joined: 1 }), m('c', { joined: 2 }), m('d', { joined: 4 }), m('e', { joined: 5 })];
    ms.forEach((x, i) => i < 4 && expect(takeSeat(ms, x, i + 1, 0)).toBe(true));
    expect(freeSeats(ms, 0)).toBe(0);
    expect(takeSeat(ms, ms[4], 2, 0)).toBe(false);
    expect(hostOf(ms)).toBe('b');
  });

  it('queue is first come, first served; offers go to the first in line, expire to the next', () => {
    const ms = [m('p1', { seat: 1 }), m('p2', { seat: 2 }), m('p3', { seat: 3 }), m('s1', { queuedAt: 30 }), m('s2', { queuedAt: 10 }), m('s3', { queuedAt: 20 })];
    expect(queueOf(ms).map((x) => x.pid)).toEqual(['s2', 's3', 's1']);
    refreshOffers(ms, 1000); // one free seat
    expect(ms.filter((x) => x.offerUntil).map((x) => x.pid)).toEqual(['s2']);
    // a non-queued person cannot take the promised seat
    const walkIn = m('w');
    ms.push(walkIn);
    expect(takeSeat(ms, walkIn, 4, 1000)).toBe(false);
    // s2 does not answer: after offerMs the offer passes to s3
    refreshOffers(ms, 1000 + NET.offerMs + 1);
    expect(ms.find((x) => x.pid === 's2')!.queuedAt).toBe(0);
    expect(ms.filter((x) => x.offerUntil).map((x) => x.pid)).toEqual(['s3']);
    expect(answerOffer(ms, ms.find((x) => x.pid === 's3')!, true, 1000 + NET.offerMs + 2)).toBe(true);
    expect(ms.find((x) => x.pid === 's3')!.seat).toBe(4);
  });

  it('after a game all 4 seats go to the first 4 in the queue', () => {
    const ms = ['a', 'b', 'c', 'd', 'e', 'f'].map((p, i) => m(p, { queuedAt: 100 - i }));
    refreshOffers(ms, 0);
    expect(ms.filter((x) => x.offerUntil).map((x) => x.pid).sort()).toEqual(['c', 'd', 'e', 'f']);
  });
});

describe('spectator late join', () => {
  it('seed + full command log replayed locally gives the players\' state hash', () => {
    // the "players": a live game driven by the bots; every command is logged by sealed tick
    const seed = 4242;
    const players = createSim(seed);
    const log: TurnCmd[] = [];
    const sealedTo = 20 * 60 * 3; // 3 minutes of game
    while (players.tick <= sealedTo) {
      const cmds: Command[] = [];
      if (players.tick % 5 === 0) for (const team of [0, 1] as const) {
        const c = botCommand(players, team);
        if (c) cmds.push(c);
      }
      for (const c of cmds) log.push([players.tick, c]);
      step(players, cmds);
    }
    const fakeLink = { paused: false, speed: 1, seated: false, isHost: false, send: () => {} } as unknown as RoomLink;

    // the spectator joins: seed + the log, no snapshot
    const spec = new Client(1);
    spec.attach(fakeLink);
    spec.netLoad(null, seed, log, sealedTo);
    for (let i = 0; i < 10_000 && spec.sim.tick <= sealedTo; i++) spec.update(50);
    expect(spec.sim.tick).toBe(players.tick);
    expect(hashState(spec.sim)).toBe(hashState(players));
    // and it never sends anything (no commands, no hashes)
    expect(spec.spectating).toBe(true);
  });
});

describe('single room: start, AFK, surrender, watchdog', () => {
  it('start: ready vote needs 2+ seated players, all ready', async () => {
    const { readyVotePasses } = await import('../src/net/seats');
    expect(readyVotePasses([{ ready: true }])).toBe(false);
    expect(readyVotePasses([{ ready: true }, { ready: false }])).toBe(false);
    expect(readyVotePasses([{ ready: true }, { ready: true }])).toBe(true);
    expect(readyVotePasses([{ ready: true }, { ready: true }, { ready: true }])).toBe(true);
  });

  it('AFK: warning after 3 full rounds without a command; rounds counted from the sealed tick', async () => {
    const { isAfk, roundAtTick, RULES } = await import('../src/net/seats');
    expect(roundAtTick(0)).toBe(0);
    expect(roundAtTick(RULES.prepTicks)).toBe(1);
    expect(roundAtTick(RULES.prepTicks + RULES.roundTicks)).toBe(2);
    const last = RULES.prepTicks + 37;
    expect(isAfk(last, last + 3 * RULES.roundTicks - 1)).toBe(false);
    expect(isAfk(last, last + 3 * RULES.roundTicks)).toBe(true);
  });

  it('a seat freed mid-game is offered at a round start, never a seat held by a dropped player', () => {
    // seats: 1 online, 2 held (dropped, reconnect window), 3 and 4 free after AFK -> 2 offers
    const ms = [m('p1', { seat: 1 }), m('s1', { queuedAt: 1 }), m('s2', { queuedAt: 2 }), m('s3', { queuedAt: 3 })];
    refreshOffers(ms, 0, [2]);
    expect(ms.filter((x) => x.offerUntil).map((x) => x.pid)).toEqual(['s1', 's2']);
    answerOffer(ms, ms[1], true, 1, [2]);
    expect(ms[1].seat).toBe(3); // seat 2 stays with the dropped player
  });

  it('surrender: strict majority of the connected players', async () => {
    const { surrenderPasses } = await import('../src/net/seats');
    expect(surrenderPasses(1, 2)).toBe(false);
    expect(surrenderPasses(2, 2)).toBe(true);
    expect(surrenderPasses(2, 3)).toBe(true);
    expect(surrenderPasses(2, 4)).toBe(false);
    expect(surrenderPasses(3, 4)).toBe(true);
    expect(surrenderPasses(0, 0)).toBe(false);
  });

  it('watchdog: over 70 minutes, or no tick progress for 2 minutes while not paused', async () => {
    const { watchdogReason, RULES } = await import('../src/net/seats');
    const t0 = 1_000_000;
    expect(watchdogReason(t0 + 60_000, t0, t0 + 50_000, false)).toBe('');
    expect(watchdogReason(t0 + RULES.maxGameMs + 1, t0, t0 + RULES.maxGameMs, false)).toBe('timeout');
    expect(watchdogReason(t0 + RULES.stuckMs + 1, t0, t0, false)).toBe('stuck');
    expect(watchdogReason(t0 + RULES.stuckMs + 1, t0, t0, true)).toBe(''); // paused is not stuck
  });
});

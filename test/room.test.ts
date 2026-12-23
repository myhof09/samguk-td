// Single-room rules (pure seat logic) and spectator late join (seed + command log -> same hash).
import { describe, expect, it } from 'vitest';
import { Client } from '../src/game/client';
import type { TurnCmd } from '../src/net/protocol';
import { back, canStart, drop, endGame, expired, holdOf, hostOf, newBook, setMode, nextDeadline, readyBy, RULES, seatOf, setReady, sit, stand, startGame } from '../src/net/seats';
import { botCommand, createSim, hashState, step, type Command } from '../src/sim';
import type { RoomLink } from '../src/net/link';

describe('single room: seats', () => {
  it('first click wins; a seated player cannot take a taken seat; 2 seats only (홍군, 청군)', () => {
    const b = newBook();
    expect(sit(b, 'a', 'A', 1, 0)).toBe('');
    expect(sit(b, 'b', 'B', 1, 1)).not.toBe(''); // second click on the same seat loses
    expect(sit(b, 'b', 'B', 2, 1)).toBe('');
    expect(sit(b, 'c', 'C', 3, 1)).not.toBe('');
    expect(b.seats.map((s) => s.pid)).toEqual(['a', 'b']);
  });

  it('host = first to sit; when the host leaves the other seated player takes over', () => {
    const b = newBook();
    sit(b, 'b', 'B', 2, 10);
    sit(b, 'a', 'A', 1, 20);
    expect(hostOf(b)).toBe('b');
    stand(b, 'b');
    expect(hostOf(b)).toBe('a');
    sit(b, 'c', 'C', 2, 30);
    drop(b, 'a', 40); // a dropped host does not hold the crown (the start button must be reachable)
    expect(hostOf(b)).toBe('c');
    back(b, 'a');
    expect(hostOf(b)).toBe('a');
  });

  it('the non-host who does not press 출진 준비 within 10 s goes back to spectating; the host never needs to', () => {
    const b = newBook();
    sit(b, 'h', 'H', 1, 0);
    sit(b, 'x', 'X', 2, 1000);
    expect(readyBy(b, seatOf(b, 'h')!)).toBe(0);
    expect(readyBy(b, seatOf(b, 'x')!)).toBe(1000 + RULES.readyMs);
    expect(nextDeadline(b, 5000)).toBe(1000 + RULES.readyMs);
    expect(expired(b, 1000 + RULES.readyMs - 1)).toEqual([]);
    expect(expired(b, 1000 + RULES.readyMs)).toEqual([{ pid: 'x', why: 'ready' }]);
  });

  it('the host starts when the other player is ready; 1 player can start alone', () => {
    const b = newBook();
    sit(b, 'h', 'H', 1, 0);
    expect(canStart(b, 'h')).toBe(true);
    sit(b, 'x', 'X', 2, 1);
    expect(canStart(b, 'h')).toBe(false);
    expect(canStart(b, 'x')).toBe(false); // not the host
    setReady(b, 'x', true);
    expect(canStart(b, 'h')).toBe(true);
    drop(b, 'x', 5); // a dropped player blocks the start until the hold ends
    expect(canStart(b, 'h')).toBe(false);
  });

  it('mid-game: anyone may sit on the empty seat; no ready needed; no seat moves', () => {
    const b = newBook();
    sit(b, 'h', 'H', 1, 0);
    startGame(b);
    expect(sit(b, 's', 'S', 2, 100)).toBe('');
    expect(seatOf(b, 's')!.inGame).toBe(true);
    expect(readyBy(b, seatOf(b, 's')!)).toBe(0);
    expect(expired(b, 100 + RULES.readyMs * 5)).toEqual([]);
    stand(b, 'h');
    expect(sit(b, 's', 'S', 1, 200)).not.toBe(''); // a seated player does not switch sides
  });

  it('a dropped connection keeps the seat 30 s (nobody else can take it); back in time keeps it', () => {
    const b = newBook();
    sit(b, 'h', 'H', 1, 0);
    sit(b, 'p', 'P', 2, 0);
    startGame(b);
    drop(b, 'p', 1000);
    expect(sit(b, 'q', 'Q', 2, 2000)).not.toBe('');
    expect(expired(b, 1000 + RULES.holdMs - 1)).toEqual([]);
    expect(back(b, 'p')!.seat).toBe(2);
    drop(b, 'p', 5000);
    expect(expired(b, 5000 + RULES.holdMs)).toEqual([{ pid: 'p', why: 'gone' }]);
    stand(b, 'p');
    expect(sit(b, 'q', 'Q', 2, 5000 + RULES.holdMs)).toBe('');
  });

  it('after a game its players get 5 s priority, then every seat is open', () => {
    const b = newBook();
    sit(b, 'p1', 'P1', 1, 0);
    sit(b, 'p2', 'P2', 2, 0);
    startGame(b);
    endGame(b, 10_000);
    expect(b.seats).toEqual([]);
    expect(sit(b, 'spec', 'S', 2, 10_001)).not.toBe('');
    expect(sit(b, 'p2', 'P2', 2, 10_002)).toBe('');
    expect(sit(b, 'spec', 'S', 1, 10_000 + RULES.priorityMs)).toBe('');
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
  it('AFK: warning after 3 full rounds without a command; rounds counted from the sealed tick', async () => {
    const { isAfk, roundAtTick, RULES } = await import('../src/net/seats');
    expect(roundAtTick(0)).toBe(0);
    expect(roundAtTick(RULES.prepTicks)).toBe(1);
    expect(roundAtTick(RULES.prepTicks + RULES.roundTicks)).toBe(2);
    const last = RULES.prepTicks + 37;
    expect(isAfk(last, last + 3 * RULES.roundTicks - 1)).toBe(false);
    expect(isAfk(last, last + 3 * RULES.roundTicks)).toBe(true);
    // 1인 modes (개인 / 축성 / 증강 개인): no AFK kick (nobody else waits for the seat)
    const { afkApplies } = await import('../src/net/seats');
    expect(afkApplies('aug')).toBe(false);
    expect(afkApplies('solo')).toBe(false);
    expect(afkApplies('hex')).toBe(false);
    expect(afkApplies(2)).toBe(true);
    expect(afkApplies(4)).toBe(true);
    expect(afkApplies('vs')).toBe(true);
  });

  it('surrender: every connected player voted', async () => {
    const { surrenderPasses } = await import('../src/net/seats');
    expect(surrenderPasses(1, 2)).toBe(false);
    expect(surrenderPasses(2, 2)).toBe(true);
    expect(surrenderPasses(1, 1)).toBe(true);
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

it('a running 1인 game holds a dropped player (background / screen off is not a leave); 2인 keeps the short hold', () => {
  const b = newBook();
  setMode(b, 'solo');
  sit(b, 'p', 'P', 1, 0, 0);
  startGame(b);
  drop(b, 'p', 1000);
  expect(holdOf(b)).toBe(RULES.soloHoldMs);
  expect(expired(b, 61_000)).toEqual([]); // 60 s away: still held
  expect(expired(b, 1000 + RULES.soloHoldMs).map((x) => x.why)).toEqual(['gone']);
  const c = newBook();
  setMode(c, 2);
  startGame(c);
  expect(holdOf(c)).toBe(RULES.holdMs);
});

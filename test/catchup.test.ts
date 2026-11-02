// A late joiner (spectator) catching up through the real Session / Client code, the room's messages fed in by hand:
// joining a running game (whole log or snapshot), joining as the game ends (the end message comes during the
// replay: the replay finishes first, then the result), a missed turn (the log is asked for again), a replay stuck
// on an ended game the room still runs (resync), 2-player and 4-player.
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '../src/game/client';
import { NET, type ServerMsg, type TurnCmd } from '../src/net/protocol';
import { Session } from '../src/net/session';
import { packState } from '../src/net/snapshot';
import { createSim, hashState, smartBotCommand, step, type Command, type SimState } from '../src/sim';

/** A live game: smart bots on every seat until `toRound` (`stopAt`: from that round on nobody acts, the castle falls). */
function live(seed: number, mode: 2 | 4, toRound: number, stopAt = 99) {
  const s = createSim(seed, mode);
  const log: TurnCmd[] = [];
  const at = new Map<number, Command[]>();
  const run = (until: (x: SimState) => boolean) => {
    while (!until(s) && s.phase !== 'lost' && s.phase !== 'won') {
      if (s.tick % 5 === 0 && s.round < stopAt)
        for (let t = 0; t < s.teams.length; t++) {
          const c = smartBotCommand(s, t, (t + 1) as 1 | 2);
          if (c) {
            const cmd = { ...c, seat: t + 1 } as Command;
            log.push([s.tick, cmd]);
            at.set(s.tick, [...(at.get(s.tick) ?? []), cmd]);
          }
        }
      step(s, at.get(s.tick) ?? []);
    }
  };
  run((x) => x.round >= toRound);
  return { s, log, at, run };
}

const sessions: Session[] = [];
afterEach(() => {
  for (const x of sessions.splice(0)) x.leave();
});

/** A spectator: the real Session (its socket never connects; messages go in by hand) and Client. */
function joiner(mode: 2 | 4) {
  const c = new Client(0);
  c.mode = mode;
  const ended: { won: boolean; round: number; tick: number; phase: string }[] = [];
  const s = new Session(c, { server: 'ws://127.0.0.1:9', nick: '관전', pid: `spec-${Math.random()}` }, { onEnded: (won, round) => ended.push({ won, round, tick: c.sim.tick, phase: c.sim.phase }) });
  sessions.push(s);
  const sent: string[] = [];
  Object.defineProperty(s.link, 'open', { get: () => true });
  s.link.send = ((m: { t: string }) => void sent.push(m.t)) as never;
  const on = (m: ServerMsg) => (s as unknown as { onMessage: (m: ServerMsg) => void }).onMessage(m);
  const beat = () => (s as unknown as { heartbeat: () => void }).heartbeat();
  /** Run the client like its timer would: 16 ms frames (catch-up gets ~8 ms of sim work each). */
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) {
      c.update(16);
      beat();
    }
  };
  return { c, s, on, frames, ended, sent };
}

describe('late join catch-up', () => {
  for (const mode of [2, 4] as const) {
    it(`${mode}P: joins a running game (round ~14) from the whole log and from a snapshot; live turns during the replay; same hash`, async () => {
      const g = live(31 + mode, mode, 14);
      // the host's latest confirmed snapshot (a hash tick a few rounds back)
      const snapSim = live(31 + mode, mode, 9);
      snapSim.run((x) => x.tick % NET.hashEvery === 0);
      const snap = { tick: snapSim.s.tick, data: await packState(JSON.stringify(snapSim.s)) };
      for (const withSnap of [false, true]) {
        const j = joiner(mode);
        let upTo = g.s.tick - 1;
        j.on({ t: 'resume', seed: 31 + mode, upTo, cmds: withSnap ? g.log.filter(([t]) => t >= snap.tick) : g.log, ...(withSnap ? { snap } : {}), ...(mode === 4 ? { mode: 4 as const } : {}) });
        if (withSnap) await new Promise((r) => setTimeout(r, 50)); // unpacking (async): turns meanwhile are held
        expect(j.c.catchingUp || withSnap).toBe(true);
        expect(j.c.catchUpShown || withSnap).toBe(true); // (a real late join: the banner shows)
        // the game goes on while the joiner replays: a turn every 3 ticks
        // (a spectator stays a small buffer behind the sealed edge on purpose: live = not catching up)
        for (let k = 0; k < 400 && (j.c.catchingUp || !j.c.netStarted || k < 20); k++) {
          const from = upTo;
          const before = g.log.length;
          g.run((x) => x.tick > from + 3);
          upTo = g.s.tick - 1;
          j.on({ t: 'turn', from, upTo, cmds: g.log.slice(before) });
          j.frames(5);
        }
        expect(j.c.catchingUp).toBe(false);
        expect(j.sent).not.toContain('resume_full');
        expect(j.sent).not.toContain('resync');
        // the same state at the same tick
        while (j.c.sim.tick < g.s.tick && j.c.sim.tick <= upTo) j.frames(1);
        expect(j.c.sim.tick).toBe(g.s.tick);
        expect(hashState(j.c.sim)).toBe(hashState(g.s));
      }
    }, 60_000);

    it(`${mode}P: joins as the game is lost (the room seals ~4 s past the loss, then 'ended' during the replay): the replay reaches the loss, then the result`, () => {
      const g = live(7 + mode, mode, 99, 8); // nobody acts from round 8: the castle falls
      expect(g.s.phase).toBe('lost');
      const lostAt = g.s.tick;
      const j = joiner(mode);
      j.on({ t: 'resume', seed: 7 + mode, upTo: lostAt + 80, cmds: g.log, ...(mode === 4 ? { mode: 4 as const } : {}) });
      j.frames(2);
      expect(j.c.catchingUp).toBe(true);
      j.on({ t: 'ended', won: false, round: g.s.round });
      j.on({ t: 'lobby', code: 'MAIN', host: '', started: false, players: [], spectators: 1, priorityUntil: 0, priority: [], surrender: [] });
      expect(j.ended).toEqual([]); // not before the replay got there
      expect(j.c.netStarted).toBe(true);
      for (let k = 0; k < 5000 && !j.ended.length; k++) j.frames(1);
      expect(j.ended.length).toBe(1);
      expect(j.ended[0]).toMatchObject({ won: false, round: g.s.round, tick: lostAt, phase: 'lost' });
      expect(hashState(j.c.sim)).toBe(hashState(g.s));
      // ended in my sim, the room's extra ticks pending: not shown as catching up (no 따라잡는 중 over 패배)
      expect(j.c.behind).toBe(0);
    }, 60_000);
  }

  it("a spectator inside its playback buffer is live: no 따라잡는 중 (the old 'behind > 40' showed ~97% for good)", () => {
    // a 1인 room's spectator: the turns come every NET.leadProgSpecMs (2 s = 40 ticks), the buffer 1.6 of that (64 ticks)
    const g = live(77, 2, 6);
    const j = joiner(2);
    let upTo = g.s.tick - 1;
    j.on({ t: 'resume', seed: 77, upTo, cmds: g.log });
    const gap = (j.c as unknown as { specGapMs: number });
    let maxBehind = 0;
    let shown = 0;
    for (let k = 0; k < 30; k++) {
      const from = upTo;
      const before = g.log.length;
      g.run((x) => x.tick > from + 40);
      upTo = g.s.tick - 1;
      j.on({ t: 'turn', from, upTo, cmds: g.log.slice(before) });
      gap.specGapMs = NET.leadProgSpecMs; // (the test feeds turns faster than real time: the gap a real 1인 room has)
      for (let f = 0; f < 125; f++) {
        j.frames(1);
        if (k < 3) continue; // (the join's own replay)
        maxBehind = Math.max(maxBehind, j.c.behind);
        if (j.c.catchUpShown) shown++;
      }
    }
    expect(maxBehind).toBeGreaterThan(40); // the old condition would have shown the banner
    expect(shown).toBe(0);
    expect(j.c.catchUpProgress).toBe(1);
  });

  it('the replay ends a game the room still runs: no 따라잡는 중 over it; resync if the room plays on', () => {
    const g = live(9, 2, 99, 6);
    const lostAt = g.s.tick;
    const j = joiner(2);
    j.on({ t: 'resume', seed: 9, upTo: lostAt + 1000, cmds: g.log });
    for (let k = 0; k < 5000 && j.c.sim.phase !== 'lost'; k++) j.frames(1);
    expect(j.c.sim.phase).toBe('lost');
    expect(j.c.behind).toBe(0);
    expect(j.c.catchingUp).toBe(false);
    // 1000 sealed ticks past my end and no 'ended': after 5 s without progress the log is asked for again
    (j.c as unknown as { progressAt: number }).progressAt -= 6000;
    j.frames(1);
    expect(j.sent).toContain('resync');
  }, 60_000);

  it('a missed turn (a gap in the sealed ticks) asks for the log again instead of waiting', () => {
    const g = live(5, 2, 3);
    const j = joiner(2);
    const upTo = g.s.tick - 1;
    j.on({ t: 'resume', seed: 5, upTo, cmds: g.log });
    j.on({ t: 'turn', from: upTo, upTo: upTo + 3, cmds: [] });
    expect(j.sent).not.toContain('resync');
    j.on({ t: 'turn', from: upTo + 10, upTo: upTo + 13, cmds: [] }); // ticks upTo+4..+10 never came
    expect(j.sent).toContain('resync');
  });

  it('catch-up without progress for 5 s asks for the log again', () => {
    const j = joiner(2);
    j.on({ t: 'resume', seed: 3, upTo: 5000, cmds: [] });
    expect(j.c.catchingUp).toBe(true);
    // the tick did not move for 6 s (a stuck replay)
    const c = j.c as unknown as { progressTick: number; progressAt: number; watchdog: (speed: number) => void };
    c.progressTick = j.c.sim.tick;
    c.progressAt = performance.now() - 6000;
    c.watchdog(1);
    expect(j.sent).toContain('resync');
  });
});

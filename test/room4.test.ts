// 4인용 rooms: the host's 2인용 / 4인용 choice (4 seats; 4 -> 2 sends seats 3-4 to spectating), a late joiner of a
// 4-player game replays to the same hash, and 4-player games are recorded apart (profile.four, the hof4 rankings).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gameRecords, hof4Key, hofKey, profileKey, RECORDS, recordGames, validSummary, type EndPlayer, type GameSummary, type KV, type Profile } from '../src/net/records';
import { canStart, newBook, seatCount, setMode, setReady, sit, startGame } from '../src/net/seats';
import { createSim, hashState, smartBotCommand, step, type Command } from '../src/sim';

describe('4인용 room: seats', () => {
  it('2인용 has seats 1-2; 4인용 1-4; back to 2인용 frees seats 3-4 (those players spectate)', () => {
    const b = newBook();
    expect(seatCount(b)).toBe(2);
    expect(sit(b, 'a', 'A', 3, 0)).not.toBe('');
    expect(setMode(b, 4)).toEqual([]);
    expect(seatCount(b)).toBe(4);
    for (const [pid, seat] of [['a', 1], ['b', 2], ['c', 3], ['d', 4]] as const) expect(sit(b, pid, pid.toUpperCase(), seat, seat)).toBe('');
    expect(sit(b, 'e', 'E', 5, 5)).not.toBe('');
    for (const pid of ['b', 'c', 'd']) setReady(b, pid, true);
    expect(canStart(b, 'a')).toBe(true);
    const moved = setMode(b, 2)!;
    expect(moved.map((s) => s.pid)).toEqual(['c', 'd']);
    expect(b.seats.map((s) => s.pid)).toEqual(['a', 'b']);
    expect(b.mode).toBeUndefined();
    setMode(b, 4);
    startGame(b);
    expect(setMode(b, 2)).toBeNull(); // not during a game
  });

  it('a late joiner of a 4-player game (seed + the command log) gets the same state', () => {
    const live = createSim(4321, 4);
    const log: [number, Command][] = [];
    for (let t = 0; t < 20 * 60; t++) {
      const cmds: Command[] = [];
      if (t % 5 === 0)
        for (let team = 0; team < 4; team++) {
          const c = smartBotCommand(live, team, team + 1);
          if (c) cmds.push(c);
        }
      if (t === 300) cmds.push({ t: 'deposit', seat: 2, amount: 3 });
      for (const c of cmds) log.push([live.tick, c]);
      step(live, cmds);
    }
    const late = createSim(4321, 4);
    while (late.tick < live.tick) step(late, log.filter(([t]) => t === late.tick).map(([, c]) => c));
    expect(hashState(late)).toBe(hashState(live));
  });
});

describe('4인용 records', () => {
  // (these tests are about the ranking logic: one game is enough to be ranked in them; the real minimum is tested in solo.test.ts)
  beforeEach(() => void (RECORDS.rankMinGames = 1));
  afterEach(() => void (RECORDS.rankMinGames = 10));
  it('a 4-player game goes into profile.four and the hof4 rankings; the 2-player record is untouched', async () => {
    const store = new Map<string, unknown>();
    const kv: KV = { get: async <T>(k: string) => store.get(k) as T | undefined, put: async (k, v) => void store.set(k, v) };
    const s = createSim(7, 4);
    s.round = 20;
    s.dmg.total = [100, 200, 300, 400];
    const sum: GameSummary = { round: 20, won: false, kills: s.kills, dmg: s.dmg, stats: s.stats };
    const P = (pub: string, seat: number): EndPlayer => ({ pub, nick: pub.toUpperCase(), seat, joinRound: 0, playMs: 60_000 });
    const games = gameRecords(sum, [P('a', 1), P('b', 2), P('c', 3), P('d', 4)], 1);
    expect(games.map((g) => g.row.team)).toEqual([0, 1, 2, 3]);
    await recordGames(kv, games, 1, 4);
    const pr = store.get(profileKey('c', 1)) as Profile;
    expect(pr.games).toBe(0); // no 2-player game
    expect(pr.four!.games).toBe(1);
    expect(pr.four!.side[2]).toBe(1);
    expect(pr.four!.dmgSum).toBe(300);
    expect(store.get(hofKey(1))).toBeUndefined();
    expect((store.get(hof4Key(1)) as { avg: { pub: string }[] }).avg.map((r) => r.pub)).toEqual(['d', 'c', 'b', 'a']);
  });
  it("the room accepts a 4-player game's summary (4 teams) and a 2-player one (2 teams), not one of the other size", () => {
    const s4 = createSim(7, 4);
    s4.round = 20;
    const sum4 = JSON.parse(JSON.stringify({ round: 20, won: false, kills: s4.kills, dmg: s4.dmg, stats: s4.stats }));
    expect(sum4.kills).toHaveLength(4);
    expect(validSummary(sum4, 20, 4)).not.toBeNull();
    expect(validSummary(sum4, -1, 4)).not.toBeNull();
    expect(validSummary(sum4, 20, 2)).toBeNull();
    const s2 = createSim(7);
    s2.round = 20;
    const sum2 = JSON.parse(JSON.stringify({ round: 20, won: false, kills: s2.kills, dmg: s2.dmg, stats: s2.stats }));
    expect(validSummary(sum2, 20, 2)).not.toBeNull();
    expect(validSummary(sum2, 20, 4)).toBeNull();
    expect(validSummary(sum4, 25, 4)).toBeNull(); // the round is off
  });
});

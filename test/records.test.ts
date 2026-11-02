// Team damage meter (sim) and personal records (10-round rule, one write per player, hall of fame).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RECORDS, addGame, agreedSummary, archiveSeason, nameKey, eligible, emptyHof, emptyProfile, updateHof, gameRecords, HOF_KEY, hofKey, isSeasonRecordKey, nemesisRound, profileKey, recordGames, bestMate, type EndPlayer, type GameSummary, type KV } from '../src/net/records';
import { botCommand, createSim, step, type Command, type SimState } from '../src/sim';
import { BALANCE } from '../config/balance';
import { back, drop, expired, newBook, RULES, sit, startGame } from '../src/net/seats';

/** A bot game to `toRound` (castle kept alive); returns the state and the summed `dealt` of every dmg event. */
function botGame(toRound: number): { s: SimState; dealt: number } {
  const s = createSim(321);
  let dealt = 0;
  while (s.round < toRound) {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) for (const t of [0, 1] as const) {
      const c = botCommand(s, t);
      if (c) cmds.push(c);
    }
    for (const e of step(s, cmds)) if (e.e === 'dmg') dealt += e.dealt;
    s.castleHp = BALANCE.castle.hp;
    if (s.phase === 'lost') s.phase = 'running';
  }
  return { s, dealt };
}

const summary = (s: SimState, won = false): GameSummary => ({ round: s.round, won, kills: s.kills, dmg: s.dmg, stats: s.stats });
const P = (pub: string, seat: number, joinRound = 0): EndPlayer => ({ pub, nick: pub.toUpperCase(), seat, joinRound, playMs: 60_000 });

describe('team damage meter', () => {
  it('team totals = sum of the HP removed in damage events; per-unit sums match; round meter resets', () => {
    const { s, dealt } = botGame(12);
    expect(s.dmg.total[0] + s.dmg.total[1]).toBe(dealt);
    for (const t of [0, 1] as const) expect(Object.values(s.dmg.byDef[t]).reduce((a, b) => a + b, 0)).toBe(s.dmg.total[t]);
    expect(s.dmg.round[0]).toBeLessThanOrEqual(s.dmg.total[0]);
    expect(s.stats.killsAt[0].length).toBe(s.round + 1);
  });
});

describe('records', () => {
  // (these tests are about the ranking logic: one game is enough to be ranked in them; the real minimum is tested in solo.test.ts)
  beforeEach(() => void (RECORDS.rankMinGames = 1));
  afterEach(() => void (RECORDS.rankMinGames = 10));
  const { s } = botGame(14);

  it('only players seated from the start (round 1) are recorded, every game from round 1 (a quit game too)', () => {
    expect(eligible(P('a', 1, 0), 10)).toBe(true);
    expect(eligible(P('a', 1, 0), 1)).toBe(true); // left in round 1: the round reached is recorded
    expect(eligible(P('a', 1, 0), 0)).toBe(false); // never got to round 1
    expect(eligible(P('a', 1, 1), 14)).toBe(true); // sat during round 1: from the start
    expect(eligible(P('b', 2, 2), 60)).toBe(false); // a mid-game joiner: never, however long they played
    expect(eligible(P('b', 2, 5), 14)).toBe(false);
    const rows = gameRecords(summary(s), [P('a', 1), P('b', 2, 5)], 1);
    expect(rows.map((r) => r.p.pub)).toEqual(['a']);
    expect(rows[0].mates.map((m) => m.pub)).toEqual(['b']); // 가장 많이 함께한 상대: the other side (even if not recorded)
    expect(rows[0].row.dmg).toBe(s.dmg.total[0]);
    expect(rows[0].bosses).toEqual([[10, true]]);
  });

  it('exactly one profile write per recorded player per game (+ the hall of fame, + a name index for new names)', async () => {
    const map = new Map<string, unknown>();
    let puts = 0;
    const kv: KV = {
      get: async <T,>(k: string) => map.get(k) as T | undefined,
      put: async <T,>(k: string, v: T) => {
        puts++;
        map.set(k, structuredClone(v));
      },
      // (Durable Object storage: the profile and its 게임 상세 in one call)
      putMany: async (e) => {
        puts++;
        for (const [k, v] of Object.entries(e)) map.set(k, structuredClone(v));
      },
    };
    const games = gameRecords(summary(s), [P('a', 1), P('c', 2), P('d', 3), P('e', 4, 8)], 1);
    expect(await recordGames(kv, games)).toBe(7);
    expect(puts).toBe(7); // a, c, d + their new names + hof (e played 6 rounds)
    expect(map.get(nameKey('A'))).toBe('a');
    puts = 0;
    expect(await recordGames(kv, gameRecords(summary(s), [P('a', 1), P('c', 2), P('d', 3)], 2))).toBe(4);
    expect(puts).toBe(4); // known names: profiles + hof only
    expect(map.has(profileKey('e'))).toBe(false);
    const hof = map.get(HOF_KEY) as { avg: unknown[]; round: unknown[]; clears: unknown[] };
    expect([hof.avg.length, hof.round.length, hof.clears.length]).toEqual([3, 3, 3]);
    expect(await recordGames(kv, [])).toBe(0);
  });

  it('profile: 마의 라운드, 최고의 짝꿍, boss clear rate', () => {
    const pr = emptyProfile('a', 'A');
    const g = gameRecords(summary(s), [P('a', 1), P('c', 2)], 1)[0];
    addGame(pr, g);
    addGame(pr, { ...g, row: { ...g.row, round: 23, won: false } });
    expect(pr.games).toBe(2);
    expect(nemesisRound(pr)).toBe(14);
    expect(bestMate(pr)).toEqual({ pub: 'c', nick: 'C', games: 2, clears: 0 });
    expect(pr.boss[10]).toEqual([2, 2]);
  });

  it('rankings: average damage with games, best round (ties: reached first), clears (ties: higher clear rate)', () => {
    const h = emptyHof();
    const pr = (pub: string, o: Partial<ReturnType<typeof emptyProfile>>) => Object.assign(emptyProfile(pub, pub), o);
    updateHof(h, pr('a', { games: 2, dmgSum: 200, bestRound: 30, bestRoundAt: 500, clears: 1 }));
    updateHof(h, pr('b', { games: 1, dmgSum: 150, bestRound: 30, bestRoundAt: 100, clears: 1 }));
    updateHof(h, pr('c', { games: 4, dmgSum: 120, bestRound: 12, bestRoundAt: 50, clears: 2 }));
    expect(h.avg.map((r) => [r.pub, r.v, r.n])).toEqual([['b', 150, 1], ['a', 100, 2], ['c', 30, 4]]);
    expect(h.round.map((r) => r.pub)).toEqual(['b', 'a', 'c']); // b reached round 30 first
    expect(h.clears.map((r) => r.pub)).toEqual(['c', 'b', 'a']); // b and a: 1 clear, b has the higher rate
    updateHof(h, pr('a', { games: 3, dmgSum: 600, bestRound: 31, bestRoundAt: 900, clears: 1 })); // one row per player
    expect(h.avg.filter((r) => r.pub === 'a').length).toBe(1);
    expect(h.round[0].pub).toBe('a');
  });

  it('anti-cheat: 2 seated clients must report the same summary; a lone seated client counts', () => {
    const a = summary(s);
    const forged = { ...a, dmg: { ...a.dmg, total: [a.dmg.total[0] * 10, a.dmg.total[1]] as [number, number] } };
    expect(agreedSummary([a], 1)).toBe(a);
    expect(agreedSummary([a], 2)).toBeNull(); // only one of two answered
    expect(agreedSummary([forged, a], 2)).toBeNull(); // they disagree
    expect(agreedSummary([forged, a, structuredClone(a)], 3)).toEqual(a);
    expect(agreedSummary([{ ...a, won: true }, a], 2)).not.toBeNull(); // won / round are the room's, not compared
  });
});

describe('seasons', () => {
  it('a season wipe takes only that season: its profiles and both rankings', () => {
    const keys = ['p1:ab12', 'p1:cd34', 'hof:1', 'hof4:1', 'p:ab12', 'hof', 'hof4', 'p2:ab12', 'hof:2', 'p10:ab12', 'hof:10', 'a:조자룡', 'n:조자룡', 'lc:uid', 'season', 'seasons'];
    expect(keys.filter((k) => isSeasonRecordKey(k, 1))).toEqual(['p1:ab12', 'p1:cd34', 'hof:1', 'hof4:1']);
    expect(keys.filter((k) => isSeasonRecordKey(k, 0))).toEqual([]);
  });

  it('keeps each season under its own keys; season 0 is the data from before seasons', () => {
    expect(profileKey('ab', 0)).toBe('p:ab');
    expect(profileKey('ab', 1)).toBe('p1:ab');
    expect(hofKey(0)).toBe('hof');
    expect(hofKey(3)).toBe('hof:3');
  });

  it('records a game into the current season only', async () => {
    const m = new Map<string, unknown>();
    const kv: KV = { get: async <T,>(k: string) => m.get(k) as T | undefined, put: async (k, v) => void m.set(k, v) };
    const { s } = botGame(12);
    await recordGames(kv, gameRecords(summary(s), [P('aa', 1), P('bb', 2)], 1000), 1);
    expect(m.has('p1:aa') && m.has('hof:1')).toBe(true);
    expect(m.has('p:aa') || m.has('hof')).toBe(false);
  });

  it('ends a season with its top 3 of each ranking (not season 0)', () => {
    const row = (i: number) => ({ pub: `p${i}`, nick: `n${i}`, v: 10 - i, n: 1 });
    const hof = { avg: [0, 1, 2, 3, 4].map(row), round: [0, 1].map(row), clears: [] };
    const past = archiveSeason({ no: 1, startedAt: 5 }, hof, 9)!;
    expect(past.no).toBe(1);
    expect(past.top.avg.length).toBe(3);
    expect(past.top.round.length).toBe(2);
    expect(past.endedAt).toBe(9);
    expect(archiveSeason({ no: 0, startedAt: 0 }, hof, 9)).toBeNull();
  });
});

describe('mid-game joiners and reconnects (records)', () => {
  it('a joiner who took an empty seat after round 1 gets no record; the player from the start does', async () => {
    const b = newBook();
    sit(b, 'host', '갑', 1, 0);
    startGame(b);
    expect(sit(b, 'late', '을', 2, 1000, 7)).toBe(''); // takes the empty seat in round 7
    const atEnd: EndPlayer[] = b.seats.map((x) => ({ pub: x.pid, nick: x.nick, seat: x.seat, joinRound: x.joinRound ?? 0, playMs: 1 }));
    const { s } = botGame(20);
    const rows = gameRecords(summary(s), atEnd, 1);
    expect(rows.map((r) => r.p.pub)).toEqual(['host']);
    // one write per recorded player (+ the rankings, + the name index for a new name)
    const m = new Map<string, unknown>();
    const kv: KV = { get: async <T,>(k: string) => m.get(k) as T | undefined, put: async (k, v) => void m.set(k, v) };
    expect(await recordGames(kv, rows, 1)).toBe(3);
    expect(m.has('p1:late')).toBe(false);
  });

  it('a player back within the 30 s hold keeps the seat from the start and is recorded', () => {
    const b = newBook();
    sit(b, 'a', '갑', 1, 0);
    sit(b, 'b', '을', 2, 0);
    startGame(b);
    drop(b, 'b', 5000); // connection lost in round 12
    expect(expired(b, 5000 + RULES.holdMs - 1)).toEqual([]);
    back(b, 'b'); // back within the hold
    expect(sit(b, 'b', '을', 2, 20000, 12)).toBe(''); // the client re-sends its seat: nothing changes
    const atEnd: EndPlayer[] = b.seats.map((x) => ({ pub: x.pid, nick: x.nick, seat: x.seat, joinRound: x.joinRound ?? 0, playMs: 1 }));
    expect(atEnd.find((p) => p.pub === 'b')!.joinRound).toBe(0);
    expect(eligible(atEnd.find((p) => p.pub === 'b')!, 30)).toBe(true);
  });
});

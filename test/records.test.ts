// Team damage meter (sim) and personal records (10-round rule, one write per player, hall of fame).
import { describe, expect, it } from 'vitest';
import { addGame, agreedSummary, nameKey, eligible, emptyHof, emptyProfile, updateHof, gameRecords, HOF_KEY, nemesisRound, profileKey, recordGames, bestMate, type EndPlayer, type GameSummary, type KV } from '../src/net/records';
import { botCommand, createSim, step, type Command, type SimState } from '../src/sim';
import { BALANCE } from '../config/balance';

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
  const { s } = botGame(14);

  it('only players seated for 10+ rounds are recorded', () => {
    expect(eligible(P('a', 1, 0), 10)).toBe(true);
    expect(eligible(P('a', 1, 0), 9)).toBe(false);
    expect(eligible(P('b', 3, 5), 14)).toBe(false); // joined at round 5: 9 rounds
    expect(eligible(P('b', 3, 4), 14)).toBe(true);
    const rows = gameRecords(summary(s), [P('a', 1), P('b', 3, 5), P('c', 2)], 1);
    expect(rows.map((r) => r.p.pub)).toEqual(['a', 'c']);
    expect(rows[0].mates.map((m) => m.pub)).toEqual(['c']); // b is on team B (and not recorded anyway)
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

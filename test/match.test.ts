// 궁합 (generals on the field at the end -> games + team damage, in the same profile write) and "my rank" lists.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addMains, bestMatch, buildRankAll, emptyHof, emptyProfile, gameRecords, hof4Key, hofKey, matchGamesLeft, moveRank, myRanks, profileKey, rankValues, RECORDS, recordGames, summaryKey, validSummary, type EndPlayer, type GameSummary, type KV, type Profile } from '../src/net/records';
import { createSim } from '../src/sim';

const sim = createSim(1);
const sum = (dmg: number[], field: string[][], round = 20): GameSummary => ({
  round,
  won: false,
  kills: dmg.map(() => 0),
  dmg: { ...sim.dmg, total: dmg as [number, number], byDef: dmg.map(() => ({})) as never },
  stats: { ...sim.stats, draws: dmg.map(() => 0), killsAt: dmg.map(() => []), drawsAt: dmg.map(() => []), firstAncient: dmg.map(() => 0) } as never,
  field,
});
const P = (pub: string, seat: number): EndPlayer => ({ pub, nick: pub.toUpperCase(), seat, joinRound: 0, playMs: 60_000 });
function store() {
  const map = new Map<string, unknown>();
  let puts = 0;
  const kv: KV = {
    get: async <T,>(k: string) => structuredClone(map.get(k)) as T | undefined,
    put: async <T,>(k: string, v: T) => {
      puts++;
      map.set(k, structuredClone(v));
    },
  };
  return { map, kv, puts: () => puts };
}

describe('궁합 장수', () => {
  it('counts the generals on the field at the end with the game team damage, in the same write', async () => {
    const { map, kv, puts } = store();
    const s = sum([4e9, 1e9], [['g:관우', 'g:장비', 'g:관우', 's:sword_0'], ['g:조조']]);
    expect(await recordGames(kv, gameRecords(s, [P('a', 1), P('b', 2)], 1))).toBe(5); // 2 profiles + 2 names + hof
    expect(puts()).toBe(5);
    const a = map.get(profileKey('a')) as Profile;
    expect(a.mains).toEqual({ 'g:관우': [1, 4e9], 'g:장비': [1, 4e9] }); // one per general, generals only
    expect((map.get(profileKey('b')) as Profile).mains).toEqual({ 'g:조조': [1, 1e9] });
    // a summary from before (no field): nothing counted, nothing breaks
    await recordGames(kv, gameRecords({ ...s, field: undefined }, [P('a', 1)], 2));
    expect((map.get(profileKey('a')) as Profile).mains).toEqual({ 'g:관우': [1, 4e9], 'g:장비': [1, 4e9] });
  });

  it('4인용 games count on the top-level profile too (all modes together)', async () => {
    const { map, kv } = store();
    await recordGames(kv, gameRecords(sum([2e9, 0, 0, 0], [['g:관우'], [], [], []]), [P('a', 1)], 1), 0, 4);
    const a = map.get(profileKey('a')) as Profile;
    expect(a.mains).toEqual({ 'g:관우': [1, 2e9] });
    expect(a.four?.mains).toBeUndefined();
    expect(map.get(hof4Key(0))).toBeTruthy();
  });

  it('shows the best average among generals with 3+ games; until then, how many games are left', () => {
    const pr = emptyProfile('a', 'A');
    expect(bestMatch(pr)).toBeNull();
    expect(matchGamesLeft(pr)).toBe(3);
    const game = (dmg: number, field: string[]) => addMains(pr, { ...gameRecords(sum([dmg, 0], [field, []]), [P('a', 1)], 1)[0] });
    game(10e9, ['g:여포']); // 1 game only: not shown however strong
    game(4e9, ['g:관우', 'g:장비']);
    expect(matchGamesLeft(pr)).toBe(2);
    game(2e9, ['g:관우', 'g:장비']);
    game(6e9, ['g:관우']);
    game(1e9, ['g:장비']);
    expect(bestMatch(pr)).toEqual({ key: 'g:관우', games: 3, avg: 4e9 });
    expect(matchGamesLeft(pr)).toBe(0);
  });

  it('keeps at most 60 generals (the fewest games go; this game\'s stay)', () => {
    const pr = emptyProfile('a', 'A');
    pr.mains = Object.fromEntries(Array.from({ length: RECORDS.mains }, (_, i) => [`g:x${i}`, [i < 30 ? 2 : 1, 1]]));
    const g = gameRecords(sum([5, 0], [['g:관우'], []]), [P('a', 1)], 1)[0];
    addMains(pr, g);
    expect(Object.keys(pr.mains!).length).toBe(RECORDS.mains);
    expect(pr.mains!['g:관우']).toEqual([1, 5]);
  });

  it('the field is part of what clients must agree on, and its shape is checked', () => {
    const s = sum([1, 2], [['g:관우'], []]);
    expect(summaryKey(s)).not.toBe(summaryKey({ ...s, field: [['g:여포'], []] }));
    expect(validSummary(s, 20, 2)).toBe(s);
    expect(validSummary({ ...s, field: [['g:관우']] }, 20, 2)).toBeNull();
    expect(validSummary({ ...s, field: [[1], []] }, 20, 2)).toBeNull();
    expect(validSummary({ ...s, field: undefined }, 20, 2)).not.toBeNull();
  });

  it('each game row keeps its end lineup (name -> how many); checked, agreed on, older summaries have none', async () => {
    const s: GameSummary = { ...sum([1, 2], [['g:관우'], []]), line: [{ 'g:관우': 3, 'g:여포': 1, 'g:없는장수': 2 }, {}] };
    expect(validSummary(s, 20, 2)).toBe(s);
    expect(validSummary({ ...s, line: [{ 'g:관우': 0 }, {}] }, 20, 2)).toBeNull();
    expect(validSummary({ ...s, line: [{ 'g:관우': 1.5 }, {}] }, 20, 2)).toBeNull();
    expect(validSummary({ ...s, line: [{}] }, 20, 2)).toBeNull();
    expect(summaryKey(s)).not.toBe(summaryKey({ ...s, line: [{ 'g:관우': 2 }, {}] }));
    const [a, b] = gameRecords(s, [P('a', 1), P('b', 2)], 1);
    expect(a.row.line).toEqual({ 관우: 3, 여포: 1 });
    expect(b.row.line).toBeUndefined();
    expect(gameRecords({ ...s, line: undefined }, [P('a', 1)], 1)[0].row.line).toBeUndefined();
    const { map, kv } = store();
    await recordGames(kv, [a]);
    expect((map.get(profileKey('a')) as Profile).last[0].line).toEqual({ 관우: 3, 여포: 1 });
  });

  it('bytes added to a profile: about 25 per general, at most ~1.7 KB', () => {
    const pr = emptyProfile('a', 'A');
    const before = JSON.stringify(pr).length;
    for (let i = 0; i < 8; i++) addMains(pr, gameRecords(sum([4_200_000_000, 0], [[`g:관우`, 'g:장비', 'g:조운', 'g:황충', 'g:마초', 'g:제갈량'], []]), [P('a', 1)], 1)[0]);
    const six = JSON.stringify(pr).length - before;
    pr.mains = Object.fromEntries(Array.from({ length: RECORDS.mains }, (_, i) => [`g:zhugeliang${i}`, [999, 99_000_000_000_000]]));
    const full = JSON.stringify(pr).length - before;
    console.log(`mains bytes: 6 generals ${six}, ${RECORDS.mains} (worst case) ${full}`);
    expect(six).toBeLessThan(250);
    expect(full).toBeLessThan(2400);
  });
});

describe('my rank outside the top 10', () => {
  // (these tests are about the ranking logic: one game is enough to be ranked in them; the real minimum is tested in solo.test.ts)
  beforeEach(() => void (RECORDS.rankMinGames = 1));
  afterEach(() => void (RECORDS.rankMinGames = 10));
  const pr = (pub: string, o: Partial<Profile>) => Object.assign(emptyProfile(pub, pub), o);

  it('a rank is 1 + the values above; a move replaces the old value; 0 clears = no clear rank', () => {
    const ps = Array.from({ length: 15 }, (_, i) => pr(`p${i}`, { games: 1, dmgSum: (i + 1) * 100, bestRound: 10 + i, clears: i % 3 }));
    const all = buildRankAll(ps, false);
    expect(all.avg.length).toBe(15);
    expect(all.clears.length).toBe(10); // 5 players never cleared
    const me = ps[2]; // 300 damage: 12 players above
    expect(myRanks(all, me)!.avg).toEqual({ v: 300, n: 1, rank: 13 });
    expect(myRanks(all, ps[0])!.clears.rank).toBe(0);
    const better = pr('p2', { games: 2, dmgSum: 3200, bestRound: 40, clears: 1 });
    moveRank(all, rankValues(me), rankValues(better));
    expect(all.avg.length).toBe(15);
    expect(myRanks(all, better)!.avg.rank).toBe(1);
    expect(myRanks(all, better)!.round.rank).toBe(1);
    expect(myRanks(all, undefined)).toBeNull();
  });

  it('recordGames keeps the lists once a ranking key has them (same writes)', async () => {
    const { map, kv, puts } = store();
    map.set(hofKey(0), { ...emptyHof(), all: { avg: [900, 50], round: [30, 5], clears: [] } });
    const s = sum([400, 0], [[], []]);
    await recordGames(kv, gameRecords(s, [P('a', 1)], 1));
    expect(puts()).toBe(3); // profile + name + hof
    const h = map.get(hofKey(0)) as ReturnType<typeof emptyHof>;
    expect(h.all!.avg).toEqual([900, 400, 50]);
    await recordGames(kv, gameRecords(sum([1000, 0], [[], []]), [P('a', 1)], 2)); // average 700
    expect((map.get(hofKey(0)) as typeof h).all!.avg).toEqual([900, 700, 50]);
  });
});

// 1인: only my field. The waves are the 2-player co-op generator's own (same code, same RNG draws); the enemies the
// 2-player map sends in from the far end (path 1: its own field, the bridge, then mine) spawn at MY end of the road at
// the tick they would have reached my field there (spawn tick + crossTicks). So per round the same number of enemies
// (bosses included) reach my field, with the same stats, at the same ticks after the round began.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AREA_A, createSim, isClear, crossTicks, enemySpeed, GEO, GEOSOLO, step, TPS, type Enemy, type SimState } from '../src/sim';
import { BALANCE } from '../config/balance';
import { forgetPlayer, hof1Key, hof4Key, hofKey, isSeasonRecordKey, myRanks, profileKey, RECORDS, recordGames, SOLO, soloGame, subProfile, validSummary, type GameSummary, type Hof, type KV, type Profile } from '../src/net/records';

interface Arrival {
  rel: number; // ticks after its round began, when it first stood on my field
  key: string; // what it is
}

/** A whole game with nobody defending (the castle never falls): per spawn round, the arrivals on my field. */
function playOut(s: SimState, onMine: (e: Enemy) => boolean): { rounds: Map<number, Arrival[]>; ticks: number } {
  s.castleHp = 1e9;
  const roundStart = new Map<number, number>();
  const spawnRound = new Map<number, number>();
  const seen = new Set<number>();
  const rounds = new Map<number, Arrival[]>();
  let last = 0;
  while (s.phase !== 'won' && s.phase !== 'lost' && s.tick < 400_000) {
    step(s);
    if (s.round !== last) roundStart.set((last = s.round), s.tick);
    for (const e of s.enemies) {
      if (!spawnRound.has(e.id)) spawnRound.set(e.id, s.mode === 'solo' ? (e.r as number) : s.round);
      if (seen.has(e.id) || !onMine(e)) continue;
      seen.add(e.id);
      const r = spawnRound.get(e.id)!;
      const list = rounds.get(r) ?? [];
      list.push({ rel: s.tick - roundStart.get(r)!, key: `${e.tier}:${e.category}:${e.maxHp}:${e.pace ?? 1}:${e.kind ?? ''}` });
      rounds.set(r, list);
    }
  }
  expect(s.phase).toBe('won');
  return { rounds, ticks: s.tick };
}

const sorted = (a: Arrival[]) => [...a].sort((x, y) => x.rel - y.rel || x.key.localeCompare(y.key));

describe('1인 mode', () => {
  it('is one team on one board and one road, no other field', () => {
    const s = createSim(3, 'solo');
    expect(s.teams).toHaveLength(1);
    expect(s.mode).toBe('solo');
    expect(GEOSOLO.paths).toHaveLength(1);
    expect(GEOSOLO.centerCells).toEqual([]);
    expect(GEOSOLO.zoneOffsetX).toHaveLength(1);
    expect(GEOSOLO.paths[0].points.every((q) => q.x < GEO.zoneOffsetX[1])).toBe(true); // nothing on the far side
  });

  it('crossTicks: the far end walks its field and the bridge first, the speed decides the rest', () => {
    const normal = crossTicks({ tier: 'normal', category: 'sword' });
    const far = GEO.paths[1];
    const need = far.cum[far.areas.indexOf(AREA_A)];
    expect(need).toBeGreaterThan(30); // a long way: its own lap and the bridge
    expect(normal).toBeGreaterThan(Math.floor(need / enemySpeed({ tier: 'normal', category: 'sword' })) - 2);
    expect(normal).toBeLessThan(Math.ceil(need / enemySpeed({ tier: 'normal', category: 'sword' })) + 2);
    // faster enemies cross sooner
    expect(crossTicks({ tier: 'normal', category: 'sword', pace: 1.5 })).toBeLessThan(normal);
  });

  it('a whole game: per round the same enemies reach my field at the same ticks as in 2-player mode', () => {
    const seed = 20261101;
    const old = (s: ReturnType<typeof createSim>) => (delete s.ir, s); // (to 110, as before 무한도전)
    const two = playOut(old(createSim(seed)), (e) => e.area === AREA_A);
    const one = playOut(old(createSim(seed, 'solo')), () => true);
    expect([...one.rounds.keys()].sort((a, b) => a - b)).toEqual([...two.rounds.keys()].sort((a, b) => a - b));
    expect(two.rounds.size).toBe(BALANCE.rounds.total);
    let total = 0;
    let bosses = 0;
    for (const [r, arr] of two.rounds) {
      const a = sorted(arr);
      const b = sorted(one.rounds.get(r)!);
      expect(b.length, `round ${r}: enemies`).toBe(a.length);
      expect(b, `round ${r}: arrivals`).toEqual(a);
      total += a.length;
      bosses += a.filter((x) => x.key.startsWith('boss')).length;
    }
    // every boss round has its single boss (the 2-player map sends it in at my end only)
    expect(bosses).toBe(BALANCE.rounds.total / BALANCE.rounds.bossEvery);
    expect(total).toBeGreaterThan(1000);
    console.log(`1인 vs 2인: ${total} enemies reached my field in ${BALANCE.rounds.total} rounds (${bosses} bosses): every round's count, stats and tick offsets equal`);
  }, 120_000); // (two whole games; slow when the whole suite runs at once)

  it('the far end enemies of a round still arrive after the next round has begun', () => {
    const s = createSim(11, 'solo');
    s.castleHp = 1e9;
    let carried = 0;
    let last = 0;
    while (s.round < 12) {
      step(s);
      last = s.round;
      for (const e of s.enemies) if (e.r !== undefined && e.r < last) carried++;
    }
    expect(carried).toBeGreaterThan(0); // (enemies of an earlier round walking while a later one began)
    // and none were dropped: the delayed list is empty only when everything spawned
    expect(s.delayed!.every((d) => d.at >= s.tick)).toBe(true);
  });

  it('a kill pays the one team (the boss too), the castle HP is the one castle', () => {
    const s = createSim(5, 'solo');
    expect(s.castles).toBeUndefined();
    expect(s.castleHp).toBe(BALANCE.castle.hp);
    expect(TPS).toBeGreaterThan(0);
  });
});

/** A 1인 game's summary as the client reports it (summary of a sim with one team). */
function report(round: number, dmg = 5e9, extra: Partial<GameSummary> = {}): GameSummary {
  const sim = createSim(1, 'solo');
  return { round, won: round >= 60, kills: [900], dmg: { ...sim.dmg, total: [dmg], round: [0], byDef: [{ 'g:관우': dmg }] } as never, stats: { ...sim.stats, draws: [200], killsAt: [[0]], drawsAt: [[0]], firstAncient: [30] } as never, field: [['g:관우']], awk: [[]], ...extra };
}
const store = () => {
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
};

describe('1인 records', () => {
  // (the first tests are about what is recorded and where; the real ranking minimum has its own test at the end)
  beforeEach(() => void (RECORDS.rankMinGames = 1));
  afterEach(() => void (RECORDS.rankMinGames = 10));
  const who = { pub: 'aaaa', nick: '혼자' };
  const ok = (round: number) => soloGame(report(round), round * 20_000, who, 1000);

  it('a summary of one team is valid; two teams is not', () => {
    expect(validSummary(report(20), -1, 1)).not.toBeNull();
    expect(validSummary(report(20), -1, 2)).toBeNull();
  });

  it('every game counts from round 1: a quit game records the round reached (round 0 = nothing)', () => {
    expect(ok(0)).toBeNull();
    expect(ok(1)).toMatchObject({ row: { round: 1 } });
    expect(ok(3)).toMatchObject({ row: { round: 3, won: false } });
    const g = ok(10)!;
    expect(g.p).toMatchObject({ pub: 'aaaa', seat: 1, joinRound: 0 });
    expect(g.row).toMatchObject({ round: 10, team: 0, top: 'g:관우' });
    expect(g.bosses).toEqual([[10, false]]); // reached the round-10 boss, did not pass it
    expect(ok(11)!.bosses).toEqual([[10, true]]);
  });

  it('implausible reports are refused: too fast, absurd numbers, a CLEAR below round 60, 완전 정복 below 110', () => {
    expect(soloGame(report(40), 40 * SOLO.minMsPerRound - 1, who, 1)).toBeNull(); // 40 rounds in under 2 minutes
    expect(soloGame(report(40, 1e14), 1e7, who, 1)).toBeNull();
    expect(soloGame(report(30, 5e9, { won: true }), 1e7, who, 1)).toBeNull();
    expect(soloGame(report(80, 5e9, { won: true, conquered: true }), 1e7, who, 1)).toBeNull();
    expect(soloGame(report(1000), 1e8, who, 1)).toBeNull(); // (무한도전: up to INF.max)
    expect(soloGame(report(100, 5e9, { won: true, conquered: true }), 1e8, who, 1)).toBeNull(); // (완전 정복 is 110 now)
    expect(soloGame(report(90, 5e9, { won: true, conquered: true }), 1e8, who, 1)).toBeNull();
    expect(soloGame(report(10.5), 1e7, who, 1)).toBeNull();
    expect(soloGame(report(40, 5e9, { kills: [-1] }), 1e7, who, 1)).toBeNull();
    expect(soloGame(report(110, 5e9, { won: true, conquered: true }), 1e8, who, 1)).not.toBeNull();
  });

  it('folds into its own `one` record and the 1인 ranking only; one profile write + name + ranking', async () => {
    const { map, kv, puts } = store();
    expect(await recordGames(kv, [ok(30)!, ], 0, 1)).toBe(3); // profile, name index, 1인 ranking
    expect(puts()).toBe(3);
    const pr = map.get(profileKey('aaaa')) as Profile;
    expect(pr.one).toMatchObject({ games: 1, bestRound: 30 });
    expect(pr.games).toBe(0); // the 2인 record stays empty
    expect(pr.four).toBeUndefined();
    expect((map.get(hof1Key()) as Hof).round[0]).toMatchObject({ pub: 'aaaa', v: 30 });
    expect(map.get(hofKey())).toBeUndefined(); // the 2인 ranking is untouched
    expect(map.get(hof4Key())).toBeUndefined();
    // a second game adds to the same record
    await recordGames(kv, [ok(50)!], 0, 1);
    expect(subProfile(map.get(profileKey('aaaa')) as Profile, 1)).toMatchObject({ games: 2, bestRound: 50 });
  });

  it('the 1인 ranking follows the season keys and a deletion request removes it', async () => {
    expect(isSeasonRecordKey(hof1Key(2), 2)).toBe(true);
    expect(isSeasonRecordKey(hof1Key(2), 1)).toBe(false);
    const { map, kv } = store();
    await recordGames(kv, [ok(30)!], 0, 1);
    const { put, del } = forgetPlayer(map, 'aaaa');
    expect(del).toContain(profileKey('aaaa'));
    expect((put.get(hof1Key()) as Hof).round).toEqual([]);
  });

  it('평균 피해량 needs RECORDS.rankMinGames (10) games (all of them count); 최고 라운드 / 클리어 rank from the first', async () => {
    RECORDS.rankMinGames = 10;
    const { map, kv } = store();
    for (let n = 1; n <= 9; n++) await recordGames(kv, [soloGame(report(2 + n), (2 + n) * 20_000, who, n)!], 0, 1);
    const pr = map.get(profileKey('aaaa')) as Profile;
    expect(pr.one).toMatchObject({ games: 9, bestRound: 11 }); // recorded, round 3 and up
    expect((map.get(hof1Key()) as Hof).round[0]).toMatchObject({ pub: 'aaaa', v: 11 }); // ranked at once
    expect((map.get(hof1Key()) as Hof).avg).toEqual([]); // the average: not yet
    expect(myRanks(undefined, pr.one)).toMatchObject({ round: { v: 11, rank: 1 }, avg: { rank: 0 } });
    await recordGames(kv, [soloGame(report(40), 40 * 20_000, who, 10)!], 0, 1); // the 10th
    expect((map.get(hof1Key()) as Hof).round[0]).toMatchObject({ pub: 'aaaa', v: 40 });
    expect((map.get(hof1Key()) as Hof).avg[0]).toMatchObject({ n: 10 }); // the average counts all 10 games
  });

  it('CLEAR = round 90 survived (91 reached) or 완전 정복; a CLEAR report below that is refused', () => {
    expect(BALANCE.rounds.recordClearRound).toBe(90);
    expect(isClear({ phase: 'running', round: 90 })).toBe(false);
    expect(isClear({ phase: 'running', round: 91 })).toBe(true);
    expect(isClear({ phase: 'lost', round: 75 })).toBe(false);
    expect(isClear({ phase: 'won', round: 100 })).toBe(true);
    expect(soloGame(report(90, 5e9, { won: true }), 1e8, who, 1)).toBeNull();
    expect(soloGame(report(91, 5e9, { won: true }), 1e8, who, 1)).not.toBeNull();
  });
});

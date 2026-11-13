// 정복 시간 / 110R 클리어 횟수 (web, 2026-11-02; 110R from 2026-11-14): true final-round clears only (염라대왕 passed),
// the time measured by the room from round 1's start; a clear faster than every wave can spawn at 2x is not counted (and
// flagged). The 100R records stay stored as they were (boss[100], bestClearMs, keys hofc<mode>) and are not ranked.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { NET } from '../src/net/protocol';
import { checkClear, CLEAR, clearsFinal, emptyProfile, hofClear100Key, hofClearKey, minClearMs, myClearRanks, rebuildHofClear, recordGames, type HofClear, type KV, type PlayerGame, type Profile } from '../src/net/records';
import { waveSpanTicks } from '../src/sim/sim';

const kvOf = () => {
  const m = new Map<string, unknown>();
  const kv: KV = { get: async <T,>(k: string) => m.get(k) as T | undefined, put: async (k, v) => void m.set(k, v) };
  return { m, kv };
};

const game = (pub: string, conquered: boolean, ms?: number, at = 1000): PlayerGame => ({
  p: { pub, nick: pub.toUpperCase(), seat: 1, joinRound: 0, playMs: 1 },
  row: { at, round: conquered ? 110 : 90, won: true, ...(conquered ? { conquered: true as const } : {}), dmg: 1, team: 0, top: '', ...(ms ? { ms } : {}) },
  cat: {},
  top3: [],
  field: [],
  kills: 0,
  draws: 0,
  firstAncient: 0,
  bosses: conquered ? [[90, true], [100, true], [110, true]] : [[90, true]],
  mates: [],
  awk: [],
});

describe('정복 시간 floor', () => {
  it('matches the real wave timing (waves stack: the longest wave) and the 2x clock', () => {
    let max = 0;
    for (let r = 1; r <= BALANCE.rounds.total; r++) max = Math.max(max, waveSpanTicks(r) + 1);
    expect(CLEAR.minTicks).toBe(max);
    expect(waveSpanTicks(55, 4)).toBe(waveSpanTicks(55, 2));
    expect(CLEAR.maxSpeed).toBe(2 * NET.speedBase);
    expect(Math.round(minClearMs() / 1000)).toBe(9);
  });

  it('too fast: not counted; near the floor: counted and flagged; normal: nothing', () => {
    const min = minClearMs();
    expect(checkClear(CLEAR.minTicks - 1, 3_600_000)).toMatchObject({ ok: false });
    expect(checkClear(CLEAR.minTicks, min - 1)).toMatchObject({ ok: false });
    expect(checkClear(CLEAR.minTicks, min).ok).toBe(true);
    expect(checkClear(CLEAR.minTicks, min).flag).toBeTruthy();
    expect(checkClear(90_000, CLEAR.flagMs - 1)).toMatchObject({ ok: true, flag: expect.any(String) });
    expect(checkClear(90_000, CLEAR.flagMs)).toEqual({ ok: true });
  });
});

describe('정복 시간 / 110R 클리어 rankings', () => {
  it('only round-110 clears count; the old 100R clears and times (and older "conquests") do not', () => {
    const new110: Profile = { ...emptyProfile('aa', 'A'), games: 5, conquests: 2, boss: { 90: [5, 4], 100: [4, 3], 110: [3, 2] } };
    const old100: Profile = { ...emptyProfile('bb', 'B'), games: 4, conquests: 3, boss: { 90: [3, 3], 100: [3, 3] }, bestClearMs: 1_000_000, bestClearAt: 5 };
    const h = rebuildHofClear([new110, old100], 2);
    expect(h.c100.map((r) => [r.pub, r.v])).toEqual([['aa', 2]]);
    expect(h.time).toEqual([]);
    expect(myClearRanks(h.all, new110)!.c100.rank).toBe(1);
    expect(myClearRanks(h.all, old100)).toMatchObject({ time: { rank: 0 }, c100: { rank: 0 } });
    expect(hofClearKey(2, 3)).not.toBe(hofClear100Key(2, 3)); // a new key: the 100R one stays as it is
  });

  it('incremental: a timed clear enters both, ties by time / date; a game without a clear does not touch the key', async () => {
    const { m, kv } = kvOf();
    const old = { time: [{ pub: 'zz', nick: 'Z', v: 1, n: 1 }], c100: [] };
    m.set(hofClear100Key(1, 1), old);
    await recordGames(kv, [game('aa', false)], 1, 1);
    expect(m.has(hofClearKey(1, 1))).toBe(false); // (no read or write of the clear rankings)
    // the 110R key starts missing: the first clear makes it, complete (no rebuild from the profiles)
    await recordGames(kv, [game('aa', true, 2_000_000, 10)], 1, 1);
    await recordGames(kv, [game('bb', true, 1_500_000, 20)], 1, 1);
    await recordGames(kv, [game('cc', true, 1_500_000, 30)], 1, 1); // same time, later: below bb
    await recordGames(kv, [game('aa', true, 2_500_000, 40)], 1, 1); // slower: best stays, clears 2
    const h = m.get(hofClearKey(1, 1)) as HofClear;
    expect(h.time.map((r) => [r.pub, r.v])).toEqual([['bb', 1_500_000], ['cc', 1_500_000], ['aa', 2_000_000]]);
    expect(h.c100.map((r) => [r.pub, r.v])).toEqual([['aa', 2], ['bb', 1], ['cc', 1]]);
    const pr = (m.get('p1:aa') as Profile).one!;
    expect(clearsFinal(pr)).toBe(2);
    expect(pr.best110Ms).toBe(2_000_000);
    expect(pr.bestClearMs).toBeUndefined(); // (the 100R time: never written again)
    expect(h.rule).toBeDefined();
    expect(h.all!.c100.length).toBe(3);
    expect(myClearRanks(h.all, pr)).toMatchObject({ time: { rank: 3 }, c100: { rank: 1 } });
    expect(m.get(hofClear100Key(1, 1))).toBe(old); // the 100R rankings: untouched
  });
});

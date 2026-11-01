// Rankings (2026-11-01, RANK_RULE 2): 평균 피해량 from RECORDS.rankMinGames games; 최고 도달 라운드 and 클리어 횟수 from
// the first game. Rankings built under the old rule (all three from 10 games) are rebuilt from the profiles.
import { describe, expect, it } from 'vitest';
import { emptyProfile, RANK_RULE, rebuildHof, RECORDS, updateHof, type Profile } from '../src/net/records';

const pr = (pub: string, games: number, best: number, clears: number, dmg = 1000): Profile => ({ ...emptyProfile(pub, pub.toUpperCase()), games, bestRound: best, bestRoundAt: 1, clears, dmgSum: dmg * games, roundSum: best * games });

describe('랭킹 기준', () => {
  it('one game: 최고 라운드 and 클리어 rows at once, no 평균 피해량 row until the 10th', () => {
    expect(RECORDS.rankMinGames).toBe(10);
    const h = updateHof({ avg: [], round: [], clears: [] }, pr('aa', 1, 92, 1));
    expect(h.round.map((r) => r.pub)).toEqual(['aa']);
    expect(h.clears.map((r) => r.pub)).toEqual(['aa']);
    expect(h.avg).toEqual([]);
    updateHof(h, pr('aa', 10, 92, 1));
    expect(h.avg.map((r) => r.n)).toEqual([10]);
    expect(h.rule).toBe(RANK_RULE);
  });

  it('a rebuild from the profiles (a ranking made under the old rule)', () => {
    const p = [pr('aa', 3, 80, 0), pr('bb', 12, 95, 2), pr('cc', 1, 50, 0)];
    const h = rebuildHof(p, 2);
    expect(h.round.map((r) => r.pub)).toEqual(['bb', 'aa', 'cc']);
    expect(h.avg.map((r) => r.pub)).toEqual(['bb']);
    expect(h.clears.filter((r) => r.v >= 1).map((r) => r.pub)).toEqual(['bb']); // (0 clears: not shown)
    expect(h.all!.round).toEqual([95, 80, 50]);
    expect(h.rule).toBe(RANK_RULE);
  });
});

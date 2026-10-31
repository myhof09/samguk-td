// 삭제 요청 (privacy policy): forgetPlayer takes one player out of everything the lobby keeps.
import { describe, expect, it } from 'vitest';
import { emptyHof, emptyProfile, forgetPlayer, hofKey, nameKey, PAST_SEASONS_KEY, profileKey } from '../src/net/records';

describe('forgetPlayer', () => {
  it('deletes the profiles (every season) and the name; drops the ranking rows and the mates entries; keeps the rest', () => {
    const me = emptyProfile('aaaa', '지울사람');
    const other = emptyProfile('bbbb', '남을사람');
    other.mates = { aaaa: ['지울사람', 3, 1], cccc: ['셋째', 1, 0] };
    other.four = { ...emptyProfile('bbbb', '남을사람'), mates: { aaaa: ['지울사람', 1, 0] } };
    const hof = { ...emptyHof(), avg: [{ pub: 'aaaa', nick: '지울사람', v: 9, n: 1 }, { pub: 'bbbb', nick: '남을사람', v: 5, n: 1 }], round: [], clears: [], all: { avg: [9, 5], round: [], clears: [] } };
    const store = new Map<string, unknown>([
      [profileKey('aaaa'), me],
      [profileKey('aaaa', 2), me],
      [profileKey('bbbb', 2), other],
      [nameKey('지울사람'), 'aaaa'],
      [nameKey('남을사람'), 'bbbb'],
      [hofKey(2), hof],
      ['hofvs:2', { wins: [{ pub: 'aaaa', nick: '지울사람', v: 1, n: 1 }], rate: [] }],
      [PAST_SEASONS_KEY, [{ no: 1, startedAt: 0, endedAt: 1, top: { avg: [{ pub: 'aaaa', nick: '지울사람', v: 1, n: 1 }], round: [], clears: [] } }]],
      ['room:3', { room: 3 }],
    ]);
    const { put, del } = forgetPlayer(store, 'aaaa');
    expect(del.sort()).toEqual([profileKey('aaaa'), profileKey('aaaa', 2), nameKey('지울사람')].sort());
    const o = put.get(profileKey('bbbb', 2)) as typeof other;
    expect(Object.keys(o.mates)).toEqual(['cccc']);
    expect(Object.keys(o.four!.mates)).toEqual([]);
    expect((put.get(hofKey(2)) as typeof hof).avg.map((r) => r.pub)).toEqual(['bbbb']);
    expect((put.get(hofKey(2)) as typeof hof).all).toEqual({ avg: [9, 5], round: [], clears: [] }); // bare numbers stay
    expect((put.get('hofvs:2') as { wins: unknown[] }).wins).toEqual([]);
    expect((put.get(PAST_SEASONS_KEY) as { top: { avg: unknown[] } }[])[0].top.avg).toEqual([]);
    expect(put.has('room:3')).toBe(false);
    expect(JSON.stringify([...put.values()])).not.toContain('지울사람');
    // the store itself is not changed (pure)
    expect((store.get(hofKey(2)) as typeof hof).avg.length).toBe(2);
  });
});

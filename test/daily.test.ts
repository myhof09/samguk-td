// 오늘의 도전 (src/net/daily.ts): the day boundary, the seed, the ranking order and one run a day per player and device.
import { describe, expect, it } from 'vitest';
import { addDailyRow, DAILY, dailyDecision, dailyOrder, dailyRank, dailySeed, dayKey, voidAttempt, type DailyAttempt, type DailyRow } from '../src/net/daily';
import { drop, expired, holdOf, newBook, sit } from '../src/net/seats';
import { RULES } from '../src/net/seats';

describe('오늘의 도전', () => {
  it('the day turns at 00:00 KST (global edition: 00:00 UTC)', () => {
    const before = Date.UTC(2026, 10, 2, 14, 59); // 23:59 KST
    const after = Date.UTC(2026, 10, 2, 15, 1); // 00:01 KST
    expect(dayKey(before, false)).toBe('2026-11-02');
    expect(dayKey(after, false)).toBe('2026-11-03');
    expect(dayKey(after, true)).toBe('2026-11-02');
    expect(dayKey(Date.UTC(2026, 10, 3, 0, 1), true)).toBe('2026-11-03');
  });

  it('one seed per day from the secret: the same for everyone, another the next day', async () => {
    expect(await dailySeed('s', '2026-11-02')).toBe(await dailySeed('s', '2026-11-02'));
    expect(await dailySeed('s', '2026-11-02')).not.toBe(await dailySeed('s', '2026-11-03'));
    expect(await dailySeed('s', '2026-11-02')).not.toBe(await dailySeed('t', '2026-11-02'));
  });

  it('ranking: round, then the faster clear, then damage', () => {
    const r = (pub: string, round: number, ms: number, dmg: number, at = 1): DailyRow => ({ pub, nick: pub, round, ms, dmg, at });
    const rows = [r('a', 80, 0, 900), r('b', 100, 1_500_000, 10), r('c', 100, 1_400_000, 5), r('d', 80, 0, 950), r('e', 100, 0, 99_999)].sort(dailyOrder);
    expect(rows.map((x) => x.pub)).toEqual(['c', 'b', 'e', 'd', 'a']);
    const added = addDailyRow(rows, r('a', 90, 0, 1));
    expect(added.filter((x) => x.pub === 'a').length).toBe(1);
    expect(dailyRank(added, 'a')).toBe(4);
    expect(dailyRank(added, 'zz')).toBe(0);
  });

  it('one run a day per player and per device; the player\'s own running run can be resumed', () => {
    const live = (a: DailyAttempt) => a.room === 3;
    const A = (pub: string, dev: string, st: DailyAttempt['st'], room = 3): DailyAttempt => ({ pub, dev, room, at: 0, st });
    expect(dailyDecision(undefined, undefined, 'p', live)).toEqual({ go: 'new' });
    // playing, room alive: back into it (another tab or after a crash)
    expect(dailyDecision(A('p', 'd1', 'play'), undefined, 'p', live)).toEqual({ go: 'resume', room: 3, sit: false });
    // given back in its room (not started again): sit there again
    expect(dailyDecision(A('p', 'd1', 'made'), undefined, 'p', live)).toEqual({ go: 'resume', room: 3, sit: true });
    // over: locked until tomorrow
    expect(dailyDecision(A('p', 'd1', 'done'), undefined, 'p', live)).toMatchObject({ go: 'no' });
    // started, the room is gone (the hold ran out): still used
    expect(dailyDecision(A('p', 'd1', 'play', 9), undefined, 'p', live)).toMatchObject({ go: 'no' });
    // made but never started, its room closed: a new run
    expect(dailyDecision(A('p', 'd1', 'made', 9), undefined, 'p', live)).toEqual({ go: 'new' });
    // another player on this device today: no (and no taking over their run)
    expect(dailyDecision(undefined, A('q', 'd1', 'play'), 'p', live)).toMatchObject({ go: 'no', why: expect.stringContaining('기기') });
    expect(dailyDecision(undefined, A('q', 'd1', 'done'), 'p', live)).toMatchObject({ go: 'no' });
  });

  it('a run the server lost is given back once a day; the admin can always give one back', () => {
    const live = (a: DailyAttempt) => a.room === 3;
    const a: DailyAttempt = { pub: 'p', dev: 'd1', room: 3, at: 0, st: 'play' };
    const v1 = voidAttempt(a, 'auto', 3);
    expect(v1).toMatchObject({ ok: true, next: { st: 'made', room: 3, rt: 1, vd: 'auto' } });
    expect(dailyDecision(v1.next, v1.next, 'p', live)).toEqual({ go: 'resume', room: 3, sit: true });
    // its room gone too: a new run
    const gone = voidAttempt(a, 'auto');
    expect(dailyDecision(gone.next, gone.next, 'p', live)).toEqual({ go: 'new' });
    // lost again the same day: it counts
    const v2 = voidAttempt({ ...v1.next, st: 'play' }, 'auto', 3);
    expect(v2).toMatchObject({ ok: false, next: { st: 'done' } });
    expect(dailyDecision(v2.next, v2.next, 'p', live)).toMatchObject({ go: 'no' });
    // the admin: always, and the day's automatic retry stays as it was
    const adm = voidAttempt({ ...v1.next, st: 'done' }, 'admin');
    expect(adm).toMatchObject({ ok: true, next: { st: 'made', room: -1, rt: 1, vd: 'admin' } });
    expect(dailyDecision(adm.next, adm.next, 'p', live)).toEqual({ go: 'new' });
  });

  it('a dropped daily player keeps the seat 5 minutes (others: 30 s)', () => {
    const b = newBook();
    b.mode = 'solo';
    b.daily = { day: '2026-11-02', owner: 'p', seed: 1 };
    sit(b, 'x', 'X', 1, 0);
    drop(b, 'x', 1000);
    expect(holdOf(b)).toBe(DAILY.holdMs);
    expect(expired(b, 1000 + RULES.holdMs + 1)).toEqual([]);
    expect(expired(b, 1000 + DAILY.holdMs)).toEqual([{ pid: 'x', why: 'gone' }]);
  });
});

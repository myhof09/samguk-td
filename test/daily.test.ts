// 오늘의 도전 (src/net/daily.ts): the day boundary, the seed, the ranking order and one run a day per player and device.
import { describe, expect, it } from 'vitest';
import { backedGame, type PlayerGame } from '../src/net/records';
import { addDailyRow, DAILY, dailyDecision, dailyOrder, dailyPlausibleRound, dailyRank, dailyRowOf, dailySeed, dayKey, voidAttempt, waveCountFloor, waveHpFloor, type DailyAttempt, type DailyRow } from '../src/net/daily';
import { BALANCE, CATEGORIES } from '../config/balance';
import { buildWave, createSim, smartBotCommand, step, type Command, type SimState } from '../src/sim';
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

describe('오늘의 도전: 다음 웨이브 and the round that counts', () => {
  /** A whole daily game of the bot; `call`: press 다음 웨이브 on this tick. */
  function play(seed: number, call: (s: SimState) => boolean) {
    const s = createSim(seed, 'solo', false, true);
    while (s.phase !== 'won' && s.phase !== 'lost') {
      for (let i = 0; i < 6 && s.phase === 'running'; i++) {
        const c = smartBotCommand(s, 0 as never, 1 as never);
        if (!c) break;
        step(s, [c]);
      }
      step(s, s.phase === 'running' && call(s) ? [{ t: 'advance', seat: 1 } as Command] : []);
    }
    return { round: s.round, kills: s.kills[0], dmg: s.dmg.total[0] };
  }
  const row = (pub: string, g: { round: number; kills: number; dmg: number }) => dailyRowOf({ pub, nick: pub, ms: 0, at: 1, ...g });

  it('the floors stay at or under the real waves, on every round', () => {
    for (let r = 1; r <= BALANCE.rounds.total; r++)
      for (let seed = 1; seed <= 4; seed++) {
        const w = buildWave(createSim(seed, 'solo', false, true), r, CATEGORIES[seed % CATEGORIES.length]);
        expect(waveCountFloor(r)).toBeLessThanOrEqual(w.length);
        expect(waveHpFloor(r)).toBeLessThanOrEqual(w.reduce((a, x) => a + x.hp, 0) * 1.001);
      }
  });

  it('spamming the button from the start reaches round 100 but counts for almost nothing, below a real run', { timeout: 120_000 }, () => {
    const real = row('real', play(3, () => false));
    expect(real.rc).toBeUndefined();
    for (const seed of [1, 2, 3, 4]) {
      const spam = play(seed, () => true);
      expect(spam.round).toBeGreaterThanOrEqual(BALANCE.rounds.total); // (the old ranking's number; 무한도전: on past 110)
      const r = row('spam', spam);
      expect(r.rc).toBe(spam.round);
      expect(r.round).toBeLessThan(real.round);
      expect(addDailyRow([real], r)[0].pub).toBe('real');
    }
  });

  it('spamming it while dying adds nearly nothing to the round the run really held', { timeout: 120_000 }, () => {
    const seed = 4;
    const held = play(seed, () => false);
    const dying = play(seed, (s) => s.castleHp <= 50);
    const r = row('dying', dying);
    expect(r.rc).toBe(dying.round);
    expect(r.round).toBeLessThanOrEqual(held.round + 2);
  });

  it('a fast player who calls every wave early keeps every round, overlap and all', { timeout: 120_000 }, () => {
    for (const seed of [3, 6]) {
      const whenClear = play(seed, (s) => s.enemies.length === 0 && s.waveSpawned >= s.wave.length);
      expect(row('fast', whenClear)).toMatchObject({ round: whenClear.round });
      expect(row('fast', whenClear).rc).toBeUndefined();
      const overlap = play(seed, (s) => s.roundTick >= 240 && s.enemies.length < 8);
      expect(row('fast', overlap).round).toBe(overlap.round);
      expect(row('fast', overlap).rc).toBeUndefined();
    }
  });

  it('a clear stays a clear; a clear its numbers do not back is none', () => {
    const f = (n: number) => { let a = 0; for (let r = 1; r <= n; r++) a += waveCountFloor(r); return a; };
    const kills = 2 * f(BALANCE.rounds.total);
    expect(dailyRowOf({ pub: 'a', nick: 'a', round: 100, ms: 2_600_000, dmg: 355e9, kills, at: 1 })).toMatchObject({ round: 100, ms: 2_600_000 });
    const fake = dailyRowOf({ pub: 'a', nick: 'a', round: 100, ms: 2_600_000, dmg: 1e9, kills: 500, at: 1 });
    expect(fake.ms).toBe(0);
    expect(fake.round).toBeLessThan(100);
  });

  it("real games' round and damage (the live rankings) are not cut; the 156 s game is", () => {
    const k = 1e9; // (kills are not kept in the rows: damage only here)
    for (const [round, dmg] of [[42, 4.11e9], [51, 9.64e9], [53, 12.77e9], [60, 28.5e9], [66, 43.7e9], [79, 119.2e9], [95, 267.6e9], [100, 355e9], [21, 0.3e9], [27, 0.8e9]]) expect(dailyPlausibleRound(round, k, dmg)).toBe(round);
    expect(dailyPlausibleRound(58, k, 5.66e9)).toBeLessThan(58);
  });
});

describe('1인 records: only the rounds a game backs', () => {
  const game = (round: number, kills: number, dmg: number): PlayerGame => ({ p: { pub: 'a', nick: 'a', seat: 1, joinRound: 0, playMs: 15_000 }, row: { at: 1, round, won: true, conquered: true, mongol: true, ms: 15_000, dmg, team: 0, top: '' }, cat: {}, top3: [], field: [], kills, draws: 0, firstAncient: 0, bosses: [[10, true], [70, true], [100, true]], mates: [], awk: [], det: { round, res: 'conq' } as unknown as PlayerGame['det'] });

  it('a game with its kills and damage stays the same object', () => {
    const g = game(100, 1e6, 355e9);
    expect(backedGame(g, 1)).toBe(g);
  });

  it('next-wave spam (no kills, no damage): no clear, no conquest, no bosses, no time, in the detail too', () => {
    const out = backedGame(game(100, 0, 0), 1);
    expect(out.row.round).toBeLessThanOrEqual(DAILY.lagRounds + 1);
    expect(out.row).toMatchObject({ won: false });
    expect(out.row.conquered).toBeUndefined();
    expect(out.row.mongol).toBeUndefined();
    expect(out.row.ms).toBeUndefined();
    expect(out.bosses).toEqual([]);
    expect(out.det).toMatchObject({ round: out.row.round, res: 'lose' });
  });

  it('2인 / 4인: the whole game counts, so a weak partner is not cut; a spam game is, at any share', () => {
    const weak = { ...game(100, 10, 1e6), game: { kills: 1e6, dmg: 2 * 355e9 } };
    expect(backedGame(weak, 2)).toBe(weak);
    expect(backedGame({ ...game(100, 0, 0), game: { kills: 0, dmg: 0 } }, 2).row.round).toBeLessThanOrEqual(DAILY.lagRounds + 1);
    expect(backedGame({ ...game(100, 0, 0), game: { kills: 0, dmg: 0 } }, 4).row.round).toBeLessThanOrEqual(DAILY.lagRounds + 1);
  });

  it('the 4-player map asks for its four roads', () => {
    const r = 30, f = (n: number, m: 1 | 4) => { let a = 0; for (let i = 1; i <= n; i++) a += waveCountFloor(i, m); return a; };
    const dmg = 1e12; // (plenty: kills decide)
    const kills = 2 * f(r - DAILY.lagRounds, 1); // enough for two roads, not for four
    expect(dailyPlausibleRound(r, kills, dmg, 2)).toBe(r);
    expect(dailyPlausibleRound(r, kills, dmg, 4)).toBeLessThan(r);
  });
});

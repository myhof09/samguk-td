// 업적 · 칭호 (src/net/achieve.ts): what one recorded game unlocks, what never counts (쉬움), the seasonal titles, and
// the text of every achievement in the global edition's catalogs.
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/lang/en.json';
import { ACH, ACHS, achEasy, achGame, achGameOf, achProgress, achSpectate, achVsWin, ALL_COMBOS, emptyAch, GROUPS, SEASON_TITLES, seasonHolders, TIER_NAME, titlesOf, titleValid, type AchGame } from '../src/net/achieve';
import { forgetPlayer, gameRecords, summaryKey, validSummary, type EndPlayer, type GameSummary } from '../src/net/records';
import { createSim } from '../src/sim';
import { BALANCE } from '../config/balance';

const T0 = Date.UTC(2026, 10, 3, 6); // 15:00 KST
const game = (g: Partial<AchGame> = {}): AchGame => ({ mode: 2, at: T0, round: 20, won: false, conquered: false, ms: 0, bosses: [], mates: [], line: {}, used: [], awk: 0, combos: [], realms: [], merge: 5, ...g });
const conquest = (g: Partial<AchGame> = {}) => game({ round: 100, won: true, conquered: true, bosses: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100], ...g });

describe('업적: one game', () => {
  it('a first game unlocks 첫 출진 only; nothing before it is read', () => {
    const st = emptyAch(T0);
    expect(achGame(st, game())).toEqual(['games1']);
    expect(st.games).toBe(1);
  });

  it('a total conquest unlocks the bosses, 완전 정복 and its time tiers by the room clock', () => {
    const st = emptyAch(T0);
    const got = achGame(st, conquest({ ms: 24.5 * 60_000, awk: 2, line: { '관우': 1 } }));
    expect(got).toEqual(expect.arrayContaining(['round30', 'round60', 'clear', 'boss70', 'boss80', 'boss90', 'conq', 'time30', 'time25']));
    expect(got).not.toContain('time24');
    expect(got).not.toContain('conqSolo'); // (2인)
    expect(got).not.toContain('noAwk');
  });

  it('the lineup conditions read the generals on the field at the end', () => {
    const st = emptyAch(T0);
    const got = achGame(st, conquest({ mode: 1, awk: 0, line: { '주유': 2, '제갈량': 1, '조조': 3, '하후돈': 1, '유비': 1, '관우': 1, '장비': 1, '노숙': 1 } }));
    expect(got).toEqual(expect.arrayContaining(['conqSolo', 'noAwk', 'chibi', 'threeK']));
    expect(got).not.toContain('oneKingdom');
    const one = emptyAch(T0);
    expect(achGame(one, conquest({ line: { '조조': 1, '하후돈': 2 } }))).toContain('oneKingdom');
  });

  it('합성 없이: the round of the first merge; 소수 정예: the copies on the field', () => {
    const st = emptyAch(T0);
    expect(achGame(st, game({ round: 52, merge: 0, line: { '관우': 3, '장비': 2 } }))).toEqual(expect.arrayContaining(['noMerge30', 'noMerge50', 'few5']));
    const st2 = emptyAch(T0);
    const got = achGame(st2, game({ round: 52, merge: 12, line: { '관우': 3, '장비': 3 } }));
    expect(got).not.toContain('noMerge30');
    // the first 합성 after round 30: 맨손 still counts, 맨손 장인 (50) not
    const st3 = emptyAch(T0);
    const late = achGame(st3, game({ round: 60, merge: 41 }));
    expect(late).toContain('noMerge30');
    expect(late).not.toContain('noMerge50');
    expect(got).not.toContain('few5');
  });

  it('연승 needs conquests in a row; any other game resets it', () => {
    const st = emptyAch(T0);
    achGame(st, conquest());
    achGame(st, conquest());
    achGame(st, game());
    achGame(st, conquest());
    expect(st.got.streak3).toBeUndefined();
    achGame(st, conquest());
    expect(achGame(st, conquest())).toContain('streak3');
  });

  it('고행 is out for good once a 쉬움 game was played; 쉬움 games count for nothing else', () => {
    const a = emptyAch(T0);
    for (let i = 0; i < 3; i++) achGame(a, conquest());
    expect(a.got.hardOnly).toBeDefined();
    const b = emptyAch(T0);
    achEasy(b);
    expect(b.games).toBe(0);
    for (let i = 0; i < 3; i++) achGame(b, conquest());
    expect(b.got.hardOnly).toBeUndefined();
    expect(achProgress(ACHS.find((x) => x.id === 'hardOnly')!, b)).toEqual([0, 3]);
  });

  it('진영 통일 per kingdom, then 육국 통일; every 조합 for 조합 전서', () => {
    const st = emptyAch(T0);
    expect(achGame(st, game({ realms: ['위'] }))).toContain('realm_wei');
    const got = achGame(st, game({ realms: ['촉', '오', '군웅', '조선', '일본'] }));
    expect(got).toEqual(expect.arrayContaining(['realm_shu', 'realm_japan', 'realmAll']));
    const all = [...Object.keys(BALANCE.combos), 'oath', 'guard', 'tiger', 'five'];
    expect(all.length).toBe(ALL_COMBOS());
    expect(achGame(st, game({ combos: all.slice(0, 5) }))).toContain('combo5');
    expect(achGame(st, game({ combos: all.slice(5) }))).toContain('comboAll');
  });

  it('hidden ones: 99R loss, a midnight (KST) conquest', () => {
    const st = emptyAch(T0);
    expect(achGame(st, game({ round: 99 }))).toContain('lost99');
    const midnight = Date.UTC(2026, 10, 3, 15, 30); // 00:30 KST
    expect(achGame(st, conquest({ at: midnight }))).toContain('midnight');
  });

  it('co-op: the same mate 10 times; 관전 and 경쟁 wins come in apart', () => {
    const st = emptyAch(T0);
    for (let i = 0; i < 9; i++) achGame(st, game({ mates: ['m1'] }));
    expect(achGame(st, game({ mates: ['m1'] }))).toContain('mate10');
    for (let i = 0; i < 9; i++) achSpectate(st, T0);
    expect(achSpectate(st, T0)).toContain('spec10');
    for (let i = 0; i < 49; i++) achVsWin(st, T0);
    expect(achVsWin(st, T0)).toContain('vs50');
    for (let i = 0; i < ACH.mates + 10; i++) achGame(st, game({ mates: [`x${i}`] }));
    expect(Object.keys(st.mates).length).toBeLessThanOrEqual(ACH.mates);
  });
});

describe('업적: from a recorded game', () => {
  const sim = createSim(1);
  const P = (pub: string, seat: number): EndPlayer => ({ pub, nick: pub, seat, joinRound: 0, playMs: 60_000 });
  const sum = (): GameSummary => ({
    round: 31,
    won: false,
    kills: [0, 0],
    dmg: { ...sim.dmg, total: [100, 50], byDef: [{ 'g:관우': 80, 's:sword:0': 20 }, { 'g:조조': 50 }] as never, field: [{ 'g:장비': 40 }, {}] },
    stats: { ...sim.stats, draws: [0, 0], killsAt: [[], []], drawsAt: [[], []], firstAncient: [0, 0] } as never,
    line: [{ 'g:장비': 1 }, { 'g:조조': 2 }],
    ev: [{ c: ['wuzi'], r: ['위'], m: 0 }, { c: [], r: ['위'], m: 4 }],
  });

  it('the summary carries what turned on per team; it is part of what the clients must agree on', () => {
    const s = sum();
    expect(validSummary(s, 31, 2)).not.toBeNull();
    expect(validSummary({ ...s, ev: [{ c: 'x', r: [], m: 0 }, { c: [], r: [], m: 0 }] }, 31, 2)).toBeNull();
    expect(summaryKey(s)).not.toBe(summaryKey({ ...s, ev: [{ c: [], r: [], m: 0 }, { c: [], r: [], m: 0 }] }));
    const [a, b] = gameRecords(s, [P('a', 1), P('b', 2)], T0);
    expect(a.used!.sort()).toEqual(['관우', '장비']);
    const g = achGameOf(a, 2);
    expect(g).toMatchObject({ combos: ['wuzi'], realms: ['위'], merge: 0, mates: ['b'] });
    expect(achGameOf(b, 2).merge).toBe(4);
  });
});

describe('칭호', () => {
  it('achievement titles once unlocked; seasonal ones only while ranked now', () => {
    const st = emptyAch(T0);
    achGame(st, conquest());
    const holders = seasonHolders({ 1: [{ pub: 'p' }, { pub: 'q' }] }, { 2: [{ pub: 'q' }] }, [{ pub: 'p', v: 3 }]);
    expect(titlesOf(st, 'p', holders)).toEqual(expect.arrayContaining(['a:conq', 's:time1:1', 's:time10:1', 's:vs1']));
    expect(titleValid('s:round1:2', st, 'p', holders)).toBe(false);
    expect(titleValid('s:round1:2', null, 'q', holders)).toBe(true);
    expect(titleValid('a:time24', st, 'p', holders)).toBe(false);
    // a new season: empty rankings, the seasonal titles are gone
    expect(titlesOf(st, 'p', seasonHolders({}, {}, [])).filter((x) => x.startsWith('s:'))).toEqual([]);
  });

  it('삭제 요청 removes the achievements and the shown title', () => {
    const store = new Map<string, unknown>([['ach:p1', emptyAch(T0)], ['titles', { p1: 'a:conq', p2: 'a:clear' }]]);
    const { put, del } = forgetPlayer(store, 'p1');
    expect(del).toContain('ach:p1');
    expect(put.get('titles')).toEqual({ p2: 'a:clear' });
  });
});

describe('업적 text in the global catalogs', () => {
  it('every name, condition, title, group, tier and seasonal title is translated', () => {
    const need = new Set<string>([...GROUPS, ...TIER_NAME, ...SEASON_TITLES.map((s) => s.name)]);
    for (const a of ACHS) for (const s of [a.name, a.cond, a.title]) if (s) need.add(s);
    expect([...need].filter((k) => !(k in en))).toEqual([]);
  });
});

import { AUG_COMBOS } from '../config/augment';
import { describe, expect, it } from 'vitest';
import { AUG, AUG_GENERALS } from '../config/augment';
import en from '../src/i18n/lang/en.json';
import zh from '../src/i18n/lang/zh.json';
import ja from '../src/i18n/lang/ja.json';
import { ACHS, achGame, achGameOf, achProgress, ACH_BY_ID, AUG_CARD_COUNT, AUG_COMBO_COUNT, AUG_HIT, augCardsSeen, augGensOf, bitsDecode, bitsEncode, emptyAch, type AchGame, type AchState } from '../src/net/achieve';
import { gameRecords, validSummary, type GameSummary } from '../src/net/records';
import { AUG_CARDS } from '../src/sim/aug';
import { augSummary, type AugSummary } from '../src/sim/aug/summary';
import { createSim, step } from '../src/sim';

const PRISMS = AUG_CARDS.filter((c) => c.r === 'prism').map((c) => c.id);
const aug = (o: Partial<AugSummary> = {}): AugSummary => ({ gen: '황충', cards: [], rr: 1, hurt: 3, quests: 0, hit: 0, syn3: [], combos: [], ...o });
const game = (round: number, a?: AugSummary, mode: AchGame['mode'] = 5): AchGame => ({ mode, at: 1, round, won: false, conquered: false, ms: 0, bosses: [], mates: [], line: {}, used: [], awk: 0, combos: [], realms: [], merge: 0, ...(a ? { aug: a } : {}) });
const augIds = (st: AchState) => Object.keys(st.got).filter((id) => id.startsWith('aug')).sort();
const play = (st: AchState, round: number, a: Partial<AugSummary> = {}) => achGame(st, game(round, aug(a)));

describe('증강 개인 업적 · 칭호', () => {
  it('round titles: clear 30 / 50 / 80 / 110', () => {
    const st = emptyAch(0);
    expect(play(st, 30)).not.toContain('augR30'); // (reached, not cleared)
    expect(play(st, 31)).toContain('augR30');
    expect(play(st, 51)).toContain('augR50');
    expect(play(st, 81)).toContain('augR80');
    expect(play(st, 111)).toContain('augR110');
  });

  it('generals: 5 / all 20 at round 30, all 20 at round 50 (progress by bitset)', () => {
    const st = emptyAch(0);
    AUG_GENERALS.slice(0, 4).forEach((g) => play(st, 30, { gen: g.name }));
    play(st, 29, { gen: AUG_GENERALS[4].name }); // (not reached)
    expect(st.got.augGen5).toBeUndefined();
    expect(achProgress(ACH_BY_ID.augGen5, st)).toEqual([4, 5]);
    expect(play(st, 30, { gen: AUG_GENERALS[4].name })).toContain('augGen5');
    AUG_GENERALS.forEach((g) => play(st, 30, { gen: g.name }));
    expect(st.got.augGenAll).toBeDefined();
    expect(st.got.augGen50All).toBeUndefined();
    AUG_GENERALS.forEach((g) => play(st, 50, { gen: g.name }));
    expect(st.got.augGen50All).toBeDefined();
    expect(augGensOf(st.aug!.g50)).toEqual(AUG_GENERALS.map((g) => g.name));
  });

  it('prism: 5 in one game; 100 in all', () => {
    const st = emptyAch(0);
    expect(play(st, 5, { cards: PRISMS.slice(0, 4) })).not.toContain('augPrism5');
    expect(play(st, 5, { cards: PRISMS.slice(0, 5) })).toContain('augPrism5');
    for (let i = 0; i < 10; i++) play(st, 5, { cards: PRISMS.slice(0, 10) });
    expect(st.got.augPrism100).toBeDefined(); // (the same prism picked again counts again)
  });

  it('synergies: each tier 3, all four across games; every combo', () => {
    const st = emptyAch(0);
    expect(play(st, 5, { syn3: ['fire', 'frost'] })).toEqual(expect.arrayContaining(['augFire', 'augFrost']));
    expect(st.got.augSynAll).toBeUndefined();
    expect(play(st, 5, { syn3: ['poison', 'bolt'] })).toEqual(expect.arrayContaining(['augPoison', 'augBolt', 'augSynAll']));
    play(st, 5, { combos: AUG_COMBOS.slice(0, AUG_COMBO_COUNT - 1).map((c) => c.id) });
    expect(st.got.augCombos).toBeUndefined();
    expect(play(st, 5, { combos: [AUG_COMBOS[0].id, AUG_COMBOS[AUG_COMBO_COUNT - 1].id] })).toContain('augCombos');
  });

  it('collection: 100 / 300 / every card (a bitset)', () => {
    const st = emptyAch(0);
    const ids = AUG_CARDS.map((c) => c.id);
    play(st, 5, { cards: ids.slice(0, 99) });
    expect(st.got.augCards100).toBeUndefined();
    expect(play(st, 5, { cards: ids.slice(0, 100) })).toContain('augCards100');
    play(st, 5, { cards: ids.slice(100, 300) });
    expect(st.got.augCards300).toBeDefined();
    play(st, 5, { cards: ids.slice(300) });
    expect(augCardsSeen(st.aug)).toBe(AUG_CARD_COUNT);
    expect(st.got.augCardsAll).toBeDefined();
    expect(JSON.stringify(st.aug).length).toBeLessThan(300); // (compact)
  });

  it('quests: 50 completions in all', () => {
    const st = emptyAch(0);
    for (let i = 0; i < 9; i++) play(st, 5, { quests: 5 });
    expect(st.got.augQuest50).toBeUndefined();
    expect(play(st, 5, { quests: 5 })).toContain('augQuest50');
  });

  it('challenges: round 50 without a reroll; round 30 cleared with the castle whole', () => {
    expect(play(emptyAch(0), 50, { rr: 1 })).not.toContain('augNoReroll');
    expect(play(emptyAch(0), 49, { rr: 0 })).not.toContain('augNoReroll');
    expect(play(emptyAch(0), 50, { rr: 0 })).toContain('augNoReroll');
    expect(play(emptyAch(0), 31, { hurt: 30 })).not.toContain('augWall');
    expect(play(emptyAch(0), 31, { hurt: 31 })).toContain('augWall');
    expect(play(emptyAch(0), 31, { hurt: 0 })).toContain('augWall');
  });

  it('damage: the biggest hit, 3 tiers', () => {
    expect(play(emptyAch(0), 5, { hit: AUG_HIT[0] - 1 }).filter((x) => x.startsWith('augHit'))).toEqual([]);
    expect(play(emptyAch(0), 5, { hit: AUG_HIT[1] }).filter((x) => x.startsWith('augHit')).sort()).toEqual(['augHit1', 'augHit2']);
    expect(play(emptyAch(0), 5, { hit: AUG_HIT[2] }).filter((x) => x.startsWith('augHit')).length).toBe(3);
  });

  it('nothing from a non-aug game or an old record without the aug part', () => {
    const big = aug({ cards: PRISMS.slice(0, 20), rr: 0, hurt: 0, quests: 60, hit: 1e30, syn3: ['fire', 'frost', 'poison', 'bolt'] });
    const a = emptyAch(0);
    achGame(a, game(120, big, 1)); // (개인 with an aug part: ignored)
    expect(augIds(a)).toEqual([]);
    expect(a.aug).toBeUndefined();
    const b = emptyAch(0);
    achGame(b, game(120, undefined, 5)); // (an old 증강 개인 record)
    expect(augIds(b)).toEqual([]);
    expect(b.aug).toBeUndefined();
  });

  it('bitsets encode / decode', () => {
    const b = new Uint8Array(69);
    b[0] = 1;
    b[40] = 0x81;
    const s = bitsEncode(b);
    expect(bitsDecode(s).slice(0, 41)).toEqual(b.slice(0, 41));
    expect(bitsEncode(new Uint8Array(69))).toBe('');
  });

  it('summary -> record -> achievements; validation; the aug part from the sim state', () => {
    const s = createSim(7, 'solo', false, false, true);
    step(s, [{ t: 'augGen', seat: 1, gen: '하후연' }]);
    for (let i = 0; i < 20 * 60; i++) step(s, []);
    const a = augSummary(s)!;
    expect(a.gen).toBe('하후연');
    expect(a.rr).toBe(AUG.rerolls - s.ag!.rr);
    expect(a.hit).toBeGreaterThan(0);
    expect(augSummary(createSim(7, 'solo'))).toBeUndefined();
    const sum = { round: 31, won: false, kills: [1], dmg: { total: [1], round: [1], byDef: [{}] }, stats: { draws: [0], drawsAt: [[0]], killsAt: [[0]], firstAncient: [0] }, aug: { ...a, cards: PRISMS.slice(0, 5) } } as unknown as GameSummary;
    expect(validSummary(sum, -1, 1)).not.toBeNull();
    expect(validSummary({ ...sum, aug: { ...a, cards: 'x' } }, -1, 1)).toBeNull();
    const pg = gameRecords(sum, [{ pub: 'p', nick: 'n', seat: 1, joinRound: 0, playMs: 1e6 }], 5)[0];
    const st = emptyAch(0);
    expect(achGame(st, achGameOf(pg, 5))).toEqual(expect.arrayContaining(['augR30', 'augPrism5']));
    expect(achGameOf(pg, 1).aug).toBeUndefined();
  });

  it('every 증강 개인 text is in the en / zh / ja catalogs', () => {
    const need = new Set<string>(['증강 개인']);
    for (const x of ACHS.filter((y) => y.group === '증강 개인')) for (const k of [x.name, x.cond, x.title]) if (k) need.add(k);
    for (const cat of [en, zh, ja] as Record<string, string>[]) expect([...need].filter((k) => !(k in cat))).toEqual([]);
  });
});

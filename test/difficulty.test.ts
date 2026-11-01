// 난이도 (2026-11-01): 쉬움 = every enemy's HP x BALANCE.enemies.easyHp (every mode, bosses too); 어려움 games only
// count for the rankings (쉬움 goes into the mode's `easy` part of a profile, 경쟁 into vsEasy); quick match pairs
// only the same 난이도; a season's 지난 시즌 is the one before it (a jump keeps `prev`).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { canPair, group4, type Waiter } from '../src/net/match';
import { emptyProfile, hofKey, hof1Key, hofVsKey, prevSeason, profileKey, recordGames, recordVs, type GameRow, type KV, type PlayerGame } from '../src/net/records';
import { setEasy, newBook } from '../src/net/seats';
import { createSim, step, type SimState } from '../src/sim';

function at(round: number, mode: 2 | 4 | 'vs' | 'solo', easy: boolean): SimState {
  const s = createSim(17, mode, easy);
  s.phase = 'running';
  s.round = round - 2;
  s.advanceAt = s.tick;
  step(s);
  s.enemies = [];
  for (let i = 0; i < 20000 && s.round < round; i++) {
    s.enemies = [];
    s.castleHp = 9e9;
    if (s.castles) s.castles = s.castles.map(() => 9e9);
    if (s.advanceAt < 0) s.advanceAt = s.tick;
    step(s);
  }
  return s;
}

function kv(): KV & { map: Map<string, unknown>; puts: number } {
  const map = new Map<string, unknown>();
  const o = {
    map,
    puts: 0,
    async get<T>(k: string) {
      return structuredClone(map.get(k)) as T | undefined;
    },
    async put<T>(k: string, v: T) {
      o.puts++;
      map.set(k, structuredClone(v));
    },
  };
  return o;
}
const game = (pub: string, round: number): PlayerGame => ({
  p: { pub, nick: pub.toUpperCase(), seat: 1, joinRound: 0, playMs: 1000 },
  row: { at: 1, round, won: round >= 60, dmg: 1000, team: 0, top: '' } as GameRow,
  cat: {},
  top3: [],
  field: [],
  kills: 1,
  draws: 1,
  firstAncient: 0,
  bosses: [],
  mates: [],
  awk: [],
});

describe('난이도', () => {
  it('쉬움: every spawn (every tier, the bosses, every mode) has x0.7 of the 어려움 HP; the waves are otherwise the same', () => {
    expect(BALANCE.enemies.easyHp).toBe(0.7);
    for (const mode of [2, 4, 'vs', 'solo'] as const)
      for (const r of [5, 30, 60, 85, 92, 100]) {
        const hard = at(r, mode, false).wave;
        const easy = at(r, mode, true).wave;
        expect(easy.length).toBe(hard.length);
        hard.forEach((w, i) => {
          expect(easy[i].tier).toBe(w.tier);
          expect(Math.abs(easy[i].hp - w.hp * 0.7)).toBeLessThanOrEqual(Math.max(1, w.hp * 1e-6) + 1);
        });
      }
    expect(createSim(1, 2, true).easy).toBe(true);
    expect(createSim(1, 2).easy).toBeUndefined();
  });

  it('records: 쉬움 games go into the mode part\'s `easy` record, never a ranking (no ranking read or write)', async () => {
    const store = kv();
    await recordGames(store, [game('aa', 40)], 3, 2, true);
    await recordGames(store, [game('aa', 30)], 3, 1, true);
    expect(store.map.has(hofKey(3))).toBe(false);
    expect(store.map.has(hof1Key(3))).toBe(false);
    const pr = store.map.get(profileKey('aa', 3)) as ReturnType<typeof emptyProfile>;
    expect(pr.games).toBe(0); // (the 어려움 record is untouched)
    expect(pr.easy?.games).toBe(1);
    expect(pr.easy?.bestRound).toBe(40);
    expect(pr.one?.games).toBe(0);
    expect(pr.one?.easy?.bestRound).toBe(30);
    await recordGames(store, [game('aa', 50)], 3, 2);
    const pr2 = store.map.get(profileKey('aa', 3)) as ReturnType<typeof emptyProfile>;
    expect([pr2.games, pr2.bestRound, pr2.easy?.games]).toEqual([1, 50, 1]);
    expect(store.map.has(hofKey(3))).toBe(true);
    // 경쟁 on 쉬움: vsEasy, no ranking
    const vs = kv();
    await recordVs(vs, [{ pub: 'aa', nick: 'AA', res: 0 }, { pub: 'bb', nick: 'BB', res: 1 }], 3, true);
    expect(vs.map.has(hofVsKey(3))).toBe(false);
    expect((vs.map.get(profileKey('aa', 3)) as { vsEasy?: number[]; vs?: number[] }).vsEasy).toEqual([1, 0, 0]);
    expect((vs.map.get(profileKey('aa', 3)) as { vs?: number[] }).vs).toBeUndefined();
  });

  it('quick match: only the same 난이도 pairs / groups; a room\'s 난이도 changes only between games', () => {
    const w = (pid: string, easy?: boolean, kind: Waiter['kind'] = 'coop'): Waiter => ({ pid, nick: pid, kind, rating: 1000, since: 0, ...(easy ? { easy: true } : {}) });
    expect(canPair(w('a'), w('b'), 0)).toBe(true);
    expect(canPair(w('a', true), w('b'), 0)).toBe(false);
    expect(canPair(w('a', true), w('b', true), 0)).toBe(true);
    const four = ['a', 'b', 'c'].map((p) => w(p, false, 'coop4'));
    expect(group4([...four, w('d', true, 'coop4')])).toEqual([]);
    expect(group4([...four, w('d', false, 'coop4')]).length).toBe(4);
    const b = newBook();
    expect(setEasy(b, true)).toBe(true);
    expect(b.easy).toBe(true);
    b.started = true;
    expect(setEasy(b, false)).toBe(false);
    expect(b.easy).toBe(true);
  });

  it('seasons: 지난 시즌 = prev (a jump: the onestore server 0 -> 3 keeps 0), else no - 1', () => {
    expect(prevSeason({ no: 2, startedAt: 0 })).toBe(1);
    expect(prevSeason({ no: 3, startedAt: 0, prev: 0 })).toBe(0);
    expect(prevSeason({ no: 0, startedAt: 0 })).toBe(-1);
  });
});

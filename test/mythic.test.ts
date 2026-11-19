// 신화 (config/mythic.ts): 4 copies of one ancient (field + barracks) merge by themselves at once, what carries over,
// padlocked copies stay out, rule v3 (a log without it plays without mythics) and a replay with a mythic giving the
// same state.
import { describe, expect, it } from 'vitest';
import { MYTH } from '../config/mythic';
import { BALANCE } from '../config/balance';
import { createSim, hashState, step, TPS, type Command, type SimState, type Unit } from '../src/sim';

function withAncients(names: string[], on: number[] = []): SimState {
  const s = createSim(7, 'solo');
  names.forEach((n, i) =>
    s.units.push({ id: s.nextId++, team: 0, def: `g:${n}`, cell: on.includes(i) ? i : -1, slot: on.includes(i) ? -1 : i, cooldown: 0, born: 0 } as Unit),
  );
  return s;
}
const run = (s: SimState, ticks: number, cmds: Command[] = []) => {
  for (let i = 0; i < ticks; i++) step(s, i === 0 ? cmds : []);
};

describe('신화', () => {
  it('4 copies of one ancient (field + barracks) merge at once; the copy on the field stays', () => {
    const s = withAncients(['관우', '관우', '관우', '관우'], [2]);
    run(s, 1);
    const m = s.units.filter((u) => u.myth);
    expect(m).toHaveLength(1);
    expect(m[0].cell).toBe(2);
    expect(s.units.filter((u) => u.def.startsWith('g:'))).toHaveLength(1); // the 3 used up
    expect(s.my?.made[0]).toBe(1);
  });

  it('4 different ancients or 3 copies never merge', () => {
    const s = withAncients(['조조', '관우', '여포', '주유', '조조', '조조']);
    run(s, MYTH.pickSeconds * TPS);
    expect(s.units.some((u) => u.myth)).toBe(false);
  });

  it('carries the best item and the awakening; a padlocked copy is never used up', () => {
    const s = withAncients(['조조', '조조', '조조', '조조', '조조']);
    const [, gy, , , xy] = s.units;
    xy.keep = true;
    gy.item = 'chitu';
    s.teams[0].awakened = ['조조'];
    run(s, 1);
    const m = s.units.find((u) => u.myth)!;
    expect(m.item).toBe('chitu');
    expect(m.mAwk).toBe(1);
    expect(s.units.includes(xy)).toBe(true);
    // the padlocked one left with 3 more copies: they merge too (the padlocked one stays as it is)
    expect(s.units.filter((u) => !u.myth && u.def === 'g:조조')).toEqual([xy]);
  });

  it('rule v3: a game without s.mr (an old log) never makes a mythic', () => {
    const s = withAncients(['조조', '조조', '조조', '조조']);
    delete s.mr;
    run(s, 10);
    expect(s.units.some((u) => u.myth)).toBe(false);
  });

  it('a 1인 replay with a mythic (merge, 천기누설, 파부침주) reaches the same state', () => {
    const play = (log: [number, Command][]) => {
      const s = createSim(99, 'solo');
      s.teams[0].coins = 999;
      for (let t = 0; t < (BALANCE.rounds.prepSeconds + 40) * TPS; t++) {
        if (t === 5) for (let i = 0; i < 4; i++) s.units.push({ id: s.nextId++, team: 0, def: 'g:제갈량', cell: -1, slot: i, cooldown: 0, born: 0 } as Unit);
        step(s, log.filter(([at]) => at === t).map(([, c]) => c));
      }
      return s;
    };
    const log: [number, Command][] = [[10, { t: 'draw', seat: 1 }], [20, { t: 'mythPick', seat: 1, i: 2 }], [30, { t: 'place', seat: 1, unit: 1, cell: 3 }]];
    const a = play(log), b = play(log);
    expect(a.units.find((u) => u.myth)?.def).toBe('g:제갈량');
    expect(a.my?.charges[0]).toBe(MYTH.zhugeliang.charges - 1);
    expect(hashState(a)).toBe(hashState(b));
  });
});

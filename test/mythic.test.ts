// 신화 (config/mythic.ts): 4 copies of one ancient (field + barracks) merge by themselves at once, what carries over,
// padlocked copies stay out, rule v3 (a log without it plays without mythics) and a replay with a mythic giving the
// same state.
import { describe, expect, it } from 'vitest';
import { MYTH } from '../config/mythic';
import { BALANCE } from '../config/balance';
import { createSim, hashState, step, TPS, type Command, type Enemy, type SimState, type Unit } from '../src/sim';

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

  it("육항's burst: at most his own hit on each enemy - a pile of stacked waves no longer chains through any HP", () => {
    // 25 marked enemies die inside a pile of 200 (the same spot): uncapped, 5% of max HP x 25 deaths killed every one
    // of them whatever their HP (one 무한도전 game: 372조 at round 209); capped, only a pile his hits can reach dies
    const pile = (hp: number) => {
      const s = createSim(5, 'solo');
      s.units.push({ id: s.nextId++, team: 0, def: 'g:육항', cell: 3, slot: -1, cooldown: 0, born: 0, myth: 1 } as Unit);
      for (let t = 0; !s.enemies.length && t < 200 * TPS; t++) step(s, []);
      const e0 = s.enemies[0] as Enemy;
      s.enemies = [];
      const out: Enemy[] = [];
      for (let i = 0; i < 225; i++) {
        const c = structuredClone(e0);
        c.id = 100000 + i;
        c.maxHp = hp;
        c.hp = i < 25 ? 1 : hp; // (the first 25: about to die)
        c.lk = 0;
        s.enemies.push(c);
        if (i >= 25) out.push(c);
      }
      for (let i = 0; i < 3 * TPS; i++) ((s.castleHp = 1e9), step(s, []));
      return out.filter((e) => e.hp <= 0).length;
    };
    expect(pile(1e7)).toBe(200); // (HP his hits reach: the chain as before)
    expect(pile(1e9)).toBe(0); // (uncapped: 200)
  });
});

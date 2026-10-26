// 합성 button: mergeable sets per tier (lossless groups as auto-merge forms them), never ancient; one row = one merge.
import { describe, expect, it } from 'vitest';
import { createSim, mergeGroups, step, type SimState } from '../src/sim';

const add = (s: SimState, def: string, n: number, team: 0 | 1 = 0) => {
  for (let i = 0; i < n; i++) s.units.push({ id: s.nextId++, team, def, cell: -1, slot: s.units.length, cooldown: 0, born: 0 });
};

describe('merge sets', () => {
  it('counts sets of 3 per tier; ancients and the other team are left out; locked units do not count', () => {
    const s = createSim(1);
    add(s, 's:sword:0', 7); // 2 sets
    add(s, 's:bow:0', 3); // 1 set
    add(s, 's:spear:1', 2); // none
    add(s, 'g:하후돈', 1);
    add(s, 'g:허저', 1);
    add(s, 'g:위연', 1); // rare swords: 1 set
    add(s, 'g:조조', 3); // ancient: never
    add(s, 's:sword:0', 3, 1); // team B
    const g = mergeGroups(s, 0);
    expect([...g].map(([t, sets]) => [t, sets.length]).sort()).toEqual([[0, 3], [3, 1]]);
    s.units.find((u) => u.def === 's:bow:0')!.keep = true;
    expect(mergeGroups(s, 0).get(0)!.length).toBe(2);
  });

  it('a row click merges exactly that set', () => {
    const s = createSim(1);
    add(s, 's:sword:0', 3);
    const [set] = mergeGroups(s, 0).get(0)!;
    const before = s.units.length;
    step(s, [{ t: 'merge', seat: 1, unit: set[0].id, with: set.slice(1).map((u) => u.id) }]);
    expect(s.units.length).toBe(before - 2);
  });
});

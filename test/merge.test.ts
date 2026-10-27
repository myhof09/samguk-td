// Merging: any 3 of the same tier (soldiers and generals, any category); the result's category is the most common
// one among the 3 (all different: one of them, seeded). 합성 panel rows: deterministic order (field top-left to
// bottom-right, then barracks); padlocked / center-locked units out; leftovers stay; one command per row.
import { describe, expect, it } from 'vitest';
import { CENTER_BASE, cellPos, createSim, GEO, getDef, hashState, mergeCandidates, mergeSets, step, tierSets, type SimState } from '../src/sim';

let slot = 0;
const add = (s: SimState, def: string, n: number, o: { team?: 0 | 1; cell?: number; keep?: boolean } = {}) => {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const id = s.nextId++;
    ids.push(id);
    s.units.push({ id, team: o.team ?? 0, def, cell: o.cell ?? -1, slot: (o.cell ?? -1) >= 0 ? -1 : slot++, cooldown: 0, born: 0, keep: o.keep });
  }
  return ids;
};

describe('합성 rows', () => {
  it('any 3 of a tier form a set, whatever their categories; tiers never mix; ancients never', () => {
    slot = 0;
    const s = createSim(1);
    add(s, 's:sword:0', 1);
    add(s, 's:bow:0', 1);
    add(s, 's:cavalry:0', 2); // tier 0: 4 units of three categories -> 1 set + 1 leftover
    add(s, 's:sword:1', 1);
    add(s, 's:spear:1', 1); // tier 1: only 2 -> no set
    add(s, 'g:하후돈', 1);
    add(s, 'g:전위', 1);
    add(s, 'g:황충', 1); // rare, three categories: 1 set
    add(s, 'g:조조', 3); // ancient: never
    add(s, 's:sword:0', 3, { team: 1 }); // the other team
    const m = mergeSets(s, 0);
    expect([...m].map(([t, sets]) => [t, sets.length])).toEqual([[0, 1], [3, 1]]);
    expect(tierSets(s, 0, 5)).toEqual([]);
    const sword1 = s.units.find((u) => u.def === 's:sword:1')!;
    expect(mergeCandidates(s, sword1).map((u) => u.def).sort()).toEqual(['s:spear:1', 's:sword:1']); // same tier only
  });

  it('the result takes the most common category of the 3; all different: one of the three, the same for the same seed', () => {
    const merged = (seed: number, defs: string[]) => {
      slot = 0;
      const s = createSim(seed);
      for (const d of defs) add(s, d, 1);
      step(s, [{ t: 'mergeTier', seat: 1, tier: getDef(defs[0]).tier }]);
      return getDef(s.units.find((u) => u.team === 0)!.def);
    };
    for (let seed = 1; seed <= 30; seed++) {
      expect(merged(seed, ['s:bow:0', 's:sword:0', 's:bow:0']).category).toBe('bow');
      expect(merged(seed, ['g:하후돈', 'g:하후연', 'g:황충']).category).toBe('bow'); // 2 bow generals + 1 sword
    }
    const cats = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const r = merged(seed, ['s:sword:0', 's:spear:0', 's:cavalry:0']);
      expect(['sword', 'spear', 'cavalry']).toContain(r.category);
      expect(merged(seed, ['s:sword:0', 's:spear:0', 's:cavalry:0']).key).toBe(r.key); // seeded
      cats.add(r.category);
    }
    expect(cats.size).toBe(3); // each of the three comes up
  });

  it('manual merge: any 2 partners of the same tier, other categories allowed; a different tier is refused', () => {
    slot = 0;
    const s = createSim(3);
    const [a, b, c] = [...add(s, 's:sword:0', 1), ...add(s, 's:bow:0', 1), ...add(s, 's:strategist:0', 1)];
    const [hi] = add(s, 's:spear:1', 1);
    expect(step(s, [{ t: 'merge', seat: 1, unit: a, with: [b, hi] }]).some((e) => e.e === 'reject')).toBe(true);
    const ev = step(s, [{ t: 'merge', seat: 1, unit: a, with: [b, c] }]);
    expect(ev.some((e) => e.e === 'merge')).toBe(true);
    expect(s.units.filter((u) => u.team === 0).length).toBe(2);
  });

  it('center-locked units stay out of sets', () => {
    slot = 0;
    const s = createSim(1);
    add(s, 's:bow:0', 2);
    const [locked] = add(s, 's:sword:0', 1, { cell: CENTER_BASE });
    s.units.find((u) => u.id === locked)!.lockUntil = s.tick + 1000;
    expect(tierSets(s, 0, 0)).toEqual([]);
  });

  it('padlocked units are left out; leftovers stay', () => {
    slot = 0;
    const s = createSim(1);
    add(s, 's:spear:0', 5);
    add(s, 's:spear:0', 1, { keep: true });
    expect(tierSets(s, 0, 0).length).toBe(1);
    step(s, [{ t: 'mergeTier', seat: 1, tier: 0 }]);
    const left = s.units.filter((u) => u.team === 0);
    expect(left.length).toBe(4); // 6 - 3 + 1 result: 2 leftovers + the padlocked one + the result
    expect(left.filter((u) => u.keep).length).toBe(1);
  });

  it('order: field top-left to bottom-right, then barracks; the result takes the first unit\'s place', () => {
    slot = 0;
    const s = createSim(1);
    const [barracks] = add(s, 's:cavalry:0', 1);
    const cells = [GEO.cellCount - 1, 0, 5]; // bottom-right, top-left, middle
    const ids = cells.map((c) => add(s, 's:cavalry:0', 1, { cell: c })[0]);
    const set = tierSets(s, 0, 0)[0].map((u) => u.id);
    const pos = (c: number) => cellPos(GEO, 0, c);
    const byPos = [...cells.keys()].sort((a, b) => pos(cells[a]).y - pos(cells[b]).y || pos(cells[a]).x - pos(cells[b]).x).map((i) => ids[i]);
    expect(set).toEqual(byPos); // the barracks unit is the leftover
    expect(set).not.toContain(barracks);
    const first = s.units.find((u) => u.id === set[0])!;
    const cell = first.cell;
    step(s, [{ t: 'mergeTier', seat: 1, tier: 0 }]);
    expect(s.units.find((u) => u.id === set[0])!.cell).toBe(cell);
    expect(s.units.some((u) => u.id === set[1] || u.id === set[2])).toBe(false);
  });

  it('one command merges every set of the tier and reports the results', () => {
    slot = 0;
    const s = createSim(7);
    add(s, 's:sword:0', 9);
    add(s, 's:bow:0', 3);
    const ev = step(s, [{ t: 'mergeTier', seat: 1, tier: 0 }]);
    const batch = ev.find((e) => e.e === 'mergeBatch');
    expect(batch && batch.e === 'mergeBatch' ? batch.results.length : 0).toBe(4);
    expect(s.units.filter((u) => u.team === 0).length).toBe(4);
    expect(s.units.every((u) => getDef(u.def).tier >= 0)).toBe(true);
    expect(step(s, [{ t: 'mergeTier', seat: 1, tier: 5 }]).some((e) => e.e === 'reject')).toBe(true);
  });

  it('deterministic: the same commands give the same hash (this scenario is also run in the browser)', () => {
    const run = () => {
      slot = 0;
      const s = createSim(4242);
      add(s, 's:sword:0', 7);
      add(s, 's:strategist:1', 6);
      add(s, 'g:하후돈', 1);
      add(s, 'g:여몽', 1);
      add(s, 'g:태사자', 2);
      for (const tier of [0, 1, 3, 0, 1, 2]) step(s, [{ t: 'mergeTier', seat: 1, tier }]);
      return hashState(s);
    };
    expect(run()).toBe(run());
  });
});

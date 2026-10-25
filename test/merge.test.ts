import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, GEO, getDef, pointAt, soldierKey, step, type Enemy, type SimState, type Unit } from '../src/sim';

function add(s: SimState, def: string, team: 0 | 1 = 0, keep = false): Unit {
  const slot = s.units.filter((u) => u.team === team && u.slot >= 0).length;
  const u: Unit = { id: s.nextId++, team, def, cell: -1, slot, cooldown: 0, keep };
  s.units.push(u);
  return u;
}

describe('merge by category / tier', () => {
  it('any 3 soldiers of the same category merge; the roll starts from the lowest tier', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = createSim(seed);
      const a = add(s, soldierKey('spear', 2));
      const b = add(s, soldierKey('spear', 0));
      const c = add(s, soldierKey('spear', 1));
      step(s, [{ t: 'merge', seat: 1, unit: a.id, with: [b.id, c.id] }]);
      expect(s.units.length).toBe(1);
      const d = getDef(s.units[0].def);
      expect(d.category === 'spear' || d.tier >= 3).toBe(true);
      expect(d.tier).toBeLessThanOrEqual(0 + 3); // lowest tier 0, max gain +3
    }
  });

  it('different categories do not merge', () => {
    const s = createSim(2);
    const a = add(s, soldierKey('spear', 0));
    const b = add(s, soldierKey('bow', 0));
    const c = add(s, soldierKey('bow', 0));
    const ev = step(s, [{ t: 'merge', seat: 1, unit: a.id, with: [b.id, c.id] }]);
    expect(ev.some((e) => e.e === 'reject')).toBe(true);
    expect(s.units.length).toBe(3);
  });

  it('any 3 generals of the same tier merge, preferring the most common category', () => {
    let spear = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const s = createSim(seed);
      const a = add(s, 'g:서황'); // rare spear
      add(s, 'g:장합'); // rare spear
      add(s, 'g:황충'); // rare bow
      step(s, [{ t: 'merge', seat: 1, unit: a.id }]);
      expect(s.units.length).toBe(1);
      const d = getDef(s.units[0].def);
      expect(d.tier).toBeGreaterThanOrEqual(3);
      if (d.category === 'spear') spear++;
    }
    expect(spear).toBe(300); // spear generals exist at every tier
  });

  it('padlocked units are never merge material (manual or auto)', () => {
    const s = createSim(3);
    const a = add(s, soldierKey('sword', 0));
    add(s, soldierKey('sword', 0));
    const kept = add(s, soldierKey('sword', 0), 0, true);
    let ev = step(s, [{ t: 'merge', seat: 1, unit: a.id }]);
    expect(ev.some((e) => e.e === 'reject')).toBe(true);
    step(s, [{ t: 'autoMerge', seat: 1, on: true }]);
    for (let i = 0; i < BALANCE.merge.autoEveryTicks * 2; i++) step(s);
    expect(s.units.length).toBe(3);
    ev = step(s, [{ t: 'keep', seat: 1, unit: kept.id, on: false }]);
    for (let i = 0; i < BALANCE.merge.autoEveryTicks * 2; i++) step(s);
    expect(s.units.length).toBe(1);
  });

  it('auto-merge only combines the same category AND tier, lowest tier first', () => {
    const s = createSim(4);
    add(s, soldierKey('bow', 1));
    add(s, soldierKey('bow', 0));
    add(s, soldierKey('bow', 0));
    step(s, [{ t: 'autoMerge', seat: 1, on: true }]);
    for (let i = 0; i < BALANCE.merge.autoEveryTicks * 3; i++) step(s);
    expect(s.units.length).toBe(3); // mixed tiers: left alone
    add(s, soldierKey('bow', 0));
    for (let i = 0; i < BALANCE.merge.autoEveryTicks * 2; i++) step(s);
    expect(s.units.filter((u) => u.def === soldierKey('bow', 0)).length).toBe(0);
  });
});

describe('boss resistance', () => {
  it('bosses take 30% of slow strength and duration, with a resist event', () => {
    const s = createSim(5);
    s.phase = 'running';
    s.round = BALANCE.rounds.total;
    s.wave = [];
    s.units.push({ id: s.nextId++, team: 0, def: soldierKey('strategist', 0), cell: 0, slot: -1, cooldown: 0 });
    const p = pointAt(GEO.paths[0], 4);
    const boss: Enemy = { id: s.nextId++, side: 0, tier: 'boss', category: 'sword', faction: 0, hp: 1e7, maxHp: 1e7, dist: 4, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 };
    s.enemies.push(boss);
    const ev = step(s);
    expect(ev.some((e) => e.e === 'resist')).toBe(true);
    const full = BALANCE.units.byCategory.strategist.slow!;
    expect(boss.slow).toBeCloseTo(full * BALANCE.boss.controlFactor);
    expect(boss.slowTicks).toBeLessThanOrEqual(Math.round(BALANCE.units.strategistSlowTicks * BALANCE.boss.controlFactor));
  });
});
